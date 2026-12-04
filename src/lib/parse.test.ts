import { describe, expect, it } from "vitest";
import { parseQuickTask } from "./parse";
import { normaliseSchedule } from "../../server/planner";
import type { PlanRequest } from "../../shared/types";

describe("parseQuickTask", () => {
  it("parses time, duration, tag and priority", () => {
    const t = parseQuickTask("Gym at 6pm for 1h #health !high");
    expect(t).toMatchObject({ title: "Gym", start: "18:00", end: "19:00", category: "health", priority: "high" });
  });
  it("parses ranges and guesses afternoon for small hours", () => {
    expect(parseQuickTask("Lecture 9-11")).toMatchObject({ start: "09:00", end: "11:00", category: "education", kind: "appointment" });
    expect(parseQuickTask("Work on business 2-4")).toMatchObject({ start: "14:00", end: "16:00", category: "business" });
    expect(parseQuickTask("Team call 11-1")).toMatchObject({ start: "11:00", end: "13:00" });
  });
  it("parses 24h times and minutes", () => {
    expect(parseQuickTask("Call mom 19:30 for 20 min")).toMatchObject({ title: "Call mom", start: "19:30", end: "19:50", category: "relationships" });
  });
  it("does not treat counts as times", () => {
    const t = parseQuickTask("Read 20 pages");
    expect(t.start).toBeUndefined();
    expect(t.title).toBe("Read 20 pages");
    expect(t.category).toBe("personal");
  });
  it("handles tomorrow and low priority", () => {
    expect(parseQuickTask("buy groceries tomorrow !low")).toMatchObject({ title: "Buy groceries", dayOffset: 1, priority: "low", category: "finances" });
  });
  it("detects deadlines", () => {
    expect(parseQuickTask("Assignment due at 23:59")).toMatchObject({ kind: "deadline", title: "Assignment", start: "23:59" });
  });
});

describe("normaliseSchedule", () => {
  const req: PlanRequest = {
    messages: [{ role: "user", content: "x" }],
    date: "2026-12-04",
    weekday: "Friday",
    dayStart: "06:00",
    dayEnd: "22:00",
    existing: [{ id: "a", title: "Lecture", start: "09:00", end: "11:00", category: "education", priority: "high", kind: "appointment", done: false }],
  };
  it("flags overlaps with existing tasks and bad times", () => {
    const { tasks, problems } = normaliseSchedule(
      [
        { title: "Pray", start: "07:00", end: "08:00", category: "spiritual", priority: "high", kind: "task" },
        { title: "Business", start: "10:00", end: "12:00", category: "business", priority: "high", kind: "task" },
        { title: "Bad", start: "13:00", end: "12:00", category: "health", priority: "low", kind: "task" },
      ],
      req,
    );
    expect(tasks).toHaveLength(2);
    expect(problems.some((p) => p.includes("overlaps"))).toBe(true);
    expect(problems.some((p) => p.includes("ends before"))).toBe(true);
  });
  it("accepts a clean schedule and falls back on unknown category", () => {
    const { tasks, problems } = normaliseSchedule(
      [{ title: "Read", start: "11:00", end: "11:30", category: "nonsense", priority: "low", kind: "task" }],
      req,
    );
    expect(problems).toEqual([]);
    expect(tasks[0].category).toBe("personal");
  });
});
