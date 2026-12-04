// Turns quick text like "Gym at 6pm for 1h #health !high" into a task — no AI needed.
import type { CategoryId, Priority, TaskKind } from "../../shared/types";
import { fromMin } from "../../shared/time";

export interface ParsedTask {
  title: string;
  start?: string;
  end?: string;
  category: CategoryId;
  priority: Priority;
  kind: TaskKind;
  dayOffset: number; // 0 = the chosen day, 1 = "tomorrow"
}

const TAG_ALIASES: Record<string, CategoryId> = {
  spiritual: "spiritual", faith: "spiritual", prayer: "spiritual", church: "spiritual", god: "spiritual",
  education: "education", edu: "education", school: "education", study: "education", uni: "education", class: "education",
  business: "business", biz: "business", logia: "business",
  career: "career", work: "career", job: "career",
  health: "health", gym: "health", fitness: "health", rest: "health",
  personal: "personal", growth: "personal", pd: "personal", learning: "personal",
  relationships: "relationships", rel: "relationships", family: "relationships", friends: "relationships",
  finances: "finances", finance: "finances", money: "finances", budget: "finances",
};

const KEYWORDS: [CategoryId, RegExp][] = [
  ["spiritual", /\b(pray|prayer|praying|bible|scripture|church|worship|mass|liturgy|devotion|evangel\w*|fasting|psalm|rosary|vespers)\b/i],
  ["education", /\b(lecture|lectures|class|classes|study|studying|assignment|exam|test|tutorial|research|thesis|homework|revise|revision|module)\b/i],
  ["career", /\b(cv|resume|job|jobs|interview|application|apply|linkedin|networking|portfolio|recruiter)\b/i],
  ["business", /\b(business|client|clients|startup|pitch|invoice|website|prospect\w*|sales|marketing|product)\b/i],
  ["health", /\b(gym|exercise|workout|run|running|walk|jog|swim|yoga|stretch|sleep|nap|meal|lunch|dinner|breakfast|water|doctor|cook|cooking)\b/i],
  ["relationships", /\b(mom|mum|dad|mother|father|family|friend|friends|sister|brother|wife|husband|girlfriend|boyfriend|date|birthday|visit|call)\b/i],
  ["finances", /\b(budget|budgeting|bank|bills?|pay|payment|save|saving|savings|groceries|shopping|tax|rent|debit)\b/i],
  ["personal", /\b(read|reading|book|pages|journal|journaling|learn|course|reflect|reflection|skill|practice|vlog|edit)\b/i],
];

const APPOINTMENT = /\b(meeting|appointment|lecture|class|interview|church|mass|service|doctor|dentist|call with|session)\b/i;
const DEADLINE = /\b(due|deadline|submit|submission|by \d)/i;

