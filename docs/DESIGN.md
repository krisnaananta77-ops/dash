---
version: alpha
name: Dash
description: A personal study log that turns focus sessions into Study and Career hours on one person's phone and PC. Dark only, steady and exact, a study desk at night. Quiet neutral chrome, one soft orange accent, and the color goes into two moments, the running timer and the study-hours calendar.
colors:
  primary: "#f0924a"
  on-primary: "#2a1405"
  neutral: "#131211"
  surface: "#1c1b19"
  surface-card: "#1c1b19"
  surface-sheet: "#211f1d"
  surface-tile: "#242321"
  surface-field: "#252422"
  track: "#2b2926"
  hairline: "rgba(255, 255, 255, 0.07)"
  border: "#2e2c29"
  on-surface: "#f1eee9"
  on-surface-2: "rgba(241, 238, 233, 0.72)"
  on-surface-3: "rgba(241, 238, 233, 0.56)"
  muted: "#a09a91"
  action: "#ece7df"
  action-hover: "#f8f5f0"
  on-action: "#1a1714"
  focus-ring: "#d9cfc2"
  study: "#f0924a"
  study-ink: "#f7c6a0"
  career: "#8fb0cf"
  career-ink: "#bdd2e6"
  up: "#b5dcbb"
  error: "#f28b94"
  error-bg: "#3a1d21"
typography:
  display-timer:
    fontFamily: Figtree
    fontSize: 4.5rem
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: -0.03em
    fontFeature: '"tnum" 1'
  display-stat:
    fontFamily: Figtree
    fontSize: 2.6rem
    fontWeight: 300
    lineHeight: 1.2
    letterSpacing: -0.02em
    fontFeature: '"tnum" 1'
  headline-view:
    fontFamily: Figtree
    fontSize: 2.8rem
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: -0.02em
  figure-md:
    fontFamily: Figtree
    fontSize: 1.7rem
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: -0.01em
    fontFeature: '"tnum" 1'
  headline-card:
    fontFamily: Figtree
    fontSize: 1.2rem
    fontWeight: 500
    lineHeight: 1.2
  body-lg:
    fontFamily: Figtree
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.45
  body-md:
    fontFamily: Figtree
    fontSize: 0.95rem
    fontWeight: 400
    lineHeight: 1.45
  label-md:
    fontFamily: Figtree
    fontSize: 0.85rem
    fontWeight: 600
    lineHeight: 1.2
  label-sm:
    fontFamily: Figtree
    fontSize: 0.75rem
    fontWeight: 500
    lineHeight: 1.25
rounded:
  xs: 8px
  sm: 12px
  md: 16px
  lg: 20px
  full: 999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  card-padding: 24px
  section-gap-phone: 24px
  section-gap-wide: 32px
  page-max-width: 1180px
  tap-target: 44px
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-exit:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
components:
  page:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
  sheet:
    backgroundColor: "{colors.surface-sheet}"
  caption:
    textColor: "{colors.on-surface-3}"
    typography: "{typography.label-sm}"
  list-divider:
    backgroundColor: "{colors.border}"
    height: 1px
  calendar-cell-empty:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.xs}"
  card:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: 24px
  tile:
    backgroundColor: "{colors.surface-tile}"
    rounded: "{rounded.sm}"
    padding: 16px
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.on-action}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
    height: 44px
    padding: 16px
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-field}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.sm}"
    height: 44px
    padding: 16px
  input:
    backgroundColor: "{colors.surface-field}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.sm}"
    height: 44px
  segment:
    backgroundColor: "{colors.surface-field}"
    textColor: "{colors.muted}"
    rounded: "{rounded.full}"
    height: 44px
  segment-selected:
    backgroundColor: "{colors.surface-tile}"
    textColor: "{colors.on-surface}"
  dock-tab:
    textColor: "{colors.on-surface-2}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    height: 44px
  dock-tab-active:
    textColor: "{colors.on-surface}"
  category-dot-study:
    backgroundColor: "{colors.study}"
    rounded: "{rounded.full}"
    size: 8px
  category-dot-career:
    backgroundColor: "{colors.career}"
    rounded: "{rounded.full}"
    size: 8px
  tag-study:
    textColor: "{colors.study-ink}"
    rounded: "{rounded.full}"
  tag-career:
    textColor: "{colors.career-ink}"
    rounded: "{rounded.full}"
  delta-up:
    textColor: "{colors.up}"
  delta-down:
    textColor: "{colors.error}"
  banner-error:
    backgroundColor: "{colors.error-bg}"
    textColor: "{colors.error}"
    rounded: "{rounded.sm}"
  focus-ring:
    backgroundColor: "{colors.focus-ring}"
    size: 3px
  timer-running:
    textColor: "{colors.primary}"
  progress-bar:
    backgroundColor: "{colors.hairline}"
    rounded: 3px
    height: 6px
---

# Dash design system

Source of truth for how Dash looks and reads. The values in the front matter mirror `css/style.css` `:root`; when the two disagree, fix one of them in the same commit. Written in the DESIGN.md format (Google Labs, alpha).

## Overview

