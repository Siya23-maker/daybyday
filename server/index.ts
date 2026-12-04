// DAY BY DAY server: serves the app and the private AI planner endpoint.
import express, { type NextFunction, type Request, type Response } from "express";
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORY_IDS, PRIORITIES, TASK_KINDS, type PlanRequest } from "../shared/types.js";
import { isHHMM } from "../shared/time.js";
import { PlannerError, planDay } from "./planner.js";

// Load .env if present (Node 20.12+). Real hosts set env vars directly.
try {
  process.loadEnvFile(".env");
} catch {
  /* no .env file — that's fine */
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

// ---- Private access (optional passcode) ----
function passcodeOk(req: Request): boolean {
  const expected = process.env.APP_PASSCODE?.trim();
  if (!expected) return true;
  const given = String(req.header("x-app-passcode") ?? "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---- Tiny in-memory rate limit: 40 plans per 10 minutes per IP ----
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 40;
}

function validatePlanRequest(body: unknown): PlanRequest | string {
  const b = body as Partial<PlanRequest> | undefined;
  if (!b || typeof b !== "object") return "Missing request body.";
  if (!Array.isArray(b.messages) || b.messages.length === 0) return "messages is required.";
  if (b.messages.length > 30) return "Conversation is too long — start a new plan.";
  for (const m of b.messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return "Invalid message.";
    if (m.content.length > 6000) return "A message is too long.";
  }
  if (!b.messages.some((m) => m.role === "user")) return "Tell the planner about your day first.";
  if (b.messages[b.messages.length - 1].role !== "user") return "The last message must be from you.";
  if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return "Invalid date.";
  if (!isHHMM(b.dayStart) || !isHHMM(b.dayEnd)) return "Invalid day window.";
  if (b.now !== undefined && !isHHMM(b.now)) return "Invalid current time.";
  const existing = Array.isArray(b.existing) ? b.existing.slice(0, 80) : [];
  for (const t of existing) {
    if (!t || typeof t.id !== "string" || typeof t.title !== "string") return "Invalid existing task.";
    if (!CATEGORY_IDS.includes(t.category) || !PRIORITIES.includes(t.priority) || !TASK_KINDS.includes(t.kind))
      return "Invalid existing task fields.";
  }
  return {
    messages: b.messages,
    date: b.date,
    weekday: typeof b.weekday === "string" ? b.weekday.slice(0, 12) : "",
    now: b.now,
    dayStart: b.dayStart,
    dayEnd: b.dayEnd,
    existing,
  };
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    passcodeRequired: Boolean(process.env.APP_PASSCODE?.trim()),
  });
});

app.post("/api/plan", async (req: Request, res: Response) => {
  if (!passcodeOk(req)) {
    res.status(401).json({ error: "Wrong or missing passcode. Enter it in Settings.", code: "BAD_PASSCODE" });
    return;
  }
  if (rateLimited(req.ip ?? "unknown")) {
    res.status(429).json({ error: "Too many requests. Take a breath and try again shortly.", code: "RATE_LIMITED" });
    return;
  }
  const parsed = validatePlanRequest(req.body);
  if (typeof parsed === "string") {
    res.status(400).json({ error: parsed, code: "BAD_REQUEST" });
    return;
  }
  try {
    res.json(await planDay(parsed));
  } catch (err) {
    if (err instanceof PlannerError) {
      res.status(err.status).json({ error: err.message, code: err.code });
    } else {
      console.error("[planner] unexpected error", err);
      res.status(500).json({ error: "Something went wrong while planning. Please try again.", code: "AI_ERROR" });
    }
  }
});

// ---- Serve the built app in production ----
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
if (existsSync(dist)) {
  app.use(
    express.static(dist, {
      setHeaders(res, file) {
        // The service worker and manifest must always be fresh so updates arrive.
        if (file.endsWith("sw.js") || file.endsWith(".webmanifest") || file.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache");
        } else if (file.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(400).json({ error: "Bad request.", code: "BAD_REQUEST" });
});

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => {
  console.log(`DAY BY DAY server on http://localhost:${port}`);
  if (!process.env.ANTHROPIC_API_KEY) console.log("  (AI planner off: set ANTHROPIC_API_KEY in .env to turn it on)");
});
