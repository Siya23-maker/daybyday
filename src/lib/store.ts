// Local-first storage: everything is saved on this device (localStorage) and
// survives refreshes and reopening. Export/Import in Settings gives you backups.
import { useSyncExternalStore } from "react";
import type { CategoryId, ChatTurn, Habit, PlannedTask, Reflection, Settings, Task } from "../../shared/types";
import { toMin } from "../../shared/time";
import { addDays, toISO, todayISO, weekdayOf, type TimeFormat } from "./dates";

export interface ChatMessage extends ChatTurn {
  id: string;
  questions?: string[];
  proposal?: { tasks: PlannedTask[]; warnings: string[]; applied: boolean };
  isError?: boolean;
}

export interface AppSettings extends Settings {
  timeFormat: TimeFormat;
  onboarded: boolean;
}

export interface AppState {
  version: 1;
  tasks: Task[];
  habits: Habit[];
  /** date → ids of habits completed that day */
  habitLog: Record<string, string[]>;
  reflections: Record<string, Reflection>;
  /** date → planner conversation for that day */
  chats: Record<string, ChatMessage[]>;
  settings: AppSettings;
}

const KEY = "daybyday:v1";

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function seedHabits(): Habit[] {
  const now = new Date().toISOString();
  const all = [0, 1, 2, 3, 4, 5, 6];
  const mk = (name: string, category: CategoryId, days = all): Habit => ({ id: uid(), name, category, days, createdAt: now });
  return [
    mk("Morning prayer", "spiritual"),
    mk("Bible reading", "spiritual"),
    mk("Exercise", "health", [1, 2, 3, 4, 5]),
    mk("Read", "personal"),
    mk("Drink 2L of water", "health"),
    mk("Evening reflection", "personal"),
  ];
}

function initialState(): AppState {
  return {
    version: 1,
    tasks: [],
    habits: seedHabits(),
    habitLog: {},
    reflections: {},
    chats: {},
    settings: { name: "", dayStart: "06:00", dayEnd: "22:00", passcode: "", timeFormat: "24h", onboarded: false },
  };
}

function load(): { state: AppState; error: string | null } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: initialState(), error: null };
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const base = initialState();
    return {
      state: {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings ?? {}) },
        habits: parsed.habits ?? base.habits,
      } as AppState,
      error: null,
    };
  } catch {
    return { state: initialState(), error: "Your saved data could not be read. Starting fresh — import a backup in Settings if you have one." };
  }
}

let { state, error: storageError } = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    storageError = null;
  } catch {
    storageError = "Couldn't save on this device (storage full or private browsing). Changes may be lost when you close the app.";
  }
}

const changeHooks = new Set<() => void>();
/** Called after every change (used by cloud sync). */
export function onStateChange(fn: () => void) {
  changeHooks.add(fn);
}

function set(updater: (s: AppState) => AppState) {
  state = updater(state);
  persist();
  listeners.forEach((l) => l());
  changeHooks.forEach((h) => h());
}

/** Replace the synced parts of the state (tasks, habits, …) with data from the cloud. */
export function replaceSynced(partial: Partial<AppState>) {
  set((s) => ({ ...s, ...partial, settings: { ...s.settings, ...(partial.settings ?? {}) } }));
}

// Keep several open tabs in sync.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      ({ state, error: storageError } = load());
      listeners.forEach((l) => l());
    }
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Returns the whole state; it only changes identity when something changes. */
export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state);
}
export const useStorageError = () => useSyncExternalStore(subscribe, () => storageError);
export const getState = () => state;

// ---------- Helpers ----------

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.start && b.start) return toMin(a.start) - toMin(b.start);
    if (a.start) return -1;
    if (b.start) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function tasksFor(s: AppState, date: string): Task[] {
  return sortTasks(s.tasks.filter((t) => t.date === date));
}

/** Unfinished tasks from days before `date` (last 7 days), excluding breaks. */
export function overdueBefore(s: AppState, date: string): Task[] {
  const from = addDays(date, -7);
  return sortTasks(s.tasks.filter((t) => t.date < date && t.date >= from && !t.done && t.kind !== "break"));
}

export function habitsForDay(s: AppState, date: string): Habit[] {
  const wd = weekdayOf(date);
  return s.habits.filter((h) => !h.archived && h.days.includes(wd) && toISO(new Date(h.createdAt)) <= date);
}

// ---------- Actions ----------

export type TaskInput = Omit<Task, "id" | "createdAt" | "done" | "source"> & Partial<Pick<Task, "source" | "done">>;

