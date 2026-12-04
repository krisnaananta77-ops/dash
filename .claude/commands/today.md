---
description: Show today (or another day): progress bars, plan ticks and entries
argument-hint: [--yesterday | kemarin | --date YYYY-MM-DD]
allowed-tools: Bash(node scripts/cli.js:*)
---

Run this command with the Bash tool:

    node scripts/cli.js today 'ARGS'

Here ARGS stands for the text of $ARGUMENTS; do not type the word ARGS and do not add angle brackets. The whole of ARGS sits inside ONE pair of single quotes. If ARGS itself contains a single quote, replace each such quote with the four characters '\'' (close the quote, a backslash, a quote, reopen the quote). Example: the text it's fine becomes 'it'\''s fine'. With no arguments, write two quotes with nothing between them.

Show the output verbatim. Do not edit data files yourself. If it exits non-zero, show the error and stop.
