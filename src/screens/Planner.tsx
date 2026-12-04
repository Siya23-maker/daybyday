import { useEffect, useMemo, useRef, useState } from "react";
import type { ChatTurn, ExistingTaskInput, PlanRequest } from "../../shared/types";
import { Icon } from "../components/Icon";
import { useUI } from "../components/ui";
import { PlanError, getHealth, requestPlan, type Health } from "../lib/api";
import { CATEGORIES } from "../lib/categories";
import { WEEKDAYS, addDays, fmtTime, relativeDay, weekdayOf } from "../lib/dates";
import { useClock } from "../lib/hooks";
import { actions, getState, tasksFor, uid, useAppState, type ChatMessage } from "../lib/store";

const EXAMPLES = [
  "Today I need to pray for an hour, attend lectures 9–12, work on my business for two hours, exercise at 6 PM, read 20 pages and buy groceries.",
  "Church at 9, family lunch at 1, then prep for Monday: finish my assignment and update my CV.",
  "I'm tired today. Keep it light: Bible reading, a walk, call mom, and budget for the month.",
];

/** Turn the stored chat into plain turns for the API (errors left out). */
function toTurns(chat: ChatMessage[]): ChatTurn[] {
  return chat
    .filter((m) => !m.isError)
    .map((m) => {
      if (m.role === "user") return { role: "user", content: m.content };
      let content = m.content;
      if (m.questions?.length) content += "\n" + m.questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
      if (m.proposal) {
        content +=
          "\n[Schedule I proposed]\n" +
          m.proposal.tasks.map((t) => `${t.start}-${t.end} ${t.title} [${t.category}, ${t.priority}, ${t.kind}]`).join("\n") +
          (m.proposal.applied ? "\n[The user applied this schedule]" : "");
      }
      return { role: "assistant", content };
    });
}

let nextDay: "today" | "tomorrow" | null = null;
/** Ask the planner to open on a specific day the next time it is shown. */
export function openPlannerOn(day: "today" | "tomorrow") {
  nextDay = day;
}

