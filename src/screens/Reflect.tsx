import { useEffect, useMemo, useRef, useState } from "react";
import type { Reflection } from "../../shared/types";
import { Icon } from "../components/Icon";
import { useUI } from "../components/ui";
import { CATEGORIES } from "../lib/categories";
import { addDays, longDate, relativeDay } from "../lib/dates";
import { useClock } from "../lib/hooks";
import { actions, tasksFor, useAppState } from "../lib/store";
import { openPlannerOn } from "./Planner";

const QUESTIONS: { key: keyof Omit<Reflection, "date" | "updatedAt">; label: string; placeholder: string }[] = [
  { key: "accomplished", label: "What did I accomplish today?", placeholder: "Wins, big and small…" },
  { key: "failed", label: "What did I fail to complete?", placeholder: "Be honest, not harsh…" },
  { key: "learned", label: "What did I learn?", placeholder: "About God, myself, my work…" },
  { key: "grateful", label: "What am I grateful for?", placeholder: "Three things…" },
  { key: "moveToTomorrow", label: "What needs to move to tomorrow?", placeholder: "Anything else to carry forward…" },
];

const blank = (date: string): Reflection => ({ date, accomplished: "", failed: "", learned: "", grateful: "", moveToTomorrow: "", updatedAt: "" });

export function Reflect() {
  const state = useAppState();
  const ui = useUI();
  const { today } = useClock();
  const [date, setDate] = useState(() => (new Date().getHours() < 4 ? addDays(today, -1) : today));
  const [form, setForm] = useState<Reflection>(() => state.reflections[date] ?? blank(date));
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<number | undefined>(undefined);
  const tomorrow = addDays(date, 1);

  // Load when switching days.
  useEffect(() => {
    setForm(state.reflections[date] ?? blank(date));
    setSaved("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const tasks = useMemo(() => tasksFor(state, date).filter((t) => t.kind !== "break"), [state, date]);
  const completed = tasks.filter((t) => t.done);
  const unfinished = tasks.filter((t) => !t.done);
  const [carry, setCarry] = useState<string[]>([]);
  useEffect(() => setCarry(unfinished.map((t) => t.id)), [date, unfinished.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function update(key: keyof Reflection, value: string) {
    const next = { ...form, [key]: value, updatedAt: new Date().toISOString() };
    setForm(next);
    setSaved("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      actions.saveReflection(next);
      setSaved("saved");
    }, 500);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function carryForward() {
    if (!carry.length) return;
    actions.moveTasks(carry, tomorrow);
    const titles = unfinished.filter((t) => carry.includes(t.id)).map((t) => t.title);
    if (!form.moveToTomorrow.trim()) update("moveToTomorrow", titles.join("\n"));
    ui.toast(`${carry.length} moved to ${relativeDay(tomorrow).toLowerCase()}`);
  }

  const past = Object.values(state.reflections)
    .filter((r) => r.date !== date && (r.accomplished || r.learned || r.grateful))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  return (
    <>
      <header className="header">
        <div>
          <div className="eyebrow">{longDate(date)}</div>
          <h1 className="display">Reflect.</h1>
        </div>
        <div className="row">
          <button className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
            <Icon name="arrowLeft" size={19} />
          </button>
          <button className="icon-btn" aria-label="Next day" disabled={date >= today} style={date >= today ? { opacity: 0.35 } : undefined} onClick={() => setDate(addDays(date, 1))}>
            <Icon name="arrowRight" size={19} />
          </button>
        </div>
      </header>

      <p className="muted" style={{ margin: "-8px 2px 18px" }}>
        {completed.length} of {tasks.length} tasks completed {relativeDay(date) === "Today" ? "today" : "that day"}.
        <span className="small" style={{ float: "right" }}>
          {saved === "saving" ? "Saving…" : saved === "saved" ? "Saved" : ""}
        </span>
      </p>

      {unfinished.length > 0 && (
        <section className="card card-pad" style={{ marginBottom: 14 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            Unfinished — carry to {relativeDay(tomorrow).toLowerCase()}?
          </div>
          {unfinished.map((t) => (
            <label key={t.id} className="carry-item">
              <button
                className="check"
                role="checkbox"
                aria-checked={carry.includes(t.id)}
                onClick={() => setCarry((c) => (c.includes(t.id) ? c.filter((x) => x !== t.id) : [...c, t.id]))}
              >
                <Icon name="check" size={15} strokeWidth={2.2} />
              </button>
              <i className="dot" style={{ background: CATEGORIES[t.category].color }} />
              <span className="grow">{t.title}</span>
            </label>
          ))}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary btn-sm grow" disabled={!carry.length} onClick={carryForward}>
              <Icon name="forward" size={16} /> Move {carry.length || ""} to {relativeDay(tomorrow).toLowerCase()}
            </button>
          </div>
          <p className="hint">Moved tasks wait as “anytime” items. The AI planner will fit them into tomorrow's schedule.</p>
        </section>
      )}

      <div className="stack">
        {QUESTIONS.map((q) => (
          <section className="card q" key={q.key}>
            <label htmlFor={`r-${q.key}`}>{q.label}</label>
            {q.key === "accomplished" && completed.length > 0 && (
              <div className="chips wrap" style={{ marginBottom: 10, flexWrap: "wrap" }}>
                {completed.map((t) => (
                  <span key={t.id} className="chip">
                    <Icon name="check" size={13} /> {t.title}
                  </span>
                ))}
              </div>
            )}
            <textarea id={`r-${q.key}`} className="textarea" placeholder={q.placeholder} value={form[q.key]} onChange={(e) => update(q.key, e.target.value)} />
          </section>
        ))}
      </div>

      {date === today && (
        <button
          className="ask-ai"
          style={{ marginTop: 18 }}
          onClick={() => {
            openPlannerOn("tomorrow");
            ui.go("plan");
          }}
        >
          <span className="orb-sm">
            <Icon name="spark" size={20} />
          </span>
          <span className="grow">
            <b>Plan tomorrow</b>
            <span>Start tomorrow with a clear, realistic schedule.</span>
          </span>
          <Icon name="arrowRight" size={18} />
        </button>
      )}

      {past.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="section">Recent reflections</h2>
          </div>
          <section className="card card-pad">
            <ul className="list-plain">
              {past.map((r) => (
                <li key={r.date} style={{ cursor: "pointer", alignItems: "flex-start" }} onClick={() => setDate(r.date)}>
                  <div className="grow">
                    <div style={{ fontWeight: 560 }}>{relativeDay(r.date)}</div>
                    <div className="small muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {r.grateful || r.learned || r.accomplished}
                    </div>
                  </div>
                  <Icon name="arrowRight" size={16} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
