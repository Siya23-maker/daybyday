import type { Habit } from "../../shared/types";
import { toISO, weekdayOf } from "./dates";
import type { AppState } from "./store";

export interface HabitStat {
  habit: Habit;
  planned: number;
  done: number;
  rate: number; // 0..1
}

/** Consistency per habit across dates (only days that have happened and that the habit is planned for). */
export function habitStats(s: AppState, dates: string[], today: string): HabitStat[] {
  return s.habits
    .filter((h) => !h.archived)
    .map((habit) => {
      const created = toISO(new Date(habit.createdAt));
      let planned = 0;
      let done = 0;
      for (const d of dates) {
        if (d > today || d < created || !habit.days.includes(weekdayOf(d))) continue;
        planned++;
        if (s.habitLog[d]?.includes(habit.id)) done++;
      }
      return { habit, planned, done, rate: planned ? done / planned : 0 };
    });
}

export function overallHabitRate(stats: HabitStat[]): number | null {
  const planned = stats.reduce((a, b) => a + b.planned, 0);
  if (!planned) return null;
  return stats.reduce((a, b) => a + b.done, 0) / planned;
}

/** Current streak: consecutive planned days done, counting back from today (today may still be open). */
export function streak(s: AppState, habit: Habit, today: string): number {
  let count = 0;
  const d = new Date(`${today}T12:00:00`);
  const created = toISO(new Date(habit.createdAt));
  for (let i = 0; i < 400; i++) {
    const iso = toISO(d);
    if (iso < created) break;
    if (habit.days.includes(d.getDay())) {
      const done = s.habitLog[iso]?.includes(habit.id);
      if (done) count++;
      else if (iso !== today) break;
    }
    d.setDate(d.getDate() - 1);
  }
  return count;
}
