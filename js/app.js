// Bootstrap and state. Every panel renders from combine(committed, pending).
import {
  DEFAULT_CONFIG, jakartaNow, parseNowOverride, combine, dayTotals, planStatus, weekReport, streaks,
  heatCells, sortForTable, validateConfig, validateData, validateEntry, fileStamp,
} from './store.js';
import {
  renderToday, renderStreaks, renderInsights, renderPendingBar, renderTable, initQuickAdd, toast, banner, prettyDate,
} from './ui.js';
import { renderWeekChart, renderHeatmap } from './charts.js';
import { downloadPending, downloadCsv, downloadXlsx, hasXlsx } from './export.js';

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

const $ = (id) => document.getElementById(id);
const clock = () => nowOverride || jakartaNow();

export const state = {
  config: DEFAULT_CONFIG, committed: [], pending: [],
  filters: { category: '', from: '', to: '', q: '' }, sort: { key: 'date', dir: 'desc' }, shown: PAGE,
};

// Kept here because the fallback replaces the canvas in the DOM.
const chartCanvas = document.getElementById('week-chart');
let chartsReady = false;
let quickAdd = null;
let servedOffline = false;

// ---------------------------------------------------------------- storage

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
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
  const good = obj.entries.filter((e) => validateEntry(e, ctx).length === 0);
  if (good.length !== obj.entries.length) {
    store.set(`dp.pending.corrupt.${stamp()}`, raw);
    toast(`${obj.entries.length - good.length} invalid pending entries were ignored (raw copy kept).`, 'error');
  }
  return good;
}

export function savePending(entries) {
  state.pending = entries;
  if (!store.set(PENDING_KEY, JSON.stringify({ version: 1, entries }))) toast('Could not save pending entries in this browser.', 'error');
}
// View Transitions animate the new row and the total; plain render when unsupported or when motion is reduced.
export function renderAnimated() {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition === 'function' && !reduce) document.startViewTransition(() => render());
  else render();
}
export function addPending(entry) { savePending([...state.pending, entry]); renderAnimated(); }
export function removePending(id) { savePending(state.pending.filter((e) => e.id !== id)); renderAnimated(); }

function loadLast() {
  try { return JSON.parse(store.get(LAST_KEY) || '{}') || {}; } catch { return {}; }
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
  const path = dataPath || 'data/progress.json';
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
    banner(banners, 'data', `Could not load ${path} (${e.message}). Quick-add still works; entries stay pending in this browser.`, 'error');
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

function setSort(key) {
  const cur = state.sort;
  state.sort = cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'minutes' || key === 'date' ? 'desc' : 'asc' };
  state.shown = PAGE;
  render();
  document.querySelector(`#log-table th button[data-key="${key}"]`)?.focus();
}

const tableEls = () => $('log-table');
const todayEls = () => ({ total: $('today-total'), bars: $('today-bars'), plan: $('today-plan') });
const dataEls = () => ({ badge: $('pending-badge'), count: $('data-pending'), pendingBtn: $('btn-pending'), csvBtn: $('btn-csv'), xlsxBtn: $('btn-xlsx') });

