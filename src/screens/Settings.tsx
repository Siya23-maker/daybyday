import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { ConfirmButton, Sheet, useUI } from "../components/ui";
import { useSyncStatus } from "../lib/cloud";
import { getHealth } from "../lib/api";
import { todayISO } from "../lib/dates";
import { actions, useAppState } from "../lib/store";
import { canPromptInstall, isStandalone, promptInstall } from "../pwa";

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { settings } = useAppState();
  const ui = useUI();
  const [health, setHealth] = useState<Awaited<ReturnType<typeof getHealth>> | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const sync = useSyncStatus();
  const syncLabel: Record<string, string> = {
    local: "Saved on this device",
    connecting: "Connecting…",
    synced: "Synced to your account",
    saving: "Saving…",
    error: "Sync paused — will retry",
  };

  useEffect(() => {
    getHealth().then(setHealth);
  }, []);

  async function exportData() {
    if (health?.hosted) {
      try {
        await navigator.clipboard.writeText(actions.exportData());
        ui.toast("Backup copied — paste it into a note to keep it");
      } catch {
        ui.toast("Couldn't copy the backup here");
      }
      return;
    }
    const blob = new Blob([actions.exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `day-by-day-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    ui.toast("Backup downloaded");
  }

  async function importData(file: File) {
    try {
      actions.importData(await file.text());
      ui.toast("Backup restored");
      onClose();
    } catch (e) {
      ui.toast(e instanceof Error ? e.message : "Couldn't read that file.");
    }
  }

  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Your name</span>
          <input className="input" value={settings.name} onChange={(e) => actions.updateSettings({ name: e.target.value })} placeholder="What should I call you?" />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Day starts</span>
            <input className="input" type="time" value={settings.dayStart} onChange={(e) => e.target.value && actions.updateSettings({ dayStart: e.target.value })} />
          </label>
          <label className="field">
            <span>Day ends</span>
            <input className="input" type="time" value={settings.dayEnd} onChange={(e) => e.target.value && actions.updateSettings({ dayEnd: e.target.value })} />
          </label>
        </div>
        <p className="hint" style={{ marginTop: 0 }}>
          The AI planner only schedules inside these hours.
        </p>
        <div className="field">
          <span>Time format</span>
          <div className="seg">
            <button aria-pressed={settings.timeFormat === "24h"} onClick={() => actions.updateSettings({ timeFormat: "24h" })}>
              18:00
            </button>
            <button aria-pressed={settings.timeFormat === "12h"} onClick={() => actions.updateSettings({ timeFormat: "12h" })}>
              6pm
            </button>
          </div>
        </div>

        <div className="section-head" style={{ margin: "18px 2px 0" }}>
          <h2 className="section">AI planner</h2>
          <span className="small muted">
            {health === undefined ? "Checking…" : health === null ? "Server unreachable" : health.aiConfigured ? (health.hosted ? "Ready" : "Connected") : "Not set up"}
          </span>
        </div>
        {health && !health.aiConfigured && !health.hosted && (
          <div className="notice notice-plain small">
            <div>The server has no <code>ANTHROPIC_API_KEY</code> yet. Add it to the <code>.env</code> file on the server (never in the app) and restart. See README.</div>
          </div>
        )}
        {(health?.passcodeRequired || settings.passcode) && (
          <label className="field">
            <span>Passcode</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={settings.passcode}
              onChange={(e) => actions.updateSettings({ passcode: e.target.value })}
              placeholder="Matches APP_PASSCODE on your server"
            />
          </label>
        )}

        <div className="section-head" style={{ margin: "18px 2px 0" }}>
          <h2 className="section">Install</h2>
        </div>
        {health?.hosted ? (
          <div className="notice notice-plain small">
            <div>
              {isIOS ? (
                <>Open this page's link in Safari, tap Share, then <b>Add to Home Screen</b>. It opens like an app.</>
              ) : (
                <>Open this page's link in Chrome, tap ⋮, then <b>Add to Home screen</b>. It opens like an app.</>
              )}
            </div>
          </div>
        ) : isStandalone() ? (
          <p className="small muted" style={{ margin: 0 }}>
            DAY BY DAY is installed on this device.
          </p>
        ) : canPromptInstall() ? (
          <button
            className="btn btn-gold btn-block"
            onClick={async () => {
              if (await promptInstall()) ui.toast("Installed — find it on your home screen");
            }}
          >
            <Icon name="download" size={18} /> Install on this device
          </button>
        ) : (
          <div className="notice notice-plain small">
            <div>
              {isIOS ? (
                <>In Safari, tap the Share button, then <b>Add to Home Screen</b>.</>
              ) : (
                <>In Chrome, open the ⋮ menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</>
              )}
            </div>
          </div>
        )}

        <div className="section-head" style={{ margin: "18px 2px 0" }}>
          <h2 className="section">Your data</h2>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {health?.hosted
            ? `${syncLabel[sync]}. Tasks, habits and reflections are private to you and the same on every device you sign in on.`
            : "Tasks, habits and reflections are saved privately on this device. Download a backup now and then, or to move to a new phone."}
        </p>
        <div className="row">
          <button className="btn btn-soft grow" onClick={exportData}>
            <Icon name="download" size={17} /> {health?.hosted ? "Copy backup" : "Backup"}
          </button>
          <button className="btn btn-soft grow" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={17} /> Restore
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
        </div>
        <ConfirmButton
          className="btn btn-ghost btn-block"
          label={<span style={{ color: "var(--danger)" }}>Erase everything</span>}
          confirmLabel="Tap again to erase everything — this can't be undone"
          onConfirm={() => {
            actions.resetAll();
            onClose();
          }}
        />
        <p className="hint" style={{ textAlign: "center" }}>
          DAY BY DAY · Build the life you're supposed to live.
        </p>
      </div>
    </Sheet>
  );
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { settings } = useAppState();
  const [name, setName] = useState(settings.name);
  const [start, setStart] = useState(settings.dayStart);
  const [end, setEnd] = useState(settings.dayEnd);
  const finish = () => {
    actions.updateSettings({ name: name.trim(), dayStart: start || "06:00", dayEnd: end || "22:00", onboarded: true });
    onDone();
  };
  return (
    <Sheet title="Welcome" onClose={finish}>
      <div className="stack">
        <p className="display" style={{ fontSize: 26, margin: "0 0 4px" }}>
          Build the life you're supposed to live — one day at a time.
        </p>
        <p className="muted" style={{ marginTop: 0 }}>
          Each morning, open DAY BY DAY and know exactly what to do. Each evening, reflect and set up tomorrow.
        </p>
        <label className="field">
          <span>What should I call you?</span>
          <input className="input input-lg" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" onKeyDown={(e) => e.key === "Enter" && finish()} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>I usually wake</span>
            <input className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="field">
            <span>Day winds down</span>
            <input className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
        <button className="btn btn-primary btn-block" onClick={finish}>
          Begin
        </button>
      </div>
    </Sheet>
  );
}
