# Stage 1 Spec: Daily Progress Dashboard

Status: draft for Opus review. Follows ADR-001 (`docs/DECISIONS.md`). Reference "today" in all examples: **2026-12-05 (Saturday)**.

## 0. Fixed decisions (do not change)

1. `js/store.js` is a pure ES module (no DOM, no Node APIs). Browser and Node both import it.
2. Slash commands are thin: each runs `node scripts/cli.js <subcommand> <args>`. `scripts/cli.js` (Node ESM) imports `../js/store.js`, does file I/O, validates, then `git add/commit/push`. Parsing is deterministic code. Only the free-text form ("log: belajar 2 jam loss models") is normalised by Claude into the `/log` grammar (rules in CLAUDE.md, section 9), then `cli.js` runs as usual.
3. `scripts/validate.js` and `cli.js` use the same `validateData` from store.js. `cli.js` never writes invalid data.
4. IDs: `<yyyymmdd>-<hhmmss>-<4 random base36 chars>`, Jakarta time, created once, never recomputed.
5. Streaks: a day counts for a category if it has more than 0 minutes. Overall streak = days where all three categories were logged. Today never breaks a streak.
6. Plan checklist ticks automatically from logged minutes. No stored tick state.
7. Static site, vanilla ES modules, no build step. Libraries only from cdnjs, pinned: Chart.js **4.4.1**: `https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js`, integrity `sha512-CQBWl4fJHWbryGE+Pc7UAxWMUMNMWzWxF4SQo9CgkJIN1kx6djDQZjh3Y8SZ1d+6I+1zze6Z7kHXO7q3UyZAWw==`. SheetJS **0.18.5**: `https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js`, integrity `sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA==`. Opus computed both hashes from the cdnjs files.

Additions this spec needs beyond the planned file list (flagged in the final report): `package.json` (`{"private":true,"type":"module"}`, so Node treats `.js` as ESM), `.gitignore` (`exports/`, `.cache/`), `.gitattributes` (`* text=auto eol=lf`, so JSON diffs stay clean on Windows), `tests/fixtures/sample-progress.json`, `tests/run.js`.

**Opus review notes (binding):**
- **Excel:** the sheets are `Log`, `Daily Summary` and `Weekly Summary` (R2). See 4.6.
- **Probable duplicates:** `/sync` skips probable duplicates but always lists them. Re-adding one on purpose is one `/log` away. `/log` itself never dedupes, because two identical sessions on one day are legitimate.
- **New subjects:** a new subject is added to `data/config.json` (name + aliases) and committed. `/log` then accepts it, with no code change.
- **Speed budget:** `cli.js log` must finish in under 3 s, including commit and push, on a normal connection. It does not run `git pull`, because it is the only writer.

## 1. Time and dates

Zone `Asia/Jakarta`, fixed UTC+7, no DST. Local dates are `YYYY-MM-DD` strings. **Forbidden for local dates:** `toISOString()`, `new Date('YYYY-MM-DD')`, `getTimezoneOffset()`, `getDate()/getDay()` and other local getters, `Date.parse` of date-only strings.

- Reading the clock: `new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jakarta', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'}).formatToParts(instant)` gives the Jakarta wall clock. `hourCycle:'h23'` is required (avoids "24:00").
- `createdAt` = `YYYY-MM-DDTHH:mm:ss+07:00` built from those parts plus the constant `OFFSET = '+07:00'`.
- Calendar arithmetic uses integers only, never `Date`:
  - `dayNumber(y,m,d)` (days since 1970-01-01): `y -= (m<=2); era=floor(y/400); yoe=y-era*400; doy=floor((153*(m+(m>2?-3:9))+2)/5)+d-1; doe=yoe*365+floor(yoe/4)-floor(yoe/100)+doy; return era*146097+doe-719468`.
  - `fromDayNumber(n)` is the inverse (Hinnant `civil_from_days`).
  - Weekday index with Mon=0: `((n % 7) + 7 + 3) % 7` (day 0 was a Thursday). Check: 2026-12-05 has n=20792 and index 5 (Sat).
- Weeks run **Monday to Sunday**. `weekStart(iso)` = `addDays(iso, -weekdayIndex(iso))`.
- Tests may inject the clock with `--now <ISO+07:00>`; `parseNowOverride` splits the string with a regex, no `Date`.
- Browser and CLI "today" must always come from `todayISO()`; no other source.

## 2. Data schema

### 2.1 `data/progress.json`

```json
{ "version": 1, "entries": [ /* Entry, ... */ ] }
```
Rules: `version` must be `1`. `entries` is an array (may be empty). No other top-level keys. Written with `JSON.stringify(data, null, 2) + "\n"`, entries stably sorted ascending by `createdAt` only, so entries with equal `createdAt` keep their file order and new entries are appended last (revision 1). A shipped real file starts as `{"version":1,"entries":[]}`.

### 2.2 Entry fields

Unknown fields are errors. A field that does not belong to the entry's category is an error. Strings are trimmed; newlines in notes become one space.

| Field | Type | Req. | Rule |
|---|---|---|---|
| `id` | string | all | `^\d{8}-\d{6}-[0-9a-z]{4}$`; the date part is a real date, time part is valid (00-23, 00-59, 00-59); unique in file; must equal `createdAt` date and time (digits only) |
| `date` | string | all | `^\d{4}-\d{2}-\d{2}$`, real calendar date (rejects 2026-02-30), not after today (Jakarta) |
| `category` | string | all | one of `study`, `exercise`, `career` |
| `minutes` | integer | all | JSON integer (not string, not 1.5), 1 to 1440 |
| `subject` | string | study: required | exactly one `subjects[].name` from config |
| `topic` | string | study: optional | 1-80 chars |
| `type` | string | exercise: required | 1-40 chars, lowercase, trimmed (e.g. `gym`, `run`). Free text; config aliases are only a convenience |
| `intensity` | string | exercise: optional | `low`, `med` or `high` |
| `activity` | string | career: required | exactly one `careerActivities[].id` from config |
| `output` | string | career: optional | a URL matching `^https?://\S+$`, max 300 chars |
| `notes` | string | all: optional | 1-280 chars (omit the key rather than store `""`) |
| `source` | string | all | `cli` or `browser` |
| `createdAt` | string | all | `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$`, real date and time |
| `sample` | boolean | optional | present and `true` only for test data; writers never emit `false` (validator tolerates it) |
| `deep` | boolean | study, career: optional | present and `true` only for sessions logged from the Deep Work timer (2026-12-05) |

`date` is the day the activity counts for. `createdAt` and `id` record when it was entered, so a backdated entry has an earlier `date` than its `id`. Validation messages are in 2.5.

### 2.3 Examples

```json
{"id":"20261205-084500-o5p6","date":"2026-12-05","category":"study","minutes":60,
 "subject":"Loss Models","topic":"Deductibles","notes":"Practice set A",
 "source":"cli","createdAt":"2026-12-05T08:45:00+07:00"}

{"id":"20261205-061500-q7r8","date":"2026-12-05","category":"exercise","minutes":30,
 "type":"run","intensity":"med","source":"browser","createdAt":"2026-12-05T06:15:00+07:00"}

{"id":"20261205-101000-s9t0","date":"2026-12-05","category":"career","minutes":45,
 "activity":"networking","output":"https://example.com/alumni-event","notes":"Coffee chat",
 "source":"cli","createdAt":"2026-12-05T10:10:00+07:00","sample":true}
```

### 2.4 `data/config.json` (full, with defaults)

