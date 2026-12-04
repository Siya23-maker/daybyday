import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Task } from "../../shared/types";
import { CATEGORIES, PRIORITY_LABEL } from "../lib/categories";
import { durationLabel, fmtTime, type TimeFormat } from "../lib/dates";
import { Icon } from "./Icon";

export type Tab = "today" | "week" | "plan" | "habits" | "reflect";

export interface UIApi {
  openTask: (opts: { task?: Task; date?: string }) => void;
  toast: (message: string, undo?: () => void) => void;
  go: (tab: Tab) => void;
  openSettings: () => void;
}

export const UIContext = createContext<UIApi | null>(null);
export function useUI(): UIApi {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error("UIContext missing");
  return ctx;
}

// ---------- Bottom sheet ----------
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn ghost" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

// ---------- Progress ring ----------
export function ProgressRing({ value, size = 92, label }: { value: number; size?: number; label?: string }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div className="ring-wrap" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(pct * 100)}% complete`}>
      <svg width={size} height={size}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle
          className="ring-bar"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
        />
      </svg>
      <div className="ring-label">
        <div>
          <b>{Math.round(pct * 100)}%</b>
          {label && <small>{label}</small>}
        </div>
      </div>
    </div>
  );
}

// ---------- Task row ----------
export function TaskRow({
  task,
  isNow,
  timeFormat,
  onToggle,
  onOpen,
}: {
  task: Task;
  isNow?: boolean;
  timeFormat: TimeFormat;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const cat = CATEGORIES[task.category];
  const cls = ["task", task.done && "is-done", isNow && !task.done && "is-now", task.kind === "break" && "is-break"].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      <div className="task-time">
        {task.start ? (
          <>
            <b>{fmtTime(task.start, timeFormat)}</b>
            <span>{fmtTime(task.end, timeFormat)}</span>
          </>
        ) : (
          <span>Anytime</span>
        )}
      </div>
      <button className="task-body" style={{ borderLeftColor: isNow && !task.done ? undefined : cat.color + "55" }} onClick={onOpen}>
        <div className="task-title">{task.title}</div>
        <div className="task-meta">
          <span className="row" style={{ gap: 6 }}>
            <i className="dot" style={{ background: cat.color }} />
            {cat.short}
          </span>
          {task.kind !== "break" && task.priority !== "medium" && (
            <span className={`prio prio-${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
          )}
          {task.kind === "appointment" && <span className="badge">Fixed</span>}
          {task.kind === "deadline" && <span className="badge badge-gold">Deadline</span>}
          {task.carriedFrom && <span className="badge">Carried over</span>}
          {task.start && task.end && <span>{durationLabel(task.start, task.end)}</span>}
        </div>
        {task.notes && <div className="task-notes">{task.notes}</div>}
      </button>
      <button
        className="check"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        onClick={onToggle}
      >
        <Icon name="check" size={16} strokeWidth={2.2} />
      </button>
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="glyph">
        <Icon name="sunrise" />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

/** A button that asks "tap again to confirm" instead of a browser pop-up. */
export function ConfirmButton({ className, label, confirmLabel, onConfirm }: { className: string; label: ReactNode; confirmLabel: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button className={className} onClick={() => (armed ? onConfirm() : setArmed(true))} aria-live="polite">
      {armed ? confirmLabel : label}
    </button>
  );
}
