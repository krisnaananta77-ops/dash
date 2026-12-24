# Project Log — Daily Progress Dashboard

## 2026-12-04 — Stage 0: Inspect and decide
**Done**
- Checked toolchain: git 2.56 OK (Git Credential Manager present, no git identity set); Node.js missing; GitHub CLI missing; no GitHub auth.
- Decision ADR-001 written (`docs/DECISIONS.md`): GitHub Pages + `data/progress.json` as source of truth; browser entries pending in localStorage, merged by `/sync`.

- Krisna approved: install Node + gh, a public repo, and the repo name `daily-progress`. ADR-001 accepted.
- Installed Node.js v26.14.0 LTS and gh 2.106.1 with winget. Both verified.

**Open issues**
- Waiting on Krisna to run `gh auth login`, which is interactive, so Claude cannot run it.
- Git identity will be set from the GitHub noreply email after login.
- Daily targets use the defaults (study 120 / exercise 45 / career 60) unless Krisna changes them.

## 2026-12-05: Stage 0 closed, Stage 1 started
- GitHub login finished as `krisnaananta77-ops`. The first two attempts stalled at gh's "Press Enter" prompt; a non-interactive device flow worked.
- Set the git identity to the GitHub noreply email. Created the public repo https://github.com/krisnaananta77-ops/daily-progress and pushed commit 15f2fa9.
- Architecture decisions for Stage 1: the pure logic goes in `js/store.js`, which both the browser and Node import. The slash commands call `node scripts/cli.js`, so parsing is deterministic code, not LLM interpretation. IDs are `yyyymmdd-hhmmss-xxxx`, created once. The overall streak counts days with all 3 categories logged, and today never breaks a streak. The plan checklist ticks itself from logged minutes.
- Sonnet drafted `docs/SPEC.md` (671 lines).
- Opus review: re-checked the test arithmetic (575 total; week 495 vs 80; streaks 4/1/1/1; heat levels) and it is consistent. One fix was needed: R2's Excel sheets had been named `Entries`/`Daily` and lacked a weekly sheet, so they are now `Log`/`Daily Summary`/`Weekly Summary`, with row counts for the fixture. Also added `.gitattributes`, a rule for probable duplicates, the rule for adding a new subject, and a 3 s speed budget for `cli.js log`. Accepted with those changes. Status: waiting for Krisna's OK.
- Open: pin the exact cdnjs versions and SRI hashes for Chart.js and SheetJS in Stage 3.

**Next (original note):** Stage 1 spec (Sonnet drafts, Opus reviews) once prerequisites are in place. Stage 1 can start before deploy prerequisites, since it is documents only.

## 2026-12-05: Stage 2, data layer and commands
**Done:** Sonnet built `js/store.js`, `scripts/cli.js`, `scripts/validate.js`, the data files, the test fixture, `tests/run.js` and the 7 slash commands, plus `CLAUDE.md`.

**Opus review, round 1:** 178/178 passed, but black-box runs with Krisna's own example inputs failed. Six problems were sent back:
1. `case competition` was rejected as a career activity.
2. `gym push day` was saved whole as the exercise type.
3. The command files gave the wrong quote escape (`'''` instead of `'\''`).
4. No implicit subject split when ` - ` is missing.
5. No `2 jam` / `30 menit` durations.
6. `/undo` tie-break used the id instead of file order.

**Round 2:** all six fixed. 210/210 pass. I re-ran Krisna's examples, plus an apostrophe/`|`/`$HOME` input to check the shell can't break a log.

**Spec deltas (code is authoritative; SPEC.md is not yet updated):**
- §2.1: stable sort by `createdAt` only.
- §3: a unit word may follow the duration (`2 jam`, `30 menit`, `2 hours`).
- §4.1: names are matched normalised (case, spaces, hyphens). Without ` - `, the longest leading match is the subject/activity and the rest is topic/notes. For exercise, the longest leading match is the type and the rest is notes.
- §4.5: an undo tie removes the entry appended last.
- The Sonnet edit of SPEC.md was blocked by permissions. This was raised with Krisna and not worked around.

**Open:** run the real commit + push path on live data in Stage 5. Tests covered it only in temp repos.

## 2026-12-05: Stage 3, dashboard UI
**Done:** Sonnet built `index.html`, `css/style.css` and `js/{app,ui,charts,export}.js`, and added `pendingFile`, `fileStamp` and `sortForTable` to store.js. Test mode works through `?data=<rel path>&now=<ISO>`: it shows a yellow banner and stores pending entries in a separate localStorage key.

**Opus review, round 1:** the fixture numbers were correct, there were no console errors, and 375px had no overflow with all targets ≥ 44px. I confirmed quick-add with a real Enter keypress (badge, totals and focus all correct). I sent back:
1. The log table was not sortable (a brief §5 requirement).
2. On desktop the heatmap was 480px tall and pushed Quick add below the fold.
3. The fallback for a missing Chart.js was untested.

**Round 2:**
- Sortable headers with `aria-sort`, plus a Sort select on mobile.
- Two-column desktop layout with Quick add above the fold at 1280x800. I verified this myself.
- The Chart.js/SheetJS-blocked fallback was tested, which found and fixed a null-canvas crash.
- Tests: 214/214.

**Nits (open):** the subject select is cropped ("Loss Mc…") in the 4-column desktop quick-add row. Heatmap cells on a phone are 44px tall but only about 21px wide.

**Next:** Stage 4, export verification (open the xlsx with a script). Then Stage 5 deploy, enabling Pages and testing a live push with `/log` + `/undo`. Then Stage 6 QA.

