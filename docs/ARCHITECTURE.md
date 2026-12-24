# Dash architecture

Dash is a static web app (no build step, no server code of our own). Three things run it:

1. **The web app** in the browser or the Android PWA, served by GitHub Pages.
2. **Supabase**, which holds each person's data and syncs it between devices.
3. **Two helpers on the PC**: the desktop circle timer and the Claude Code `/log` commands.

Rules that shape everything: `docs/DECISIONS.md` (ADR-001 hosting, ADR-002 accounts and sync). Data contract: `docs/SPEC.md`.

## 1. The big picture

```mermaid
flowchart LR
  subgraph Devices
    PWA["Phone (Android PWA)"]
    WEB["PC browser (Edge)"]
    CIRCLE["Desktop circle<br/>desktop/dash-focus.pyw"]
  end
  subgraph GitHub
    PAGES["GitHub Pages<br/>krisnaananta77-ops.github.io/dash/"]
    REPO["Repo: code + data/config.json<br/>+ data/progress.json"]
  end
  SB[("Supabase<br/>Auth + Postgres<br/>entries, user_state")]
  CLI["Claude Code /log<br/>scripts/cli.js"]

  REPO -- "git push deploys" --> PAGES
  PAGES -- "HTML, CSS, JS<br/>(cached by sw.js)" --> PWA & WEB
  PWA <-- "REST over fetch, every 20 s" --> SB
  WEB <-- "REST over fetch, every 20 s" --> SB
  CIRCLE <-- "user_state.deep, every 10 s" --> SB
  WEB -- "dashfocus:open link" --> CIRCLE
  CLI -- "writes + commits" --> REPO
```

- Every person sees **only their own data**. Row level security in Supabase checks `user_id = auth.uid()` on every row.
- The Supabase URL and anon key in `js/cloud-config.js` are public by design. Security comes from row level security, not from hiding the key.
- Without sign-in, data stays in this browser only (`localStorage`).

## 2. Inside the web app

`index.html` loads `js/app.js` as an ES module. An import map adds `?v=NN` to every module so a new version is never mixed with an old cached one.

```mermaid
flowchart TB
  APP["app.js<br/>bootstrap, state, render()"]
  STORE["store.js<br/>pure data layer<br/>(no DOM, also used by Node)"]
  subgraph Views
    OV["overview.js<br/>Today: total, one play button per subject,<br/>add/remove subject, target sheet"]
    PL["planner.js<br/>Plan: daily tasks, weekly goals"]
    UI["ui.js<br/>Progress + Input: save sheet, history table,<br/>streaks, toasts, dialogs"]
    TR["terms.js<br/>Input > Study & CV lists"]
    CA["calendar.js<br/>Progress: study-hours calendar"]
    BD["dump.js<br/>Plan: brain dump bar (max 5)"]
    AC["account.js<br/>Sync card"]
    CH["charts.js<br/>week chart (Chart.js)"]
    EX["export.js<br/>CSV / XLSX (SheetJS)"]
  end
  CLOUD["cloud.js<br/>Supabase auth, outbox, sync loop"]
  LS[("localStorage")]

  APP --> STORE
  APP --> OV & CA & PL & UI & TR & BD & AC & CH & EX
  APP --> CLOUD
  OV & PL & UI & TR & BD --> LS
  CLOUD --> LS
```

| Module | Job | Owns |
|---|---|---|
| `store.js` | Dates in Asia/Jakarta, parsing, validation, totals, streaks, week reports, personal terms and targets | No state; pure functions |
| `app.js` | Loads config, merges personal terms, wires every module, calls `render()` after each change | `state` (config, committed, pending) |
| `overview.js` | Today: the timer list. Play starts a subject (and stops the one that runs), stop saves the time. ⋮ adds missed time or takes a subject off the list; the pencil opens the daily target sheet | `dp.deep.v1` (timer) |
| `calendar.js` | Progress: month calendar with Day / Week / Month totals and time by subject | chosen day and mode, in memory |
| `planner.js` | Plan view | `dp.plan.v1` |
| `terms.js` | Add/remove Study subjects and Career/CV activities | writes through `app.js` |
| `dump.js` | Brain dump bar on Plan: up to 5 small non-urgent things; tick to clear, or move one to today's plan as Study/Career; Undo | `dp.dump.v1` |
| `ui.js` | Shared widgets (`el`, toasts, dialogs), the save sheet and history | `dp.last.v1` |
| `cloud.js` | Sign-in, outbox, pull/push to Supabase | `dp.auth.v1`, `dp.cloud.v1.<uid>`, `dp.outbox.v1.<uid>` |
| `sw.js` | Offline shell. Own files network-first (4 s), cdnjs cache-first; a tap on the focus notification opens Dash | cache `dp-vNN` |

**One rule for rendering:** every panel is drawn from `combine(committed, pending)` plus `state.config`. Change data, call `render()`; no panel keeps its own copy.

## 3. Where each piece of data lives