```json
{
  "version": 1,
  "timezone": "Asia/Jakarta",
  "targets": { "study": 120, "exercise": 45, "career": 60 },
  "subjects": [
    { "name": "Loss Models",             "aliases": ["lm", "loss"] },
    { "name": "Life Insurance",          "aliases": ["li", "life"] },
    { "name": "Differential Equations",  "aliases": ["de", "pde", "diffeq"] },
    { "name": "Mathematical Statistics", "aliases": ["ms", "stat", "stats"] }
  ],
  "exerciseTypes": [
    { "name": "gym",   "aliases": ["weights", "angkat"] },
    { "name": "run",   "aliases": ["lari", "jogging"] },
    { "name": "walk",  "aliases": ["jalan"] },
    { "name": "swim",  "aliases": ["renang"] },
    { "name": "bike",  "aliases": ["sepeda", "cycling"] }
  ],
  "careerActivities": [
    { "id": "internship-application", "aliases": ["intern", "internship", "magang", "lamaran", "apply"] },
    { "id": "case-competition",       "aliases": ["case", "comp", "kompetisi"] },
    { "id": "equity-research",        "aliases": ["er", "equity", "research"] },
    { "id": "cv",                     "aliases": ["resume"] },
    { "id": "networking",             "aliases": ["net", "nw"] }
  ],
  "plan": {
    "mon": [{"category":"study","subject":"Loss Models","minutes":90},{"category":"exercise","minutes":45},{"category":"career","minutes":30}],
    "tue": [{"category":"study","subject":"Life Insurance","minutes":90},{"category":"exercise","minutes":30},{"category":"career","minutes":30}],
    "wed": [{"category":"study","subject":"Differential Equations","minutes":90},{"category":"career","minutes":60}],
    "thu": [{"category":"study","subject":"Mathematical Statistics","minutes":90},{"category":"exercise","minutes":45},{"category":"career","minutes":30}],
    "fri": [{"category":"study","subject":"Loss Models","minutes":60},{"category":"study","subject":"Life Insurance","minutes":60},{"category":"exercise","minutes":30}],
    "sat": [{"category":"study","subject":"Loss Models","minutes":60},{"category":"exercise","minutes":45},{"category":"career","minutes":45}],
    "sun": [{"category":"study","minutes":60},{"category":"exercise","minutes":30}]
  }
}
```

| Field | Type | Req. | Rule |
|---|---|---|---|
| `version` | integer | yes | `1` |
| `timezone` | string | yes | must be `"Asia/Jakarta"` (the `+07:00` constant depends on it) |
| `targets` | object | yes | exactly keys `study`, `exercise`, `career`; integers 1-1440 |
| `subjects` | array | yes | 1+ items `{name:string 1-80, aliases:string[]}`; names unique case-insensitively |
| `exerciseTypes` | array | optional | `{name, aliases}`; lowercase; unknown types are still accepted when logging |
| `careerActivities` | array | yes | 1+ items `{id, aliases}`; `id` matches `^[a-z0-9-]+$` |
| `plan` | object | yes | exactly keys `mon`..`sun`; each an array (may be empty) of `{category, subject?, minutes}`; `subject` only when category is `study` and must be a configured subject; `minutes` integer 1-1440 |

Alias rules: aliases are lowercase `[a-z0-9]+`; every alias and name/id within one list is unique (compare case-insensitively with spaces and hyphens removed). Changing a subject name or activity id invalidates old entries; the owner must migrate them first.

### 2.5 Validator output (`scripts/validate.js`)

Checks: schema above, unique ids, date format and calendar validity, minutes integer 1-1440, category enum, no future dates, plus config rules. Flags: `--data <path>`, `--config <path>`, `--now <ISO>`. Output and exit codes:

```
OK: 10 entries, 6 dates, config valid.                      (exit 0)
```
```
data/progress.json entries[3].minutes: must be an integer 1-1440 (got 0)
data/progress.json entries[5].date: 2026-12-06 is in the future (today is 2026-12-05)
data/progress.json entries[7].id: duplicate id 20261202-080000-e5f6 (also entries[2])
FAILED: 3 errors.                                           (exit 1)
```
If any `sample:true` entry exists in the real data file, print `WARN: N sample entries present` to stderr (exit stays 0).

## 3. Duration grammar and parsing

```
duration   := minutes | hm | decimal
minutes    := DIGITS [ "m" | "min" ]
hm         := DIGITS ("h" | "j") [ DIGITS ]        ; trailing digits are minutes, 0-59 (1-2 digits)
decimal    := DIGITS ("." | ",") DIGITS ("h" | "j") ; also plain "2h"/"2j" via hm
```
**Unit word (revision 1):** plain digits may be followed by a separate unit token, which joins the duration: `jam menit min mins minute minutes h hour hours`, case-insensitive. So `2 jam` = 120, `30 menit` = 30, `2 hours` = 120, and `/log s 2 jam lm` gives Loss Models 120.

Input is lowercased first. Decimal hours are converted with `Math.round(h * 60)`. A trailing-digit minute part of 60 or more is invalid. After parsing, the result must be an integer 1-1440.

| Input | Minutes | Input | Minutes |
|---|---|---|---|
| `90` | 90 | `1h` | 60 |
| `90m` | 90 | `0.5h` | 30 |
| `1h30` | 90 | `1,5j` | 90 |
| `1.5h` | 90 | `24h` | 1440 |
| `2j` | 120 | `45min` | 45 |
| `1j30` | 90 | `0.75h` | 45 |

Rejected: `0`, `0m`, `0h` -> range error (got 0); `1441`, `25h` -> range error (got 1441 / 1500); `1h60`, `1j75`, `abc`, `-5`, `1.5.2h`, `90x`, `` -> "cannot read duration".

## 4. Command grammar

All commands run via `node scripts/cli.js <sub> '<raw argument line>'`. **Quoting rule:** the slash-command file must pass the raw `$ARGUMENTS` as ONE single-quoted shell argument (escape `'` as `'\''`), because `|` in the study grammar would otherwise be a shell pipe. `cli.js` joins `argv` after the subcommand with single spaces to rebuild the line. Global flags (placed before the quoted line, never user-typed): `--data <path>` (default `data/progress.json`), `--config <path>`, `--now <ISO+07:00>`, `--no-git`. Every error prints `ERROR: ...` to stderr, changes nothing, exits 1. Success exits 0.

Git step for writes (`log`, `undo`, `sync`): `git add data/progress.json`, `git commit -m "<message>"`, `git push`. On success the last output line is `Committed and pushed: <message>`. If push fails: `WARN: committed locally but push failed (<git message>). Run: git push` (exit 0). With `--no-git`: `Git skipped (--no-git).` No commit happens when nothing changed.

### 4.1 `/log`

```
log        := category WS duration [ WS rest ]
category   := study | exercise | career          ; case-insensitive aliases below
rest       := { datetok WS } body { WS flag }
datetok    := "kemarin"                          ; only valid as FIRST token of rest
flag       := "--yesterday" | "--date" WS ISODATE
body       := study_body | exercise_body | career_body
study_body    := SUBJECT [ SEP TOPIC ] [ "|" NOTES ]
exercise_body := TYPE_WORDS [ INTENSITY ] [ "|" NOTES ]     ; INTENSITY may sit anywhere before "|"
career_body   := ACTIVITY [ SEP NOTES_AND_URL ]
SEP        := " - " | " – " | " — "              ; spaces required, so "internship-application" is safe
```

Category aliases: study = `study`, `s`, `belajar`; exercise = `exercise`, `e`, `olahraga`; career = `career`, `c`, `karir`, `karier`.

