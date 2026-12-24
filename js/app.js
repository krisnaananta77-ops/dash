// Bootstrap and state. Every panel renders from combine(committed, pending).
import {
  DEFAULT_CONFIG, jakartaNow, parseNowOverride, combine, weekReport, weeklyReview, streaks,
  progressSummary, sortForTable, toSecs, fromSecs, addDays, validateConfig, validateData, validateEntry, fileStamp,
  mergeTerms, addTerm, hideTerm, setTarget, configAccepting, normalizeTerms, normalizeDump,
} from './store.js';
import {
  renderStreaks, renderSummary, renderReview, renderPendingBar, renderTable, initQuickAdd, toast, banner, prettyDate, fmtHM, trackedOnly, confirmSheet, UI_CATS,
} from './ui.js';
import { createCloud } from './cloud.js';
import { renderAccount } from './account.js';
import { renderWeekChart } from './charts.js';
import { initCalendar } from './calendar.js';
import { downloadPending, downloadCsv, downloadXlsx, hasXlsx } from './export.js';
import { initPlanner } from './planner.js';
import { initTerms } from './terms.js';
import { initDump } from './dump.js';
import { initTimer, openTarget } from './overview.js';

const PAGE = 50;
const params = new URLSearchParams(location.search);
const rawData = params.get('data');
// A raw "+" in a query string decodes to a space; accept that form of the offset too.
const rawNow = params.has('now') ? params.get('now').replace(/ (\d{2}:\d{2})$/, '+$1') : null;
const DATA_RE = /^[a-zA-Z0-9_./-]+\.json$/;
const dataPath = rawData !== null && DATA_RE.test(rawData) && !rawData.includes('..') && !rawData.startsWith('/') ? rawData : null;
const nowOverride = rawNow !== null ? parseNowOverride(rawNow) : null;
const testMode = rawData !== null || rawNow !== null;

export const PENDING_KEY = testMode ? 'dp.pending.test.v1' : 'dp.pending.v1';
export const LAST_KEY = 'dp.last.v1';
export const DEEP_KEY = testMode ? 'dp.deep.test.v1' : 'dp.deep.v1';
export const PLAN_KEY = testMode ? 'dp.plan.test.v1' : 'dp.plan.v1';
// Personal Study subjects / Career activities (store.js normalizeTerms). Synced inside the planner state.
export const TERMS_KEY = testMode ? 'dp.terms.test.v1' : 'dp.terms.v1';
// Brain dump list on Today (store.js normalizeDump). Synced inside the planner state as `dump`.
export const DUMP_KEY = testMode ? 'dp.dump.test.v1' : 'dp.dump.v1';

const $ = (id) => document.getElementById(id);
// ?now= sets where the clock starts; it still runs, so the timer works in test mode too.
const bootSecs = toSecs(jakartaNow());
const clock = () => (nowOverride ? fromSecs(toSecs(nowOverride) + toSecs(jakartaNow()) - bootSecs) : jakartaNow());

export const state = {
  config: DEFAULT_CONFIG, committed: [], pending: [],
  filters: { category: '', from: '', to: '', q: '' }, sort: { key: 'date', dir: 'desc' }, shown: PAGE,
};

// Kept here because the fallback replaces the canvas in the DOM.
const chartCanvas = document.getElementById('week-chart');
let chartsReady = false;
let quickAdd = null;
let planner = null;
let timer = null;
let calendar = null;
let termsPanel = null;
let dumpBar = null;
let cloud = null;
let servedOffline = false;
// Sign-in form state for the Sync card.
const acct = { sentTo: '', busy: false, message: '', google: false };

// ---------------------------------------------------------------- storage

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const signedIn = () => !!cloud && cloud.signedIn();

// Planner and timer save through this: a real change marks that part of the account state for upload.
const syncedStore = {
  get: store.get,
  set(k, v) {
    const changed = store.get(k) !== v;
    const ok = store.set(k, v);
    if (changed && signedIn()) cloud.markStateDirty(k === DEEP_KEY ? 'deep' : 'planner');
    return ok;
  },
};

export function loadPending() {
  const raw = store.get(PENDING_KEY);
  if (raw === null) return [];
  const stamp = () => fileStamp(clock()).replace('-', '');
  let obj;
  try { obj = JSON.parse(raw); } catch { obj = null; }
  if (!obj || obj.version !== 1 || !Array.isArray(obj.entries)) {
    store.set(`dp.pending.corrupt.${stamp()}`, raw);
    toast('Saved pending entries were unreadable. A copy was kept under dp.pending.corrupt.*', 'error');
    return [];
  }
  const ctx = { config: state.config, today: clock().date };
  const good = obj.entries.filter((e) => validateEntry(e, { ...ctx, config: configAccepting(ctx.config, e) }).length === 0);
  if (good.length !== obj.entries.length) {
    store.set(`dp.pending.corrupt.${stamp()}`, raw);
    toast(`${obj.entries.length - good.length} invalid pending entries were ignored (raw copy kept).`, 'error');
  }
  return good;
}