Dash is a personal log for one student: a timer per subject, a daily plan, and the hours that add up to Study and Career. People open it many times a day, often on an Android phone, for a few seconds at a time. The interface has to read in one glance and then get out of the way.

- **Character:** steady, exact, a little quiet. It never cheers, never nags, never decorates.
- **World:** a study desk at night. Dark room, one desk lamp, a stopwatch, a ruled notebook. That world sets the warm charcoal surfaces, the lamp orange of the timer and Study, and the window blue of Career.
- **Moments:** the richness goes into two places only. The **total on Today** (big light figures, accent while running) and the **study-hours calendar** on Progress (a month shaded in the accent). Everything else is quiet chrome.
- **Signature:** the daily target as one thin dashed line. It appears in the week chart; when the Study and Career bars get a target mark, it uses the same dash.
- **Lessons taken from references** (not copied): from Linear, depth by a surface ladder and hairlines with no drop shadows on dark, and one accent used only for the main action, selection and focus. From Oura, daily numbers shown as calm figure cards with one clear comparison each.

## Colors

Dark only (`color-scheme: dark`). Surfaces are warm charcoal so the content carries the color. Reference: YPT (dark neutral screens, one orange, white figures), with the orange softened and the black lifted so long sessions stay easy on the eyes. Two hues in all: orange and a quiet blue.