**Revision 1 rules (override the details below where they differ):**
- **Normalised names:** subjects, activities and exercise types are matched in lowercase with spaces, hyphens and underscores removed. So `case competition`, `Case-Competition` and `casecompetition` all resolve to `case-competition`, and `loss models` resolves to Loss Models.
- **Implicit split (study, career):** with no ` - `, the longest leading word sequence that resolves becomes the subject or activity, and the rest becomes the topic or notes. `s 60 lm aggregate loss ch.9` gives Loss Models with topic "aggregate loss ch.9". `c 60 case competition market sizing` gives case-competition with notes "market sizing". `s 30 lm-ch9` is still an error.
- **Exercise:** the type is the longest leading match against configured types, aliases or names. If nothing matches, the type is the first word. The remaining non-intensity words become notes, placed before any `|` notes and joined with ` | `. `e 45 gym push day` gives gym with notes "push day". `e 40 badminton doubles` gives badminton with notes "doubles".

Parse order (first failure is reported, in this order): category, duration, date flags, category-specific body, length checks.

1. Split off the first two whitespace tokens (category, duration); the remainder is `rest` (original spacing kept inside notes).
2. Date: if `rest` begins with token `kemarin` it is removed and means yesterday. `--yesterday` and `--date <v>` are removed wherever they appear as whole tokens. Using two of the three is an error (`conflicting date options`). No flag means today. Date = `todayISO(now)` (or `addDays`).
3. Category-specific split:
   - **study:** split at the first `|` into `left | notes`. Split `left` at the first SEP into `subject - topic`. `subject` is resolved case-insensitively against canonical names and aliases (`lm` -> Loss Models). Subject is required; topic and notes are optional.
   - **exercise:** split at the first `|` into `left | notes`. Tokens of `left` equal to `low med high ringan sedang berat` are removed and set intensity (`ringan`->low, `sedang`->med, `berat`->high); two different intensity words is an error. Remaining words joined with one space, lowercased, are the type; each word-sequence matching a config alias/name maps to the canonical name (`lari` -> run), otherwise it is used as written. Type is required; intensity optional.
   - **career:** first extract URLs with `https?://[^\s<>"]+`, stripping trailing `.,;:)`. The first URL becomes `output`; any further URLs stay in notes; the URLs are cut from the text and whitespace collapsed. Then split at the first SEP into `activity - notes`. `activity` resolves against ids and aliases (`intern` -> internship-application). A `|` in career text is ordinary notes text.
   - URLs are only extracted for career. In study and exercise they stay in notes.
4. Build the entry with `makeEntry` (`source:"cli"`, id/createdAt from `now`), run `validateData` on the would-be file, write, commit.

Success output (4 lines):
```
Logged <category> <minutes>m: <describe(entry)> (<date>)
  id <id>
  <Today|date> <category>: <dayTotal>/<target> min (<pct>%)
Committed and pushed: log: <category> <minutes>m <label> <date>
```
`describe(entry)`: study `Subject[ - topic][ | notes]`; exercise `type[ (intensity)][ | notes]`; career `activity[ - notes][ <url>]`. `label` in the commit message is subject, type or activity. `pct = floor(x+0.5)` of `100*total/target`. The third line says `Today` when date equals today, else the date.

Examples (clock 2026-12-05T08:45:00+07:00, empty log for the day unless noted):

| # | Input | Entry written | Output (lines 1 and 3) |
|---|---|---|---|
| 1 | `/log study 60 lm - Deductibles` | study, Loss Models, topic Deductibles, 60 | `Logged study 60m: Loss Models - Deductibles (2026-12-05)` / `  Today study: 60/120 min (50%)` |
| 2 | `/log belajar 1j30 de - Laplace transforms \| exam prep` | study, Differential Equations, 90, notes "exam prep" | `Logged study 90m: Differential Equations - Laplace transforms \| exam prep (2026-12-05)` |
| 3 | `/log e 45 gym high` | exercise, type gym, intensity high | `Logged exercise 45m: gym (high) (2026-12-05)` / `  Today exercise: 45/45 min (100%)` |
| 4 | `/log olahraga 30 lari ringan \| pagi` | exercise, type run, intensity low, notes "pagi" | `Logged exercise 30m: run (low) \| pagi (2026-12-05)` |
| 5 | `/log c 1.5h intern - tailored CV https://example.com/job/1` | career, internship-application, 90, notes "tailored CV", output URL | `Logged career 90m: internship-application - tailored CV <https://example.com/job/1> (2026-12-05)` |
| 6 | `/log karir 20 cv https://example.com/cv.pdf` | career, cv, output URL, no notes | `Logged career 20m: cv <https://example.com/cv.pdf> (2026-12-05)` |
| 7 | `/log s 2j ms --yesterday` | study, Mathematical Statistics, 120, date 2026-12-04 | `Logged study 120m: Mathematical Statistics (2026-12-04)` / `  2026-12-04 study: 120/120 min (100%)` |
| 8 | `/log c 45 kemarin networking - alumni call` | career, networking, 45, date 2026-12-04 | `Logged career 45m: networking - alumni call (2026-12-04)` |
| 9 | `/log study 60 li - Premiums --date 2026-12-03` | study, Life Insurance, date 2026-12-03 | `Logged study 60m: Life Insurance - Premiums (2026-12-03)` |

Commit message for example 1: `log: study 60m Loss Models 2026-12-05`.

**Errors** (exact text; stderr, exit 1, nothing written):

| Condition | Message |
|---|---|
| fewer than 2 tokens | `ERROR: usage: /log <category> <duration> <details> [--yesterday \| --date YYYY-MM-DD]` |
| unknown category (`/log xyz 30 lm`) | `ERROR: unknown category "xyz". Use study (s, belajar), exercise (e, olahraga) or career (c, karir).` |
| unreadable duration (`/log s abc lm`) | `ERROR: cannot read duration "abc". Use 90, 90m, 1h30, 1.5h, 2j or 1j30.` |
| duration out of range (`/log s 0 lm`, `/log s 25h lm`) | `ERROR: duration must be 1-1440 minutes (got 0).` / `(got 1500)` |
| future date (`--date 2026-12-06`) | `ERROR: date 2026-12-06 is in the future (today is 2026-12-05).` |
| bad date (`--date 2026-02-30`, `--date x`) | `ERROR: invalid date "2026-02-30". Use a real calendar date as YYYY-MM-DD.` |
| `--date` with no value | `ERROR: --date needs a value (YYYY-MM-DD).` |
| two date options | `ERROR: conflicting date options; use only one of --date, --yesterday, kemarin.` |
| unknown subject (`/log s 30 lossmodel`) | `ERROR: unknown subject "lossmodel". Did you mean "Loss Models"? Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.` |
| unknown subject, nothing close | `ERROR: unknown subject "xyz". Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.` |
| study without subject | `ERROR: study needs a subject. Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.` |
| unknown activity (`/log c 30 netwrking`) | `ERROR: unknown career activity "netwrking". Did you mean "networking"? Valid: internship-application, case-competition, equity-research, cv, networking.` |
| exercise without type (`/log e 30 high`) | `ERROR: exercise needs a type (for example gym or run).` |
| two intensities | `ERROR: more than one intensity given (low, high). Use one of low, med, high, ringan, sedang, berat.` |
| text too long | `ERROR: notes are 300 characters; the maximum is 280.` (same pattern for topic 80, type 40) |
| safety net | `ERROR: refusing to write invalid data:` followed by the validator lines |

"Closest" matching: lowercase the input and every candidate (names, aliases, ids) with spaces and hyphens removed; first try a prefix match (input length >= 3); otherwise Levenshtein distance; accept when distance <= `max(2, floor(len/3))`; ties go to config order; suggest the canonical name of the winner.

### 4.2 `/today [date-option]`