export function savePending(entries) {
  state.pending = entries;
  const ok = store.set(PENDING_KEY, JSON.stringify({ version: 1, entries }));
  if (!ok) toast('Could not save pending entries in this browser.', 'error');
  return ok;
}
// View Transitions animate the new row and the total; plain render when unsupported or when motion is reduced.
export function renderAnimated() {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition === 'function' && !reduce) document.startViewTransition(() => render());
  else render();
}
// Where entries come from: the test file (test mode), the account (signed in) or this browser only.
function refreshSources() {
  if (signedIn()) { state.committed = cloud.entries(); return; }
  if (!testMode) state.committed = [];
}
// Signed out, each change starts from what is stored now: another tab may have saved since this one loaded.
export function addPending(entry) {
  if (signedIn()) { cloud.put(entry); refreshSources(); } else savePending([...loadPending(), entry]);
  renderAnimated();
}
export function updateEntry(entry) {
  if (signedIn()) { cloud.put(entry); refreshSources(); } else savePending(loadPending().map((e) => (e.id === entry.id ? entry : e)));
  renderAnimated();
}
/** Timer sessions: an id that is already there is left alone. Returns the new ones, or null when they could not be stored. No animation: the next tap must not wait. */
function saveSessions(list) {
  if (!signedIn()) state.pending = loadPending();
  const have = new Set(combine(state.committed, state.pending).map((e) => e.id));
  const fresh = list.filter((e) => !have.has(e.id));
  if (signedIn()) { for (const e of fresh) cloud.put(e, { once: true }); refreshSources(); return fresh; }
  return !fresh.length || savePending([...state.pending, ...fresh]) ? fresh : null;
}
// Remove with Undo: the entry hides at once and is really removed when the Undo toast ends.
// Leaving the app (or exporting) finishes any waiting removal straight away.
const UNDO_MS = 6000;
const removing = new Map(); // id -> timer
function finishRemove(id) { clearTimeout(removing.get(id)); removing.delete(id); removePending(id); }
function flushRemovals() { for (const id of [...removing.keys()]) finishRemove(id); }
function removeWithUndo(id) {
  const e = combine(state.committed, state.pending).find((x) => x.id === id);
  if (!e || removing.has(id)) return;
  removing.set(id, setTimeout(() => finishRemove(id), UNDO_MS));
  renderAnimated();
  toast(`Removed ${fmtHM(e.minutes)} of ${CAT_LABEL_SHORT[e.category]} on ${prettyDate(e.date)}.`, 'ok', {
    label: 'Undo', ms: UNDO_MS,
    onClick: () => {
      if (!removing.has(id)) return;
      clearTimeout(removing.get(id)); removing.delete(id);
      renderAnimated();
      toast('Restored.');
    },
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushRemovals(); });
window.addEventListener('pagehide', flushRemovals);

export function removePending(id) {
  if (signedIn()) { cloud.remove(id); refreshSources(); } else savePending(loadPending().filter((e) => e.id !== id));
  renderAnimated();
}

function loadLast() {
  try { return JSON.parse(store.get(LAST_KEY) || '{}') || {}; } catch { return {}; }
}

// ---------------------------------------------------------------- personal subjects and activities

let baseConfig = null; // data/config.json (or the defaults) before this person's terms are layered on
const loadDump = () => { try { return normalizeDump(JSON.parse(store.get(DUMP_KEY) || '[]')); } catch { return []; } };
const loadTerms = () => { try { return normalizeTerms(JSON.parse(store.get(TERMS_KEY) || 'null')); } catch { return normalizeTerms(null); } };
function applyTerms() {
  if (!baseConfig) baseConfig = state.config;
  state.config = mergeTerms(baseConfig, loadTerms());
}
function termsChanged() {
  applyTerms();
  quickAdd?.refresh();
  termsPanel?.render();
  render();
}
function changeTerms(result) {
  if (result.error) return result;
  syncedStore.set(TERMS_KEY, JSON.stringify(result.terms));
  termsChanged();
  return result;
}

// ---------------------------------------------------------------- data loading

async function fetchJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  if (res.headers.get('x-dp-offline')) servedOffline = true; // the service worker answered from its cache
  return res.json();
}