export function Planner() {
  const state = useAppState();
  const ui = useUI();
  const { today, now } = useClock();
  const [day, setDay] = useState<"today" | "tomorrow">(() => {
    const d = nextDay ?? (new Date().getHours() >= 20 ? "tomorrow" : "today");
    nextDay = null;
    return d;
  });
  const date = day === "today" ? today : addDays(today, 1);
  const chat = state.chats[date] ?? [];
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tf = state.settings.timeFormat;

  useEffect(() => {
    getHealth().then(setHealth);
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, loading]);
  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    }
  }, [text]);

  const dayTasks = useMemo(() => tasksFor(state, date), [state, date]);
  const kept = dayTasks.filter((t) => !(t.source === "ai" && !t.done));
  const unscheduled = kept.filter((t) => !t.done && !t.start);

  async function send(content: string) {
    const msg = content.trim();
    if (!msg || loading) return;
    setText("");
    const userMsg: ChatMessage = { id: uid(), role: "user", content: msg };
    actions.pushChat(date, userMsg);

    const s = getState();
    const fresh = tasksFor(s, date).filter((t) => !(t.source === "ai" && !t.done));
    const existing: ExistingTaskInput[] = fresh.map((t) => ({
      id: t.id,
      title: t.title,
      start: t.start,
      end: t.end,
      category: t.category,
      priority: t.priority,
      kind: t.kind,
      done: t.done,
      carriedOver: Boolean(t.carriedFrom),
    }));
    const body: PlanRequest = {
      messages: toTurns(s.chats[date] ?? []).slice(-24),
      date,
      weekday: WEEKDAYS[weekdayOf(date)],
      now: date === today ? now : undefined,
      dayStart: s.settings.dayStart,
      dayEnd: s.settings.dayEnd,
      existing,
    };

    setLoading(true);
    try {
      const res = await requestPlan(body, s.settings.passcode);
      if (res.type === "questions") {
        actions.pushChat(date, { id: uid(), role: "assistant", content: res.message, questions: res.questions });
      } else {
        actions.pushChat(date, {
          id: uid(),
          role: "assistant",
          content: res.message || "Here's a realistic plan for your day.",
          proposal: { tasks: res.tasks, warnings: res.warnings, applied: false },
        });
      }
    } catch (e) {
      const message = e instanceof PlanError ? e.message : "Something went wrong. Please try again.";
      actions.pushChat(date, { id: uid(), role: "assistant", content: message, isError: true });
    } finally {
      setLoading(false);
    }
  }

  function retry() {
    const lastUser = [...chat].reverse().find((m) => m.role === "user");
    if (lastUser) {
      // Remove the failed attempt and resend.
      const cleaned = chat.filter((m) => !m.isError && m.id !== lastUser.id);
      actions.clearChat(date);
      cleaned.forEach((m) => actions.pushChat(date, m));
      void send(lastUser.content);
    }
  }

  function apply(m: ChatMessage) {
    if (!m.proposal) return;
    actions.applyPlan(date, m.proposal.tasks, m.id);
    ui.toast(`Schedule saved to ${relativeDay(date).toLowerCase()}`);
    if (date === today) ui.go("today");
    else ui.go("week");
  }

  const lastProposalId = [...chat].reverse().find((m) => m.proposal)?.id;
  const aiOff = health && !health.aiConfigured;
  const needsPass = health?.passcodeRequired && !state.settings.passcode;

  return (
    <>
      <header className="header">
        <div>
          <div className="eyebrow">AI planner</div>
          <h1 className="display">Plan {day === "today" ? "today" : "tomorrow"}.</h1>
        </div>
        {chat.length > 0 && (
          <button
            className="icon-btn"
            aria-label="Start over"
            title="Start a new conversation"
            onClick={() => {
              actions.clearChat(date);
              ui.toast("Conversation cleared");
            }}
          >
            <Icon name="refresh" size={19} />
          </button>
        )}
      </header>

      <div className="seg" style={{ marginBottom: 16 }}>
        <button aria-pressed={day === "today"} onClick={() => setDay("today")}>
          Today
        </button>
        <button aria-pressed={day === "tomorrow"} onClick={() => setDay("tomorrow")}>
          Tomorrow
        </button>
      </div>

      {aiOff && (
        <div className="notice notice-plain" style={{ marginBottom: 14 }}>
          <Icon name="spark" size={20} />
          <div>
            <b>The AI planner isn't available here yet.</b>
            <div className="small" style={{ marginTop: 3 }}>
              {health?.hosted ? (
                "Sign in, then open this page again to use the planner."
              ) : health?.staticSite ? (
                "This version runs without the AI server."
              ) : (
                <>
                  Add <code>ANTHROPIC_API_KEY</code> to the server's <code>.env</code> file and restart it (see README).
                </>
              )}{" "}
              Until then you can add tasks manually — they work exactly the same.
            </div>
            <button className="btn btn-soft btn-sm" style={{ marginTop: 10 }} onClick={() => ui.openTask({ date })}>
              Add a task manually
            </button>
          </div>
        </div>
      )}
      {health === null && (
        <div className="notice notice-plain small" style={{ marginBottom: 14 }}>
          <Icon name="wifiOff" size={18} /> Can't reach the server right now. Manual tasks still work offline.
        </div>
      )}
      {needsPass && (
        <div className="notice notice-gold small" style={{ marginBottom: 14 }}>
          <div className="grow">This app is protected by a passcode. Enter it in Settings to use the planner.</div>
          <button className="btn btn-primary btn-sm" onClick={ui.openSettings}>
            Settings
          </button>
        </div>
      )}

      {(kept.length > 0 || unscheduled.length > 0) && (
        <div className="notice notice-plain small" style={{ marginBottom: 14 }}>
          <Icon name="calendarPlus" size={18} />
          <div>
            Planning around {kept.filter((t) => t.start && !t.done).length} fixed {kept.filter((t) => t.start && !t.done).length === 1 ? "item" : "items"}
            {unscheduled.length > 0 && (
              <>
                {" "}
                and fitting in {unscheduled.length} unscheduled: <b>{unscheduled.map((t) => t.title).join(", ")}</b>
              </>
            )}
            .
          </div>
        </div>
      )}

      <div className="chat">
        {chat.length === 0 && (
          <>
            <div className="bubble ai">
              Tell me everything you need to do {day === "today" ? "today" : "tomorrow"} — appointments, goals, errands, how you're feeling. I'll build a realistic timetable with breaks and meals, and ask if something important is missing.
            </div>
            <div className="suggest">
              <div className="eyebrow" style={{ margin: "6px 4px 0" }}>
                Try something like
              </div>
              {EXAMPLES.map((ex) => (
                <button key={ex} onClick={() => setText(ex)}>
                  “{ex}”
                </button>
              ))}
            </div>
          </>
        )}

        {chat.map((m) =>
          m.proposal ? (
            <div key={m.id} className="stack" style={{ alignSelf: "stretch" }}>
              <div className="bubble ai">{m.content}</div>
              <section className="card proposal">
                <div className="p-head">
                  <span className="eyebrow">Proposed schedule · {m.proposal.tasks.length} items</span>
                  {m.proposal.applied && <span className="badge badge-gold">Applied</span>}
                </div>
                {m.proposal.tasks.map((t, i) => (
                  <div key={i} className={`p-item ${t.kind === "break" ? "break" : ""}`}>
                    <span className="t">
                      {fmtTime(t.start, tf)}–{fmtTime(t.end, tf)}
                    </span>
                    <span className="row" style={{ gap: 8, alignItems: "baseline" }}>
                      <i className="dot" style={{ background: CATEGORIES[t.category].color, transform: "translateY(-1px)" }} />
                      <span>
                        {t.title}
                        {t.priority === "high" && t.kind !== "break" && <span className="prio prio-high"> · High</span>}
                        {t.kind === "appointment" && <span className="muted small"> · fixed</span>}
                      </span>
                    </span>
                  </div>
                ))}
                {m.proposal.warnings.length > 0 && (
                  <div className="notice notice-warn small" style={{ margin: "0 16px 12px" }}>
                    Some items still clash — check them after applying: {m.proposal.warnings.join("; ")}
                  </div>
                )}
                {m.id === lastProposalId && (
                  <div className="p-actions">
                    <button className="btn btn-soft grow" onClick={() => inputRef.current?.focus()}>
                      <Icon name="edit" size={17} /> Adjust
                    </button>
                    <button className="btn btn-primary grow" onClick={() => apply(m)}>
                      <Icon name="check" size={17} /> {m.proposal.applied ? "Apply again" : "Apply plan"}
                    </button>
                  </div>
                )}
              </section>
            </div>
          ) : (
            <div key={m.id} className={`bubble ${m.role === "user" ? "user" : "ai"} ${m.isError ? "err" : ""}`}>
              {m.content}
              {m.questions && m.questions.length > 0 && (
                <ol>
                  {m.questions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ol>
              )}
              {m.isError && m === chat[chat.length - 1] && (
                <div style={{ marginTop: 10 }}>
                  <button className="btn btn-soft btn-sm" onClick={retry}>
                    <Icon name="refresh" size={15} /> Try again
                  </button>
                </div>
              )}
            </div>
          ),
        )}

        {loading && (
          <div className="bubble ai" aria-live="polite">
            <span className="sr-only">Planning your day…</span>
            <span className="typing">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
        <div ref={endRef} style={{ height: 70 }} />
      </div>

      <div className="composer">
        <form
          className="composer-inner"
          onSubmit={(e) => {
            e.preventDefault();
            void send(text);
          }}
        >
          <label htmlFor="planner-input" className="sr-only">
            Describe your day
          </label>
          <textarea
            id="planner-input"
            ref={inputRef}
            rows={1}
            value={text}
            placeholder={lastProposalId ? "Ask for changes…" : "Describe your day…"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 700px)").matches) {
                e.preventDefault();
                void send(text);
              }
            }}
          />
          <button className="send" type="submit" disabled={!text.trim() || loading} aria-label="Send">
            <Icon name="send" size={19} strokeWidth={2} />
          </button>
        </form>
      </div>
    </>
  );
}
