// Planner logic shared by the server (API key) and the Claude-hosted page.
import {
  CATEGORY_IDS,
  PRIORITIES,
  TASK_KINDS,
  type CategoryId,
  type PlanRequest,
  type PlannedTask,
  type Priority,
  type TaskKind,
} from "./types";
import { findOverlaps, isHHMM, toMin } from "./time";

export const SYSTEM_PROMPT = `You are the planner inside DAY BY DAY, a personal life-management app. The user describes their day in plain language and you turn it into a realistic, calm, achievable timetable.

Life categories (use exactly these ids):
- spiritual: prayer, Bible study, worship, church, evangelism
- education: lectures, assignments, studying, research
- business: entrepreneurship, projects, clients, business development
- career: job applications, professional development, networking
- health: gym, exercise, nutrition, rest, meals, breaks
- personal: reading, learning, reflection, skills
- relationships: family, friends, important commitments
- finances: budgeting, saving, financial responsibilities, errands that are about money

Rules — follow all of them:
1. NEVER invent commitments. Schedule only what the user mentioned (now or earlier in this chat) plus the existing tasks you are given. The only things you may add yourself are meals and short breaks, with kind "break".
2. Respect fixed times exactly. Anything the user gave a time for ("exercise at 6 PM", "lecture 9–11") is kind "appointment" (or "deadline" if it is due by a time) and must keep that time.
3. No overlaps. Items must not overlap each other or the existing timed tasks. Back-to-back is fine.
4. Stay inside the user's day window (dayStart–dayEnd). If planning today, nothing may start before "now"; round the first start up to the next 5 or 15 minutes.
5. Durations: use what the user said. Otherwise choose realistic defaults (e.g. reading 20 pages ≈ 30–40 min, groceries ≈ 45–60 min including travel, a lecture ≈ 1–2 h). Leave 5–15 min buffers between demanding blocks. Include meals at sensible times and a short break after roughly every 90–120 minutes of focused work.
6. Time is limited. If everything does not fit, do NOT cram or shorten things unrealistically. Schedule the highest-priority items, and in "message" say plainly what did not fit and suggest moving it to another day.
7. Priorities: high = time-critical, deadlines, commitments to others, or things the user stresses; low = nice-to-have. Breaks are low.
8. Existing tasks with no time ("unscheduled") need a slot: include them in your schedule with "existingId" set to their id. Do not re-output existing tasks that already have times — just plan around them. Ignore existing tasks marked done.
9. Ask first when something important is missing and would change the plan a lot — e.g. lectures mentioned with no time, an appointment with no time, or a vague "work on my project" with no sense of how long. Use ask_clarifying_questions with at most 3 short, specific questions. Do not ask about trivia you can sensibly default (like how long a break is). If the user already answered or says "you decide", decide.
10. When the user asks for changes to a plan you already proposed, output the full revised schedule (not just the changed items).
11. Keep "message" short, warm and practical (1–3 sentences). No lectures. Use 24-hour HH:MM for every time.`;

export function contextBlock(req: PlanRequest): string {
  const lines = [
    `Planning for: ${req.weekday} ${req.date}`,
    `User's day window: ${req.dayStart}–${req.dayEnd}`,
    req.now ? `Current time: ${req.now} (this is today — schedule only from now on)` : `This is a future day — use the whole window.`,
  ];
  const open = req.existing.filter((t) => !t.done);
  const timed = open.filter((t) => t.start && t.end);
  const untimed = open.filter((t) => !(t.start && t.end));
  if (timed.length) {
    lines.push("Existing tasks with fixed times (plan around these, do not re-output them):");
    for (const t of timed) lines.push(`- ${t.start}–${t.end} ${t.title} [${t.category}, ${t.priority}]`);
  }
  if (untimed.length) {
    lines.push("Existing unscheduled tasks (give each a slot, set existingId):");
    for (const t of untimed)
      lines.push(`- id=${t.id} "${t.title}" [${t.category}, ${t.priority}]${t.carriedOver ? " (carried over from an earlier day)" : ""}`);
  }
  if (!timed.length && !untimed.length) lines.push("No existing tasks yet.");
  return lines.join("\n");
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Cleans the model's output and returns problems that the model should fix. */
export function normaliseSchedule(
  raw: unknown,
  req: PlanRequest,
): { tasks: PlannedTask[]; problems: string[] } {
  const problems: string[] = [];
  const list = Array.isArray(raw) ? raw : [];
  const existingIds = new Set(req.existing.map((t) => t.id));
  const tasks: PlannedTask[] = [];
  for (const item of list as Record<string, unknown>[]) {
    const title = typeof item?.title === "string" ? item.title.trim().slice(0, 120) : "";
    if (!title) continue;
    if (!isHHMM(item.start) || !isHHMM(item.end)) {
      problems.push(`"${title}" has an invalid time (use HH:MM).`);
      continue;
    }
    if (toMin(item.end as string) <= toMin(item.start as string)) {
      problems.push(`"${title}" ends before it starts.`);
      continue;
    }
    const t: PlannedTask = {
      title,
      start: item.start as string,
      end: item.end as string,
      category: pick<CategoryId>(item.category, CATEGORY_IDS, "personal"),
      priority: pick<Priority>(item.priority, PRIORITIES, "medium"),
      kind: pick<TaskKind>(item.kind, TASK_KINDS, "task"),
    };
    if (typeof item.notes === "string" && item.notes.trim()) t.notes = item.notes.trim().slice(0, 300);
    if (typeof item.existingId === "string" && existingIds.has(item.existingId)) t.existingId = item.existingId;
    tasks.push(t);
  }
  tasks.sort((a, b) => toMin(a.start) - toMin(b.start));

  // Existing timed tasks that the plan does not re-time still occupy their slots.
  const retimed = new Set(tasks.map((t) => t.existingId).filter(Boolean));
  const fixed = req.existing.filter((t) => !t.done && t.start && t.end && !retimed.has(t.id));
  problems.push(...findOverlaps([...tasks, ...fixed]));

  if (req.now) {
    const early = tasks.find((t) => toMin(t.start) < toMin(req.now!) - 5 && !t.existingId);
    if (early) problems.push(`"${early.title}" starts at ${early.start}, before the current time ${req.now}.`);
  }
  return { tasks, problems };
}