async function loadData() {
  const banners = $('banners');
  if (rawData !== null && !dataPath) banner(banners, 'param', `Ignored ?data=${rawData}: only relative .json paths like tests/fixtures/sample-progress.json are allowed.`);
  if (rawNow !== null && !nowOverride) banner(banners, 'now', `Ignored ?now=${rawNow}: expected 2026-12-05T12:00:00+07:00.`);
  try {
    const cfg = await fetchJson('data/config.json');
    const errs = validateConfig(cfg);
    if (errs.length) banner(banners, 'config', `config.json is invalid (${errs[0].path}: ${errs[0].message}). Using defaults.`);
    else state.config = cfg;
  } catch (e) {
    banner(banners, 'config', `Could not load data/config.json (${e.message}). Using defaults.`);
  }
  // Outside test mode the repo file is no longer shown to every visitor: each person sees their own
  // entries (this browser, or their account). The file stays available for a one-time import.
  if (!testMode) {
    try { state.repo = (await fetchJson('data/progress.json')).entries || []; } catch { state.repo = []; }
    if (servedOffline) banner(banners, 'offline', 'Offline \u2014 changes are kept on this device and sync when you are back online.', 'warn');
    return;
  }
  const path = dataPath;
  try {
    const data = await fetchJson(path);
    const ctx = { config: state.config, today: clock().date };
    const res = validateData(data, ctx);
    const entries = Array.isArray(data.entries) ? data.entries : [];
    if (!res.ok) {
      const seen = new Set();
      state.committed = entries.filter((e) => validateEntry(e, ctx).length === 0 && !seen.has(e.id) && seen.add(e.id));
      banner(banners, 'data', `${path} has ${res.errors.length} problem(s); first: ${res.errors[0].path}: ${res.errors[0].message}. Valid entries are still shown.`, 'error');
    } else state.committed = entries;
  } catch (e) {
    state.committed = [];
    banner(banners, 'data', `Could not load ${path} (${e.message}). You can still add time; it stays on this device.`, 'error');
  }
  if (servedOffline) banner(banners, 'offline', 'Offline \u2014 showing last synced data', 'warn');
  if (testMode) {
    const src = dataPath || 'data/progress.json';
    banner(banners, 'mode', `Sample/test mode: data from ${src}${nowOverride ? `, clock ${nowOverride.iso}` : ''}. Pending entries are kept separately (${PENDING_KEY}).`, 'test');
  }
}

// ---------------------------------------------------------------- render

function matches(e, f) {
  if (f.category && e.category !== f.category) return false;
  if (f.from && e.date < f.from) return false;
  if (f.to && e.date > f.to) return false;
  if (f.q) {
    const hay = [e.subject, e.type, e.activity, e.topic, e.notes].filter(Boolean).join(' ').toLowerCase();
    if (!hay.includes(f.q.toLowerCase())) return false;
  }
  return true;
}

const SORT_OPTIONS = [['newest', 'date', 'desc'], ['oldest', 'date', 'asc'], ['longest', 'minutes', 'desc'], ['shortest', 'minutes', 'asc'], ['category', 'category', 'asc']];

/** What the closed filter row on phones says: "Study, Sat 5 Dec, Newest". */
function filterSummary(f, sortIndex) {
  const dates = f.from && f.from === f.to ? prettyDate(f.from)
    : [f.from && `from ${prettyDate(f.from)}`, f.to && `to ${prettyDate(f.to)}`].filter(Boolean).join(' ');
  const sort = SORT_OPTIONS[sortIndex]?.[0];
  return [CAT_LABEL_SHORT[f.category], dates, f.q && `\u201c${f.q}\u201d`, sort && sort[0].toUpperCase() + sort.slice(1)].filter(Boolean).join(', ');
}

function setSort(key) {
  const cur = state.sort;
  state.sort = cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'minutes' || key === 'date' ? 'desc' : 'asc' };
  state.shown = PAGE;
  render();
  document.querySelector(`#log-table th button[data-key="${key}"]`)?.focus();
}

const tableEls = () => $('log-table');

const CAT_LABEL_SHORT = { study: 'Study', exercise: 'Exercise', career: 'Career' };
const dataEls = () => ({ badge: $('pending-badge'), count: $('data-pending'), pendingBtn: $('btn-pending'), csvBtn: $('btn-csv'), xlsxBtn: $('btn-xlsx') });

