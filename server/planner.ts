// The AI daily planner. Runs ONLY on the server so the API key never reaches the browser.
import { CATEGORY_IDS, PRIORITIES, TASK_KINDS, type PlanRequest, type PlanResponse, type PlannedTask } from "../shared/types.js";
import { SYSTEM_PROMPT, contextBlock, normaliseSchedule } from "../shared/planner-core.js";

export { normaliseSchedule };

const apiUrl = () => `${(process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/$/, "")}/v1/messages`;

export class PlannerError extends Error {
  constructor(
    message: string,
    public code: "NO_API_KEY" | "AI_ERROR" | "RATE_LIMITED",
    public status = 502,
  ) {
    super(message);
  }
}

const plannedTaskSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Short task name, e.g. 'Read 20 pages'" },
    start: { type: "string", description: "HH:MM, 24-hour" },
    end: { type: "string", description: "HH:MM, 24-hour, after start" },
    category: { type: "string", enum: CATEGORY_IDS },
    priority: { type: "string", enum: PRIORITIES },
    kind: { type: "string", enum: TASK_KINDS },
    notes: { type: "string", description: "Optional short note" },
    existingId: { type: "string", description: "Only when scheduling an existing unscheduled task" },
  },
  required: ["title", "start", "end", "category", "priority", "kind"],
};

const TOOLS = [
  {
    name: "propose_schedule",
    description: "Propose the complete timetable for the day.",
    input_schema: {
      type: "object",
      properties: {
        message: { type: "string", description: "Short note to the user about the plan, including anything that did not fit." },
        tasks: { type: "array", items: plannedTaskSchema },
      },
      required: ["message", "tasks"],
    },
  },
  {
    name: "ask_clarifying_questions",
    description: "Ask up to 3 short questions when important details are missing.",
    input_schema: {
      type: "object",
      properties: {
        message: { type: "string", description: "One short sentence before the questions." },
        questions: { type: "array", items: { type: "string" }, maxItems: 3 },
      },
      required: ["message", "questions"],
    },
  },
];

interface AnthropicContent {
  type: string;
  id?: string;
  name?: string;
  input?: unknown;
  text?: string;
}

async function callClaude(apiKey: string, model: string, messages: unknown[]): Promise<AnthropicContent[]> {
  const res = await fetch(apiUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      tool_choice: { type: "any" },
      messages,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`[planner] Anthropic API ${res.status}: ${text.slice(0, 500)}`);
    if (res.status === 401) throw new PlannerError("The server's ANTHROPIC_API_KEY was rejected. Check the key in .env.", "AI_ERROR");
    if (res.status === 429) throw new PlannerError("The AI is busy right now. Please try again in a minute.", "RATE_LIMITED", 429);
    throw new PlannerError("The AI planner could not respond. Please try again.", "AI_ERROR");
  }
  const data = (await res.json()) as { content: AnthropicContent[] };
  return data.content ?? [];
}

export async function planDay(req: PlanRequest): Promise<PlanResponse> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new PlannerError(
      "The AI planner is not set up yet: add ANTHROPIC_API_KEY to the server's .env file and restart. You can still add tasks manually.",
      "NO_API_KEY",
      503,
    );
  }
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-5-5";

  // Build the conversation: context first, then the chat.
  const turns = req.messages.map((m) => ({ role: m.role, content: m.content }));
  const firstUser = turns.findIndex((t) => t.role === "user");
  const messages: { role: string; content: unknown }[] = turns.slice(firstUser).map((t, i) =>
    i === 0 ? { role: "user", content: `${contextBlock(req)}\n\nUser:\n${t.content}` } : t,
  );
  // The API needs the last turn from the user, with the freshest context.
  const last = messages[messages.length - 1];
  if (messages.length > 1 && last.role === "user") {
    last.content = `${last.content}\n\n(Context reminder)\n${contextBlock(req)}`;
  }

  let lastResult: { tasks: PlannedTask[]; problems: string[]; message: string } | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const content = await callClaude(apiKey, model, messages);
    const toolUse = content.find((c) => c.type === "tool_use");
    if (!toolUse) {
      const text = content.find((c) => c.type === "text")?.text ?? "";
      return { type: "questions", message: text || "Could you tell me a bit more about your day?", questions: [] };
    }
    const input = (toolUse.input ?? {}) as Record<string, unknown>;
    const message = typeof input.message === "string" ? input.message : "";

    if (toolUse.name === "ask_clarifying_questions") {
      const questions = (Array.isArray(input.questions) ? input.questions : [])
        .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
        .slice(0, 3);
      return { type: "questions", message: message || "A couple of quick questions first:", questions };
    }

    const { tasks, problems } = normaliseSchedule(input.tasks, req);
    lastResult = { tasks, problems, message };
    if (problems.length === 0) return { type: "schedule", message, tasks, warnings: [] };

    // Ask the model to fix its own plan.
    messages.push({ role: "assistant", content });
    messages.push({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: toolUse.id,
          is_error: true,
          content: `This schedule has problems. Fix them and call propose_schedule again with the full corrected schedule:\n- ${problems.join("\n- ")}`,
        },
      ],
    });
  }

  if (!lastResult) throw new PlannerError("The AI planner returned no schedule.", "AI_ERROR");
  return {
    type: "schedule",
    message: lastResult.message,
    tasks: lastResult.tasks,
    warnings: lastResult.problems,
  };
}
