# Coach

A personal task + pomodoro tool, delivered as an installable web app (PWA) that
stores its data privately on-device. Plain HTML/CSS/JS — ES modules, no build step —
served locally by a tiny Node host.

## Run it

### First time — install the app
1. Double-click **`start-coach-host.bat`** (or run `node host.js`) → serves at
   **http://localhost:4321**.
2. Open that URL in Edge/Chrome and **Install as app** (⋯ → Apps → Install) for its
   own window + taskbar icon (the ◆ diamond).

### Everyday use
Launch the installed app from the Start menu — it runs from the service-worker cache
with **no host needed**, even offline.

### Pushing updates to the installed app
The service worker is **network-first**, so to ship an edit:
1. Run **`start-coach-host.bat`** to bring the host up.
2. Open (or Ctrl+R refresh) the installed app once — it fetches the fresh files and
   refreshes its cache.
3. Close the host window (Ctrl+C). The app keeps working offline with the update baked in.

## What it does

Three tabs: **Tasks / Pomodoro**, **Planning**, **Analysis**.

### Tasks / Pomodoro — execution
- **Today** — the near-term working set (tasks bucketed into *Today* in Planning).
  Drag the **⠿** handle to reorder; double-click a title or **✎** to rename; check the
  circle to complete. A quick-add box drops a new task straight into Today.
- **Subtasks** — each ≈ one pomodoro. Add, rename, focus, delete, and drag to reorder.
  A **pip progress bar** shows completion and pace at a glance.
- **Pomodoro** — **Focus / Break / Long** segmented switch with a **⚙** toggle for the
  (rarely-changed) lengths. Auto-progression fires a long break every N focus sessions.
  **Complete ⚡** finishes the focused subtask early and tags it fast.
- **Pace** — each subtask reads **⚡ faster** · **🍅 on estimate** · **🐌 over**, in shades
  of tomato. The `−` stepper goes faster (at 1 → ⚡), `+` goes slower.
- **Tags** — an always-visible tag row per task, with autocomplete from existing tags.

### Planning — capture & schedule
- A **board** with four columns: **Backlog · Today · This Week · This Milestone**, each
  with its own *New task…* line and a running count + estimated 🍅.
- **Drag a card by its ⠿ handle** between columns to reschedule. Expand a card (arrow by
  the name) to build out and adjust its subtasks. Delete lives on the card.
- The board fills the window on wide screens and stacks vertically on narrow ones.

### Analysis — learn from the data
- **Estimation calibration** — a stacked bar of finished subtasks by pace (faster / on /
  over), with a read on whether you tend to run over or sandbag.
- **Tags & pace** — which tags trend fast or slow across their finished subtasks.
- **Activity heatmap** — GitHub-style contribution squares counting completed subtasks +
  focus sessions per day, with active-days / best-day / streak.
- **Weekly sections** — one panel per week ending Friday, active week on top then
  descending. Each shows that week's **burndown** (subtasks remaining, with an even-pace
  guide line; work created mid-week bends the line upward) and, collapsed beneath it,
  the week's **completed tasks** with an editable completion date, a one-line pace
  summary (each pomodoro ≈ 30 min, ⚡ fast ≈ 15 min), and a per-subtask breakdown.

## Data

- Stored in the browser's **OPFS** (Origin Private File System), namespaced under a
  `coach/` folder so it won't collide with other tools on the same origin. Saves
  automatically, no prompts. It's an append-only timestamped **event log**.
- **Export JSON / Import JSON** (bottom of the Analysis tab) — for backups and moving
  data between machines.
- **Origin note:** data is tied to the origin (`localhost:4321` when self-hosted).
  A different host is a different origin with empty storage, so Export → Import to carry
  data across.

## Files

- `index.html` — the app (markup + styles + script + embedded favicon, all inline)
- `host.js` — tiny static file server (localhost:4321)
- `start-coach-host.bat` — double-click launcher for the host (Node check + `host.js`)
- `manifest.webmanifest`, `sw.js` — PWA manifest + offline service worker
- `coach.ico`, `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` — icons
