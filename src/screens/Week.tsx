import { useMemo, useState } from "react";
import { Icon } from "../components/Icon";
import { Empty, TaskRow, useUI } from "../components/ui";
import { CATEGORIES } from "../lib/categories";
import { WEEKDAYS_SHORT, addDays, fmtTime, fromISO, relativeDay, shortDate, weekDates, weekdayOf } from "../lib/dates";
import { useClock } from "../lib/hooks";
import { habitStats, overallHabitRate } from "../lib/stats";
import { actions, sortTasks, useAppState } from "../lib/store";

export function Week() {
  const state = useAppState();
  const ui = useUI();
  const { today } = useClock();
  const [anchor, setAnchor] = useState(today);
  const [selected, setSelected] = useState(today);
  const tf = state.settings.timeFormat;

  const dates = useMemo(() => weekDates(anchor), [anchor]);
  const byDay = useMemo(
    () => dates.map((d) => state.tasks.filter((t) => t.date === d && t.kind !== "break")),
    [state.tasks, dates],
  );
  const total = byDay.reduce((a, l) => a + l.length, 0);
  const done = byDay.reduce((a, l) => a + l.filter((t) => t.done).length, 0);
  const hStats = useMemo(() => habitStats(state, dates, today), [state, dates, today]);
  const hRate = overallHabitRate(hStats);
  const maxDay = Math.max(1, ...byDay.map((l) => l.length));

  const upcoming = useMemo(
    () =>
      sortTasks(
        state.tasks.filter(
          (t) => dates.includes(t.date) && t.date >= today && !t.done && (t.kind === "appointment" || t.kind === "deadline" || t.priority === "high"),
        ),
      ).sort((a, b) => a.date.localeCompare(b.date)),
    [state.tasks, dates, today],
  );

  const dayTasks = useMemo(() => sortTasks(state.tasks.filter((t) => t.date === selected)), [state.tasks, selected]);
  const isThisWeek = dates.includes(today);

  function shift(weeks: number) {
    const next = addDays(anchor, weeks * 7);
    setAnchor(next);
    const sameWeekday = weekDates(next)[(weekdayOf(selected) + 6) % 7];
    setSelected(weekDates(next).includes(today) ? today : sameWeekday);
  }

  const first = fromISO(dates[0]);
  const last = fromISO(dates[6]);

  return (
    <>
      <header className="header">
        <div>
          <div className="eyebrow">
            {shortDate(dates[0])} – {shortDate(dates[6])}
            {first.getFullYear() !== last.getFullYear() ? "" : ` ${last.getFullYear()}`}
          </div>
          <h1 className="display">{isThisWeek ? "This week." : "Week view."}</h1>
        </div>
        <div className="row">
          <button className="icon-btn" aria-label="Previous week" onClick={() => shift(-1)}>
            <Icon name="arrowLeft" size={19} />
          </button>
          <button className="icon-btn" aria-label="Next week" onClick={() => shift(1)}>
            <Icon name="arrowRight" size={19} />
          </button>
        </div>
      </header>

      <div className="week-strip" role="tablist" aria-label="Days of the week">
        {dates.map((d, i) => {
          const list = byDay[i];
          const pct = list.length ? list.filter((t) => t.done).length / list.length : 0;
          return (
            <button
              key={d}
              className={`wday ${d === today ? "is-today" : ""}`}
              aria-pressed={d === selected}
              onClick={() => setSelected(d)}
              aria-label={`${relativeDay(d)}: ${list.length} tasks`}
            >
              <small>{WEEKDAYS_SHORT[fromISO(d).getDay()]}</small>
              <b>{fromISO(d).getDate()}</b>
              <span className="mini">
                <i style={{ width: `${pct * 100}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="kv" style={{ marginTop: 18 }}>
        <div>
          <b>{total ? Math.round((done / total) * 100) : 0}%</b>
          <span>tasks completed</span>
        </div>
        <div>
          <b>
            {done}/{total}
          </b>
          <span>done this week</span>
        </div>
        <div>
          <b>{hRate === null ? "—" : `${Math.round(hRate * 100)}%`}</b>
          <span>habit consistency</span>
        </div>
      </div>

      <section className="card card-pad" style={{ marginTop: 14 }}>
        <div className="row between">
          <span className="eyebrow">Daily completion</span>
          <span className="small muted row" style={{ gap: 12 }}>
            <span className="row" style={{ gap: 5 }}>
              <i className="dot" style={{ background: "var(--gold)" }} /> done
            </span>
            <span className="row" style={{ gap: 5 }}>
              <i className="dot" style={{ background: "var(--gold-soft)" }} /> planned
            </span>
          </span>
        </div>
        <div className="bars" aria-hidden="true">
          {dates.map((d, i) => {
            const list = byDay[i];
            const h = (list.length / maxDay) * 100;
            const doneH = list.length ? (list.filter((t) => t.done).length / list.length) * 100 : 0;
            return (
              <div key={d} className="col">
                <div className="bar" style={{ height: `${Math.max(h, 4)}%` }}>
                  <i style={{ height: `${doneH}%` }} />
                </div>
                <small style={d === today ? { color: "var(--gold-deep)", fontWeight: 700 } : undefined}>{WEEKDAYS_SHORT[fromISO(d).getDay()][0]}</small>
              </div>
            );
          })}
        </div>
      </section>

      <div className="section-head">
        <h2 className="section">{relativeDay(selected)}</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => ui.openTask({ date: selected })}>
          <Icon name="plus" size={16} /> Add
        </button>
      </div>
      <section className="card" style={{ padding: "4px 14px" }}>
        {dayTasks.length === 0 ? (
          <Empty
            title="Nothing planned"
            text={selected >= today ? "Add tasks ahead of time, or plan this day with the AI planner." : "No tasks were recorded for this day."}
          />
        ) : (
          <ul className="timeline">
            {dayTasks.map((t) => (
              <li key={t.id}>
                <TaskRow task={t} timeFormat={tf} onToggle={() => actions.toggleTask(t.id)} onOpen={() => ui.openTask({ task: t })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="section-head">
        <h2 className="section">Appointments & deadlines</h2>
      </div>
      <section className="card card-pad">
        {upcoming.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            No upcoming appointments, deadlines or high-priority tasks for the rest of this week.
          </p>
        ) : (
          <ul className="list-plain">
            {upcoming.map((t) => (
              <li key={t.id} onClick={() => ui.openTask({ task: t })} style={{ cursor: "pointer" }}>
                <i className="dot" style={{ background: CATEGORIES[t.category].color }} />
                <div className="grow">
                  <div style={{ fontWeight: 560 }}>{t.title}</div>
                  <div className="small muted">
                    {relativeDay(t.date)}
                    {t.start ? ` · ${fmtTime(t.start, tf)}` : ""}
                  </div>
                </div>
                <span className={`badge ${t.kind === "deadline" ? "badge-gold" : ""}`}>
                  {t.kind === "deadline" ? "Deadline" : t.kind === "appointment" ? "Appointment" : "High priority"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="section-head">
        <h2 className="section">Habit consistency</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => ui.go("habits")}>
          Habits →
        </button>
      </div>
      <section className="card card-pad">
        {hStats.filter((h) => h.planned > 0).length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            Consistency appears here once your habits have planned days this week.
          </p>
        ) : (
          <ul className="list-plain">
            {hStats
              .filter((h) => h.planned > 0)
              .map(({ habit, done: d, planned, rate }) => (
                <li key={habit.id}>
                  <i className="dot" style={{ background: CATEGORIES[habit.category].color }} />
                  <span className="grow">{habit.name}</span>
                  <span className="small muted">
                    {d}/{planned}
                  </span>
                  <span style={{ width: 70, height: 6, borderRadius: 4, background: "var(--surface-2)", overflow: "hidden", border: "1px solid var(--line)" }}>
                    <i style={{ display: "block", height: "100%", width: `${rate * 100}%`, background: "var(--gold)" }} />
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>
    </>
  );
}
