# Data schema reference

Human reference for `data/progress.json` and `data/config.json`. The contract lives in `docs/SPEC.md` (sections 2.1 to 2.5); the code that enforces it is `validateData`, `validateEntry` and `validateConfig` in `js/store.js`. Check any change with `node scripts/validate.js`.

## progress.json

```json
{ "version": 1, "entries": [ /* Entry, ... */ ] }
```

`version` must be `1`. `entries` is an array (may be empty). No other top-level keys. Only `node scripts/cli.js` writes this file, as `JSON.stringify(data, null, 2) + "\n"` with entries sorted by `(createdAt, id)`.

## Entry fields

Unknown fields are errors. A field that does not belong to the entry's category is an error. Strings are trimmed; newlines in notes become one space.

| Field | Type | Required | Rule |
|---|---|---|---|
| `id` | string | all | `yyyymmdd-hhmmss-xxxx` (4 base36 chars); real date and time; unique; its date and time equal `createdAt` |
| `date` | string | all | `YYYY-MM-DD`, real calendar date, not after today (Jakarta) |
| `category` | string | all | `study`, `exercise` or `career` |
| `minutes` | integer | all | 1 to 1440 (JSON integer, not a string) |
| `subject` | string | study: required | exactly one `subjects[].name` from config |
| `topic` | string | study: optional | 1-80 chars |
| `type` | string | exercise: required | 1-40 chars, lowercase, trimmed (free text) |
| `intensity` | string | exercise: optional | `low`, `med` or `high` |
| `activity` | string | career: required | exactly one `careerActivities[].id` from config |
| `output` | string | career: optional | URL matching `^https?://\S+$`, max 300 chars |
| `notes` | string | all: optional | 1-280 chars (omit the key rather than store `""`) |
| `source` | string | all | `cli` or `browser` |
| `createdAt` | string | all | `YYYY-MM-DDTHH:mm:ss+07:00` |
| `sample` | boolean | optional | `true` only for test data; real data should have none |

`date` is the day the activity counts for. `createdAt` and `id` record when it was entered, so a backdated entry has an earlier `date` than its `id`.

## config.json

| Field | Type | Required | Rule |
|---|---|---|---|
| `version` | integer | yes | `1` |
| `timezone` | string | yes | must be `"Asia/Jakarta"` |
| `targets` | object | yes | exactly `study`, `exercise`, `career`; integers 1-1440 (daily minutes) |
| `subjects` | array | yes | 1+ items `{name, aliases}`; name 1-80 chars |
| `exerciseTypes` | array | optional | `{name, aliases}`; lowercase; unknown types are still accepted when logging |
| `careerActivities` | array | yes | 1+ items `{id, aliases}`; `id` matches `^[a-z0-9-]+$` |
| `plan` | object | yes | exactly `mon` to `sun`; each an array (may be empty) of `{category, subject?, minutes}`; `subject` only for study and must be configured |

Alias rules: aliases are lowercase `[a-z0-9]+`; every alias and name/id within one list is unique (compared case-insensitively with spaces and hyphens removed). Renaming a subject or activity id invalidates old entries, so migrate them first. A new subject is added here (name plus aliases) and committed; `/log` then accepts it with no code change.
