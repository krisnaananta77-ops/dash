# Daily Progress: rules for Claude

Static dashboard plus Claude Code slash commands for logging study, exercise and career time. Contract: `docs/SPEC.md`. Decisions: `docs/DECISIONS.md`. How the parts fit: `docs/ARCHITECTURE.md`. Look, layout and copy: `docs/DESIGN.md` (read it before any UI change).

## Rules

1. Never edit `data/progress.json` by hand. Only `node scripts/cli.js` writes it. Always run `node scripts/validate.js` after any manual repair.
2. Privacy: the repo is public. Never log grades, health details or private links.
3. Dates and times are Asia/Jakarta, computed with `Intl`. Never use `toISOString()` (or `getTimezoneOffset`, or `new Date('YYYY-MM-DD')`) for local dates; the lint test fails if you do.
4. **Free-text normalisation.** When the user writes `log: ...`, `catat ...` or free Indonesian/English text instead of `/log`, rewrite it into the `/log` grammar (SPEC 4.1), then run `node scripts/cli.js log '<line>'`.
   - Map words to category aliases (`belajar`, `olahraga`, `karir`).
   - Convert "2 jam" to `2j`, "satu setengah jam" to `1.5h`, "30 menit" to `30`.
   - "kemarin" becomes `kemarin` as the first token after the duration.
   - Resolve subject words to the config aliases (`loss models` to `lm`).
   - Keep the user's wording for topic and notes. Never invent a subject, topic or duration.
   - If the category, duration or subject is missing or ambiguous, ask one short question instead of guessing.
   - Examples:
     - `log: belajar 2 jam loss models` becomes `/log study 2j lm`
     - `tadi pagi lari 30 menit capek` becomes `/log e 30 lari | capek`
     - `kemarin networking 45 menit sama alumni` becomes `/log c 45 kemarin networking - sama alumni`
5. Show cli output verbatim. Do not paraphrase numbers.
6. Code style: ES modules, no build step, libraries only from cdnjs at pinned versions.
7. Slash commands pass `$ARGUMENTS` as ONE single-quoted argument (escape `'` as `'\''`), because `|` in the study grammar would otherwise be a shell pipe.

## Project map

- `js/store.js`: pure data layer (dates, parsing, validation, merge, aggregation, export rows). No DOM, no Node APIs. Browser and Node both import it.
- `scripts/cli.js`: file I/O, text formatting, git, SheetJS export. Subcommands `log today week streak undo export sync validate`.
- `scripts/validate.js`: thin wrapper around `cli.js validate`.
- `data/progress.json`: the log (real data, starts empty). `data/config.json`: targets, subjects, aliases, weekly plan. `data/schema.md`: field reference.
- `.claude/commands/*.md`: the slash commands.
- `tests/run.js` and `tests/fixtures/sample-progress.json`: tests and the 10-entry sample (the only place sample data lives).
- `exports/` and `.cache/` (downloaded SheetJS) are gitignored.
- Browser UI (`index.html`, `css/`, `js/app.js`, `js/ui.js`, `js/charts.js`, `js/export.js`) is built separately.
- Sync (ADR-002): `js/cloud.js` (Supabase auth + REST over fetch, outbox, auto sync), `js/cloud-config.js` (public URL + anon key), `js/account.js` (Sync card), `supabase/schema.sql`, setup in `docs/SYNC_SETUP.md`.

## Running

- Tests: `node tests/run.js` (or `npm test`). Prints `PASS n/n`, exits 1 on any failure. The XLSX tests need `.cache/xlsx.full.min.cjs`; the first export downloads it from cdnjs and checks its SHA-512.
- Validate real data: `node scripts/validate.js`.
- Try a command on sample data without touching git: `node scripts/cli.js --data tests/fixtures/sample-progress.json --now 2026-12-05T12:00:00+07:00 --no-git today`.