| Data | On the device | In Supabase | Who writes it |
|---|---|---|---|
| Time entries (minutes logged) | `dp.pending.v1` (signed out) or the cloud cache | `entries` (one row per entry, soft delete) | Save sheet, history edits |
| Plan (tasks, weekly goals) | `dp.plan.v1` | `user_state.planner` | Plan view |
| Personal lists + **daily targets** | `dp.terms.v1` | inside `user_state.planner.terms` | Input > Study & CV, the pencil on Study/Career cards |
| Brain dump (max 5 items) | `dp.dump.v1` | inside `user_state.planner.dump` | Brain dump bar on Plan |
| Timer `{date, secs, since, target, carry, ended, at, done}` | `dp.deep.v1` | `user_state.deep` | Today, desktop circle |
| Shared defaults (targets, subjects, aliases) | fetched `data/config.json` | none | edit the repo file |

How the daily target is chosen: `data/config.json` gives the default (Study 120, Career 60, Exercise 45). If the person set their own Study or Career target, `mergeTerms()` puts it on top. Every total, percentage, and chart line then reads `state.config.targets`, so one change updates the whole dashboard.

## 4. How sync works

```mermaid
sequenceDiagram
  participant A as Phone
  participant S as Supabase
  participant B as PC
  A->>A: save entry -> outbox (works offline)
  A->>S: POST entries (upsert)
  Note over S: trigger sets updated_at
  B->>S: every 20 s while visible: GET entries?updated_at=gt.<last seen>
  S-->>B: new and changed rows
  B->>B: render()
  A->>S: plan / terms / timer changed -> POST user_state
  B->>S: GET user_state; updated_at differs -> apply it
```

- **Entries** merge row by row. Two devices can add entries at the same time with no loss.
- **user_state** is one row per person with two columns, sent separately. `planner` (plan, terms, targets, brain dump): **the last writer wins**. `deep` (timer): merged by `mergeTimer()`. The newest action wins. A running session the other device did not know about goes on, or is closed and saved when a newer one has started; `done` lists the last 20 closed starts, so a closed one never comes back.
- A timer session gets its entry id from its start second and subject (`sessionId()`), so two devices that stop the same session save it once.
- Nothing is written on a tick or at midnight. A session is cut into days when it stops, and counts for 12 hours at most.
- Sync runs on load, every 20 s while the tab is visible, and in full when the app comes back to the front.
- Signed out: entries stay in `dp.pending.v1`. On first sign-in they are uploaded to the account.

## 5. The desktop circle

`desktop/dash-focus.pyw` (Python 3.13, tkinter, Pillow). Electron was dropped because Smart App Control blocks it.

- First run registers the `dashfocus:` link under `HKCU\Software\Classes\dashfocus`. Dash no longer links to it (v46); open it from the Start menu.
- It signs in with the same Supabase account (email link) and reads/writes only `user_state.deep`, every 10 s.
- Its data and `errors.log` live in `%APPDATA%\DashFocus`.
- It starts and stops the subject last used in Dash. A stop adds `[start, seconds]` to `parts`; Dash turns each one into an entry on its next sync. A click made offline is kept in `timer.json` and sent later. After an update of the file, quit and open the circle once.

## 6. Logging from Claude Code

`.claude/commands/*.md` (`/log`, `/today`, `/week`, `/streak`, `/undo`, `/export`, `/sync`) call `node scripts/cli.js`. It imports the same `store.js`, writes `data/progress.json` and commits it. The web app no longer shows that file to every visitor; it is only a one-time import source (ADR-002).

## 7. Design tokens

`css/style.css` `:root` holds the scales; `docs/DESIGN.md` explains them and the rules around them. Use them for new UI instead of raw values:

- Font: Figtree, self-hosted (`fonts/figtree-latin-wght-normal.woff2`, SIL OFL, latin subset, variable weight). Weights 400 and 500, 600 at most. Numbers use tabular figures.
- Type: `--fs-xs` .75, `--fs-sm` .85, `--fs-body` .95, `--fs-base` 1, `--fs-md` 1.2, `--fs-lg` 1.35, `--fs-xl` 1.7 rem. Big numbers use their own `clamp()`.
- Spacing: 4 px grid. Sections 24 px apart on phones, 32 px from 900 px.
- Radius: `--r-xs` 8, `--r-sm` 12, `--r-md` 16, `--r-lg` 20 px, `--r-pill` only for toggles and the dock.
- Motion: one curve `--ease-out`; `--t-fast` .15s, `--t-med` .25s, `--t-slow` .3s. All motion stops under `prefers-reduced-motion`.
- Colour: dark only. Warm charcoal surfaces (`--bg`, `--card`, `--sheet`, `--tile`), cream ink `--ink-1/2/3`. One accent, soft orange `--accent` (timer, sync state, calendar). Categories: Study `--study` (the accent), Career quiet blue `--career`, used only as a dot, a bar or a chart series.
- Tap targets are at least 44 px.

## 8. Shipping a change

1. Edit code. Keep `store.js` free of DOM and Node APIs.
2. `node tests/run.js` must print `PASS n/n`.
3. Bump the version everywhere: `CACHE = 'dp-vNN'` in `sw.js`, and `?v=NN` in `index.html` (`scripts/bump-version.js`).
4. Check the desktop and the phone width (412 px).
5. Push to `main`. GitHub Pages deploys. Open apps update when hidden or on Reload.
6. CI (`.github/workflows/ci.yml`) runs the tests and `validate.js` on every push and pull request.

The page has a Content-Security-Policy `<meta>`: scripts from self and cdnjs (plus the import map by its sha256, which `bump-version.js` rewrites), `connect-src` self and the Supabase URL, no inline styles (set styles through `el.style`, never a `style` attribute).