- **Page (`neutral` #131211):** charcoal, not black.
- **Card (`surface-card` #1c1b19):** every card, one flat tone. Sheets and the dock sit one step lighter (`surface-sheet` #211f1d).
- **Tile (`surface-tile`) and field (`surface-field`):** figures, list items and inputs inside a card, one step lighter. In CSS they are white at 3.5% and 4% over the card (`--tile`, `--field`); the tokens hold the color they come out as on a card, so contrast checks read true.
- **Cream ink (`on-surface` #f1eee9):** never pure white. Secondary text `on-surface-2` (72%), quiet text `on-surface-3` (56%) and `muted` #a09a91. All are at least 5:1 on every surface.
- **Soft orange (`primary` #f0924a):** the one accent. Timer state, sync state, the calendar scale. Never a card fill or a background wash. The calendar steps are #46301f, #6a3f20, #8f4f22, #cb7638, then the accent.
- **Cream action (`action` #ece7df):** the primary button is a light ink button with dark text, not an orange one, so orange keeps meaning "time".
- **Categories:** Study `study` is the accent itself, Career `career` #8fb0cf is its blue counterpart, easy to tell apart with color blindness. Used only as an 8 px dot, a tag, a progress bar or a chart series. Exercise (sage #9cc7a4) shows only on old entries.
- **Meaning:** `up` sage for a gain, `error` rose for a drop or an error. Rose, not red or coral, so it never reads as the accent.

## Typography

One family: **Figtree**, self-hosted (`fonts/figtree-latin-wght-normal.woff2`, SIL OFL, variable weight). No second family.

- Weights 300 (big figures only), 400 and 500. 600 only for small labels and buttons. Never 700 or more.
- Hierarchy comes from size and ink color, not weight.
- Every number uses tabular figures (`font-variant-numeric: tabular-nums` on the body).
- Big figures shrink with the screen: the total on Today is `clamp(3.5rem, 7vw, 4.5rem)`, the calendar total 2.6rem; the tokens hold the largest step.
- Sentence case everywhere. No uppercase tracked labels, no italic, no negative tracking below `figure-md`.
- Nothing below 12 px (`label-sm`, 0.75rem).

## Layout

Mobile first; two columns from 900 px.

- **4 px grid.** Every margin, padding, gap and fixed height is a multiple of 4.
- **Page:** content capped at 1180 px, 16 px side padding plus safe areas.
- **Sections:** 24 px apart on phones, 32 px from 900 px. Space inside a card is always smaller than space between cards.
- **Cards:** 24 px padding. Tiles inside cards 16 px (12 px under 420 px).
- **Today:** date, total time today, one quiet line (week, streak, tasks), then a Study list and a Career list (two columns from 900 px). Nothing else: a first-time visitor should see what to tap.
- **Plan:** the planner, then Brain dump.
- **Progress:** Study hours (calendar left, totals right from 900 px), This week chart, This week vs last week, then At a glance + Streaks.
- **Input:** History first, Sync and Data last. On phones the History filters sit behind one row, "Filter and sort", that names what is on; from 701 px they are always open.
- **Header:** no bar. It has the page color, no line and no edge; content fades out under it. Logo at the left screen edge, running timer at the right (16 px in on phones, 32 px from 900 px), so the page reads as one full screen.
- **Navigation:** the four sections (Today, Plan, Progress, Input) in a dock with icon and text label. In the header on desktop, fixed at the bottom on phones (64 px tall, label under the icon).
- **Tap targets:** at least 44 × 44 px on touch screens. Calendar cells are 48 px high on phones and at least 44 px wide at 412 px.

## Elevation & Depth

Flat. Depth comes from the surface ladder (page → card → tile) and 1 px hairlines (`hairline`, white at 7%). No drop shadows on cards, no glow, no blur behind content. Two exceptions, both functional: the dock and the bottom sheet float over content and keep one soft neutral shadow so they read as above it.

## Shapes

Nested radii: an inner radius is the outer radius minus the padding between them, never under 4 px.

- `lg` 20 px: cards and the save sheet.
- `md` 16 px: tiles.
- `sm` 12 px: buttons, inputs, figure tiles.
- `xs` 8 px: calendar cells, small bits, bars, swatches.
- `full`: only real toggles and the dock (segments, dock tabs, round icon buttons). Not for cards or ordinary buttons.

## Motion & Micro-interaction

Motion explains a change; nothing moves for decoration and nothing loops.

- One easing curve, `cubic-bezier(0.22, 1, 0.36, 1)` (`--ease-out`). Feedback 150 ms, entering surfaces 250 ms, leaving 300 ms. Nothing longer.
- Animate `transform`, `opacity` and colors only. Never `width`, `height`, margins or `transition: all`.
- A press is a small scale-down (0.96). Segments and the dock slide one lens under the choice.
- At most one entrance on load: cards fade and rise a few pixels with a small stagger, capped at five.
- `prefers-reduced-motion: reduce` stops all of it.

## Voice & Content Strategy

- **Tone:** plain, calm, exact. No exclamation marks, no greeting, no praise ("Nice work"), no hype, no emoji.
- **Capitalization:** sentence case on headings, buttons, labels and tabs.
- **Terminology:** Study, Career (categories); subject (a Study item), activity (a Career item); task (a Plan item); timer (play and stop); Add missed time; Brain dump. One word per concept.
- **Buttons:** a verb that names the outcome: "Add time", "Save changes", "Open Plan", "Export XLSX".
- **Numbers carry their comparison:** "+1h 15m vs last week", "4 of 6 days". Time reads `1h 45m`, `45m`, `0m`; targets read `45m of 2h`; a running or timed row reads `0:45:12`; calendar cells `1:45`. Dates read `Sat 5 Dec`, with the year only when it is not this year.
- **Empty states** say what belongs there and the next step: "Nothing planned. Add a task in Plan."
- **Errors** say what happened and what to do, without apology.
- **Labels** have no trailing period. UI text stays English.

## Components

Built in plain HTML, CSS and ES modules (no framework). Class names in `css/style.css`:

- **Card** `.card`: flat charcoal surface, 1 px hairline, `rounded.lg`, 24 px padding. Header row `.card-head` with an `h2` and at most one action.
- **Timer group** `.tm-group` (Study, Career): an 8 px category dot before the title, "45m of 2h" with a pencil for the target, a 6 px bar, then the rows.
- **Timer row** `.tm-row`: 56 px, a 44 px round play button on the field surface, the name (wraps, never cut), time today, a ⋮ button. The running row changes only its button (solid accent, dark icon) and its time color. No row tint, glow or pulse.
- **Running timer** `.now`: name and clock at the right of the header while a timer runs, on every tab but Today. Quiet ink name, accent clock, 44 px target, opens Today. A long name is cut, never the clock.
- **Figure tile** `.sum-tile`, `.rv-tile`: label, figure, one comparison line, one quiet sub line. No icons, sparklines or mini charts inside.
- **Buttons** `.btn`: 44 px high, `rounded.sm`. One primary (`.btn.primary`, off-white) per view. Secondary is the field surface. Text buttons `.link-btn` still keep a 44 px target.
- **Segments** `.seg`, `.cat-chips`: a dark track with a sliding lens; the choice gets ink color and weight 600.
- **Dock** `.dock-bar .tab`: icon (20 to 22 px, 1.8 stroke, one line-icon set) plus text label.
- **Inputs:** field surface, 44 px, hairline that brightens on focus; errors in `error` under the field.
- **Lists** (`.rv-row`, history rows): one row height (44 px or more) per list, hairline dividers, numbers right-aligned.
- **Study-hours calendar** `.cal-cell`: day number and `h:mm`, five accent steps (`.l1` to `.l5`, dark ink on the last two), "Less … More" legend. The chosen day has a 2 px ink ring (with a dark gap inside it on the last two steps); today is underlined. In Week mode the seven counted days get a 1 px quiet ring. One tab stop, arrow keys move.
- **Time per subject** `.by-row`: an 8 px category dot, the name, the time, and a 6 px bar in the category color.
- **Focus ring:** 3 px `focus-ring` outline, 2 px offset, on every interactive element.

## Do's and Don'ts

- Do keep one accent; categories appear only as dots, bars and chart series.
- Do give every number a unit and, where it changes, a comparison.
- Do check every change at 412 px (Android PWA) and at 1440 px, and bump the version (`node scripts/bump-version.js`).
- Do set styles through `el.style` in JS; the CSP blocks `style=""` attributes.
- Don't add glow, glass, gradients between hues, colored shadows or background blobs.
- Don't add a second font family, weights of 700 or more, uppercase tracked labels or emoji.
- Don't use a pill radius on cards or ordinary buttons; buttons are `rounded.sm`.
- Don't add a stat tile that only decorates, or a second chart the same size as This week.
- Don't load fonts or scripts from a new host; only self, cdnjs (pinned, with SRI) and Supabase.