export function render() {
  const now = clock();
  const today = now.date;
  const { config } = state;
  const all = combine(state.committed, state.pending).filter((e) => !removing.has(e.id));
  // Totals, charts and streaks count only what the dashboard tracks (Study, Career), with the running session as it would be saved now.
  // Old Exercise entries stay in History and exports.
  const saved = new Set(all.map((e) => e.id));
  const tracked = trackedOnly([...all, ...(timer ? timer.preview().filter((e) => !saved.has(e.id)) : [])]);
  const committedIds = new Set(state.committed.map((e) => e.id));
  const localIds = new Set(state.pending.filter((e) => !committedIds.has(e.id)).map((e) => e.id));
  const cloudOn = signedIn();
  const pendingIds = cloudOn ? cloud.unsent() : localIds;
  const removableIds = cloudOn ? new Set(all.filter((e) => !e.sample).map((e) => e.id)) : localIds;
  const empty = all.length === 0;
  document.body.classList.toggle('is-empty', empty);

  document.body.dataset.date = prettyDate(today) + ' ' + today.slice(0, 4);
  const week = weekReport(tracked, today, today, config);
  const streak = streaks(tracked, today);
  if (timer) timer.render(all);
  const tasks = planner ? planner.tasksFor(today).filter((x) => x.category !== 'exercise') : [];
  $('tm-sub').textContent = [
    `${fmtHM(week.totals.total)} this week`,
    streak.study.current > 1 && `${streak.study.current}-day Study streak`,
    tasks.length && `${tasks.filter((x) => x.done).length}/${tasks.length} tasks done`,
  ].filter(Boolean).join(' \u00b7 ');
  if (calendar) calendar.render(tracked, today, saved);
  renderStreaks($('streaks'), streak);
  renderSummary($('summary'), progressSummary(tracked, today));
  renderReview($('review'), $('rv-range'), weeklyReview(tracked, today, { cats: UI_CATS }));
  if (document.body.dataset.active === 'overview') {
    $('view-title').textContent = prettyDate(today);
  }
  const targetSum = config.targets.study + config.targets.career;
  if (chartsReady) renderWeekChart(chartCanvas, week, targetSum);
  $('week-total').textContent = `Total ${fmtHM(week.totals.total)}`;

  const rows = sortForTable(all.filter((e) => matches(e, state.filters)), state.sort.key, state.sort.dir);
  const shown = rows.slice(0, state.shown);
  const filtered = state.filters.category || state.filters.from || state.filters.to || state.filters.q;
  renderTable(tableEls(), shown, { pendingIds, removableIds, pendingLabel: cloudOn ? 'not synced' : 'this device', onEdit: openEdit, year: today.slice(0, 4) }, removeWithUndo,
    all.length === 0 ? 'Nothing here yet. Tap play on Today, or use Add missed time.' : filtered ? 'Nothing matches these filters.' : 'Nothing here yet.', state.sort, setSort);
  const sel = $('flt-sort');
  const opt = SORT_OPTIONS.findIndex(([, k, d]) => k === state.sort.key && d === state.sort.dir);
  sel.selectedIndex = opt;
  // Only worth saying when the list is cut: filtered, or more rows than shown.
  $('log-count').textContent = all.length && (filtered || shown.length < rows.length) ? `${shown.length} of ${rows.length}${filtered ? ' matching' : ''}` : '';
  $('log-more').hidden = rows.length <= shown.length;

  $('flt-clear').hidden = !filtered;
  $('flt-sum').textContent = filterSummary(state.filters, opt);
  if (planner) planner.render();

  renderPendingBar(dataEls(), { badge: badgeState(localIds.size), local: localIds.size, showLocal: !cloudOn }, all.length > 0);
  renderAccountCard();
  if (all.length > 0) { $('btn-csv').disabled = false; $('btn-csv').title = ''; }
  const xl = $('btn-xlsx');
  if (all.length > 0) {
    xl.disabled = !hasXlsx();
    xl.title = hasXlsx() ? '' : 'SheetJS failed to load';
  }
}

// ---------------------------------------------------------------- sync badge and account card

function badgeState(local) {
  if (testMode) return { text: `Pending ${local}`, warn: local > 0 };
  if (!cloud?.configured) return { text: 'Saved on this device', warn: false };
  if (!signedIn()) return { text: local ? `Not synced \u00b7 ${local}` : 'Sign in to sync', warn: local > 0 };
  const s = cloud.status();
  if (s.state === 'syncing') return { text: 'Syncing\u2026', warn: false };
  if (s.state === 'offline') return { text: s.waiting ? `Offline \u00b7 ${s.waiting}` : 'Offline', warn: s.waiting > 0 };
  if (s.state === 'error') return { text: 'Sync problem', warn: true };
  return { text: s.waiting ? `Saving ${s.waiting}` : 'Synced', warn: false };
}

