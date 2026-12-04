import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../shared/types";
import { Icon, type IconName } from "./components/Icon";
import { TaskSheet } from "./components/TaskSheet";
import { UIContext, type Tab, type UIApi } from "./components/ui";
import { todayISO } from "./lib/dates";
import { actions, useAppState, useStorageError } from "./lib/store";
import { Habits } from "./screens/Habits";
import { Planner } from "./screens/Planner";
import { Reflect } from "./screens/Reflect";
import { Onboarding, SettingsSheet } from "./screens/Settings";
import { Today } from "./screens/Today";
import { Week } from "./screens/Week";

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "today", label: "Today", icon: "today" },
  { id: "week", label: "Week", icon: "week" },
  { id: "plan", label: "Plan", icon: "spark" },
  { id: "habits", label: "Habits", icon: "habits" },
  { id: "reflect", label: "Reflect", icon: "reflect" },
];

const tabFromHash = (): Tab => {
  const h = window.location.hash.replace(/^#\/?/, "") as Tab;
  return TABS.some((t) => t.id === h) ? h : "today";
};

export function App() {
  const { settings } = useAppState();
  const storageError = useStorageError();
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [taskSheet, setTaskSheet] = useState<{ task?: Task; date: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; undo?: () => void; key: number } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    actions.tidy();
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((t: Tab) => {
    if (window.location.hash !== `#${t}`) window.location.hash = t;
    setTab(t);
    window.scrollTo({ top: 0 });
  }, []);

  const ui: UIApi = useMemo(
    () => ({
      go,
      openTask: ({ task, date }) => setTaskSheet({ task, date: date ?? task?.date ?? todayISO() }),
      openSettings: () => setSettingsOpen(true),
      toast: (message, undo) => {
        window.clearTimeout(toastTimer.current);
        setToast({ message, undo, key: Date.now() });
        toastTimer.current = window.setTimeout(() => setToast(null), undo ? 5000 : 2600);
      },
    }),
    [go],
  );

  return (
    <UIContext.Provider value={ui}>
      <div className="shell">
        <main className="main" key={tab}>
          {storageError && (
            <div className="notice notice-warn small" role="alert" style={{ marginBottom: 16 }}>
              {storageError}
            </div>
          )}
          {tab === "today" && <Today />}
          {tab === "week" && <Week />}
          {tab === "plan" && <Planner />}
          {tab === "habits" && <Habits />}
          {tab === "reflect" && <Reflect />}
        </main>

        <nav className="tabbar" aria-label="Main">
          <div className="tabbar-inner">
            {TABS.map((t) =>
              t.id === "plan" ? (
                <button key={t.id} className="tab tab-plan" aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
                  <span className="orb">
                    <Icon name={t.icon} size={24} />
                  </span>
                  <span>{t.label}</span>
                </button>
              ) : (
                <button key={t.id} className="tab" aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
                  <Icon name={t.icon} size={23} />
                  <span>{t.label}</span>
                </button>
              ),
            )}
          </div>
        </nav>

        {taskSheet && <TaskSheet key={taskSheet.task?.id ?? "new"} task={taskSheet.task} date={taskSheet.date} onClose={() => setTaskSheet(null)} />}
        {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
        {!settings.onboarded && !settingsOpen && <Onboarding onDone={() => undefined} />}

        {toast && (
          <div className="toast" role="status" key={toast.key}>
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </UIContext.Provider>
  );
}