## 2026-12-05: Android PWA + glass UI, Pages live
- **Request (Krisna):** an Android-accessible version, plus Liquid-Glass-style transitions.
- **Pages:** turned on from main at `/`. Live at https://krisnaananta77-ops.github.io/daily-progress/ (build 23eb805: site 200, data JSON 200).
- **Sonnet built:**
  - manifest, icons (`scripts/make-icons.py`) and `sw.js`. Data is network-first, the shell is network-first with a 4 s timeout, and cdnjs is cache-first.
  - Update toast and offline banner.
  - `+ Log` FAB on phones.
  - Glass cards and header, colour blobs, sliding category pill, press springs, and view transitions.
  - Full reduced-motion off switch, and a no-backdrop-filter fallback.
  - Fixed the 2 nits: the cropped subject select, and the narrow heatmap cells on a phone (they now scroll inside the card).
  - Tests: 218/218.
- **Opus verified on the live https site at 412x915:**
  - The SW is activated and controls the page, and cache `dp-v1` exists.
  - The manifest and all 3 icons return 200.
  - No horizontal overflow; glass blur applied.
  - The empty state renders.
- **Not verified:** a real Android install prompt, maskable icon rendering, offline mode on a device, and reduced motion emulated live.
- **Open:** one real `/log` + `/undo` on live data to test the push path (Stage 5 remainder). Then Stage 4 export check and Stage 6 QA.

## 2026-12-05 — UI redesign (Overview, Planner, glow cards)
- Top bar: "Dashboard" text, tabs Overview / Planner / Projects / Goals, Pending badge. Projects and Goals are placeholders.
- Dark-only palette (near-black, steel blue, amber, frost white) and the Figtree font from Google Fonts; falls back to the system font offline.
- Overview: title + status row, day row with goals count and day arrows, glowing cards (Deep Work timer, Study, Exercise, Career), week chart with Total/Peak pills, 12-week heatmap, Daily Plan pills, then Quick add, Streaks, This week, Log, Data.
- Planner: daily tasks and weekly targets/goals. Planner tasks and the Deep Work timer live in localStorage only (`dp.plan.v1`, `dp.deep.v1`), never in `progress.json`.
- Log filters: segmented category switch, styled date/sort/search, Clear filters.
- Android: tap highlight off, `touch-action: manipulation`, 16px inputs, dark manifest colours, tuned layout at 412px.
- SW cache `dp-v3`; precaches `js/overview.js` and `js/planner.js`. Tests: 218/218.

## 2026-12-05: Link renamed to /dash/
- **Request (Krisna):** a simpler link with the name Dash. Chosen: rename the repo.
- Repo `daily-progress` renamed to `dash`: live at https://krisnaananta77-ops.github.io/dash/. Same origin, so localStorage (entries, sign-in, timer, planner) carries over.
- New public repo `daily-progress` only redirects the old link to `/dash/`, keeping path, query and `#` (sign-in tokens), and unregisters the old `/daily-progress/` service worker.
- **Krisna to do:** Supabase → Authentication → URL Configuration: Site URL and Redirect URLs to `https://krisnaananta77-ops.github.io/dash/`; reinstall the Android app from the new link.

## 2026-12-24: v55, a simpler Today and a study-hours calendar
- **Request (Krisna):** simplify the structure so a first-time visitor can try the main features easily. Reference: YPT's timer list and month calendar. Focus on the main dashboard and the study hours. Only the structure is taken; the look stays Dash.
- **Today:** one big total, then a play button per subject. Stop saves the time at once (toast with Edit), so the save popup is only for missed time and edits. Subjects are added and removed on the spot.
- **Progress:** month calendar with hours per day and Day / Week / Month totals. It replaces the 12-week heatmap and "This month by subject".
- **Moved:** Brain dump to Plan, the This week chart to Progress. Today's plan is only on Plan; Today shows "1/3 tasks done".
- **Sync:** the timer is merged between devices instead of overwritten, and a session saved on two devices is stored once.
- **Desktop circle:** same timer state; quit and open it once after updating.

## 2026-12-24: v57, UI review fixes
- **Running timer in the header** on Plan, Progress and Input: name and clock, tap to open Today.
- **Calendar, Week mode:** a thin ring marks the seven days in the total.
- **Time per subject:** Study and Career dots and bar colors, the same as the rest of Dash (both were glacier blue).
- **Fixed on phones:** "Moved most" numbers now line up at the right edge.
- **History:** dates read "Sat 5 Dec", times read "1h 30m", career names match Today. "4-day Study streak" instead of "4 days Study streak". The two streak tiles fill the row.
- Removed CSS rules that nothing uses.

## 2026-12-24: v60, History filters behind one row on phones
- **Request (Krisna):** the filters took almost a full phone screen before the first entry.
- One row, "Filter and sort", opens them and shows what is on, for example "Study, Sat 5 Dec, Newest". Desktop is unchanged.

## 2026-12-24: v63, a warmer and calmer color grading
- **Request (Krisna):** easier on the eyes, calm for most people, no AI-looking colors. Reference: YPT.
- **Surfaces:** warm charcoal instead of blue-black, flat cards instead of a gradient, cream ink instead of white.
- **Accent:** one soft orange for the timer, the calendar and Study. Career is a quiet blue. Glacier blue and amber are gone.
- **Calendar:** five clean orange steps; the chosen day has a clear ring on the bright steps too.
- **Errors** are rose, so they never look like the accent. Gains are sage.
- Logo, app icons and the desktop circle follow. `scripts/make-icons.py` now draws the real logo (it still drew the old bars).
- Contrast: text at least 5:1 on every surface.

## 2026-12-24: v64, a header that looks full screen
- **Request (Krisna):** the Dash bar should look full screen on phone and laptop.
- The line under the header is gone and it has the page color; content fades out under it. On a laptop the logo and the running timer sit at the screen edges.
