# Dash improve report, 2026-12-14 (v46 → v48)

**Result:** 13 of 16 audit items fixed in 11 commits (`e50bddf`..`d611b8c`); pushed as `8918ded`, live at https://krisnaananta77-ops.github.io/dash/ (v48).

## Numbers

| Check | Before (v46) | After (v48) |
|---|---|---|
| Tests | 229/229 | 229/229 |
| validate.js | OK | OK |
| Lighthouse mobile, Performance | 81 | 87 |
| Lighthouse Accessibility / Best practices | 100 / 100 | 100 / 100 |
| FCP / LCP / TBT | 1.6 s / 1.6 s / 680 ms | 1.2 s / 1.2 s / 470 ms |
| axe WCAG 2.1 AA (8 states, 412 px) | 1 critical | 0 |
| Tap targets < 44 px at 412 px | 8 kinds | 0 (heatmap cells are 28 px on desktop with a mouse only) |
| Text < 12 px | 0 | 0 |
| Hosts requested | self, cdnjs, Supabase, Google Fonts ×2 | self, cdnjs, Supabase |
| CSP violations | no CSP | none |

Playwright flows at 412 px, all PASS: signed-out Sync card, add entry, edit entry, export CSV and XLSX, Focus timer start → Save sheet, Plan task tick (status line shows 1/1), offline reload through the service worker (font loads offline). `data/progress.json` untouched.

## Fixed

1. `--light-hi` referred to itself, so primary buttons lost their fill on hover.
2. CI: `.github/workflows/ci.yml` runs tests and validate on push and PR.
3. Figtree self-hosted (`fonts/`, OFL); Google Fonts removed.
4. CSP `<meta>`: self, cdnjs, Supabase; import map by hash (`bump-version.js` keeps it in step); inline style attributes moved to CSSOM.
5. Tabs show a text label (inline on desktop, caption on phones).
6. Career is lamp amber, apart from Study blue and the accent.
7. Every tap target ≥ 44 px.
8. Heatmap: month labels, Less … More legend, larger cells on wide screens, axe fix, opens at the newest weeks on phones.
9. Today status line with real figures ("1h 45m today · 7h this week · 4 days Study streak"); titles Plan / Progress / Input; "Open Plan".
10. Input: History first, Sync and Data last; no empty row above the list.
11. Flat plan tiles; no radial tint on stat cards; `.glow*` renamed `.stat*`.
12. `docs/ARCHITECTURE.md` matches the code; old handoffs in `docs/handoff/archive/`.

Not changed (on purpose): CSS split (no real cost found), `store.js`, data contract, sync model.

## Not checked

Real Android phone and PWA install, sync between two real devices, sign-in by email link end to end.

Live check (fresh Edge, 412 px, after deploy): v48 served, tab labels show, add entry works, Sync sign-in card loads, no console or CSP errors, hosts github.io + cdnjs + Supabase only. CI first run: green (229/229, validate OK); it warns that `actions/checkout@v4` and `setup-node@v4` run on Node 20, which GitHub is retiring.

## Krisna must do

- Open Dash on the phone and reload until v48 shows (or reinstall the PWA if it sticks on an old version).
- No Supabase change needed: the origin did not change.

## Next options (not built)

| Option | Cost | Risk |
|---|---|---|
| Weekly review card (what moved vs last week) | small: data exists in `weekReport` | low |
| Rest day / streak freeze | small in `store.js` + tests | changes what a streak means; needs old-vs-new tests |
| Import CSV / restore backup | medium | duplicate entries if ids clash |
| Per-user subjects and targets in `user_state` | medium | last-write-wins on the whole row |
| Reminders | large: needs push and a server part | cost and privacy |
