# Decision Records

## ADR-001: Hosting and data storage (Stage 0, 2026-12-04)

**Status:** Accepted on 2026-12-04. Krisna confirmed a public repo named `daily-progress`.

**Decision:** Static site on GitHub Pages, served from the `main` branch root.
`data/progress.json` in the repo is the single source of truth. Writes happen
only through Claude Code commands (`/log`, `/sync`, `/undo`), each followed by
`node scripts/validate.js`, then commit + push. Pages redeploys on push (~1 min).

**Why:**
- Free for public repos, no server, no database, HTTPS by default.
- Git history = full backup and audit trail of every entry (R5).
- The browser cannot write to the repo without a token; storing a GitHub token
  in a static page would leak it. So browser entries stay "pending" in
  localStorage and are merged by `/sync` (R4). This keeps zero secrets client-side.

**Alternatives rejected:**
| Option | Why not |
|---|---|
| Netlify / Vercel / Cloudflare Pages | Free too, but add a second account and deploy config for no gain here. |
| Firebase / Supabase free tier | Adds auth + a DB outside git; breaks "repo is source of truth". |
| Browser writes via GitHub API + PAT | Token in the client = security risk. |

**Consequence — privacy:** On a free GitHub plan the repo must be **public** for
Pages, so `data/progress.json` (study/exercise/career logs) is publicly readable.
Even a private repo with GitHub Pro / Student Pack still serves a **public** Pages
site. Rule: never put sensitive notes (grades, health details, private links) in entries.

**Prerequisites found in Stage 0:**
| Tool | Status |
|---|---|
| git 2.56 | OK; Git Credential Manager installed; no global user.name/email |
| Node.js | **Missing** (needed for `scripts/validate.js`) |
| GitHub CLI (`gh`) | **Missing** (needed for repo create + Pages enable) |
| GitHub auth | Not set up |
| Python 3.13 | Available (not used by the app) |

**Time zone rule:** all dates are computed in `Asia/Jakarta` via
`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })`, never `toISOString()`.