export function render() {
  const now = clock();
  const today = now.date;
  const { config } = state;
  const all = combine(state.committed, state.pending);
  const committedIds = new Set(state.committed.map((e) => e.id));
  const pendingIds = new Set(state.pending.filter((e) => !committedIds.has(e.id)).map((e) => e.id));

  $('today-date').textContent = prettyDate(today) + ' ' + today.slice(0, 4);
  renderToday(todayEls(), { totals: dayTotals(all, today), targets: config.targets, plan: planStatus(all, today, config) });
  renderStreaks($('streaks'), streaks(all, today));
  const week = weekReport(all, today, today, config);
  renderInsights($('insights'), week);
  const targetSum = config.targets.study + config.targets.exercise + config.targets.career;
  renderHeatmap($('heatmap'), heatCells(all, today, 12, config), targetSum);
  if (chartsReady) renderWeekChart(chartCanvas, week, targetSum);

  const rows = sortForTable(all.filter((e) => matches(e, state.filters)), state.sort.key, state.sort.dir);
  const shown = rows.slice(0, state.shown);
  const filtered = state.filters.category || state.filters.from || state.filters.to || state.filters.q;
  renderTable(tableEls(), shown, pendingIds, removePending,
    all.length === 0 ? 'No entries yet \u2014 log one below or run /log in Claude Code' : filtered ? 'No entries match these filters.' : 'No entries.', state.sort, setSort);
  const sel = $('flt-sort');
  const opt = SORT_OPTIONS.findIndex(([, k, d]) => k === state.sort.key && d === state.sort.dir);
  sel.selectedIndex = opt;
  $('log-count').textContent = all.length ? `Showing ${shown.length} of ${rows.length}${filtered ? ' matching' : ''} entries` : '';
  $('log-more').hidden = rows.length <= shown.length;

  renderPendingBar(dataEls(), pendingIds.size, all.length > 0);
  if (all.length > 0) { $('btn-csv').disabled = false; $('btn-csv').title = ''; }
  const xl = $('btn-xlsx');
  if (all.length > 0) {
    xl.disabled = !hasXlsx();
    xl.title = hasXlsx() ? '' : 'SheetJS failed to load';
  }
}

// ---------------------------------------------------------------- events

function bindFilters() {
  const map = { 'flt-cat': 'category', 'flt-from': 'from', 'flt-to': 'to', 'flt-q': 'q' };
  for (const [id, key] of Object.entries(map)) {
    $(id).addEventListener('input', (ev) => { state.filters[key] = ev.target.value.trim(); state.shown = PAGE; render(); });
  }
  $('flt-sort').addEventListener('change', (ev) => {
    const [, key, dir] = SORT_OPTIONS.find(([v]) => v === ev.target.value);
    state.sort = { key, dir };
    state.shown = PAGE;
    render();
  });
  $('log-more').addEventListener('click', () => { state.shown += PAGE; render(); });
}

function bindData() {
  const all = () => combine(state.committed, state.pending);
  $('btn-pending').addEventListener('click', () => {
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

// ---------------------------------------------------------------- Android quick-add access (hash, floating button)

function goQuickAdd() {
  $('quick-add').scrollIntoView({ block: 'start' });
  quickAdd?.focusMinutes();
}

function setupQuickAddAccess() {
  const fab = $('fab');
  if (location.hash === '#quick-add') goQuickAdd();
  window.addEventListener('hashchange', () => { if (location.hash === '#quick-add') goQuickAdd(); });
  fab.addEventListener('click', (ev) => { ev.preventDefault(); goQuickAdd(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => fab.classList.toggle('away', entry.isIntersecting), { threshold: 0.15 }).observe($('quick-add'));
  }
}

// ---------------------------------------------------------------- service worker

function showUpdateToast(worker) {
  if ($('toasts').querySelector('.update')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast update';
  b.textContent = 'Update ready \u2014 tap to reload';
  b.addEventListener('click', () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
  $('toasts').append(b);
}

async function registerServiceWorker() {
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!('serviceWorker' in navigator) || !secure) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) showUpdateToast(reg.waiting); };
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
  state.pending = loadPending();
  // Pending entries that now exist in committed data were synced: drop them.
  const ids = new Set(state.committed.map((e) => e.id));
  if (state.pending.some((e) => ids.has(e.id))) savePending(state.pending.filter((e) => !ids.has(e.id)));
  quickAdd = initQuickAdd($('add-form'), {
    config: state.config, today: clock().date, last: loadLast(), getNow: clock,
    onSubmit(entry, last) {
      store.set(LAST_KEY, JSON.stringify(last));
      addPending(entry);
      const what = entry.subject || entry.type || entry.activity;
      toast(`Added ${entry.category} ${entry.minutes}m ${what} (pending: ${state.pending.length})`);
    },
  });
  render();
  document.querySelectorAll('.card').forEach((c, i) => c.style.setProperty('--i', String(i)));
  setupQuickAddAccess();
  if (document.readyState === 'complete') startCharts();
  else window.addEventListener('load', startCharts, { once: true });
}

init().catch((e) => { console.error(e); banner($('banners'), 'fatal', `Dashboard failed to start: ${e.message}`, 'error'); });
