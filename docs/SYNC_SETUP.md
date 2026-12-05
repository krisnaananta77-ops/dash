# Sync setup (Supabase), about 10 minutes

Until these steps are done the dashboard runs in device-only mode: everything is saved in the browser it was typed in.

## 1. Project and tables
1. Create a free project at supabase.com (region: Singapore is closest to Jakarta).
2. SQL Editor → New query → paste `supabase/schema.sql` → Run.

## 2. Keys
Project Settings → API. Copy **Project URL** and the **anon public** key into `js/cloud-config.js`:

```js
export const SUPABASE_URL = 'https://xxxx.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJ...';
```

Both are meant to be public. Never paste the `service_role` key anywhere in this repo.

## 3. Where sign-in may return to
Authentication → URL Configuration:
- Site URL: `https://krisnaananta77-ops.github.io/dash/`
- Redirect URLs: add the same URL, plus `http://localhost:8767/` for local testing.
- The old address `https://krisnaananta77-ops.github.io/daily-progress/` is a separate redirect repo (`krisnaananta77-ops/daily-progress`) that forwards to `/dash/` and keeps the `#` part, so older sign-in emails still work.

## 4. Sign-in methods
- **Email** is on by default. The email holds a link. To also allow typing a code (handy in the installed Android app), edit Authentication → Email Templates → Magic Link and add `Your code: {{ .Token }}`.
- The built-in email sender allows only a few emails per hour. That is enough for one or two people; add your own SMTP later if more people use it.
- **Google** (optional): Authentication → Providers → Google needs a Client ID and secret from Google Cloud Console (OAuth client, type Web, redirect URI = the callback URL Supabase shows). Until then the "Continue with Google" button returns an error.

## 5. Publish and use
Commit `js/cloud-config.js`, push, wait about a minute for Pages. On each device: Log tab → Sync → sign in with the same email.

How sync behaves:
- Every change is saved on the device first, then sent to the account within a second. With no network it waits and sends later.
- Each device also checks for changes every 20 seconds while open, and right away when you return to the app.
- Entries made before signing in move into the account. Planner and Deep Work: the first device to sign in sets the account's plans; later devices take the account's version.
- Signed in, the Sync card offers a one-time import of `data/progress.json`.