function repoImportCount() {
  if (!signedIn() || !state.repo?.length) return 0;
  const have = new Set(state.committed.map((e) => e.id));
  return state.repo.filter((e) => !have.has(e.id)).length;
}

function renderAccountCard() {
  if (testMode) { $('account').hidden = true; return; }
  const on = signedIn();
  renderAccount($('account'), {
    configured: !!cloud?.configured, google: acct.google, signedIn: on, email: on ? cloud.email() : '',
    status: on ? cloud.status() : null, sentTo: acct.sentTo, busy: acct.busy, message: acct.message,
    importCount: repoImportCount(), localCount: on ? 0 : state.pending.length,
  }, {
    async sendLink(email) {
      acct.busy = true; acct.message = ''; render();
      try { await cloud.sendLink(email); acct.sentTo = email; } catch (e) { acct.message = `Could not send the email: ${e.message}`; }
      acct.busy = false; render();
    },
    async verify(email, code) {
      acct.busy = true; acct.message = ''; render();
      try { await cloud.verifyCode(email, code); acct.sentTo = ''; afterSignIn(); } catch (e) { acct.message = `That code did not work: ${e.message}`; }
      acct.busy = false; render();
    },
    google: () => cloud.signInWithGoogle(),
    resetEmail() { acct.sentTo = ''; acct.message = ''; render(); },
    syncNow: () => cloud.sync({ full: true }),
    async signOut() {
      if (cloud.unsaved()) await cloud.sync();
      const w = cloud.unsaved();
      if (w && !(await confirmSheet({
        title: 'Sign out?',
        text: `${w} ${w === 1 ? 'change has' : 'changes have'} not reached your account yet. Signing out deletes ${w === 1 ? 'it' : 'them'} from this device.`,
        ok: 'Sign out anyway', danger: true,
      }))) return;
      await cloud.signOut();
      store.del(DEEP_KEY); // the timer stays in the account; the next person here starts clean
      timer.reload();
      refreshSources();
      render();
      toast('Signed out. Your data stays in your account.');
    },
    importRepo() {
      const ctx = { config: state.config, today: clock().date };
      const have = new Set(state.committed.map((e) => e.id));
      const good = state.repo.filter((e) => !have.has(e.id) && validateEntry(e, ctx).length === 0);
      cloud.adopt(good);
      refreshSources();
      render();
      toast(`Imported ${good.length} entries from data/progress.json.`);
    },
  });
}

/** After any sign-in: entries made on this device before move into the account, then sync starts. */
function afterSignIn() {
  if (state.pending.length) {
    const n = state.pending.length;
    if (cloud.adopt(state.pending)) {
      savePending([]);
      toast(`${n} saved times from this device moved into your account.`);
    }
  }
  refreshSources();
  cloud.start();
  cloud.sync({ full: true });
}

// ---------------------------------------------------------------- events

function bindFilters() {
  const map = { 'flt-from': 'from', 'flt-to': 'to', 'flt-q': 'q' };
  for (const [id, key] of Object.entries(map)) {
    $(id).addEventListener('input', (ev) => { state.filters[key] = ev.target.value.trim(); state.shown = PAGE; render(); });
  }
  const seg = $('flt-cat');
  const radios = [...seg.querySelectorAll('input')];
  const setCat = (v) => {
    state.filters.category = v;
    radios.forEach((r, i) => { r.checked = r.value === v; if (r.checked) seg.style.setProperty('--i', String(i)); });
    state.shown = PAGE;
    render();
  };
  seg.addEventListener('change', (ev) => setCat(ev.target.value));
  $('flt-clear').addEventListener('click', () => {
    for (const id of Object.keys(map)) $(id).value = '';
    state.filters.from = ''; state.filters.to = ''; state.filters.q = '';
    setCat('');
    (radios[0].offsetParent ? radios[0] : $('flt-toggle')).focus();
  });
  $('flt-toggle').addEventListener('click', (ev) => {
    const b = ev.currentTarget;
    b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
  });
  $('flt-sort').addEventListener('change', (ev) => {
    const [, key, dir] = SORT_OPTIONS.find(([v]) => v === ev.target.value);
    state.sort = { key, dir };
    state.shown = PAGE;
    render();
  });
  $('log-more').addEventListener('click', () => { state.shown += PAGE; render(); });
}

