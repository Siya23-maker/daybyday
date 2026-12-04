import type { ApiError, PlanRequest, PlanResponse, PlannedTask } from "../../shared/types";
import { SYSTEM_PROMPT, contextBlock, normaliseSchedule } from "../../shared/planner-core";
import { inClaude, useCapability } from "./runtime";

export class PlanError extends Error {
  constructor(message: string, public code: ApiError["code"] | "OFFLINE" | "NOT_GRANTED") {
    super(message);
  }
}

// ---------- Claude-hosted page: plan with the viewer's own Claude ----------

const FORMAT = `

OUTPUT FORMAT — reply with ONLY one JSON object, no other text.
Either ask questions:
{"type":"questions","message":"one short sentence","questions":["…","…"]}
or propose the complete schedule:
{"type":"schedule","message":"1-3 short sentences","tasks":[{"title":"Morning prayer","start":"06:30","end":"07:30","category":"spiritual","priority":"high","kind":"task","notes":"optional","existingId":"only for existing unscheduled tasks"}]}
category is one of spiritual, education, business, career, health, personal, relationships, finances. priority is high, medium or low. kind is task, appointment, deadline or break. Times are 24-hour HH:MM.`;

interface Sample {
  json: (input: { role: "user" | "assistant"; content: string }[], opts?: Record<string, unknown>) => Promise<unknown>;
}

function sampleErrorMessage(code: string | undefined): PlanError {
  switch (code) {
    case "not_granted":
      return new PlanError("The planner needs your permission first. Reload the page, send again and choose Allow — or add tasks manually.", "NOT_GRANTED");
    case "sampling_disabled":
      return new PlanError("The AI planner isn't available for this account right now. You can still add tasks manually.", "AI_ERROR");
    case "rate_limited":
      return new PlanError("You've hit a usage limit for now. Try again a little later — manual tasks still work.", "RATE_LIMITED");
    case "session_expired":
      return new PlanError("Your session expired. Sign in again, then retry.", "AI_ERROR");
    case "invalid_json":
      return new PlanError("The planner's answer came back garbled. Please try again.", "AI_ERROR");
    default:
      return new PlanError("The planner had a problem. Please try again.", "AI_ERROR");
  }
}

async function planWithClaude(sample: Sample, req: PlanRequest): Promise<PlanResponse> {
  const turns = req.messages.map((m) => ({ role: m.role, content: m.content }));
  const last = turns[turns.length - 1];
  last.content = `${last.content}\n\n(Current context)\n${contextBlock(req)}`;
  const input: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: SYSTEM_PROMPT + FORMAT }, ...turns];

  let lastResult: { tasks: PlannedTask[]; problems: string[]; message: string } | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let out: Record<string, unknown>;
    try {
      out = ((await sample.json(input, { cache: false })) ?? {}) as Record<string, unknown>;
    } catch (e) {
      throw sampleErrorMessage((e as { code?: string })?.code);
    }
    const message = typeof out.message === "string" ? out.message : "";
    if (out.type === "questions" || (Array.isArray(out.questions) && !Array.isArray(out.tasks))) {
      const questions = (Array.isArray(out.questions) ? out.questions : []).filter((q): q is string => typeof q === "string" && q.trim() !== "").slice(0, 3);
      return { type: "questions", message: message || "A couple of quick questions first:", questions };
    }
    const { tasks, problems } = normaliseSchedule(out.tasks, req);
    lastResult = { tasks, problems, message };
    if (!problems.length && tasks.length) return { type: "schedule", message, tasks, warnings: [] };
    input.push({ role: "assistant", content: JSON.stringify(out) });
    input.push({
      role: "user",
      content: tasks.length
        ? `That schedule has problems. Fix them and reply with the full corrected JSON schedule only:\n- ${problems.join("\n- ")}`
        : "Reply with the schedule as the JSON object described, with at least one task.",
    });
  }
  if (!lastResult || !lastResult.tasks.length) throw new PlanError("The planner couldn't build a schedule. Try describing your day again.", "AI_ERROR");
  return { type: "schedule", message: lastResult.message, tasks: lastResult.tasks, warnings: lastResult.problems };
}

// ---------- Public API ----------

export async function requestPlan(body: PlanRequest, passcode: string): Promise<PlanResponse> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new PlanError("You're offline. The AI planner needs a connection — you can still add tasks manually.", "OFFLINE");
  }
  if (inClaude()) {
    const sample = await useCapability<Sample>("sample");
    if (!sample) throw new PlanError("The AI planner isn't available in this view. You can still add tasks manually.", "AI_ERROR");
    return planWithClaude(sample, body);
  }

  let res: Response;
  try {
    if (STATIC_SITE) throw new PlanError("The AI planner isn't switched on for this version yet. Add tasks with the + button.", "NO_API_KEY");
    res = await fetch("./api/plan", {
      method: "POST",
      headers: { "content-type": "application/json", ...(passcode ? { "x-app-passcode": passcode } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PlanError("Couldn't reach the DAY BY DAY server. Check your connection and try again.", "OFFLINE");
  }
  const data = (await res.json().catch(() => null)) as PlanResponse | ApiError | null;
  if (!res.ok || !data || "error" in data) {
    const err = data && "error" in data ? data : null;
    throw new PlanError(err?.error ?? "The planner had a problem. Please try again.", err?.code ?? "AI_ERROR");
  }
  return data;
}

export interface Health {
  aiConfigured: boolean;
  passcodeRequired: boolean;
  hosted?: boolean;
  /** Static hosting (GitHub Pages): no server, so no AI planner. */
  staticSite?: boolean;
}

const STATIC_SITE = import.meta.env.VITE_STATIC_SITE === "1";

export async function getHealth(): Promise<Health | null> {
  if (inClaude()) {
    const sample = await useCapability("sample");
    return { aiConfigured: Boolean(sample), passcodeRequired: false, hosted: true };
  }
  if (STATIC_SITE) return { aiConfigured: false, passcodeRequired: false, staticSite: true };
  try {
    const res = await fetch("./api/health");
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
