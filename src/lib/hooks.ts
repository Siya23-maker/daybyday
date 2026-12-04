import { useEffect, useState } from "react";
import { nowHHMM, todayISO } from "./dates";

/** Re-renders every 30s so "now/next" and "today" stay correct (also after midnight). */
export function useClock(): { today: string; now: string } {
  const [tick, setTick] = useState(() => ({ today: todayISO(), now: nowHHMM() }));
  useEffect(() => {
    const update = () => setTick({ today: todayISO(), now: nowHHMM() });
    const id = window.setInterval(update, 30_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return tick;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}
