# HANDOFF: Dash v55, simpler Today and study-hours calendar, 2026-12-24

## Objective
A first-time visitor can try the main features easily. Focus: the main dashboard and the study hours (structure from YPT, look stays Dash).

## Decisions (Krisna's own)
- Focus on two things only: main dashboard and study hours.
- Ask before every push.

## Done
- v52 pushed (`5991c61`), CI green.
- v55 pushed to `main` with Krisna's OK (see `git log`):
  - Today: big total, a play button per subject; stop saves at once; add/remove subjects in the list.
  - Progress: month calendar with Day / Week / Month totals (replaces heatmap and per-subject list).
  - Brain dump moved to Plan, week chart to Progress.
  - Timer is merged between devices (`mergeTimer()`), not overwritten.
  - `desktop/dash-focus.pyw` follows the new timer state.

## Next tasks (in order)
1. Krisna: reload Dash once on every device; quit the desktop circle and open it again.
2. Krisna on the phone: try start, stop, calendar with real data.
3. Next feature (Krisna to choose): rest day / streak freeze, or CSV import.

## Key numbers and sources
| Item | Value | Source |
|---|---|---|
| Version | `dp-v55` | `sw.js` |
| Tests | 255/255 PASS | `node tests/run.js` |
| Timer simulation | 40,000 random runs, 0 lost, 0 doubled | session scratchpad, not in repo |
| What changed | v55 entry | `docs/LOG.md` |

## Open questions
- Not checked: a real Android phone, real two-device sync with Supabase, the circle window itself (its logic was tested with a fake server).

## Notes for next session
- Read `docs/DESIGN.md` before any UI change; check at 412 px; run `node scripts/bump-version.js`.
- A new js file must be added to `SHELL` in `sw.js` by hand.
- CSP: no `style=""` attribute. `store.js` stays pure.
- Test page: `?data=tests/fixtures/sample-progress.json&now=2026-12-05T20:00:00%2B07:00`.
- Start each reply with "Krisna,". Short, simple Indonesian.
