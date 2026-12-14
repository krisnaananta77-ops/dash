# HANDOFF: Audit fixes, Supabase sync, deep work link, 2026-12-05

## Objective
Dashboard that each person can use with their own saved progress, synced automatically between Krisna's Android phone and computer.

## Decisions (Krisna's own)
- Smooth scroll and transitions, 120 Hz friendly (done, `27727c5`).
- Implement the 4 UI-audit points; tabs Overview / Planner / Log / Goals, English UI (done).
- Backend: Supabase, email sign-in; `data/progress.json` imported once into the account, then the account is the main source (ADR-002 in `docs/DECISIONS.md`).
- Deep Work: pick Study (subject) or Career (activity) when the timer starts; entries carry `deep: true`.
- Sync tested by Krisna: signed in, sync works.

## Done
- Audit points, sync engine, deep work link: `d000f42`.
- Supabase project connected (URL + publishable key in `js/cloud-config.js`), Google button hidden until enabled: `6ba451d`.
- Setup guide: `docs/SYNC_SETUP.md`; SQL: `supabase/schema.sql`.

## Next tasks (in order)
1. Krisna: confirm sync on both devices over a day (entries, Planner, Deep Work timer); report any "Sync problem" text.
2. Optional: Google sign-in (Supabase > Providers > Google + Google Cloud OAuth client), see `docs/SYNC_SETUP.md` step 4.
3. Suggestion: per-user subjects and targets (now everyone shares `data/config.json`), stored in `user_state`.
4. Old open items: Stage 4 export check, live `/log` + `/undo`, Stage 6 QA (`docs/LOG.md`).

## Key numbers and sources
| Item | Value | Source |
|---|---|---|
| Tests | 220/220 PASS | `node tests/run.js` |
| SW cache | `dp-v5` | `sw.js` |
| Auto sync | after each change, every 20 s while open, on return, when online | `js/cloud.js` |
| Supabase project | `wqyrnwytqlturixalhcb` | `js/cloud-config.js` |

## Open questions
- None from Krisna.

## Notes for next session
- Repo: `C:\Users\produ\Documents\daily-progress`. Local preview: `Claude Code\Dashboard\.claude\launch.json` now serves port 8767 (8765 was taken).
- No build step, no SDK: Supabase is called with plain `fetch`. Libraries only from cdnjs, pinned.
- Lint: no `Date.now()`/`new Date()` outside `jakartaNow` in `js/` and `scripts/`.
- Never put the Supabase `service_role`/secret key in the repo.
- Planner sync is last-write-wins; first signed-in device set the account's plans.
- Start each reply with "Krisna,". Keep it short.
