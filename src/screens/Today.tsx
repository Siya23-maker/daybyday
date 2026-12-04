import { useMemo, useState } from "react";
import type { CategoryId } from "../../shared/types";
import { toMin } from "../../shared/time";
import { Icon } from "../components/Icon";
import { Empty, ProgressRing, TaskRow, useUI } from "../components/ui";
import { CATEGORIES } from "../lib/categories";
import { fmtTime, greeting, longDate, minutesLabel } from "../lib/dates";
import { useClock, useOnline } from "../lib/hooks";
import { actions, habitsForDay, overdueBefore, tasksFor, useAppState } from "../lib/store";

export function Today() {
  const state = useAppState();
  const ui = useUI();
  const online = useOnline();
  const { today, now } = useClock();
  const [filter, setFilter] = useState<CategoryId | "all">("all");
  const tf = state.settings.timeFormat;

  const tasks = useMemo(() => tasksFor(state, today), [state, today]);
  const overdue = useMemo(() => overdueBefore(state, today), [state, today]);
  const habits = useMemo(() => habitsForDay(state, today), [state, today]);
  const habitsDone = habits.filter((h) => state.habitLog[today]?.includes(h.id)).length;

  const counted = tasks.filter((t) => t.kind !== "break");
  const done = counted.filter((t) => t.done).length;
  const progress = counted.length ? done / counted.length : 0;
  const plannedMin = counted.reduce((sum, t) => (t.start && t.end ? sum + toMin(t.end) - toMin(t.start) : sum), 0);

  const nowMin = toMin(now);
  const current = tasks.find((t) => !t.done && t.start && t.end && toMin(t.start) <= nowMin && nowMin < toMin(t.end));
  const next = tasks.find((t) => !t.done && t.start && toMin(t.start) > nowMin);
  const focus = current ?? next;
  const focusProgress = current && current.start && current.end ? (nowMin - toMin(current.start)) / (toMin(current.end) - toMin(current.start)) : 0;

  const presentCats = Array.from(new Set(tasks.map((t) => t.category)));
  const shown = filter === "all" ? tasks : tasks.filter((t) => t.category === filter);
  const name = state.settings.name.trim();

  return (
    <>
      <header className="header">
        <div>
          <div className="eyebrow">{longDate(today)}</div>
          <h1 className="display">
            {greeting()}
            {name ? `, ${name}` : ""}.
          </h1>
        </div>
        <div className="row">
          {!online && (
            <span className="offline-pill" title="You're offline — everything still saves on this device">
              <Icon name="wifiOff" size={14} /> Offline
            </span>
          )}
          <button className="icon-btn" onClick={ui.openSettings} aria-label="Settings">
            <Icon name="settings" size={20} />
          </button>
        </div>
      </header>

      <div className="stack">
        {overdue.length > 0 && (
          <div className="notice notice-gold">
            <Icon name="flag" size={20} />
            <div className="grow">
              <b>
                {overdue.length} unfinished {overdue.length === 1 ? "task" : "tasks"} from earlier
              </b>
              <div className="small" style={{ marginTop: 2 }}>
                {overdue.slice(0, 3).map((t) => t.title).join(" · ")}
                {overdue.length > 3 ? " …" : ""}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    actions.moveTasks(overdue.map((t) => t.id), today);
                    ui.toast(`Moved ${overdue.length} to today — plan them with AI or give them times`);
                  }}
                >
                  Bring to today
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => ui.go("reflect")}>
                  Review
                </button>
              </div>
            </div>
          </div>
        )}

        <section className="card hero" aria-label="Today's progress">
          <ProgressRing value={progress} label="done" />
          <div>
            <div className="eyebrow">Today</div>
            <div className="stat-row">
              <div className="stat">
                <b>{done}</b>
                <span>completed</span>
              </div>
              <div className="stat">
                <b>{counted.length - done}</b>
                <span>outstanding</span>
              </div>
              <div className="stat">
                <b>{plannedMin ? minutesLabel(plannedMin) : "—"}</b>
                <span>planned</span>
              </div>
            </div>
            {habits.length > 0 && (
              <button className="small muted" style={{ marginTop: 8 }} onClick={() => ui.go("habits")}>
                Habits: {habitsDone}/{habits.length} today →
              </button>
            )}
          </div>
        </section>

        {focus ? (
          <section className="now-card" aria-live="polite">
            <div className="eyebrow">{current ? "Now" : `Next · ${fmtTime(focus.start, tf)}`}</div>
            <h3>{focus.title}</h3>
            <div className="meta">
              {fmtTime(focus.start, tf)} – {fmtTime(focus.end, tf)} · {CATEGORIES[focus.category].short}
              {current && current.end ? ` · ${toMin(current.end) - nowMin} min left` : ""}
            </div>
            {current && (
              <div className="bar">
                <i style={{ width: `${Math.round(focusProgress * 100)}%` }} />
              </div>
            )}
            <button className="done-btn" aria-label={`Mark "${focus.title}" as done`} onClick={() => actions.toggleTask(focus.id)}>
              <Icon name="check" size={18} strokeWidth={2} />
            </button>
          </section>
        ) : counted.length > 0 && done === counted.length ? (
          <section className="now-card">
            <div className="eyebrow">Well done</div>
            <h3>Everything on today's list is complete.</h3>
            <div className="meta">Take a moment to reflect on your day.</div>
            <button className="btn btn-gold btn-sm" style={{ marginTop: 14 }} onClick={() => ui.go("reflect")}>
              Evening reflection
            </button>
          </section>
        ) : null}

        <button className="ask-ai" onClick={() => ui.go("plan")}>
          <span className="orb-sm">
            <Icon name="spark" size={20} />
          </span>
          <span className="grow">
            <b>{tasks.length ? "Re-plan with your AI planner" : "Plan your day with AI"}</b>
            <span>Describe your day in your own words — get a realistic timetable.</span>
          </span>
          <Icon name="arrowRight" size={18} />
        </button>
      </div>

      <div className="section-head">
        <h2 className="section">Schedule</h2>
        <span className="muted small">{tasks.length ? `${tasks.length} items` : ""}</span>
      </div>

      {presentCats.length > 1 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          <button className="chip" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            All
          </button>
          {presentCats.map((c) => (
            <button key={c} className="chip" aria-pressed={filter === c} onClick={() => setFilter(c)}>
              <i className="dot" style={{ background: CATEGORIES[c].color }} />
              {CATEGORIES[c].short}
            </button>
          ))}
        </div>
      )}

      <section className="card" style={{ padding: "4px 14px" }}>
        {shown.length === 0 ? (
          <Empty
            title="A clear page"
            text="Nothing planned yet. Tell the AI planner about your day, or add your first task."
            action={
              <div className="row" style={{ justifyContent: "center" }}>
                <button className="btn btn-primary btn-sm" onClick={() => ui.go("plan")}>
                  <Icon name="spark" size={16} /> Plan with AI
                </button>
                <button className="btn btn-soft btn-sm" onClick={() => ui.openTask({ date: today })}>
                  Add a task
                </button>
              </div>
            }
          />
        ) : (
          <ul className="timeline">
            {shown.map((t) => (
              <li key={t.id}>
                <TaskRow
                  task={t}
                  isNow={t.id === current?.id}
                  timeFormat={tf}
                  onToggle={() => actions.toggleTask(t.id)}
                  onOpen={() => ui.openTask({ task: t })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <button className="fab" onClick={() => ui.openTask({ date: today })} aria-label="Quick add task">
        <Icon name="plus" size={26} strokeWidth={2} />
      </button>
    </>
  );
}
