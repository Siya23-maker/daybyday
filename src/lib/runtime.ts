// Detects when the app runs as a Claude-hosted page (claude.ai link).
// There, the AI planner uses the viewer's own Claude account ("sample")
// and data syncs to the viewer's private storage ("db").

/* eslint-disable @typescript-eslint/no-explicit-any */
type ClaudeRuntime = { use: (name: string) => Promise<any> };

export function claudeRuntime(): ClaudeRuntime | null {
  const c = (window as unknown as { claude?: ClaudeRuntime }).claude;
  return c && typeof c.use === "function" ? c : null;
}

export const inClaude = () => claudeRuntime() !== null;

const cache = new Map<string, Promise<any>>();
export function useCapability<T = any>(name: string): Promise<T | null> {
  const rt = claudeRuntime();
  if (!rt) return Promise.resolve(null);
  if (!cache.has(name)) cache.set(name, rt.use(name).catch(() => null));
  return cache.get(name)!;
}