```
today := "" | "--yesterday" | "kemarin" | "--date" ISODATE
```
Shows one day (default today). Future date -> the same future-date error. Output (day = Sat 2026-12-05 with the sample data):
```
Today  Sat 2026-12-05
study     [##########..........]  60/120 min  50%
exercise  [#############.......]  30/45  min  67%
career    [###############.....]  45/60  min  75%
Total: 135 min

Plan (sat):
[x] study     Loss Models               60/60  min
[ ] exercise  any                       30/45  min
[x] career    any                       45/45  min
Plan: 2/3 done

Entries (3):
  06:15 exercise   30m  run (med)
  08:45 study      60m  Loss Models - Deductibles
  10:10 career     45m  networking - Coffee chat <https://example.com/alumni-event>
```
Formats: header `Today` (or `Day` for other dates) + two spaces + `Ddd YYYY-MM-DD`. Bar line: `label.padEnd(10) + "[" + bar + "] " + logged.padStart(3) + "/" + target.padEnd(3) + " min " + pct.padStart(3) + "%"`; bar = 20 chars, `#` x `min(20, round(pct/100*20))` then `.`; percent is not capped. Plan line: `[x]` or `[ ]` + space + category.padEnd(9) + space + (subject or `any`).padEnd(24) + space + logged.padStart(3) + "/" + minutes.padEnd(3) + " min". Entry line: `  HH:MM` (from `createdAt`) + space + category.padEnd(9) + minutes.padStart(4) + `m  ` + describe(). Entries sorted by `(createdAt, id)`. Empty day: bars at 0, `Total: 0 min`, and `Entries: none yet.`; an empty plan prints `Plan (sun): none.` Plan rule: item is done when the day's logged minutes for that category (and subject, if given) is >= item minutes. Items are checked independently; minutes are not shared out between items.

Examples: `/today`; `/today kemarin` (header `Day  Fri 2026-12-04`); `/today --date 2026-12-02`; `/today --date 2026-12-09` -> future-date error.

### 4.3 `/week [last | ISODATE]`

Shows the Monday-Sunday week containing today (default), the week before (`last`), or the week containing the date. Expected output for the default week (sample data, today 2026-12-05):
```
Week 2026-11-30 .. 2026-12-06 (Mon-Sun)
           study exercise career  total
Mon 11-30      0        0      0      0
Tue 12-01      0        0      0      0
Wed 12-02    120       45      0    165
Thu 12-03     90        0     30    120
Fri 12-04     75        0      0     75
Sat 12-05     60       30     45    135
Sun 12-06      -        -      -      -
Total        345       75     75    495
Target       840      315    420   1575
% of tgt     41%      24%    18%    31%
vs last week, same days (2026-11-23 .. 2026-11-28): 50 min, +445 (+890%)
Most-studied subject: Loss Models 180 min (52% of study)
Days missed (nothing logged, Mon..yesterday): 2 (Mon 11-30, Tue 12-01)
```
(The exact column widths are: label.padEnd(10), then study padStart(6), exercise padStart(9), career padStart(7), total padStart(7); the first column header is blank. The `Target` row is daily targets x 7: 840, 315, 420, 1575. `% of tgt` = round(total/target), with `%` appended before padding.)

Rules:
- Days after today print `-` and are excluded from totals and from "days missed".
- Comparison window: for the week containing today, the first k days of each week where k = weekday index of today + 1 (here Mon..Sat = 6 days); otherwise the full previous week. Delta = this - last; pct = `round(delta/last*100)` with sign; if last = 0 print `(new)` when this > 0 or `(0%)` when both 0.
- Most-studied subject: highest study minutes in the whole week; ties go alphabetically; none -> `Most-studied subject: none`. Percent = round(subject/studyTotal*100).
- Days missed: days from Monday to `min(yesterday, Sunday)` with 0 total minutes; today is never counted. `0` prints `Days missed: 0`.

`/week last` (week 2026-11-23 .. 2026-11-29): rows Sat 11-28 = study 50, total 50; Sun 11-29 = exercise 30, total 30; other days 0; `Total 50 30 0 80`; `% of tgt 6% 10% 0% 5%`; `vs previous week (2026-11-16 .. 2026-11-22): 0 min, +80 (new)`; `Most-studied subject: Mathematical Statistics 50 min (100% of study)`; `Days missed (nothing logged, Mon..yesterday): 5 (Mon 11-23, Tue 11-24, Wed 11-25, Thu 11-26, Fri 11-27)`.
Examples: `/week`; `/week last`; `/week 2026-11-24` (same as last); `/week 2026-12-30` -> future week: error `ERROR: week of 2026-12-30 has not started (today is 2026-12-05).`

### 4.4 `/streak [study | exercise | career | all]`

Output (sample data, today logged):
```
Streaks as of 2026-12-05
study     current 4   longest 4
exercise  current 1   longest 1
career    current 1   longest 1
all       current 1   longest 1
```
Line format: `label.padEnd(9) + " current " + cur.padEnd(3) + " longest " + longest`. `all` = days with all three categories. `current` = consecutive days ending today if today qualifies, else ending yesterday (today never breaks a streak; if yesterday also fails, 0). `longest` = longest run in the whole log over days <= today. When `current > 0` and today does not yet qualify, append `  (today not logged yet)`.

Example, same data with the three 2026-12-05 entries removed:
```
Streaks as of 2026-12-05
study     current 3   longest 3  (today not logged yet)
exercise  current 0   longest 1
career    current 0   longest 1
all       current 0   longest 0
```
Examples: `/streak`; `/streak study` (header plus one line); `/streak all`; `/streak sleep` -> `ERROR: unknown streak "sleep". Use study, exercise, career or all.`

### 4.5 `/undo`

Removes the entry with the greatest `createdAt` (ties: the one appended last in the file, revision 1), whichever its `source`, `date` or `sample` value. Takes no arguments (`/undo x` -> `ERROR: /undo takes no arguments.`). Output:
```
Removed: 20261205-101000-s9t0  2026-12-05 career 45m  networking - Coffee chat <https://example.com/alumni-event>
Committed and pushed: undo: remove 20261205-101000-s9t0
```
Empty log: `Nothing to undo: the log is empty.` (stdout, exit 0, no commit). Examples: undo once; undo twice (second removes the next latest by createdAt, not by date); undo after `/sync` (removes the latest createdAt even if it came from the browser); undo on empty log.

### 4.6 `/export [xlsx | csv] [--from ISODATE] [--to ISODATE]`

Writes to `exports/` (gitignored, never committed or pushed). Default writes both. Names: `exports/progress-<yyyymmdd>-<hhmmss>.xlsx|csv` (Jakarta now).
```
Wrote exports/progress-20261205-120000.xlsx (10 entries; sheets: Log 10 rows, Daily Summary 8 rows, Weekly Summary 2 rows)
Wrote exports/progress-20261205-120000.csv (10 entries)
```
- CSV: UTF-8 with BOM, CRLF, RFC 4180 quoting, header and column order `id,date,category,minutes,subject,topic,type,intensity,activity,output,notes,source,createdAt,sample` (empty cell when absent). Rows sorted by `(date, createdAt)`.
- XLSX has exactly three sheets, in this order (R2, set by Opus review):
  - `Log`: the same columns as the CSV, one row per entry. `minutes` is a number; `sample` is TRUE or empty.
  - `Daily Summary`: `date, weekday, study, exercise, career, total, study_target_met, exercise_target_met, career_target_met`, with **every** date from the first entry's date to the last (zero rows included). For the fixture that is 2026-11-28..2026-12-05, so 8 rows.
  - `Weekly Summary`: `week_start (Mon), week_end, study, exercise, career, total, days_logged, days_all_three`, covering every week from the first entry's week to the last. For the fixture that is 2026-11-23 and 2026-11-30, so 2 rows, with totals 80 and 495.
  - Numbers are numeric cells, not text. `--from/--to` filter the entries first, and the summaries are built from the filtered set.
