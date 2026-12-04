import { useMemo, useState } from "react";
import { CATEGORY_IDS, PRIORITIES, TASK_KINDS, type CategoryId, type Priority, type Task, type TaskKind } from "../../shared/types";
import { isHHMM, toMin } from "../../shared/time";
import { CATEGORIES, KIND_LABEL, PRIORITY_LABEL } from "../lib/categories";
import { addDays, fmtTime, relativeDay } from "../lib/dates";
import { parseQuickTask } from "../lib/parse";
import { actions, getState, tasksFor } from "../lib/store";
import { Icon } from "./Icon";
import { Sheet, useUI } from "./ui";

interface Draft {
  title: string;
  date: string;
  start: string;
  end: string;
  category: CategoryId;
  priority: Priority;
  kind: TaskKind;
  notes: string;
}

export function TaskSheet({ task, date, onClose }: { task?: Task; date: string; onClose: () => void }) {
  const ui = useUI();
  const editing = Boolean(task);
  const [mode, setMode] = useState<"quick" | "form">(editing ? "form" : "quick");
  const [quick, setQuick] = useState("");
  const [draft, setDraft] = useState<Draft>(() => ({
    title: task?.title ?? "",
    date: task?.date ?? date,
    start: task?.start ?? "",
    end: task?.end ?? "",
    category: task?.category ?? "personal",
    priority: task?.priority ?? "medium",
    kind: task?.kind ?? "task",
    notes: task?.notes ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const tf = getState().settings.timeFormat;

  const parsed = useMemo(() => (quick.trim() ? parseQuickTask(quick) : null), [quick]);
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(null);
  };

  const overlap = useMemo(() => {
    if (!isHHMM(draft.start) || !isHHMM(draft.end)) return null;
    const s = toMin(draft.start);
    const e = toMin(draft.end);
    const hit = tasksFor(getState(), draft.date).find(
      (t) => t.id !== task?.id && !t.done && t.start && t.end && toMin(t.start) < e && s < toMin(t.end),
    );
    return hit ? `${hit.title} (${fmtTime(hit.start, tf)}–${fmtTime(hit.end, tf)})` : null;
  }, [draft.start, draft.end, draft.date, task?.id, tf]);

  function saveQuick() {
    if (!parsed) return;
    const day = addDays(date, parsed.dayOffset);
    actions.addTask({ title: parsed.title, date: day, start: parsed.start, end: parsed.end, category: parsed.category, priority: parsed.priority, kind: parsed.kind });
    ui.toast(day === date ? "Task added" : `Added to ${relativeDay(day).toLowerCase()}`);
    onClose();
  }

  function toForm() {
    if (parsed) {
      setDraft((d) => ({
        ...d,
        title: parsed.title,
        date: addDays(date, parsed.dayOffset),
        start: parsed.start ?? "",
        end: parsed.end ?? "",
        category: parsed.category,
        priority: parsed.priority,
        kind: parsed.kind,
      }));
    }
    setMode("form");
  }

  function saveForm() {
    const title = draft.title.trim();
    if (!title) return setError("Give the task a name.");
    if (Boolean(draft.start) !== Boolean(draft.end)) return setError("Add both a start and an end time, or leave both empty.");
    if (draft.start && toMin(draft.end) <= toMin(draft.start)) return setError("The end time must be after the start time.");
    const data = {
      title,
      date: draft.date,
      start: draft.start || undefined,
      end: draft.end || undefined,
      category: draft.category,
      priority: draft.priority,
      kind: draft.kind,
      notes: draft.notes.trim() || undefined,
    };
    if (task) {
      // Once you edit an AI-made task it becomes yours, so re-planning won't replace it.
      actions.updateTask(task.id, { ...data, source: task.source === "ai" ? "manual" : task.source });
      ui.toast("Saved");
    } else {
      actions.addTask(data);
      ui.toast("Task added");
    }
    onClose();
  }

  function remove() {
    if (!task) return;
    actions.deleteTask(task.id);
    ui.toast("Task deleted", () => actions.restoreTask(task));
    onClose();
  }

  function moveTomorrow() {
    if (!task) return;
    const next = addDays(task.date, 1);
    actions.moveTasks([task.id], next, true);
    ui.toast("Moved to the next day", () => actions.updateTask(task.id, { date: task.date, carriedFrom: task.carriedFrom }));
    onClose();
  }

  return (
    <Sheet title={editing ? "Edit task" : "New task"} onClose={onClose}>
      {mode === "quick" ? (
        <div className="stack">
          <label className="field">
            <span>Type it the way you'd say it</span>
            <input
              className="input input-lg"
              autoFocus
              placeholder="Gym at 6pm for 1h !high"
              value={quick}
              onChange={(e) => setQuick(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && saveQuick()}
              enterKeyHint="done"
            />
          </label>
          <p className="hint">
            Times like <b>9-11</b>, <b>at 18:30</b>, <b>for 45 min</b>. Add <b>#health</b>, <b>#faith</b>, <b>#study</b>… and <b>!high</b> or <b>!low</b>. Say <b>tomorrow</b> to plan ahead.
          </p>
          {parsed && (
            <div className="preview">
              <div className="row between">
                <b>{parsed.title}</b>
                <span className="muted small">
                  {parsed.start ? `${fmtTime(parsed.start, tf)} – ${fmtTime(parsed.end, tf)}` : "Anytime"}
                </span>
              </div>
              <div className="task-meta">
                <span className="row" style={{ gap: 6 }}>
                  <i className="dot" style={{ background: CATEGORIES[parsed.category].color }} />
                  {CATEGORIES[parsed.category].short}
                </span>
                <span>{PRIORITY_LABEL[parsed.priority]} priority</span>
                {parsed.kind !== "task" && <span>{KIND_LABEL[parsed.kind]}</span>}
                {parsed.dayOffset > 0 && <span className="badge badge-gold">Tomorrow</span>}
              </div>
            </div>
          )}
          <div className="row">
            <button className="btn btn-soft grow" onClick={toForm}>
              More options
            </button>
            <button className="btn btn-primary grow" disabled={!parsed} onClick={saveQuick}>
              Add task
            </button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <label className="field">
            <span>Task</span>
            <input className="input input-lg" value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="What needs doing?" autoFocus={!editing} />
          </label>
          <label className="field">
            <span>Day</span>
            <input className="input" type="date" value={draft.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span>Start</span>
              <input className="input" type="time" value={draft.start} onChange={(e) => set({ start: e.target.value })} />
            </label>
            <label className="field">
              <span>End</span>
              <input className="input" type="time" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
            </label>
          </div>
          {(draft.start || draft.end) && (
            <button className="btn btn-ghost btn-sm" onClick={() => set({ start: "", end: "" })}>
              Clear times (make it “anytime”)
            </button>
          )}
          {overlap && <div className="notice notice-gold small">Heads up: this overlaps with {overlap}. You can still save it.</div>}
          <div className="field">
            <span>Category</span>
            <div className="cat-grid">
              {CATEGORY_IDS.map((id) => (
                <button key={id} className="cat-opt" aria-pressed={draft.category === id} onClick={() => set({ category: id })}>
                  <i className="dot" style={{ background: CATEGORIES[id].color }} />
                  {CATEGORIES[id].short}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Priority</span>
            <div className="seg">
              {PRIORITIES.map((p) => (
                <button key={p} aria-pressed={draft.priority === p} onClick={() => set({ priority: p })}>
                  {PRIORITY_LABEL[p]}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>Type</span>
            <select className="select" value={draft.kind} onChange={(e) => set({ kind: e.target.value as TaskKind })}>
              {TASK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Notes (optional)</span>
            <textarea className="textarea" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Details, links, a verse, a reminder…" />
          </label>
          {error && <div className="notice notice-warn small">{error}</div>}
          <button className="btn btn-primary btn-block" onClick={saveForm}>
            {editing ? "Save changes" : "Add task"}
          </button>
          {editing && (
            <div className="row">
              <button className="btn btn-soft grow" onClick={moveTomorrow}>
                <Icon name="forward" size={18} /> Next day
              </button>
              <button className="btn btn-danger grow" onClick={remove}>
                <Icon name="trash" size={18} /> Delete
              </button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
