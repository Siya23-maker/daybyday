// Small, dependency-free time helpers used by both app and server.

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isHHMM(v: unknown): v is string {
  return typeof v === "string" && HHMM.test(v);
}

export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function fromMin(total: number): string {
  const t = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
  const h = Math.floor(t / 60);
  const m = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export interface Timed {
  title: string;
  start?: string;
  end?: string;
}

/** Returns human-readable descriptions of overlapping pairs. */
export function findOverlaps(items: Timed[]): string[] {
  const timed = items
    .filter((t) => isHHMM(t.start) && isHHMM(t.end))
    .map((t) => ({ ...t, s: toMin(t.start!), e: toMin(t.end!) }))
    .sort((a, b) => a.s - b.s);
  const problems: string[] = [];
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      if (timed[j].s >= timed[i].e) break;
      problems.push(
        `"${timed[i].title}" (${timed[i].start}–${timed[i].end}) overlaps "${timed[j].title}" (${timed[j].start}–${timed[j].end})`,
      );
    }
  }
  return problems;
}