- `toCsv`, `entriesToRows`, `dailyRows`, `weeklyRows` are pure and live in store.js. The browser and the CLI build the workbook from the same three row arrays. XLSX needs SheetJS: browser uses the cdnjs global; `cli.js` downloads the same pinned `xlsx.full.min.js` once to `.cache/xlsx.full.min.cjs`, verifies its SRI hash against a constant, and loads it with `createRequire`. Message on first use: `Downloading SheetJS <XLSX_VERSION> from cdnjs...`. Failure: `ERROR: cannot download SheetJS from cdnjs (<reason>). CSV written; XLSX skipped.` (exit 1).
- Errors: `/export pdf` -> `ERROR: unknown export format "pdf". Use xlsx or csv.`; empty range -> `ERROR: no entries in range.`
Examples: `/export`; `/export csv`; `/export xlsx --from 2026-12-01`; `/export csv --to 2026-11-30`.

### 4.7 `/sync [path]`

Merges a browser "pending" download into `progress.json`. Without `path`, uses the newest `pending-*.json` in the user's Downloads folder and prints its name. Pending file format: `{"version":1,"exportedAt":"<createdAt-format>","entries":[Entry,...]}`.

Algorithm: read file, `JSON.parse`, check shape, validate every incoming entry with `validateEntry` (same rules as 2.2). If anything is invalid, abort the whole sync (nothing written). Then for each incoming entry in file order:
1. same `id` as an existing or already-added entry -> skip as `duplicate`;
2. else same `date + category + minutes + (subject|type|activity) + notes` (missing notes = empty) as an existing or already-added entry -> skip as `probable duplicate`;
3. else add (keeping `source`, `createdAt`, `sample` as in the file).
Then sort, validate the whole file, write, commit `sync: +N entries from <file name>` (no commit when N = 0).

Output:
```
Sync: 3 entries read from pending-20261205-120000.json
  added      20261205-120500-a1b2  2026-12-05 study 30m Loss Models
  duplicate  20261205-084500-o5p6  (same id)
  probable   20261205-130000-c3d4  2026-12-05 study 60m Loss Models (same as 20261205-084500-o5p6)
Added 1, skipped 2 (1 duplicate id, 1 probable duplicate).
Committed and pushed: sync: +1 entries from pending-20261205-120000.json
```
Nothing new: `Added 0, skipped 3 (3 duplicate id, 0 probable duplicate).` then `Nothing new to add.` (exit 0, no commit).

Errors:
| Condition | Message |
|---|---|
| no file found | `ERROR: no pending file given and none found in <Downloads>. Usage: /sync <path>` |
| missing file | `ERROR: cannot read "<path>": file not found.` |
| invalid JSON | `ERROR: cannot parse "<path>" as JSON (<engine detail>). Nothing was changed.` |
| wrong shape | `ERROR: "<path>" is not a pending file: expected {"version":1,"entries":[...]}. Nothing was changed.` |
| invalid entries | `ERROR: <path> has N invalid entries; nothing was changed:` then lines `  entries[i].field: message` |

Examples: `/sync C:/Users/me/Downloads/pending-20261205-120000.json`; `/sync` (auto); same file twice; file with a probable duplicate.

## 5. File plan

Types used below: `Category = 'study'|'exercise'|'career'`; `Entry` (2.2); `Config` (2.4); `Totals = {study:number, exercise:number, career:number, total:number}`; `Result<T> = {ok:true, value:T} | {ok:false, error:string}`; `Err = {path:string, message:string}`.

### `js/store.js` (pure, no DOM/Node)
Responsibility: constants, dates, ids, parsing, validation, merge, aggregation, streaks, export rows. Exports:
```js
export const TZ, OFFSET, CATEGORIES, INTENSITIES, WEEKDAYS /* ['mon'..'sun'] */, DEFAULT_CONFIG;
// dates
/** @param {Date} [instant] @returns {{date:string,time:string,iso:string}} Jakarta wall clock via Intl */
export function jakartaNow(instant);
export function todayISO(instant);                 // -> 'YYYY-MM-DD'
export function parseNowOverride(s);               // -> {date,time,iso}|null (regex only)
export function isValidISODate(s);                 // format + calendar check, integer math
export function dayNumber(iso); export function fromDayNumber(n);
export function addDays(iso, n); export function diffDays(a, b);
export function weekdayIndex(iso);                 // Mon=0
export function weekdayKey(iso);                   // 'mon'..'sun'
export function weekStart(iso); export function dateRange(from, to); // inclusive
// ids and entries
export function randBase36(len, rng = Math.random);
export function makeId(nowIso, rng);               // 'yyyymmdd-hhmmss-xxxx'
/** @param {{category:Category,minutes:number,date:string,subject?:string,topic?:string,type?:string,intensity?:string,activity?:string,output?:string,notes?:string}} f
 *  @param {{iso:string}} now @param {'cli'|'browser'} source @returns {Entry} */
export function makeEntry(f, now, source, rng);
// parsing
export function parseDuration(text);               // -> Result<number> (minutes, range-checked)
export function resolveAlias(text, list, key);     // -> canonical name or null
export function closestMatch(text, candidates);    // -> string|null
export function levenshtein(a, b);
/** @returns {Result<{entry:Entry}>} deterministic /log grammar of section 4.1 */
export function parseLogLine(line, config, now);
export function normalizeNotes(s);
// validation
export function validateEntry(e, ctx);             // ctx={config,today} -> Err[]
export function validateData(data, ctx);           // -> {ok:boolean, errors:Err[]}
export function validateConfig(cfg);               // -> Err[]
// data ops (immutable: return new objects)
export function sortEntries(entries);
export function fingerprint(e);                    // date|category|minutes|subject/type/activity|notes
export function mergeEntries(data, incoming, ctx); // -> {data, added:Entry[], skipped:{entry,reason:'duplicate'|'probable',of:string}[]}
export function removeLast(data);                  // -> {data, removed:Entry|null}
export function combine(committed, pending);       // union by id, for the browser view
// aggregation
export function totalsByDate(entries);             // -> Map<string,Totals>
export function dayTotals(entries, date);          // -> Totals
export function planStatus(entries, date, config); // -> {item, logged, done}[]
export function weekReport(entries, anchor, today, config); // days[], totals, targets, compare, topSubject, missed
export function streaks(entries, today);           // -> {study,exercise,career,all:{current,longest,todayLogged}}
export function heatLevel(total, targetSum);       // ratio 0 ->0; <.25 ->1; <.5 ->2; <1 ->3; >=1 ->4
export function heatCells(entries, today, weeks = 12, config); // Mon-start columns ending in current week
export function roundHalfUp(x);                    // Math.floor(x + 0.5)
// export rows
export const ENTRY_COLUMNS;
export function entriesToRows(entries); export function dailyRows(entries); export function toCsv(rows);
```

### `scripts/cli.js` (Node ESM)
Responsibility: argv parsing, file I/O, text formatting (bars, tables), git, SheetJS download. Subcommands `log today week streak undo export sync validate`. Imports only `../js/store.js` and node built-ins. Signatures:
```js
async function main(argv)                 // returns exit code
function parseGlobals(argv)               // {flags:{data,config,now,noGit}, sub, line}
function readJson(path)                   // throws with the messages of 4.7 style
function writeDataSafely(path, data, ctx) // validateData first; refuse and print on failure
function gitCommitPush(paths, message, {noGit}) // returns {committed:boolean, pushed:boolean, warn?:string}
function formatToday(report) / formatWeek(report) / formatStreaks(s) / describeEntry(e)
async function loadSheetJs()              // .cache download + SRI check
```

