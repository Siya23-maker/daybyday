// Cloud sync for the Claude-hosted page: your data is saved to your own private
// storage on your Claude account (data/users/<your id>/…), so it is the same on
// your phone and laptop. Nobody else — not even the page's owner — can read it.
// Outside Claude (self-hosted), this does nothing and the app stays local-only.
import { useSyncExternalStore } from "react";
import type { Reflection, Task } from "../../shared/types";
import { useCapability } from "./runtime";
import { getState, onStateChange, replaceSynced, type AppState } from "./store";

export type SyncStatus = "local" | "connecting" | "synced" | "saving" | "error";

let status: SyncStatus = "local";
const statusListeners = new Set<() => void>();
function setStatus(s: SyncStatus) {
  status = s;
  statusListeners.forEach((l) => l());
}
export const useSyncStatus = () =>
  useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => status,
  );

/* eslint-disable @typescript-eslint/no-explicit-any */
let col: any = null;
let lastJson: Record<string, string> = {}; // what the cloud holds, per document
const PENDING_KEY = "daybyday:pending";
let pending = new Set<string>(readPending());
let pushing = false;
let timer: number | undefined;

function readPending(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function savePending() {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify([...pending]));
  } catch {
    /* ignore */
  }
}

/** Splits the state into small documents (each well under the 256 KB limit). */
function partition(s: AppState): Record<string, string> {
  const { passcode: _p, ...settings } = s.settings;
  void _p;
  const parts: Record<string, string> = {
    core: JSON.stringify({ settings, habits: s.habits }),
    habitlog: JSON.stringify(s.habitLog),
  };
  const tasks: Record<string, Task[]> = {};
  for (const t of s.tasks) (tasks[`t-${t.date.slice(0, 7)}`] ??= []).push(t);
  const refl: Record<string, Reflection[]> = {};
  for (const r of Object.values(s.reflections)) (refl[`r-${r.date.slice(0, 7)}`] ??= []).push(r);
  for (const [k, v] of Object.entries(tasks)) parts[k] = JSON.stringify(v.sort((a, b) => a.id.localeCompare(b.id)));
  for (const [k, v] of Object.entries(refl)) parts[k] = JSON.stringify(v.sort((a, b) => a.date.localeCompare(b.date)));
  // Months that became empty still need writing (as empty).
  for (const k of Object.keys(lastJson)) if (!(k in parts) && /^[tr]-/.test(k)) parts[k] = "[]";
  return parts;
}

function assemble(parts: Record<string, string>): Partial<AppState> {
  const out: Partial<AppState> = { tasks: [], reflections: {} };
  for (const [k, json] of Object.entries(parts)) {
    try {
      const v = JSON.parse(json);
      if (k === "core") {
        out.settings = v.settings;
        out.habits = v.habits;
      } else if (k === "habitlog") out.habitLog = v;
      else if (k.startsWith("t-")) out.tasks!.push(...(v as Task[]));
      else if (k.startsWith("r-")) for (const r of v as Reflection[]) out.reflections![r.date] = r;
    } catch {
      /* skip a damaged document */
    }
  }
  return out;
}

/** First sync on a device: keep everything from both sides. */
function unionMerge(local: AppState, cloud: Partial<AppState>): Partial<AppState> {
  const byId = <T extends { id: string }>(a: T[], b: T[]) => [...new Map([...a, ...b].map((x) => [x.id, x])).values()];
  const habitLog: Record<string, string[]> = { ...local.habitLog };
  for (const [d, ids] of Object.entries(cloud.habitLog ?? {})) habitLog[d] = [...new Set([...(habitLog[d] ?? []), ...ids])];
  const localHasHabitsOnly = local.tasks.length === 0 && Object.keys(local.reflections).length === 0;
  return {
    tasks: byId(local.tasks, cloud.tasks ?? []),
    // A fresh device only has the starter habits — prefer the cloud's list then.
    habits: localHasHabitsOnly && cloud.habits?.length ? cloud.habits : byId(cloud.habits ?? [], local.habits),
    habitLog,
    reflections: { ...local.reflections, ...(cloud.reflections ?? {}) },
    settings: cloud.settings && cloud.settings.onboarded ? { ...cloud.settings, passcode: local.settings.passcode } : local.settings,
  };
}