export const actions = {
  addTask(input: TaskInput): Task {
    const task: Task = { done: false, source: "manual", ...input, id: uid(), createdAt: new Date().toISOString() };
    set((s) => ({ ...s, tasks: [...s.tasks, task] }));
    return task;
  },
  updateTask(id: string, patch: Partial<Task>) {
    set((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  },
  toggleTask(id: string) {
    set((s) => ({
      ...s,
      tasks: s.tasks.map((t) =>
        t.id === id ? { ...t, done: !t.done, completedAt: !t.done ? new Date().toISOString() : undefined } : t,
      ),
    }));
  },
  deleteTask(id: string) {
    set((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));
  },
  restoreTask(task: Task) {
    set((s) => ({ ...s, tasks: [...s.tasks.filter((t) => t.id !== task.id), task] }));
  },
  /** Move tasks to another day. keepTime=false makes them "anytime" so they can be re-planned. */
  moveTasks(ids: string[], date: string, keepTime = false) {
    set((s) => ({
      ...s,
      tasks: s.tasks.map((t) =>
        ids.includes(t.id)
          ? {
              ...t,
              date,
              carriedFrom: t.carriedFrom ?? t.date,
              source: t.source === "ai" ? "carryover" : t.source,
              start: keepTime ? t.start : undefined,
              end: keepTime ? t.end : undefined,
            }
          : t,
      ),
    }));
  },
  /** Apply an AI proposal to a day: replaces earlier unfinished AI tasks, keeps your own tasks. */
  applyPlan(date: string, planned: PlannedTask[], messageId: string) {
    set((s) => {
      const now = new Date().toISOString();
      const retime = new Map(planned.filter((p) => p.existingId).map((p) => [p.existingId!, p]));
      let tasks = s.tasks
        .filter((t) => !(t.date === date && t.source === "ai" && !t.done))
        .map((t) => {
          const p = retime.get(t.id);
          return p ? { ...t, start: p.start, end: p.end, priority: p.priority } : t;
        });
      const fresh: Task[] = planned
        .filter((p) => !p.existingId || !tasks.some((t) => t.id === p.existingId))
        .map((p) => ({
          id: uid(),
          title: p.title,
          date,
          start: p.start,
          end: p.end,
          category: p.category,
          priority: p.priority,
          kind: p.kind,
          notes: p.notes,
          done: false,
          source: "ai",
          createdAt: now,
        }));
      tasks = [...tasks, ...fresh];
      const chat = (s.chats[date] ?? []).map((m) =>
        m.id === messageId && m.proposal ? { ...m, proposal: { ...m.proposal, applied: true } } : m,
      );
      return { ...s, tasks, chats: { ...s.chats, [date]: chat } };
    });
  },

  // Habits
  addHabit(name: string, category: CategoryId, days: number[]) {
    const habit: Habit = { id: uid(), name, category, days, createdAt: new Date().toISOString() };
    set((s) => ({ ...s, habits: [...s.habits, habit] }));
  },
  updateHabit(id: string, patch: Partial<Habit>) {
    set((s) => ({ ...s, habits: s.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) }));
  },
  deleteHabit(id: string) {
    set((s) => ({
      ...s,
      habits: s.habits.filter((h) => h.id !== id),
      habitLog: Object.fromEntries(Object.entries(s.habitLog).map(([d, ids]) => [d, ids.filter((x) => x !== id)])),
    }));
  },
  toggleHabit(id: string, date: string) {
    set((s) => {
      const day = s.habitLog[date] ?? [];
      const next = day.includes(id) ? day.filter((x) => x !== id) : [...day, id];
      return { ...s, habitLog: { ...s.habitLog, [date]: next } };
    });
  },

  // Reflection
  saveReflection(r: Reflection) {
    set((s) => ({ ...s, reflections: { ...s.reflections, [r.date]: r } }));
  },

  // Planner chat
  pushChat(date: string, msg: ChatMessage) {
    set((s) => ({ ...s, chats: { ...s.chats, [date]: [...(s.chats[date] ?? []), msg] } }));
  },
  clearChat(date: string) {
    set((s) => {
      const chats = { ...s.chats };
      delete chats[date];
      return { ...s, chats };
    });
  },

  // Settings & data
  updateSettings(patch: Partial<AppSettings>) {
    set((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  },
  exportData(): string {
    return JSON.stringify(state, null, 2);
  },
  importData(json: string) {
    const parsed = JSON.parse(json) as AppState;
    if (parsed?.version !== 1 || !Array.isArray(parsed.tasks)) throw new Error("This doesn't look like a DAY BY DAY backup.");
    set(() => ({ ...initialState(), ...parsed, settings: { ...initialState().settings, ...parsed.settings } }));
  },
  resetAll() {
    set(() => initialState());
  },
  /** Drop chats older than 14 days so storage stays small. */
  tidy() {
    const cutoff = addDays(todayISO(), -14);
    set((s) => ({ ...s, chats: Object.fromEntries(Object.entries(s.chats).filter(([d]) => d >= cutoff)) }));
  },
};