### `scripts/validate.js`
`node scripts/validate.js [--data p] [--config p] [--now ISO]`. Loads both files, calls `validateConfig` and `validateData`, prints per 2.5, exits 0 or 1. Thin wrapper; no logic of its own.

### `js/app.js`
Bootstrap and state. Loads `data/config.json` and `data/progress.json` with relative URLs and `{cache:'no-store'}` (works under the project-site subpath). Holds `state = {config, committed, pending, filters}`. Pending storage: key `dp.pending.v1` = `{"version":1,"entries":[...]}`; key `dp.last.v1` = last category/subject/type/activity/minutes. Corrupt JSON in localStorage: copy the raw string to `dp.pending.corrupt.<yyyymmddhhmmss>`, start empty, show a warning toast. On load, entries in pending whose `id` now exists in committed data are dropped (this is how pending clears after a sync deploys). Exports `init()`, `loadPending()`, `savePending(entries)`, `addPending(entry)`, `removePending(id)`, `render()`. `render()` recomputes every panel from `combine(committed, pending)`. Data fetch failure shows an error banner and leaves pending usable.

### `js/ui.js`
DOM rendering and events, no business logic. Exports `renderToday(el, report)`, `renderStreaks(el, s)`, `renderInsights(el, report)`, `initQuickAdd(form, config, onSubmit)`, `renderTable(el, entries, filters, pendingIds)`, `renderPendingBar(el, count)`, `toast(msg, kind)`. Quick-add uses `parseDuration` and `validateEntry` from store.js; shows field errors inline (text, `aria-live="polite"`, not colour only).

### `js/charts.js`
`renderWeekChart(canvas, report)`: Chart.js stacked bar, one bar per day Mon-Sun, series study/exercise/career, y in minutes, a dashed line at the daily total target. If `window.Chart` is missing, replace the canvas with a text table. `renderHeatmap(el, cells)`: no library; CSS grid, 7 rows (Mon-Sun) x 12 columns, each cell a `<button>` with `aria-label="2026-12-05: 135 min"` and a level class `l0`..`l4`, plus a legend. Roving tabindex, arrow keys move between cells.

### `js/export.js`
Browser-only. `downloadPending(entries)` -> file `pending-<yyyymmdd>-<hhmmss>.json` (pending format 4.7); `downloadCsv(entries)` and `downloadXlsx(entries)` (SheetJS global `XLSX`: `XLSX.utils.json_to_sheet`, `book_new`, `writeFile`) using the pure row builders from store.js. If `XLSX` is undefined the XLSX button is disabled with title "SheetJS failed to load".

### `index.html`
One page, semantic landmarks (`header`, `main`, sections with `aria-labelledby`), `<html lang="en">`, viewport meta `width=device-width, initial-scale=1`. Classic `<script defer src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/<CHARTJS_VERSION>/chart.umd.min.js" integrity="<SRI>" crossorigin="anonymous">` and `.../ajax/libs/xlsx/<XLSX_VERSION>/xlsx.full.min.js` (same attributes), then `<script type="module" src="js/app.js">`.

### `css/style.css`
Mobile-first, CSS variables, `prefers-color-scheme` light and dark, visible `:focus-visible` outline, min 44x44px interactive targets, `prefers-reduced-motion` respected. Breakpoint at 900px.

### Data, docs and tooling files
- `data/schema.md`: sections 2.2 and 2.4 as human reference. `docs/LOG.md`: append a Stage 1 entry per work session. `README.md`: what it is, setup (`node` >= 18, Pages), command cheat sheet, privacy rule from ADR-001.
- `.claude/commands/<name>.md` for `log today week streak undo export sync`: frontmatter `description`, `argument-hint`, `allowed-tools: Bash(node scripts/cli.js:*)`; body: "Run `node scripts/cli.js <sub> '<$ARGUMENTS single-quoted>'`. Show the output verbatim. Do not edit data files yourself. If it exits non-zero, show the error and stop." `log.md` also says: if the user wrote free text instead of the grammar, convert per CLAUDE.md first.
- `CLAUDE.md`: see section 9.

## 6. UI wireframes

Section order (both layouts): header, today panel, quick-add, streak row, insights row, weekly chart, 12-week heatmap, log table with filters, data bar (pending badge, download pending, export).

### Mobile (375px, single column, 16px side padding)
```
+--------------------------------------+
| Daily Progress  Sat 5 Dec  [Pending 2]|  header; badge is a link to #data
+--------------------------------------+
| TODAY                      135 min   |
| Study     [#########-----]  60/120   |
| Exercise  [#########-----]  30/45    |
| Career    [##########----]  45/60    |
| Plan                                 |
| [x] Study: Loss Models 60            |
| [ ] Exercise 45             (30/45)  |
| [x] Career 45                        |
+--------------------------------------+
| QUICK ADD                            |
| ( Study ) ( Exercise ) ( Career )    |  radio group, 3 x 44px buttons
| Minutes [ 60       ]  [30][45][60][90]|  accepts 90, 1h30, 1.5h, 2j
| Subject [ Loss Models      v ]       |  exercise: Type; career: Activity
| Topic   [ ...................... ]   |  exercise: Intensity chips; career: Link
| Notes   [ ...................... ]   |
| > More: date [ 2026-12-05 ]          |  <details>, collapsed
| [            Add entry             ] |
+--------------------------------------+
| STREAKS  Study 4 | Exer 1 | Car 1 | All 1 |
+--------------------------------------+
| THIS WEEK vs LAST  495 vs 50  +890%  |
| Top subject: Loss Models 180 min     |
| Days missed: 2 (Mon, Tue)            |
+--------------------------------------+
| WEEK (stacked bars Mon..Sun)         |
| [ chart canvas, height 220px ]       |
+--------------------------------------+
| LAST 12 WEEKS                        |
| [heatmap 12 cols x 7 rows] legend    |
+--------------------------------------+
| LOG   [All v] [from] [to] [search]   |
| 2026-12-05 career 45  networking     |
| 2026-12-05 study  60  Loss Models    |
| ...                  [Show more]     |
+--------------------------------------+
| DATA  Pending: 2                     |
| [ Download pending (.json) ]         |
| [ Export XLSX ] [ Export CSV ]       |
+--------------------------------------+
```
On mobile the table renders each entry as a two-line card (no horizontal scroll). The mobile Add button is full width.

### Desktop (>= 900px, max width 1100px, two columns)
```
+----------------------------------------------------------------------+
| Daily Progress                         Sat 2026-12-05    [Pending 2]  |
+---------------------------------+------------------------------------+
| TODAY                 135 min   | WEEK (stacked bars)                |
| Study    [#####-----] 60/120 50%|  [ chart canvas ]                  |
| Exercise [######----] 30/45  67%+------------------------------------+
| Career   [#######---] 45/60  75%| 12-WEEK HEATMAP                    |
| Plan: [x] Study LM 60 ...       |  [ 12 x 7 grid ]  legend           |
+---------------------------------+------------------------------------+
| QUICK ADD (one row)                                                  |
| (Study)(Exercise)(Career) [Minutes][Subject][Topic][Notes][Add entry]|
+----------------------------------------------------------------------+
| STREAKS  Study 4 | Exercise 1 | Career 1 | All three 1               |
| INSIGHTS  This week 495 vs last 50 (+890%) | Top: Loss Models | Missed 2|
+----------------------------------------------------------------------+
| LOG  filters: [Category v][From][To][Search]                         |
| Date       Cat       Min  Detail                    Src   Tags       |
| 2026-12-05 career     45  networking - Coffee chat  cli   sample     |
| ... (50 rows, [Show more])                                           |
+----------------------------------------------------------------------+
| DATA  Pending: 2  [Download pending (.json)] [Export XLSX] [Export CSV]|
+----------------------------------------------------------------------+
```
In DOM order the quick-add section precedes the chart; on desktop CSS grid places chart and heatmap beside the today panel without changing DOM order, so tab order equals reading order.