function bindData() {
  const all = () => { flushRemovals(); return combine(state.committed, state.pending); };
  $('btn-pending').addEventListener('click', () => {
    flushRemovals();
    if (!state.pending.length) return;
    const name = downloadPending(state.pending, clock());
    toast(`Downloaded ${name}. Run /sync in Claude Code to merge it.`);
  });
  $('btn-csv').addEventListener('click', () => { if (all().length) toast(`Downloaded ${downloadCsv(all(), clock())}`); });
  $('btn-xlsx').addEventListener('click', () => {
    if (!all().length) return;
    if (!hasXlsx()) { toast('SheetJS failed to load, so XLSX is unavailable. Use CSV.', 'error'); return; }
    toast(`Downloaded ${downloadXlsx(all(), state.config, clock())}`);
  });
}

function startCharts() {
  chartsReady = true;
  render();
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
}

// ---------------------------------------------------------------- top tabs and the save popup

const VIEW_KEY = 'dp.view.v1';
const VIEW_TITLES = { overview: 'Today', planner: 'Plan', log: 'Input', goals: 'Progress' };
const LOG_HASHES = ['#data', '#account', '#terms'];

// Input page switch: History | Study & CV (the lists behind the rows on Today).
const INPUT_KEY = 'dp.inputtab.v1';
function showInputPanel(name) {
  if (name !== 'terms') name = 'history';
  const seg = $('input-switch');
  [...seg.querySelectorAll('input')].forEach((r, i) => { r.checked = r.value === name; if (r.checked) seg.style.setProperty('--i', String(i)); });
  $('terms').hidden = name !== 'terms';
  $('history').hidden = name !== 'history';
  store.set(INPUT_KEY, name);
}
function bindInputSwitch() {
  $('input-switch').addEventListener('change', (ev) => showInputPanel(ev.target.value));
  showInputPanel(location.hash === '#terms' ? 'terms' : store.get(INPUT_KEY));
  window.addEventListener('hashchange', () => { if (location.hash === '#terms') showInputPanel('terms'); });
  document.addEventListener('click', (ev) => { if (ev.target.closest('a[href="#terms"]')) showInputPanel('terms'); });
}

function showView(name) {
  if (!VIEW_TITLES[name]) name = 'overview';
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
  document.querySelectorAll('.tab').forEach((t) => {
    if (t.dataset.view === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  $('view-title').textContent = VIEW_TITLES[name];
  document.body.dataset.active = name;
  store.set(VIEW_KEY, name);
  if (planner) render();
}

function setupTabs() {
  // Jump (not smooth-scroll) to the top on a tab switch: the cards animate in instead, so the page never scrolls and swaps at once.
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { showView(t.dataset.view); window.scrollTo({ top: 0, behavior: 'instant' }); }));
  // In-page links switch to the tab that holds their target first.
  const follow = () => {
    if (LOG_HASHES.includes(location.hash)) showView('log');
    else if (location.hash === '#today' || location.hash === '#deep-work') showView('overview');
  };
  window.addEventListener('hashchange', follow);
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    if (a && LOG_HASHES.includes(a.getAttribute('href'))) showView('log');
  });
  document.querySelectorAll('.js-goto').forEach((b) => b.addEventListener('click', () => {
    showView(b.dataset.goto);
    if (b.dataset.goto === 'planner') planner?.openDay(clock().date);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }));
  showView(LOG_HASHES.includes(location.hash) ? 'log' : ['#today', '#deep-work'].includes(location.hash) ? 'overview' : store.get(VIEW_KEY) || 'overview');
  // The browser tried to scroll to the hash while its tab was still hidden: do it now.
  if (LOG_HASHES.includes(location.hash)) requestAnimationFrame(() => scrollUnderHeader($(location.hash.slice(1))));
}

/** Scroll so the element sits just under the sticky header (taller on phones, where the tabs wrap below the title). */
function scrollUnderHeader(node) {
  if (!node) return;
  const header = document.querySelector('.top')?.getBoundingClientRect().bottom || 0;
  // Layout position (offsetTop chain), not getBoundingClientRect: the tab's cards are still sliding in with a transform.
  let y = 0;
  for (let n = node; n; n = n.offsetParent) y += n.offsetTop;
  window.scrollTo({ top: Math.max(0, y - header - 12), behavior: 'instant' });
}

function openEdit(entry) {
  const sheet = $('save-sheet');
  if (!sheet.open) sheet.showModal();
  quickAdd.edit(entry);
}

function addMissed(target) {
  const sheet = $('save-sheet');
  if (!sheet.open) sheet.showModal();
  quickAdd.manual(target);
}