function to24(h: number, m: number, ap?: string): number {
  let hour = h;
  if (ap) {
    const pm = ap.toLowerCase().startsWith("p");
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  return hour * 60 + m;
}

/** Without am/pm, small numbers are usually afternoon (e.g. "gym at 6" → 18:00). */
function guessAfternoon(h: number, hasAp: boolean, hasColon24: boolean): number {
  if (hasAp || hasColon24) return h;
  if (h >= 1 && h <= 6) return h + 12;
  return h;
}

export function parseQuickTask(input: string): ParsedTask {
  let text = ` ${input.trim()} `;
  let priority: Priority = "medium";
  let category: CategoryId | undefined;
  let dayOffset = 0;

  // Priority: !high / !h / !!! / !low
  text = text.replace(/\s!(high|h|urgent)\b|\s!!!?/gi, () => {
    priority = "high";
    return " ";
  });
  text = text.replace(/\s!(low|l)\b/gi, () => {
    priority = "low";
    return " ";
  });
  text = text.replace(/\s!(medium|med|m)\b/gi, () => " ");

  // Category tag: #health
  text = text.replace(/\s#([a-z]+)\b/gi, (match, tag: string) => {
    const c = TAG_ALIASES[tag.toLowerCase()];
    if (c) {
      category = c;
      return " ";
    }
    return match;
  });

  // Day words
  text = text.replace(/\s(tomorrow|tmrw|tmr)\b/gi, () => {
    dayOffset = 1;
    return " ";
  });
  text = text.replace(/\stoday\b/gi, " ");

  // Duration: "for 1h", "for 30 min", "for 1.5 hours", "for 1h30"
  let durationMin: number | undefined;
  text = text.replace(
    /\s(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)(?:\s*(\d+)\s*(?:m|min|mins)?)?\b|\s(?:for\s+)?(\d+)\s*(m|min|mins|minutes)\b/gi,
    (_m, h, _hu, extraMin, mins) => {
      durationMin = h ? Math.round(parseFloat(h) * 60) + (extraMin ? Number(extraMin) : 0) : Number(mins);
      return " ";
    },
  );

  let startMin: number | undefined;
  let endMin: number | undefined;
  const T = String.raw`(\d{1,2})(?:[:h.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?`;

  // Range: "9-11", "9am - 11:30am", "from 18:00 to 19:00"
  const range = new RegExp(String.raw`\s(?:from\s+)?${T}\s*(?:-|–|to|until|till)\s*${T}(?=\s)`, "i");
  const rm = text.match(range);
  if (rm) {
    const [, h1, m1, ap1, h2, m2, ap2] = rm;
    const apEnd = ap2 ?? undefined;
    const apStart = ap1 ?? apEnd; // "9-11am" → both am
    let s = to24(guessAfternoon(Number(h1), !!apStart, !!m1 && Number(h1) > 12), Number(m1 ?? 0), apStart);
    let e = to24(guessAfternoon(Number(h2), !!apEnd, !!m2 && Number(h2) > 12), Number(m2 ?? 0), apEnd);
    if (e <= s && !apEnd && e + 12 * 60 > s) e += 12 * 60; // "11-1" → 11:00–13:00
    if (e > s && s >= 0 && e < 24 * 60) {
      startMin = s;
      endMin = e;
      text = text.replace(rm[0], " ");
    }
  }

  // Single time: "at 6pm", "@18:00", "6:30pm", "18:00"
  if (startMin === undefined) {
    const single = new RegExp(String.raw`\s(?:at\s+|@\s*)?${T}(?=\s)`, "gi");
    let match: RegExpExecArray | null;
    while ((match = single.exec(text))) {
      const [whole, h, m, ap] = match;
      const hasAt = /^\s(at|@)/i.test(whole);
      // Plain numbers like "read 20 pages" are not times — need at/@, am/pm or a colon.
      if (!hasAt && !ap && !m) continue;
      const hour = Number(h);
      if (hour > 23 || Number(m ?? 0) > 59) continue;
      startMin = to24(guessAfternoon(hour, !!ap, !!m && hour > 12), Number(m ?? 0), ap);
      text = text.replace(whole, " ");
      break;
    }
  }

  if (startMin !== undefined && endMin === undefined) {
    endMin = Math.min(startMin + (durationMin ?? 60), 23 * 60 + 59);
  }

  let title = text.replace(/\s+/g, " ").trim().replace(/(\s(at|from|for|@|due|by))+$/i, "").trim();
  title = title.replace(/^[,.\-–\s]+|[,.\-–\s]+$/g, "");
  if (!title) title = input.trim();
  title = title.charAt(0).toUpperCase() + title.slice(1);

  if (!category) category = KEYWORDS.find(([, re]) => re.test(input))?.[0] ?? "personal";
  const kind: TaskKind = DEADLINE.test(input) ? "deadline" : APPOINTMENT.test(input) ? "appointment" : "task";

  return {
    title,
    start: startMin !== undefined ? fromMin(startMin) : undefined,
    end: endMin !== undefined ? fromMin(endMin) : undefined,
    category,
    priority,
    kind,
    dayOffset,
  };
}
