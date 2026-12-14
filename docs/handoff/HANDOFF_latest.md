# HANDOFF: Dash v47-v48 (improve prompt: safety net, quality, unslop), 2026-12-14

## Objective
Follow `PROMPT_dash.md`: safety net, quality, UI unslop; keep every feature.

## Decisions (Krisna's own)
- "Go" on `docs/improve/AUDIT.md` (16 items, direction in 5 lines).
- Push to `main` after Phase 3 passes.

## Done
- 11 commits `e50bddf`..`d611b8c`: --light-hi fix, CI, self-hosted Figtree + CSP, tab labels, Career amber, 44 px targets, heatmap months/legend, Today status line + copy, Input order, flat tiles + glow→stat rename, docs.
- Phase 3: tests 229/229, validate OK, Playwright flows PASS, axe 0, Lighthouse mobile 87/100/100 (was 81/100/100), hosts self + cdnjs + Supabase only, no CSP errors. Report: `docs/improve/REPORT.md`.

## Next tasks (in order)
1. Push `main` if not yet pushed; watch the first CI run (`.github/workflows/ci.yml`).
2. Live check in a fresh browser: Today renders, add entry works, sign-in card loads, no CSP errors.
3. Krisna on the phone: reload to v48.
4. Pick one next option from REPORT.md.

## Key numbers and sources
| Item | Value | Source |
|---|---|---|
| Version | `dp-v48` | `sw.js` |
| Tests | 229/229 PASS | `node tests/run.js` |
| Last local commit | `d611b8c` | `main` |

## Notes for next session
- CSP has no 'unsafe-inline' for styles: set styles with `el.style` / `el({style})`, never a `style` attribute in HTML.
- `bump-version.js` rewrites the import-map hash in the CSP; always bump after JS file changes.
- Playwright helpers live only in the session scratchpad (playwright-core + Edge channel `msedge`).
- Start each reply with "Krisna,". Short, simple words.
