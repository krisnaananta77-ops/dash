# HANDOFF: Dash v47-v49 (improve prompt; weekly review card), 2026-12-14

## Objective
Follow `PROMPT_dash.md`: safety net, quality, UI unslop; keep every feature.

## Decisions (Krisna's own)
- "Go" on `docs/improve/AUDIT.md` (16 items, direction in 5 lines).
- Push to `main` after Phase 3 passes.

## Done
- 11 commits `e50bddf`..`d611b8c`: --light-hi fix, CI, self-hosted Figtree + CSP, tab labels, Career amber, 44 px targets, heatmap months/legend, Today status line + copy, Input order, flat tiles + glow→stat rename, docs.
- Pushed `8918ded`; CI green; live check passed (v48, add entry, sign-in card, no CSP errors).
- Phase 3: tests 229/229, validate OK, Playwright flows PASS, axe 0, Lighthouse mobile 87/100/100 (was 81/100/100), hosts self + cdnjs + Supabase only, no CSP errors. Report: `docs/improve/REPORT.md`.

## Done after (v49)
- Weekly review card on Progress: Study and Career vs the same days last week, top 3 subjects/activities that moved, active days. Data: `weeklyReview()` in `store.js` (2 new tests, 231/231). Total stays in At a glance, so nothing is shown twice.

## Next tasks (in order)
1. Krisna checks the Weekly review card with real data.
2. Krisna on the phone: reload to v48.
3. Optional: move CI to `actions/checkout@v5` / `setup-node@v5` (Node 20 warning).
4. Pick one next option from REPORT.md.

## Key numbers and sources
| Item | Value | Source |
|---|---|---|
| Version | `dp-v49` | `sw.js` |
| Tests | 231/231 PASS | `node tests/run.js` |
| Last pushed commit | `8918ded` | `main` |

## Notes for next session
- CSP has no 'unsafe-inline' for styles: set styles with `el.style` / `el({style})`, never a `style` attribute in HTML.
- `bump-version.js` rewrites the import-map hash in the CSP; always bump after JS file changes.
- Playwright helpers live only in the session scratchpad (playwright-core + Edge channel `msedge`).
- Start each reply with "Krisna,". Short, simple words.
