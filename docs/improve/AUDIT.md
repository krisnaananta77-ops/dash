# Dash audit, 2026-12-14 (v46, `6b2db0e`)

Baseline (in `docs/improve/before/`): tests 229/229 PASS, validate OK (0 entries). Lighthouse mobile, local: Performance 81, Accessibility 100, Best practices 100 (TBT 680 ms, render-blocking 660 ms). axe (WCAG 2.1 AA, 412 px, 8 states): 1 critical. Contrast on `--card-0`: `--muted` 5.89, `--ink-3` 5.74, `--ink-2` 8.83, accent 10.4 (all ≥ 4.5). Text under 12 px: none. No horizontal scroll at 412 or 1440. Hosts requested: self, cdnjs, Supabase, **fonts.googleapis.com, fonts.gstatic.com**.

## Problems

| # | P | Where | Problem (evidence) |
|---|---|---|---|
| 1 | P0 | `css/style.css:27` | `--light-hi: var(--light-hi)` refers to itself, so it is invalid. Hover on `.btn.primary`, `.btn.steel` and `.dw-save` (lines 269, 478, 538) sets an invalid background: the button loses its fill on hover |
| 2 | P1 | repo root | No CI: no `.github/workflows` |
| 3 | P1 | `index.html` head | No Content-Security-Policy |
| 4 | P1 | `index.html:13-15` | Figtree from Google Fonts: a third-party request on every load, breaks CLAUDE.md rule 6, part of the 660 ms render block, not offline |
| 5 | P1 | `index.html:28-33` | Nav is four icons only; the label is only in `aria-label`/`title` |
| 6 | P1 | `css/style.css:8` | Study `#7fa6e8` and Career `#8ecae6` are two light blues; in the week chart (Thu, Sat) they are hard to tell apart. Career is also the accent colour |
| 7 | P1 | `js/ui.js` heatmap | axe critical `aria-required-children` on `.heat-grid`. No month labels, no hover value, 6-step legend instead of Less … More. At 1440 px the 12×7 grid uses about half the card |
| 8 | P1 | `.chips.seg` | Segment buttons are 34 px tall (< 44): Plan Daily/Weekly, Plan Study/Career, Input History/Study & CV, History Category |
| 9 | P1 | `js/app.js:468` | Copy: "Plan your week" shows while Daily is selected; "Input your time" is vague; "Plan my day" (`index.html:91`) does not say it opens Plan. Today has no total for the day in the header |
| 10 | P2 | Input view | Data/export card comes before History, the thing used most; in test mode the "Pending 0" badge floats onto the Data card |
| 11 | P2 | `css/style.css:559` | `.tl-item` still has a gradient fill and a 24 px drop shadow; `.glow` cards keep a radial corner tint (lines ~495) |
| 12 | P2 | Today | "Today's goals 0/0 done" shows when nothing is planned; Brain dump and Today's plan counts wrap onto a second line at 412 px |
| 13 | P2 | `#dw-reset` | Reset is 41 px wide (< 44) |
| 14 | P2 | `docs/ARCHITECTURE.md` §3, §5, §7 | Still lists the focus length buttons and the Desktop timer button (removed in v46); token radii say 12/20/28, the CSS has 12/16/20 |
| 15 | P2 | `docs/handoff/` | 13 old handoffs, untracked; only `HANDOFF_latest.md` matters |
| 16 | P2 | names | Cards are still named `glow` (`.glow`, `.glow-row`, `.glow-num`, 18 CSS refs). Looks flat since v43; only the name is left |

## Suspects rejected

- `innerHTML` at `js/app.js:581`: a fixed string (icon, "New version", Reload). No user text. Safe.
- `user_state` last-write-wins: already written down in `docs/ARCHITECTURE.md` §4.
- `transition: all` and looping animations: none found.
- Contrast: every text role is above 4.5:1 on every surface.
- The SW warning in Playwright ("reading 'waiting'") comes from Playwright blocking SWs, not from the app.
- Split `css/style.css` (4.3): 839 lines with one `:root`. No real cost found, so I will skip it.

## Not checked yet

Live site, a real phone, offline start and the update prompt (to test in Phase 3), sign-in against Supabase.

## Direction

- **Product:** a personal log that turns focus sessions into study and career hours, on one person's phone and PC.
- **Character:** steady, exact, a little quiet.
- **World:** a study desk at night: desk lamp, stopwatch, ruled notebook.
- **Moments:** the running Focus timer (big figures, the one accent) and the This week chart (bars against the daily target).
- **Signature:** the daily target as one thin dashed line, the same in the Study/Career bars and the week chart.

## Plan for Phase 2 (one commit each, in this order)

1 → 2 → 3 + 4 (CSP after the font is self-hosted) → 5 → 6 → 8 + 13 → 7 → 9 + 12 → 10 → 11 + 16 → 14 + 15. After that: verify, push, report.