### Behaviour
- **Tap targets:** every button, radio, chip, select, input, summary and link is at least 44x44 CSS px with at least 8px between neighbours. Heatmap cells are visually small but each is wrapped so the hit area is 44px on touch (`pointer: coarse`); on desktop the grid is a single tab stop.
- **Tab order:** skip link ("Skip to quick add") -> header badge -> category radios (arrow keys move inside the group, one tab stop) -> minutes -> subject/type/activity -> topic/intensity/link -> notes -> "More" disclosure -> date (if open) -> Add entry -> heatmap (one stop; arrows move cells) -> table filters (category, from, to, search) -> row Remove buttons (pending rows only) -> Show more -> Download pending -> Export XLSX -> Export CSV. The today panel, streak and insight rows have no tab stops.
- **Speed path (under 10 s):** category, subject/type/activity and minutes preload from `dp.last.v1`. Enter in any quick-add field submits. After Add: toast `Added study 60m Loss Models (pending: 3)`, focus returns to Minutes, minutes and notes clear, panels re-render.
- **Pending:** quick-add never writes `progress.json`; entries get `source:"browser"` and are stored under `dp.pending.v1`. Pending rows show a `pending` tag and a Remove button. "Download pending (.json)" is disabled at 0. The badge text is `Pending N`.
- **Combined view:** every panel uses `combine(committed, pending)`, so a quick-add appears in totals immediately. Duplicate ids between the two collapse to the committed copy.
- **Table:** sorted by `date` desc then `createdAt` desc; 50 rows per page; filters AND together; search matches subject, type, activity, topic, notes (case-insensitive). Samples show a `sample` tag.
- **Heatmap:** 12 columns (Mon-Sun weeks ending with the current week), future cells hidden; level from `heatLevel(total, sum of targets)` (225 by default). Colour is never the only signal: each cell has an `aria-label` and the legend lists the minute ranges.
- **Failure modes:** CDN blocked -> chart replaced by a table, XLSX disabled, everything else works; `progress.json` fetch fails -> error banner, quick-add still works; entries failing `validateData` in the fetched file -> banner with the first error, valid entries still shown.

## 7. Test plan

Fixture `tests/fixtures/sample-progress.json` holds exactly these 10 entries (all `sample:true`, `source:"cli"` except where noted, `createdAt` = date + time below with `+07:00`, id = `yyyymmdd-hhmmss` of that + suffix). Run with `node scripts/cli.js <sub> --data tests/fixtures/sample-progress.json --now 2026-12-05T12:00:00+07:00 --no-git`. `tests/run.js` uses `node:assert` and runs every case below, plus `store.js` unit tests.

| # | id | date | cat | min | subject / type / activity | detail | created |
|---|---|---|---|---|---|---|---|
| 1 | `20261128-193000-a1b2` | 2026-11-28 Sat | study | 50 | Mathematical Statistics | topic Sampling distributions | 19:30 |
| 2 | `20261129-063000-c3d4` | 2026-11-29 Sun | exercise | 30 | run | - | 06:30 |
| 3 | `20261202-080000-e5f6` | 2026-12-02 Wed | study | 120 | Loss Models | topic Severity distributions | 08:00 |
| 4 | `20261202-171500-g7h8` | 2026-12-02 Wed | exercise | 45 | gym | high | 17:15 |
| 5 | `20261203-090000-i9j0` | 2026-12-03 Thu | study | 90 | Life Insurance | topic Annuities | 09:00 |
| 6 | `20261203-210000-k1l2` | 2026-12-03 Thu | career | 30 | cv | notes Update summary | 21:00 |
| 7 | `20261204-100000-m3n4` | 2026-12-04 Fri | study | 75 | Differential Equations | topic Laplace transforms | 10:00 |
| 8 | `20261205-084500-o5p6` | 2026-12-05 Sat | study | 60 | Loss Models | topic Deductibles | 08:45 |
| 9 | `20261205-061500-q7r8` | 2026-12-05 Sat | exercise | 30 | run | med; `source:"browser"` | 06:15 |
| 10 | `20261205-101000-s9t0` | 2026-12-05 Sat | career | 45 | networking | notes Coffee chat, output https://example.com/alumni-event | 10:10 |

6 distinct dates (11-28, 11-29, 12-02, 12-03, 12-04, 12-05); study 5 entries, exercise 3, career 2. Grand total: 50+30+120+45+90+30+75+60+30+45 = **575 min**.

### 7.1 Recomputed daily totals (minutes)

| Date | Study | Exercise | Career | Total |
|---|---|---|---|---|
| 11-28 | 50 | 0 | 0 | 50 |
| 11-29 | 0 | 30 | 0 | 30 |
| 11-30, 12-01 | 0 | 0 | 0 | 0 |
| 12-02 | 120 | 45 | 0 | 165 |
| 12-03 | 90 | 0 | 30 | 120 |
| 12-04 | 75 | 0 | 0 | 75 |
| 12-05 | 60 | 30 | 45 | 135 |

Week 11-30..12-06: study 120+90+75+60 = 345; exercise 45+30 = 75; career 30+45 = 75; total 495 (165+120+75+135 = 495). Week 11-23..11-29: study 50, exercise 30, total 80. Check: 495 + 80 = 575. Same-days window 11-23..11-28 = 50 min, so delta 495-50 = +445, 445/50 = 8.9 = +890%. Study subject minutes this week: Loss Models 120+60 = 180, Life Insurance 90, Differential Equations 75; 180/345 = 52.2% -> 52%. Percent of daily target on 12-05: study 60/120 = 50%, exercise 30/45 = 66.7% -> 67%, career 45/60 = 75%. Weekly target %: 345/840 = 41.1%, 75/315 = 23.8%, 75/420 = 17.9%, 495/1575 = 31.4%.

Streaks (today 12-05): study days {11-28, 12-02, 12-03, 12-04, 12-05} -> current 4 (12-01 empty), longest 4. Exercise days {11-29, 12-02, 12-05}: current 1 (12-04 empty), longest 1. Career days {12-03, 12-05}: current 1, longest 1. Days with all three: only 12-05 (12-02 lacks career, 12-03 lacks exercise) -> current 1, longest 1.

Heat levels (target sum 225): 11-28 50 -> 0.22 -> L1; 11-29 30 -> L1; 12-02 165 -> 0.73 -> L3; 12-03 120 -> 0.53 -> L3; 12-04 75 -> 0.33 -> L2; 12-05 135 -> 0.60 -> L3; empty days L0.

### 7.2 Expected command outputs (fixed today 2026-12-05)

`today`, `week` and `streak` outputs are exactly those printed in sections 4.2, 4.3 and 4.4. Additional expected values:

