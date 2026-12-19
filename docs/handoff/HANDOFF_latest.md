# HANDOFF: Dash v46-v51, 2026-12-20

## Objective
Keep Dash calm, to the point and easy to read on the Android PWA and the PC. Every UI change follows `docs/DESIGN.md`.

## Decisions (Krisna's own)
- v46: remove the focus session length chips (Free/25m/50m/1h 30m) and other extras; more space between sections.
- Ran `PROMPT_dash.md` (safety net, quality, unslop) after "go" on `docs/improve/AUDIT.md`.
- Built the Weekly review card (chosen over rest day and CSV import).
- Wrote `docs/DESIGN.md` in the Google DESIGN.md format; references used only for lessons, no brand copied.
- Buttons use a 12 px radius, not a pill.
- Ask before every push (the push command needs Krisna's approval each session).

## Done (all pushed, CI green, live)
| Version | Commit | What |
|---|---|---|
| v46 | `6b2db0e` | Removed length chips + alert.js, first-run card, Desktop timer link, extras; section gaps 24/32 px |
| v47-v48 | `e50bddf`..`8918ded` | --light-hi fix, CI, self-hosted Figtree, CSP, tab labels, Career amber, 44 px targets, heatmap months/legend, Today status line, Input order, glow→stat |
| v49 | `8eb211e` | Weekly review card on Progress (`weeklyReview()` in store.js, 2 tests) |
| v50 | `dffe23e` | `docs/DESIGN.md` (lint clean); CLAUDE.md points to it |
| v51 | `6db7d84` | Open Plan, Add missed time, Save time: 12 px radius, 44 px tall |

Checks at v51: tests 231/231, validate OK, axe 0, no overflow at 412/1440, CSP clean, Lighthouse mobile 87/100/100 (measured at v48).

## Next tasks (in order)
1. Krisna on the phone: reload to v51; look at Today status line, tab labels, Weekly review with real data.
2. Optional: CI warns `actions/checkout@v4` / `setup-node@v4` run on Node 20; move to v5.
3. Optional: Brain dump input is still a pill (an input, not a button); align with `rounded.sm` if wanted.
4. Next feature options (REPORT.md): rest day / streak freeze (changes streak meaning, needs tests), CSV import / backup restore.
5. Older: Supabase redirect URLs; Stage 4/6 (`docs/LOG.md`).

## Key numbers and sources
| Item | Value | Source |
|---|---|---|
| Version | `dp-v51` | `sw.js` |
| Tests | 231/231 PASS | `node tests/run.js` |
| Last pushed commit | `6db7d84` | `main` |
| Design rules | DESIGN.md, lint 0/0 | `docs/DESIGN.md` |
| Audit and report | AUDIT.md, REPORT.md, before/after shots | `docs/improve/` |

## Open questions
- Weekly review is checked only with sample data and one live test entry, not with Krisna's real week.
- Real Android install and two-device sync not checked this round.

## Notes for next session
- Read `docs/DESIGN.md` before any UI change.
- CSP has no 'unsafe-inline' for styles: use `el({style})` / `el.style`, never a `style=""` attribute.
- `node scripts/bump-version.js` after every UI change; it also rewrites the import-map hash in the CSP.
- `store.js` must stay pure: the lint test even rejects the words window/document/process in comments.
- Local preview: `.claude/launch.json` in the Dashboard folder serves the repo on port 8767.
- Playwright checks: `playwright-core` with Edge (`channel: 'msedge'`); the scripts lived in the old session scratchpad, so reinstall if needed.
- Start each reply with "Krisna,". Short, simple Indonesian.
