// Types shared by the app (src/) and the server (server/).

export type CategoryId =
  | "spiritual"
  | "education"
  | "business"
  | "career"
  | "health"
  | "personal"
  | "relationships"
  | "finances";

export const CATEGORY_IDS: CategoryId[] = [
  "spiritual",
  "education",
  "business",
  "career",
  "health",
  "personal",
  "relationships",
  "finances",
];

export type Priority = "high" | "medium" | "low";
export const PRIORITIES: Priority[] = ["high", "medium", "low"];

/** task = normal work, appointment = fixed commitment, deadline = due at a time, break = meals/rest */
export type TaskKind = "task" | "appointment" | "deadline" | "break";
export const TASK_KINDS: TaskKind[] = ["task", "appointment", "deadline", "break"];

export interface Task {
  id: string;
  title: string;
  /** Local date, YYYY-MM-DD */
  date: string;
  /** HH:MM (24h). Optional: a task can be "anytime" until it is scheduled. */
  start?: string;
  end?: string;
  category: CategoryId;
  priority: Priority;
  kind: TaskKind;
  notes?: string;
  done: boolean;
  completedAt?: string;
  source: "manual" | "ai" | "carryover";
  /** If this task was moved from an earlier day, the original date. */
  carriedFrom?: string;
  createdAt: string;
}

export interface Habit {
  id: string;
  name: string;
  category: CategoryId;
  /** Days of the week the habit is planned: 0 = Sunday … 6 = Saturday */
  days: number[];
  createdAt: string;
  archived?: boolean;
}

export interface Reflection {
  date: string;
  accomplished: string;
  failed: string;
  learned: string;
  grateful: string;
  moveToTomorrow: string;
  updatedAt: string;
}

export interface Settings {
  name: string;
  dayStart: string; // HH:MM
  dayEnd: string; // HH:MM
  /** Optional passcode that matches APP_PASSCODE on the server */
  passcode: string;
}

// ---------- AI planner API ----------

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** A task already on the day, sent to the planner as context. */
export interface ExistingTaskInput {
  id: string;
  title: string;
  start?: string;
  end?: string;
  category: CategoryId;
  priority: Priority;
  kind: TaskKind;
  done: boolean;
  carriedOver?: boolean;
}

export interface PlanRequest {
  messages: ChatTurn[];
  date: string; // YYYY-MM-DD
  weekday: string; // e.g. "Friday"
  now?: string; // HH:MM — only when planning today
  dayStart: string;
  dayEnd: string;
  existing: ExistingTaskInput[];
}

export interface PlannedTask {
  title: string;
  start: string;
  end: string;
  category: CategoryId;
  priority: Priority;
  kind: TaskKind;
  notes?: string;
  /** Set when this item gives a time to a task that already exists. */
  existingId?: string;
}

export type PlanResponse =
  | { type: "questions"; message: string; questions: string[] }
  | { type: "schedule"; message: string; tasks: PlannedTask[]; warnings: string[] };

export interface ApiError {
  error: string;
  code: "NO_API_KEY" | "BAD_PASSCODE" | "BAD_REQUEST" | "AI_ERROR" | "RATE_LIMITED";
}
