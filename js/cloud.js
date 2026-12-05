// Sign-in and automatic sync with Supabase, over plain fetch (no SDK, no build step).
// Entries live in public.entries, Planner + Deep Work state in public.user_state (supabase/schema.sql).
// Every change goes to a local outbox first, so the app keeps working offline and catches up later.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './cloud-config.js';

const AUTH_KEY = 'dp.auth.v1';
const POLL_MS = 20000;
const PAGE = 1000;

export const cloudConfigured = () => /^https:\/\/\S+$/.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;

/**
 * opts = {
 *   store: {get, set, del},
 *   validate(entry) -> boolean,      entries from the server that fail are skipped
 *   getState() -> {planner, deep},   local Planner + Deep Work state
 *   setState({planner, deep}),       apply state that came from another device
 *   onChange(),                      entries, state or status changed: re-render
 * }
 */
export function createCloud(opts) {
  const { store } = opts;
  const readJson = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch { return null; } };
  const writeJson = (k, v) => store.set(k, JSON.stringify(v));

  let session = readJson(AUTH_KEY);
  let cache = null; // {since, entries:{id: entry}, stateAt, stateDirty}
  let outbox = []; // [{op:'put', entry} | {op:'del', id}]
  let status = { state: 'idle', error: '' };
  let running = null;
  let again = false;
  let debounce = null;
  let refreshing = null;
  let stateRev = 0;
  let started = false;

  const uid = () => session?.user?.id || '';
  const key = (name) => `dp.${name}.v1.${uid()}`;
  const emit = () => opts.onChange?.();
  const setStatus = (state, error = '') => { status = { state, error }; emit(); };

  function loadUser() {
    cache = readJson(key('cloud')) || { since: '', entries: {}, stateAt: '', stateDirty: false };
    outbox = readJson(key('outbox')) || [];
  }
  function persist() {
    if (!uid()) return;
    writeJson(key('cloud'), cache);
    writeJson(key('outbox'), outbox);
  }
  if (session) loadUser();

  function setSession(j) {
    session = { access_token: j.access_token, refresh_token: j.refresh_token, user: { id: j.user?.id, email: j.user?.email || '' } };
    writeJson(AUTH_KEY, session);
    loadUser();
  }
  function dropSession(message) {
    session = null;
    store.del(AUTH_KEY);
    cache = null;
    outbox = [];
    setStatus('signedout', message || '');
  }

  // ------------------------------------------------------------ HTTP

  async function call(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
    const send = () => fetch(SUPABASE_URL + path, {
      method,
      cache: 'no-store',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        // Publishable keys (sb_publishable_...) are not JWTs: send a Bearer token only for a signed-in user.
        ...(auth && session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let res = await send();
    if (res.status === 401 && auth && session?.refresh_token && await refresh()) res = await send();
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const j = await res.json(); msg = j.msg || j.message || j.error_description || j.error || msg; } catch { /* keep HTTP status */ }
      const e = new Error(msg);
      e.status = res.status;
      throw e;
    }
    const text = res.status === 204 ? '' : await res.text();
    return text ? JSON.parse(text) : null;
  }

  function refresh() {
    refreshing ||= (async () => {
      try {
        const j = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: session.refresh_token } });
        setSession(j);
        return true;
      } catch (e) {
        if (e.status === 400 || e.status === 401) dropSession('Your sign-in expired. Sign in again to keep syncing.');
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  // ------------------------------------------------------------ sign-in

  const redirectTo = () => location.origin + location.pathname;

  /** Finish a Google or email-link sign-in: Supabase comes back with the tokens in the URL hash. */
  async function consumeRedirect() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.has('access_token') && !h.has('error_description')) return { done: false };
    history.replaceState(null, '', location.pathname + location.search);
    if (h.has('error_description')) return { done: true, error: h.get('error_description') };
    try {
      session = { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), user: {} };
      const user = await call('/auth/v1/user');
      setSession({ access_token: session.access_token, refresh_token: session.refresh_token, user });
      return { done: true };
    } catch (e) {
      dropSession();
      return { done: true, error: e.message };
    }
  }

  async function sendLink(email) {
    await call(`/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo())}`, { method: 'POST', auth: false, body: { email, create_user: true } });
  }
  async function verifyCode(email, token) {
    setSession(await call('/auth/v1/verify', { method: 'POST', auth: false, body: { type: 'email', email, token } }));
  }
  /** Which sign-in providers the project has switched on (Google needs extra setup). */
  async function providers() {
    try { const j = await call('/auth/v1/settings', { auth: false }); return { google: !!j?.external?.google }; } catch { return { google: false }; }
  }
  function signInWithGoogle() {
    location.assign(`${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo())}`);
  }
  async function signOut() {
    try { await call('/auth/v1/logout', { method: 'POST' }); } catch { /* signing out locally is enough */ }
    store.del(key('cloud'));
    store.del(key('outbox'));
    dropSession();
  }

  // ------------------------------------------------------------ local view of the data

  function entries() {
    if (!cache) return [];
    const map = new Map(Object.entries(cache.entries));
    for (const o of outbox) {
      if (o.op === 'put') map.set(o.entry.id, o.entry);
      else map.delete(o.id);
    }
    return [...map.values()];
  }
  const unsent = () => new Set(outbox.filter((o) => o.op === 'put').map((o) => o.entry.id));

  function put(entry) { outbox.push({ op: 'put', entry }); persist(); schedule(); }
  function remove(id) {
    const i = outbox.findIndex((o) => o.op === 'put' && o.entry.id === id);
    if (i >= 0 && !cache.entries[id]) outbox.splice(i, 1); // never reached the server: just forget it
    else outbox.push({ op: 'del', id });
    persist();
    schedule();
  }
  function markStateDirty() {
    if (!cache) return;
    stateRev++;
    cache.stateDirty = true;
    persist();
    schedule();
  }

  // ------------------------------------------------------------ sync

  async function pull(full) {
    const fresh = full ? {} : null;
    let cursor = full ? '' : cache.since;
    let offset = 0;
    for (;;) {
      const filter = full ? `&deleted=is.false&offset=${offset}` : cursor ? `&updated_at=gt.${encodeURIComponent(cursor)}` : '';
      const rows = await call(`/rest/v1/entries?select=id,data,deleted,updated_at&order=updated_at.asc,id.asc&limit=${PAGE}${filter}`) || [];
      for (const r of rows) {
        if (r.updated_at > cache.since) cache.since = r.updated_at;
        if (full) { if (opts.validate(r.data)) fresh[r.id] = r.data; continue; }
        if (r.deleted || !opts.validate(r.data)) delete cache.entries[r.id];
        else cache.entries[r.id] = r.data;
        cursor = r.updated_at;
      }
      if (rows.length < PAGE) break;
      offset += PAGE;
    }
    if (full) cache.entries = fresh;
  }

  async function syncState() {
    if (cache.stateDirty) {
      const rev = stateRev;
      const rows = await call('/rest/v1/user_state?on_conflict=user_id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: opts.getState(),
      });
      if (rev === stateRev) cache.stateDirty = false;
      if (rows?.[0]?.updated_at) cache.stateAt = rows[0].updated_at;
      return;
    }
    const rows = await call('/rest/v1/user_state?select=planner,deep,updated_at') || [];
    const row = rows[0];
    if (!row) {
      // First sign-in for this account: this device's plans become the account's plans.
      if (!cache.stateAt) { cache.stateDirty = true; await syncState(); }
      return;
    }
    if (row.updated_at !== cache.stateAt) {
      cache.stateAt = row.updated_at;
      opts.setState({ planner: row.planner, deep: row.deep });
    }
  }

  async function syncOnce(full) {
    const batch = outbox.slice();
    const puts = batch.filter((o) => o.op === 'put');
    const dels = batch.filter((o) => o.op === 'del');
    if (puts.length) {
      await call('/rest/v1/entries?on_conflict=user_id,id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: puts.map((o) => ({ id: o.entry.id, data: o.entry, deleted: false })),
      });
    }
    if (dels.length) {
      const ids = dels.map((o) => `"${o.id}"`).join(',');
      await call(`/rest/v1/entries?id=in.(${encodeURIComponent(ids)})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { deleted: true } });
    }
    for (const o of puts) cache.entries[o.entry.id] = o.entry;
    for (const o of dels) delete cache.entries[o.id];
    outbox = outbox.filter((o) => !batch.includes(o));
    persist();
    await pull(full || !cache.since);
    await syncState();
    persist();
  }

  function sync({ full = false } = {}) {
    if (!session || !cloudConfigured()) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      setStatus('syncing');
      try {
        await syncOnce(full);
        setStatus('ok');
      } catch (e) {
        if (session) setStatus(navigator.onLine === false ? 'offline' : 'error', e.message);
      } finally {
        running = null;
        if (again) { again = false; sync(); }
      }
    })();
    return running;
  }

  function schedule() {
    clearTimeout(debounce);
    debounce = setTimeout(() => sync(), 600);
  }

  /** Keep syncing on its own: every 20 s while visible, on return to the app and when the network comes back. */
  function start() {
    if (started) return;
    started = true;
    setInterval(() => { if (document.visibilityState === 'visible') sync(); }, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync({ full: true }); });
    window.addEventListener('online', () => sync());
    window.addEventListener('offline', () => { if (session) setStatus('offline'); });
  }

  /** Entries made on this device before signing in move into the account. */
  function adopt(list) {
    if (!session || !list.length) return;
    const have = new Set(entries().map((e) => e.id));
    for (const e of list) if (!have.has(e.id)) outbox.push({ op: 'put', entry: e });
    persist();
    schedule();
  }

  return {
    configured: cloudConfigured(),
    signedIn: () => !!session,
    email: () => session?.user?.email || '',
    status: () => ({ ...status, waiting: outbox.length }),
    consumeRedirect, providers, sendLink, verifyCode, signInWithGoogle, signOut,
    entries, unsent, put, remove, adopt, markStateDirty, sync, start,
  };
}
