---
description: Log a study, exercise or career session
argument-hint: <category> <duration> <details> [--yesterday | --date YYYY-MM-DD]
allowed-tools: Bash(node scripts/cli.js:*)
---

Run this command with the Bash tool:

    node scripts/cli.js log 'ARGS'

Here ARGS stands for the text of $ARGUMENTS; do not type the word ARGS and do not add angle brackets. The whole of ARGS sits inside ONE pair of single quotes. If ARGS itself contains a single quote, replace each such quote with the four characters '\'' (close the quote, a backslash, a quote, reopen the quote). Example: the text it's fine becomes 'it'\''s fine'. With no arguments, write two quotes with nothing between them.

Show the output verbatim. Do not edit data files yourself. If it exits non-zero, show the error and stop.

Free text: if the user wrote free text instead of the grammar (for example `log: belajar 2 jam loss models` or `catat lari 30 menit`), first convert it into the `/log` grammar using the free-text rules in CLAUDE.md (section "Free-text normalisation"), then run the command with the converted line. If the category, duration or subject is missing or ambiguous, ask one short question instead of guessing.