/** From the calendar: History, filtered to one day, where every entry can be edited or removed. */
function editDay(date) {
  $('flt-clear').click();
  for (const [id, key] of [['flt-from', 'from'], ['flt-to', 'to']]) { $(id).value = date; state.filters[key] = date; }
  showInputPanel('history');
  showView('log');
  $('flt-clear').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** The save popup: add missed time, or edit an entry. */
function setupSaveSheet() {
  const sheet = $('save-sheet');
  $('btn-add-missed').addEventListener('click', () => addMissed());
  $('sheet-cancel').addEventListener('click', () => sheet.close());
  // Tap on the dimmed backdrop (outside the panel) closes it, like a phone sheet.
  sheet.addEventListener('click', (ev) => { if (ev.target === sheet) sheet.close(); });
}

// ---------------------------------------------------------------- service worker

// Updates apply quietly: when the app goes to the background, the new version takes over and the page
// reloads unseen. A small top banner shows at most once every 3 days, hides itself after 6 s.
const UPDATE_NOTE_KEY = 'dp.updatenote.v1';

function applyUpdate(worker) {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  worker.postMessage({ type: 'SKIP_WAITING' });
}

function offerUpdate(worker) {
  if (offerUpdate.bound) return;
  offerUpdate.bound = true;
  document.addEventListener('visibilitychange', () => { if (document.hidden) applyUpdate(worker); });
  const today = clock().date;
  const last = store.get(UPDATE_NOTE_KEY);
  if (last && addDays(last, 3) > today) return;
  store.set(UPDATE_NOTE_KEY, today);
  const note = document.createElement('div');
  note.className = 'update-note';
  note.setAttribute('role', 'status');
  note.innerHTML = '<span class="un-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg></span>'
    + '<span class="un-t">New version</span><button type="button" class="un-go">Reload</button>'
    + '<button type="button" class="un-x" aria-label="Dismiss">×</button>';
  const close = () => { note.classList.add('out'); setTimeout(() => note.remove(), 320); };
  note.querySelector('.un-go').addEventListener('click', () => applyUpdate(worker));
  note.querySelector('.un-x').addEventListener('click', close);
  setTimeout(close, 6000);
  document.body.append(note);
}

async function registerServiceWorker() {
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!('serviceWorker' in navigator) || !secure) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting); };
    offer();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offer(); });
    });
  } catch (e) {
    console.warn('Service worker not registered:', e.message);
  }
}

