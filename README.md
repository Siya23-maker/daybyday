# DAY BY DAY
*Build the life you're supposed to live.*

**Open the app:** https://siya23-maker.github.io/daybyday/

This free GitHub Pages version has everything except the AI planner. Tasks are saved on your phone. To turn the AI planner on, use the one-click Render setup:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Siya23-maker/daybyday)

Render asks you for `ANTHROPIC_API_KEY` and `APP_PASSCODE`, then gives you a link like `daybyday-xxxx.onrender.com`.

A mobile-first personal life management app: an AI daily planner, a Today dashboard, eight life categories, habits, evening reflection and a weekly overview. You can install it on your phone's home screen.

## What's inside

| Area | What it does |
|---|---|
| **Today** | Greeting, date, progress ring, the task happening now or next, a list of what's done and what's left, your schedule in time order, a quick-add button and a "Plan with AI" button. It also shows unfinished tasks from earlier days. |
| **Plan (AI)** | Describe your day in plain words. The AI asks questions when details are missing, then proposes a timetable. That timetable respects fixed times, has no overlaps, stays inside your day hours and includes meals and breaks. You can ask for changes ("move gym to 7pm") and apply the plan with one tap. You can plan today or tomorrow. |
| **Quick add (no AI)** | Type `Gym at 6pm for 1h #health !high`, `Lecture 9-11`, `Call mom 19:30 tomorrow`. A preview shows how it will be read. "More options" opens the full form. |
| **Tasks** | Each task has a name, start and end time (or "anytime"), category, priority, type (task, appointment, deadline or break) and notes. You can edit, delete (with undo), move a task to the next day or pick another date. |
| **Habits** | Six habits are ready to start with, and you can add your own on chosen weekdays. Each habit shows daily check-offs, streaks, a 7-day row and your weekly consistency. |
| **Reflect** | Answers the five evening questions and saves as you type. It lists your unfinished tasks so you can move them to tomorrow. The AI planner then fits those tasks into tomorrow's schedule. |
| **Week** | Day strip, completion stats, a daily completion chart, each day's tasks, upcoming appointments and deadlines, and how consistent each habit was. |
| **Settings** | Your name, day hours, 12h/24h time, passcode, install button, backup and restore, and erase everything. |

## How it's built

- **Frontend:** React 19 + TypeScript + Vite. It works as an installable PWA with a manifest, service worker, icons and offline support.
- **Server:** Node + Express (TypeScript, run with `tsx`). It serves the app and one private endpoint, `POST /api/plan`.
- **AI:** Claude (Anthropic API), called **only by the server**. The server checks the AI's schedule: valid times, no overlaps and nothing before "now". If something is wrong, it asks the AI to fix its plan, up to 2 times.
- **Storage:** your data stays on your own device (browser localStorage) and survives refreshes and reopening the app. There are no accounts, so nobody else can see your tasks. Use **Settings → Backup** to keep a copy or move to a new phone.
- **Privacy for the AI:** if you put the app online, set `APP_PASSCODE`. The server then refuses planning requests without it, so strangers can't use up your API key. There is also a basic limit on how many requests one person can make in a short time.

```
day-by-day/
├─ src/            the app (screens, components, storage, quick-add parser)
├─ server/         Express server + AI planner (holds the API key)
├─ shared/         types and time helpers used by both
└─ public/         manifest, service worker, icons
```

## Run it on your computer

You need **Node.js 20 or newer**. Check with `node -v`.

1. Open a terminal in the `day-by-day` folder and install the packages:
   ```bash
   npm install
   ```
2. Make your private settings file by copying the example:
   ```bash
   cp .env.example .env
   ```
   (On Windows PowerShell use `copy .env.example .env`.)
3. Open `.env` and paste your Anthropic API key after `ANTHROPIC_API_KEY=`. You get the key at console.anthropic.com → API Keys. **Never put the key in the `src/` code, and never commit `.env`.** It is already listed in `.gitignore`.
4. Start the app in development mode:
   ```bash
   npm run dev
   ```
   Then open **http://localhost:5173**. The AI part runs on port 8787 behind the scenes.

Without a key, everything still works except the AI planner. The planner screen will tell you it isn't switched on.

**Production build** (what you'd run on a server):
```bash
npm run build
npm start          # serves everything on http://localhost:8787
```

**GitHub Pages version (no AI server):** `npm run build:pages` builds into `dist-pages/`, which is published on the `gh-pages` branch.

**Tests:** `npm test` checks the quick-add parser and the schedule checks.

## Put it online and install it on your phone

A phone can only install the app from an **https** address. The easiest way is a host like **Render**, **Railway** or **Fly.io**:

1. Push this folder to a GitHub repository (the `.env` file stays on your computer).
2. Create a new "Web Service" from that repo.
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
3. In the host's **Environment variables** settings, add `ANTHROPIC_API_KEY` and an `APP_PASSCODE` of your choice. You can also add `ANTHROPIC_MODEL` if you want a different model.
4. Open the site on your phone and enter the passcode under Settings.
   - **Android (Chrome):** tap Settings → Install, or ⋮ → *Install app*.
   - **iPhone (Safari):** tap Share → *Add to Home Screen*.

A `Dockerfile` is included if your host prefers containers.

## Configuration

| Variable | Needed? | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | For AI | Your Claude API key. Only the server reads it. |
| `ANTHROPIC_MODEL` | No | Default `claude-sonnet-5-5`. |
| `APP_PASSCODE` | Recommended online | Private passcode for the AI endpoint. |
| `PORT` | No | Default 8787. |

## Good next steps
- Sync between phone and laptop. This would need a small database and a login, for example a .NET/ASP.NET Core API with PostgreSQL. `src/lib/store.ts` is the single place to swap storage.
- Push notifications for the next task.
- Recurring tasks (for example, lectures every Monday).
