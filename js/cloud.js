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
 *   setPlanner(planner),             apply plans that came from another device
 *   mergeDeep(deep) -> boolean,      merge the account's timer into this device's; true = the account needs the result
 *   now() -> seconds,
 *   onStoreFail(),                   a change could not be stored on this device (storage full)
 *   onChange(),                      entries, state or status changed: re-render
 * }
 */
export function createCloud(opts) {
  const { store } = opts;
  const readJson = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch { return null; } };
  const writeJson = (k, v) => store.set(k, JSON.stringify(v));

  let session = readJson(AUTH_KEY);
  let cache = null; // {since, entries:{id: entry}, stateAt, stateDirty:{planner, deep}}
  let outbox = []; // [{op:'put', entry, once?} | {op:'del', id}]; once = only if the account does not have this id yet
  let status = { state: 'idle', error: '' };
  let unstored = false; // the last write of the outbox failed: the queue in memory is the only copy
  let running = null;
  let again = false;
  let debounce = null;
  let refreshing = null;
  const stateRev = { planner: 0, deep: 0 };
  let lastOk = 0; // when the last sync finished
  let started = false;

  const uid = () => session?.user?.id || '';
  const key = (name) => `dp.${name}.v1.${uid()}`;
  const emit = () => opts.onChange?.();
  const setStatus = (state, error = '') => { status = { state, error }; emit(); };

  function loadUser() {
    cache = readJson(key('cloud')) || { since: '', entries: {}, stateAt: '' };
    const d = cache.stateDirty; // before v53 one flag covered both
    cache.stateDirty = { planner: d === true || !!d?.planner, deep: d === true || !!d?.deep };
    reloadOutbox();
  }
  // Another tab may have saved or sent something since this one last looked.
  function reloadOutbox() { if (!unstored) outbox = readJson(key('outbox')) || []; }
  function persist() {
    if (!uid()) return;
    writeJson(key('cloud'), cache);
    const failed = !writeJson(key('outbox'), outbox);
    if (failed && !unstored) opts.onStoreFail?.();
    unstored = failed;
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
    unstored = false;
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

  /** once: a timer session, whose id is the same on every device. The first one saved wins. */
  function put(entry, { once = false } = {}) {
    reloadOutbox();
    if (once && entries().some((e) => e.id === entry.id)) return;
    // One upsert may not hold the same id twice, so a newer version replaces a waiting one.
    if (!once) outbox = outbox.filter((o) => !(o.op === 'put' && !o.once && o.entry.id === entry.id));
    outbox.push(once ? { op: 'put', entry, once } : { op: 'put', entry });
    persist();
    schedule();
  }
  function remove(id) {
    reloadOutbox();
    outbox = outbox.filter((o) => !(o.op === 'put' && o.entry.id === id));
    outbox.push({ op: 'del', id });
    persist();
    schedule();
  }
  /** part = 'planner' | 'deep': only the changed column is sent, so a plan edit never overwrites another device's timer. */
  function markStateDirty(part) {
    if (!cache) return;
    stateRev[part]++;
    cache.stateDirty[part] = true;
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
    const dirty = cache.stateDirty;
    const rows = await call('/rest/v1/user_state?select=planner,deep,updated_at') || [];
    const row = rows[0];
    if (!row) {
      // First sign-in for this account: this device's plans become the account's plans.
      if (!cache.stateAt) { dirty.planner = true; dirty.deep = true; }
    } else if (row.updated_at !== cache.stateAt) {
      cache.stateAt = row.updated_at;
      if (row.planner && !dirty.planner) opts.setPlanner(row.planner);
    }
    // Always: the timer may have changed here while signed out, when nothing marks it for upload.
    if (row && opts.mergeDeep(row.deep)) dirty.deep = true;
    const parts = ['planner', 'deep'].filter((k) => dirty[k]);
    if (!parts.length) return;
    const rev = { ...stateRev };
    const mine = opts.getState();
    const sent = await call('/rest/v1/user_state?on_conflict=user_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: Object.fromEntries(parts.map((k) => [k, mine[k]])),
    });
    for (const k of parts) if (rev[k] === stateRev[k]) dirty[k] = false;
    if (sent?.[0]?.updated_at) cache.stateAt = sent[0].updated_at;
  }

  const row = (o) => ({ id: o.entry.id, data: o.entry, deleted: false });

  async function syncOnce(full) {
    reloadOutbox();
    const batch = outbox.slice();
    const once = batch.filter((o) => o.op === 'put' && o.once);
    const puts = batch.filter((o) => o.op === 'put' && !o.once);
    const dels = batch.filter((o) => o.op === 'del');
    let known = true;
    if (once.length) {
      // An existing row wins, also an edited or removed one: another device already saved this session.
      const added = await call('/rest/v1/entries?on_conflict=user_id,id&select=id', {
        method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: once.map(row),
      });
      const ids = new Set((added || []).map((r) => r.id));
      known = once.every((o) => ids.has(o.entry.id));
    }
    if (puts.length) {
      await call('/rest/v1/entries?on_conflict=user_id,id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: puts.map(row),
      });
    }
    if (dels.length) {
      const ids = dels.map((o) => `"${o.id}"`).join(',');
      await call(`/rest/v1/entries?id=in.(${encodeURIComponent(ids)})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { deleted: true } });
    }
    for (const o of [...once, ...puts]) cache.entries[o.entry.id] = o.entry;
    for (const o of dels) delete cache.entries[o.id];
    // Compared as text: the queue may have been read again from storage meanwhile.
    reloadOutbox();
    const done = new Set(batch.map((o) => JSON.stringify(o)));
    outbox = outbox.filter((o) => !done.has(JSON.stringify(o)));
    persist();
    await pull(full || !cache.since || !known);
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
        lastOk = opts.now();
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

  /** Entries made on this device before signing in move into the account. False when the queue could not be stored: keep the originals. */
  function adopt(list) {
    if (!session || !list.length) return true;
    const have = new Set(entries().map((e) => e.id));
    for (const e of list) if (!have.has(e.id)) outbox.push({ op: 'put', entry: e, once: true });
    persist();
    schedule();
    return !unstored;
  }

  /** Before a tap ends a running session: hear from the account first if this device has been away. Never waits over 2 s. */
  async function fresh() {
    if (!session || !cloudConfigured() || navigator.onLine === false || opts.now() - lastOk < 60) return;
    await Promise.race([sync(), new Promise((done) => setTimeout(done, 2000))]);
  }

  return {
    configured: cloudConfigured(),
    signedIn: () => !!session,
    email: () => session?.user?.email || '',
    status: () => ({ ...status, waiting: outbox.length }),
    /** Anything not in the account yet, timer and plans included. */
    unsaved: () => outbox.length + (cache?.stateDirty.planner ? 1 : 0) + (cache?.stateDirty.deep ? 1 : 0),
    reload: () => { if (session) reloadOutbox(); },
    fresh,
    consumeRedirect, providers, sendLink, verifyCode, signInWithGoogle, signOut,
    entries, unsent, put, remove, adopt, markStateDirty, sync, start,
  };
}
