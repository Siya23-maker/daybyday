import { useMemo, useState } from "react";
import { CATEGORY_IDS, type CategoryId, type Habit } from "../../shared/types";
import { Icon } from "../components/Icon";
import { ConfirmButton, Empty, Sheet, useUI } from "../components/ui";
import { CATEGORIES } from "../lib/categories";
import { WEEKDAYS_SHORT, toISO, weekDates, weekdayOf } from "../lib/dates";
import { useClock } from "../lib/hooks";
import { habitStats, overallHabitRate, streak } from "../lib/stats";
import { actions, habitsForDay, useAppState } from "../lib/store";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS_ONLY = [1, 2, 3, 4, 5];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export function Habits() {
  const state = useAppState();
  const { today } = useClock();
  const [editing, setEditing] = useState<Habit | "new" | null>(null);

  const week = useMemo(() => weekDates(today), [today]);
  const todays = useMemo(() => habitsForDay(state, today), [state, today]);
  const others = state.habits.filter((h) => !h.archived && !todays.includes(h));
  const doneToday = todays.filter((h) => state.habitLog[today]?.includes(h.id)).length;
  const weekRate = overallHabitRate(habitStats(state, week, today));

  const row = (h: Habit, canCheck: boolean) => {
    const done = Boolean(state.habitLog[today]?.includes(h.id));
    const s = streak(state, h, today);
    const created = toISO(new Date(h.createdAt));
    return (
      <div className="habit" key={h.id}>
        {canCheck ? (
          <button
            className="habit-check"
            role="checkbox"
            aria-checked={done}
            aria-label={`${h.name}: ${done ? "done" : "not done"} today`}
            onClick={() => actions.toggleHabit(h.id, today)}
          >
            <Icon name="check" size={20} strokeWidth={2.2} />
          </button>
        ) : (
          <span className="habit-check" style={{ opacity: 0.35 }} aria-hidden="true" />
        )}
        <button className="grow" style={{ textAlign: "left", minWidth: 0 }} onClick={() => setEditing(h)}>
          <div style={{ fontWeight: 560 }}>{h.name}</div>
          <div className="small muted row" style={{ gap: 8, marginTop: 2 }}>
            <span className="row" style={{ gap: 5 }}>
              <i className="dot" style={{ background: CATEGORIES[h.category].color }} />
              {CATEGORIES[h.category].short}
            </span>
            {s > 0 && <span>· {s}-day streak</span>}
          </div>
          <div className="habit-days" aria-label="This week">
            {week.map((d) => {
              const planned = h.days.includes(weekdayOf(d)) && d >= created;
              const on = state.habitLog[d]?.includes(h.id);
              return <i key={d} className={on ? "on" : !planned ? "off" : ""} title={`${WEEKDAYS_SHORT[weekdayOf(d)]}${on ? " ✓" : ""}`} />;
            })}
          </div>
        </button>
      </div>
    );
  };

  return (
    <>
      <header className="header">
        <div>
          <div className="eyebrow">
            Today · {doneToday} of {todays.length} done
          </div>
          <h1 className="display">Habits.</h1>
        </div>
        <button className="icon-btn" aria-label="New habit" onClick={() => setEditing("new")}>
          <Icon name="plus" size={20} />
        </button>
      </header>

      <div className="kv" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 18 }}>
        <div>
          <b>{todays.length ? Math.round((doneToday / todays.length) * 100) : 0}%</b>
          <span>today</span>
        </div>
        <div>
          <b>{weekRate === null ? "—" : `${Math.round(weekRate * 100)}%`}</b>
          <span>consistency this week</span>
        </div>
      </div>

      <section className="card">
        {todays.length === 0 ? (
          <Empty
            title="No habits for today"
            text="Small things done daily become who you are. Add your first habit."
            action={
              <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}>
                New habit
              </button>
            }
          />
        ) : (
          todays.map((h) => row(h, true))
        )}
      </section>

      {others.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="section">Not planned today</h2>
          </div>
          <section className="card">{others.map((h) => row(h, false))}</section>
        </>
      )}

      {editing && <HabitSheet habit={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function HabitSheet({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const ui = useUI();
  const [name, setName] = useState(habit?.name ?? "");
  const [category, setCategory] = useState<CategoryId>(habit?.category ?? "spiritual");
  const [days, setDays] = useState<number[]>(habit?.days ?? ALL);
  const [error, setError] = useState("");

  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

  function save() {
    if (!name.trim()) return setError("Give your habit a name.");
    if (!days.length) return setError("Pick at least one day.");
    if (habit) actions.updateHabit(habit.id, { name: name.trim(), category, days });
    else actions.addHabit(name.trim(), category, days);
    ui.toast(habit ? "Habit updated" : "Habit added");
    onClose();
  }

  return (
    <Sheet title={habit ? "Edit habit" : "New habit"} onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Habit</span>
          <input className="input input-lg" autoFocus={!habit} value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning prayer" />
        </label>
        <div className="field">
          <span>Category</span>
          <div className="cat-grid">
            {CATEGORY_IDS.map((id) => (
              <button key={id} className="cat-opt" aria-pressed={category === id} onClick={() => setCategory(id)}>
                <i className="dot" style={{ background: CATEGORIES[id].color }} />
                {CATEGORIES[id].short}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Days</span>
          <div className="chips" style={{ marginBottom: 10 }}>
            <button className="chip" aria-pressed={same(days, ALL)} onClick={() => setDays(ALL)}>
              Every day
            </button>
            <button className="chip" aria-pressed={same(days, WEEKDAYS_ONLY)} onClick={() => setDays(WEEKDAYS_ONLY)}>
              Weekdays
            </button>
            <button className="chip" aria-pressed={same(days, [0, 6])} onClick={() => setDays([0, 6])}>
              Weekends
            </button>
          </div>
          <div className="daypick">
            {ORDER.map((d) => (
              <button key={d} aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}>
                {WEEKDAYS_SHORT[d].slice(0, 2)}
              </button>
            ))}
          </div>
        </div>
        {error && <div className="notice notice-warn small">{error}</div>}
        <button className="btn btn-primary btn-block" onClick={save}>
          {habit ? "Save" : "Add habit"}
        </button>
        {habit && (
          <ConfirmButton
            className="btn btn-danger btn-block"
            label={<><Icon name="trash" size={17} /> Delete habit</>}
            confirmLabel="Tap again to delete it and its history"
            onConfirm={() => {
              actions.deleteHabit(habit.id);
              ui.toast("Habit deleted");
              onClose();
            }}
          />
        )}
      </div>
    </Sheet>
  );
}