export async function init() {
  registerServiceWorker();
  bindFilters();
  bindData();
  await loadData();
  applyTerms();
  state.pending = loadPending();
  // Pending entries that now exist in committed data were synced: drop them.
  const ids = new Set(state.committed.map((e) => e.id));
  if (state.pending.some((e) => ids.has(e.id))) savePending(state.pending.filter((e) => !ids.has(e.id)));
  if (!testMode) {
    cloud = createCloud({
      store,
      validate: (e) => validateEntry(e, { config: configAccepting(state.config, e), today: clock().date }).length === 0,
      // Personal terms ride inside the planner object, so no new column is needed in user_state.
      getState: () => {
        const p = JSON.parse(store.get(PLAN_KEY) || 'null') || { version: 1, days: {}, weeks: {} };
        return { planner: { ...p, terms: loadTerms(), dump: loadDump() }, deep: JSON.parse(store.get(DEEP_KEY) || 'null') };
      },
      setPlanner({ terms, dump, ...plan }) {
        store.set(PLAN_KEY, JSON.stringify(plan));
        if (terms) store.set(TERMS_KEY, JSON.stringify(normalizeTerms(terms)));
        if (dump) store.set(DUMP_KEY, JSON.stringify(normalizeDump(dump)));
        applyTerms();
        quickAdd?.refresh();
        termsPanel?.render();
        dumpBar?.reload();
        planner?.reload();
      },
      mergeDeep: (deep) => (timer ? timer.merge(deep, store.set) : false),
      now: () => toSecs(clock()),
      onStoreFail: () => toast('This browser is out of storage. Keep Dash open until it says Synced.', 'error'),
      onChange() { refreshSources(); if (planner) render(); },
    });
    const back = cloud.configured ? await cloud.consumeRedirect() : { done: false };
    if (back.error) acct.message = `Sign-in did not finish: ${back.error}`;
    if (cloud.configured) cloud.providers().then((p) => { acct.google = p.google; render(); });
    refreshSources();
  }
  quickAdd = initQuickAdd($('add-form'), {
    getConfig: () => state.config, get today() { return clock().date; }, last: loadLast(), getNow: clock,
    // Open Study/Career tasks from Plan > Daily, so saved time can be linked to one (and tick it).
    getTasks: (d) => (planner ? planner.tasksFor(d).filter((t) => !t.done && t.category !== 'exercise') : []),
    addTerm: (cat, text) => changeTerms(addTerm(loadTerms(), state.config, cat, text)),
    hideTerm: (cat, value) => changeTerms(hideTerm(loadTerms(), state.config, cat, value)),
    onSubmit(entry, last, editing, taskId) {
      $('save-sheet').close();
      if (editing) { updateEntry(entry); toast(`Updated: ${fmtHM(entry.minutes)} on ${entry.date}.`); return; }
      store.set(LAST_KEY, JSON.stringify(last));
      addPending(entry);
      if (taskId) planner?.markDone(entry.date, taskId);
      const what = (entry.subject || entry.activity || '').replace(/-/g, ' ');
      toast(`Saved ${fmtHM(entry.minutes)} of ${CAT_LABEL_SHORT[entry.category]} · ${what}.`);
    },
  });
  // Study / Career daily targets: set from each group's heading on Today, saved with this person's terms (synced).
  const targets = {
    getTarget: (c) => state.config.targets[c],
    getDefault: (c) => baseConfig.targets[c],
    isCustom: (c) => loadTerms().targets?.[c] !== undefined,
    save(c, minutes) {
      const r = changeTerms(setTarget(loadTerms(), c, minutes));
      if (!r.error) toast(minutes === null ? `${CAT_LABEL_SHORT[c]} target is back to ${fmtHM(baseConfig.targets[c])}.` : `${CAT_LABEL_SHORT[c]} target: ${fmtHM(minutes)} a day.`);
      return r;
    },
  };
  dumpBar = initDump($('brain-dump'), {
    key: DUMP_KEY, store: syncedStore,
    // A brain dump item becomes a task in today's plan (Plan > Daily), where it can be ticked.
    moveToToday({ text, category }) {
      if (!planner) return null;
      const day = clock().date;
      const id = planner.addTask(day, { text, category });
      return { undo: () => planner.removeTask(day, id) };
    },
  });
  planner = initPlanner($('planning'), {
    key: PLAN_KEY, store: syncedStore, getToday: () => clock().date, getConfig: () => state.config,
    getEntries: () => combine(state.committed, state.pending), onError: (m) => toast(m, 'error'),
    onChange: () => render(),
  });
  timer = initTimer($('deep-work'), {
    key: DEEP_KEY, store: syncedStore, getNow: clock, getConfig: () => state.config,
    saveEntries: saveSessions,
    editEntry(id) { const e = combine(state.committed, state.pending).find((x) => x.id === id); if (e) openEdit(e); },
    addMissed, openTarget: (c) => openTarget(targets, c),
    addTerm: (cat, text) => changeTerms(addTerm(loadTerms(), state.config, cat, text)),
    hideTerm: (cat, value) => changeTerms(hideTerm(loadTerms(), state.config, cat, value)),
    fresh: () => (signedIn() ? cloud.fresh() : Promise.resolve()),
    onChange: () => render(), chip: $('now-timer'),
  });
  calendar = initCalendar($('hours'), { onEditDay: editDay });
  termsPanel = initTerms($('terms-body'), {
    getConfig: () => state.config,
    add: (cat, text) => changeTerms(addTerm(loadTerms(), state.config, cat, text)),
    hide: (cat, value) => changeTerms(hideTerm(loadTerms(), state.config, cat, value)),
  });
  bindInputSwitch();
  setupTabs();
  render();
  // Stagger index per view (capped), so a tab's first card never waits behind the other tabs' cards.
  document.querySelectorAll('.view').forEach((v) => v.querySelectorAll('.card').forEach((c, i) => c.style.setProperty('--i', String(Math.min(i, 5)))));
  setupSaveSheet();
  // Another tab of Dash changed something: pick it up.
  window.addEventListener('storage', (ev) => {
    // Signed in or out in another tab (a token refresh keeps the value): start again on the same footing.
    if (!testMode && ev.key === 'dp.auth.v1' && !!ev.newValue !== signedIn()) { location.reload(); return; }
    if (ev.key !== DEEP_KEY && ev.key !== PENDING_KEY && !ev.key?.startsWith('dp.outbox.')) return;
    if (signedIn()) { cloud.reload(); refreshSources(); } else state.pending = loadPending();
    timer.reload();
    render();
  });
  // Back from the background, perhaps on a new day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  if (signedIn()) afterSignIn();
  if (document.readyState === 'complete') startCharts();
  else window.addEventListener('load', startCharts, { once: true });
}

init().catch((e) => { console.error(e); banner($('banners'), 'fatal', `Dashboard failed to start: ${e.message}`, 'error'); });
