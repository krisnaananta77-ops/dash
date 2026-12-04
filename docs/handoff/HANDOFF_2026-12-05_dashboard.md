# HANDOFF: Daily Progress Dashboard, 2026-12-05

## Objective
Krisna's free daily-progress dashboard (study, exercise, career prep). It runs on GitHub Pages, with `data/progress.json` as the single source of truth and logging through Claude Code slash commands.

## Decisions (Krisna's own)
- Public repo `daily-progress` on GitHub Pages. Krisna accepts that the data is publicly readable, so no sensitive notes go in entries.
- Node.js LTS and GitHub CLI were installed with winget, with Krisna's approval.
- Approved the Stage 1 spec, the Stage 2 result, and the SPEC.md update.
- Daily targets are the defaults: study 120, exercise 45, career 60.

## Done
- Stages 0–3 are committed and pushed to https://github.com/krisnaananta77-ops/daily-progress. The last commit is `56681cb`.
- The details are in the repo: `docs/LOG.md` (log), `docs/DECISIONS.md` (ADR-001) and `docs/SPEC.md` (contract, including the revision 1 rules).
- Tests: `node tests/run.js` gives 214/214 PASS.

## Next tasks (in order)
1. **Set up the working folder.** Clone the repo into a permanent folder and open Claude Code there, so the `.claude/commands/` slash commands load: `gh repo clone krisnaananta77-ops/daily-progress`. Done when `/today` runs.
2. **Stage 4, export.** Run `node scripts/cli.js export --data tests/fixtures/sample-progress.json --now 2026-12-05T12:00:00+07:00 --no-git`, then open the xlsx with a separate script (e.g. Python openpyxl). Done when the sheets are exactly Log / Daily Summary / Weekly Summary with 10 / 8 / 2 rows, and the CSV has a BOM.
3. **Stage 5, deploy.** Run `gh api -X POST repos/krisnaananta77-ops/daily-progress/pages -f "source[branch]=main" -f "source[path]=/"`. Then check that https://krisnaananta77-ops.github.io/daily-progress/ loads. Then do one real `/log` plus `/undo` to test the live commit and push path (it has only been tested in temp repos so far).
4. **Stage 6, QA.**
   - Check 375px and the empty state.
   - Load 1 year of dummy data through `?data=` and check performance.
   - Test 23:59 WIB and duplicate sync.
   - Delete all the dummy data.
5. **Final deliverable.** Score the acceptance criteria (each must be ≥ 8, with no inflated scores). Deliver the live URL, the command cheat-sheet, the export and sync how-tos, and the known limitations.

## Key numbers and sources
| Item | Value | Source |
|---|---|---|
| Chart.js | 4.4.1, sha512-CQBWl4… | SPEC §0 (hash computed by Opus) |
| SheetJS | 0.18.5, sha512-r22gCh… | SPEC §0, `scripts/cli.js` |
| CLI log time | about 135 ms, excluding push | Stage 2 test |
| Fixture check | today 135, week 495 vs 50, streaks 4/1/1/1 | SPEC §7 |

## Open questions
- None waiting on Krisna.

## Notes for next session
- Role setup: Opus orchestrates and reviews, and Sonnet (Agent, model "sonnet") builds. Review every output by running it.
- Bash needs `export PATH="/c/Program Files/nodejs:$PATH"` until Claude Code is restarted.
- Test mode URL: `?data=tests/fixtures/sample-progress.json&now=2026-12-05T12:00:00%2B07:00`.
- Open nits: the subject select is cropped on the desktop quick-add, and heatmap cells on a phone are 21px wide.
- Start each reply with "Krisna,". Keep it concise.