function markChanged() {
  if (!col) return;
  const parts = partition(getState());
  let changed = false;
  for (const [k, v] of Object.entries(parts)) {
    if (lastJson[k] !== v && !pending.has(k)) {
      pending.add(k);
      changed = true;
    }
  }
  if (changed) savePending();
  if (pending.size) {
    setStatus("saving");
    window.clearTimeout(timer);
    timer = window.setTimeout(push, 900);
  }
}

async function push() {
  if (!col || pushing) return;
  pushing = true;
  try {
    // One write at a time; recompute each round so we always send the latest.
    for (;;) {
      const parts = partition(getState());
      const key = [...pending].find((k) => parts[k] !== undefined && parts[k] !== lastJson[k]);
      if (!key) break;
      const json = parts[key];
      await col.doc(key).set({ json, at: Date.now() });
      lastJson[key] = json;
      pending.delete(key);
      savePending();
    }
    pending = new Set([...pending].filter((k) => partition(getState())[k] !== lastJson[k]));
    savePending();
    setStatus(pending.size ? "saving" : "synced");
  } catch (e) {
    console.warn("Sync failed", e);
    setStatus("error");
    window.clearTimeout(timer);
    timer = window.setTimeout(push, 15_000);
  } finally {
    pushing = false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

export async function startCloud() {
  const db = await useCapability("db");
  const user = await useCapability("user");
  if (!db || !user) return;
  let uid: string | null = null;
  try {
    uid = await user.id();
  } catch {
    uid = null;
  }
  if (!uid) return;
  setStatus("connecting");
  try {
    const c = db.collection(`data/users/${uid}`);
    const snap = await withTimeout(c.get(), 12_000);
    const cloud: Record<string, string> = {};
    for (const d of (snap as any).docs) {
      const body = d.data();
      if (body && typeof body.json === "string") cloud[d.id] = body.json;
    }
    const syncedFlag = `daybyday:synced:${uid}`;
    let firstTime = true;
    try {
      firstTime = !localStorage.getItem(syncedFlag);
    } catch {
      /* ignore */
    }
    col = c;
    lastJson = { ...cloud };
    if (Object.keys(cloud).length) {
      const local = getState();
      if (firstTime) {
        replaceSynced(unionMerge(local, assemble(cloud)));
      } else {
        // The cloud is the truth, except for changes this device hasn't sent yet.
        const localParts = partition(local);
        const merged = { ...cloud };
        for (const k of pending) if (localParts[k] !== undefined) merged[k] = localParts[k];
        replaceSynced({ ...assemble(merged), settings: { ...(assemble(merged).settings ?? local.settings), passcode: local.settings.passcode } });
      }
    }
    try {
      localStorage.setItem(syncedFlag, "1");
    } catch {
      /* ignore */
    }
    setStatus("synced");
    onStateChange(markChanged);
    markChanged();

    // Live updates from your other devices.
    c.onSnapshot(
      (qs: any) => {
        if (qs.metadata?.hasPendingWrites) return;
        let changed = false;
        for (const d of qs.docs) {
          const body = d.data();
          if (!body || typeof body.json !== "string") continue;
          if (lastJson[d.id] !== body.json && !pending.has(d.id)) {
            lastJson[d.id] = body.json;
            changed = true;
          }
        }
        if (changed) {
          const parts = { ...partition(getState()), ...lastJson };
          for (const k of pending) parts[k] = partition(getState())[k] ?? parts[k];
          const next = assemble(parts);
          replaceSynced({ ...next, settings: next.settings ? { ...next.settings, passcode: getState().settings.passcode } : getState().settings });
        }
      },
      () => setStatus("error"),
    );
  } catch (e) {
    console.warn("Cloud sync unavailable", e);
    col = null;
    setStatus("local");
  }
}