| Command | Expected |
|---|---|
| `today --yesterday` | `Day  Fri 2026-12-04`; study `75/120 min  63%` (75/120 = 62.5% -> 63%), exercise 0/45 0%, career 0/60 0%; `Total: 75 min`; plan (fri): study Loss Models 0/60 `[ ]`, study Life Insurance 0/60 `[ ]`, exercise 0/30 `[ ]`; `Plan: 0/3 done` |
| `week last` | as described in 4.3 (total 80) |
| `streak` with entries 8-10 removed | as printed in 4.4 variant |
| `undo` | removes entry 10 (greatest createdAt 10:10); afterwards today's career is 0/60 and the all-streak current is 0 |
| `export xlsx` | sheets exactly `Log` (10 rows), `Daily Summary` (8 rows, 11-28..12-05), `Weekly Summary` (2 rows: 11-23 total 80, 11-30 total 495); verified by reading the file back |
| `export csv` | 10 data rows + header; row for id ...o5p6 ends `...,cli,2026-12-05T08:45:00+07:00,true` |
| `validate` | `OK: 10 entries, 6 dates, config valid.` plus stderr `WARN: 10 sample entries present` |

### 7.3 Unit tests: duration, dates, parsing

| Case | Expected |
|---|---|
| `parseDuration` for every row of section 3 | minutes as tabled, errors as tabled |
| `weekdayIndex('2026-12-05')`, `weekdayKey` | 5, `sat` |
| `addDays('2026-12-31', 1)`; `addDays('2028-02-28', 1)`; `addDays('2026-03-01', -1)` | `2027-01-01`; `2028-02-29`; `2026-02-28` |
| `weekStart('2026-12-06')` (Sunday) | `2026-11-30` |
| `jakartaNow(new Date('2026-12-05T17:30:00Z'))` | date `2026-12-06`, time `00:30:00` (UTC says 12-05; Jakarta says 12-06) |
| `jakartaNow(new Date('2026-12-05T16:59:30Z'))` | date `2026-12-05`, time `23:59:30` |
| `isValidISODate('2026-02-30')`, `('2026-13-01')`, `('2026-1-5')` | false, false, false |
| `makeId` shape | matches `^\d{8}-\d{6}-[0-9a-z]{4}$`; same inputs with a seeded rng give the same id |
| `parseLogLine` for each example in 4.1 | entry fields as in the table |
| `closestMatch('lossmodel', ...)`, `('netwrking', ...)`, `('xyz', ...)` | Loss Models, networking, null |
| `heatLevel` for the values above | as above |
| Source grep (lint test in `tests/run.js`) | no `toISOString`, `getTimezoneOffset`, `new Date(` with a date-string literal in `js/` or `scripts/` |

### 7.4 Edge-case tests

| # | Scenario | Steps | Expected |
|---|---|---|---|
| E1 | Entry at 23:59 WIB | `--now 2026-12-05T23:59:30+07:00 log study 30 lm` on the fixture | id starts `20261205-235930-`, `date` `2026-12-05`, `createdAt` `2026-12-05T23:59:30+07:00`. Then `today --now 2026-12-06T00:00:10+07:00` shows header `Today  Sun 2026-12-06`, 0 minutes, plan (sun) 0/2 done; `streak` at that clock reports study current 4 with `(today not logged yet)` (12-05, 12-04, 12-03, 12-02) |
| E2 | Entry just after midnight WIB | `--now 2026-12-06T00:30:00+07:00 log e 20 run` | `date` `2026-12-06` (a UTC-based date would be 12-05), id starts `20261206-003000-` |
| E3 | Sync the same file twice | build pending file with entries A (new), B (copy of #8 with new id) ; `sync` twice | run 1: A added, B `probable`, commit message `+1`; run 2: A `duplicate`, B `probable`; `Added 0, skipped 2 (1 duplicate id, 1 probable duplicate).` + `Nothing new to add.`; file unchanged; no commit |
| E4 | Undo on empty log | `--data` points to `{"version":1,"entries":[]}` | `Nothing to undo: the log is empty.`, exit 0, file unchanged, no git call |
| E5 | Invalid JSON pending file | file content `{"version":1,"entries":[}` | `ERROR: cannot parse "<path>" as JSON (...). Nothing was changed.`, exit 1, progress.json byte-identical |
| E6 | Pending file with one bad entry among 3 | one entry has `minutes:0` | `ERROR: <path> has 1 invalid entries; nothing was changed:` + `  entries[1].minutes: must be an integer 1-1440 (got 0)`; no entries added |
| E7 | Duplicate id inside progress.json | edit fixture to repeat an id | `validate` exits 1 with `duplicate id` line; `log` refuses to write |
| E8 | Future date | `log s 30 lm --date 2026-12-06` | message per 4.1; file unchanged; also `validate` fails when a future-dated entry is in the file |
| E9 | Duration 0, 1441, `abc` | `log s 0 lm`, `log s 1441 lm`, `log s abc lm` | the range and unreadable-duration messages of 4.1 |
| E10 | Unknown subject and activity | `log s 30 lossmodel`, `log c 30 netwrking` | messages with "Did you mean" |
| E11 | Plan ticking | fixture `today` | study Loss Models `[x]` (60/60), exercise `[ ]` (30/45), career `[x]` (45/45); after `undo`, career becomes `[ ]` 0/45 |
| E12 | Backdated entry | `log s 20 li --date 2026-12-04` | third output line begins `  2026-12-04 study: 95/120 min (79%)` (75 + 20 = 95; 95/120 = 79.2%) |
| E13 | Shell metacharacters | line `s 30 lm - ratios \| it's fine; $HOME` passed via the slash-command quoting | notes contain the text literally, no shell expansion |
| E14 | Corrupt localStorage (browser) | set `dp.pending.v1` to `{bad` | app loads, pending empty, raw value saved under `dp.pending.corrupt.*`, warning toast |
| E15 | Pending cleared after sync | pending holds id X; fetched `progress.json` now contains X | X dropped from pending on load; badge decrements |
| E16 | Sample warning | `validate` on fixture | exit 0 plus WARN line |
| E17 | Push failure | git remote unreachable | data committed, message `WARN: committed locally but push failed (...)`, exit 0 |
| E18 | Two intensities / conflicting date flags | `log e 30 run high low`; `log s 30 lm --yesterday --date 2026-12-01` | messages of 4.1 |

## 8. Acceptance checklist for the builder

- Every command in section 4 prints the exact text shown when run against the fixture with `--now`.
- `node scripts/validate.js` returns 0 on the fixture and 1 for each of E7 and E8.
- No `toISOString()` or UTC conversion for local dates anywhere (lint test in 7.3).
- `index.html` works from a project-site subpath (`/daily-progress/`): all URLs are relative.
- Lighthouse accessibility check has no failures for contrast, labels and tap-target size.

## 9. CLAUDE.md contents (specification)

1. Never edit `data/progress.json` by hand; only `node scripts/cli.js` writes it. Always run `node scripts/validate.js` after any manual repair.
2. Privacy: the repo is public. Never log grades, health details or private links.
3. Dates and times are Asia/Jakarta, computed with `Intl`; never `toISOString()`.
4. **Free-text normalisation.** When the user writes `log: ...`, `catat ...` or free Indonesian/English text instead of `/log`, Claude rewrites it into the grammar of section 4.1, then runs `node scripts/cli.js log '<line>'`. Rules: map words to category aliases (belajar, olahraga, karir); convert "2 jam" -> `2j`, "satu setengah jam" -> `1.5h`, "30 menit" -> `30`; "kemarin" -> `kemarin` as first token after the duration; resolve subject words to the config aliases (`loss models` -> `lm`); keep user wording for topic/notes; never invent a subject, topic or duration; if the category, duration or subject is missing or ambiguous, ask one short question instead of guessing. Examples: `log: belajar 2 jam loss models` -> `/log study 2j lm`; `tadi pagi lari 30 menit capek` -> `/log e 30 lari | capek`; `kemarin networking 45 menit sama alumni` -> `/log c 45 kemarin networking - sama alumni`.
5. Show cli output verbatim; do not paraphrase numbers.
6. Code style: ES modules, no build step, libraries only from cdnjs at pinned versions.
