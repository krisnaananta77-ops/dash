// Bootstrap and state. Every panel renders from combine(committed, pending).
import {
  DEFAULT_CONFIG, jakartaNow, parseNowOverride, combine, dayTotals, planStatus, weekReport, streaks,
  heatCells, sortForTable, addDays, validateConfig, validateData, validateEntry, fileStamp,
} from './store.js';
import {
  renderStreaks, renderInsights, renderPendingBar, renderTable, initQuickAdd, toast, banner, prettyDate,
} from './ui.js';
import { renderWeekChart, renderHeatmap } from './charts.js';
import { downloadPending, downloadCsv, downloadXlsx, hasXlsx } from './export.js';
import { initPlanner } from './planner.js';
import { renderDayline, renderStatus, renderCatCards, renderTimeline, initDeepWork } from './overview.js';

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

const $ = (id) => document.getElementById(id);
const clock = () => nowOverride || jakartaNow();

export const state = {
  config: DEFAULT_CONFIG, committed: [], pending: [],
  day: null,
  filters: { category: '', from: '', to: '', q: '' }, sort: { key: 'date', dir: 'desc' }, shown: PAGE,
};

// Kept here because the fallback replaces the canvas in the DOM.
const chartCanvas = document.getElementById('week-chart');
let chartsReady = false;
let quickAdd = null;
let planner = null;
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

/** The day's goals: weekly-template items from config.plan plus Planner tasks. */
function dayGoals(all, day, config) {
  const items = planStatus(all, day, config).map((p) => ({
    category: p.item.category,
    text: `${p.item.subject || CAT_LABEL_SHORT[p.item.category]} · ${p.item.minutes} min`,
    state: p.done ? 'done' : p.logged ? 'part' : 'todo',
    note: p.done ? 'Done' : p.logged ? `${Math.min(p.logged, p.item.minutes)}/${p.item.minutes} min` : 'To do',
  }));
  for (const t of planner ? planner.tasksFor(day) : []) {
    items.push({ category: t.category, text: t.minutes ? `${t.text} · ${t.minutes} min` : t.text, state: t.done ? 'done' : 'todo', note: t.done ? 'Done' : 'Planned' });
  }
  return items;
}
const CAT_LABEL_SHORT = { study: 'Study', exercise: 'Exercise', career: 'Career' };
const dataEls = () => ({ badge: $('pending-badge'), count: $('data-pending'), pendingBtn: $('btn-pending'), csvBtn: $('btn-csv'), xlsxBtn: $('btn-xlsx') });

export function render() {
  const now = clock();
  const today = now.date;
  const { config } = state;
  const all = combine(state.committed, state.pending);
  const committedIds = new Set(state.committed.map((e) => e.id));
  const pendingIds = new Set(state.pending.filter((e) => !committedIds.has(e.id)).map((e) => e.id));

  if (!state.day || state.day > today) state.day = today;
  const day = state.day;
  document.body.dataset.date = prettyDate(today) + ' ' + today.slice(0, 4);
  if (document.body.dataset.active && document.body.dataset.active !== 'overview') $('view-eyebrow').textContent = document.body.dataset.date;
  const totals = dayTotals(all, day);
  const goals = dayGoals(all, day, config);
  const done = goals.filter((g) => g.state === 'done').length;
  renderDayline({ num: $('day-num'), mon: $('day-mon'), label: $('day-label'), goals: $('goals-done'), next: $('day-next') }, { day, today, done, total: goals.length });
  renderStatus({ title: $('status-title'), sub: $('status-sub') }, { done, total: goals.length, minutes: totals.total, isToday: day === today });
  renderCatCards(document.querySelectorAll('.glow-foot'), { totals, targets: config.targets });
  renderTimeline($('timeline'), $('tl-count'), goals, day === today);
  renderStreaks($('streaks'), streaks(all, today));
  const week = weekReport(all, today, today, config);
  renderInsights($('insights'), week);
  const targetSum = config.targets.study + config.targets.exercise + config.targets.career;
  renderHeatmap($('heatmap'), heatCells(all, today, 12, config), targetSum);
  if (chartsReady) renderWeekChart(chartCanvas, week, targetSum);
  $('week-total').textContent = `Total: ${week.totals.total} min`;
  const peak = week.days.reduce((a, d) => (d.totals.total > (a ? a.totals.total : 0) ? d : a), null);
  $('week-peak').hidden = !peak;
  if (peak) $('week-peak').textContent = `Peak: ${prettyDate(peak.date).split(' ')[0]}`;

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

  $('flt-clear').hidden = !filtered;
  if (planner) planner.render();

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
    radios[0].focus();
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

// ---------------------------------------------------------------- top tabs (Overview, Planner, Projects, Goals)

const VIEW_KEY = 'dp.view.v1';
const VIEW_TITLES = { overview: 'Today at a glance', planner: 'Plan your days', projects: 'Projects', goals: 'Goals' };

function showView(name) {
  if (!VIEW_TITLES[name]) name = 'overview';
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
  document.querySelectorAll('.tab').forEach((t) => {
    if (t.dataset.view === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  $('view-title').textContent = VIEW_TITLES[name];
  $('view-eyebrow').textContent = name === 'overview' ? 'Your daily progress' : document.body.dataset.date || '';
  document.body.dataset.active = name;
  store.set(VIEW_KEY, name);
}

function setupTabs() {
  // Jump (not smooth-scroll) to the top on a tab switch: the cards animate in instead, so the page never scrolls and swaps at once.
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { showView(t.dataset.view); window.scrollTo({ top: 0, behavior: 'instant' }); }));
  // Links into the overview (#quick-add, #today, #data) switch back to it first.
  const toOverview = () => { if (['#quick-add', '#today', '#data'].includes(location.hash)) showView('overview'); };
  window.addEventListener('hashchange', toOverview);
  $('pending-badge').addEventListener('click', () => showView('overview'));
  document.querySelectorAll('.js-goto').forEach((b) => b.addEventListener('click', () => {
    showView(b.dataset.goto);
    if (b.dataset.goto === 'planner') planner?.openDay(state.day || clock().date);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }));
  document.querySelectorAll('.js-quickadd').forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); goQuickAdd(); }));
  $('day-prev').addEventListener('click', () => { state.day = addDays(state.day || clock().date, -1); render(); });
  $('day-next').addEventListener('click', () => { state.day = addDays(state.day || clock().date, 1); render(); });
  showView(location.hash && location.hash !== '#' ? 'overview' : store.get(VIEW_KEY) || 'overview');
}

function goQuickAdd() {
  showView('overview');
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
  planner = initPlanner($('planning'), {
    key: PLAN_KEY, store, getToday: () => clock().date, getConfig: () => state.config,
    getEntries: () => combine(state.committed, state.pending), onError: (m) => toast(m, 'error'),
    onChange: () => render(),
  });
  initDeepWork($('deep-work'), {
    key: DEEP_KEY, store,
    onLog(mins) {
      goQuickAdd();
      const m = $('f-minutes');
      m.value = String(mins);
      m.dispatchEvent(new Event('input', { bubbles: true }));
      toast(`Deep work ${mins} min filled in. Pick the category and press Add entry.`);
    },
  });
  setupTabs();
  render();
  // Stagger index per view (capped), so a tab's first card never waits behind the other tabs' cards.
  document.querySelectorAll('.view').forEach((v) => v.querySelectorAll('.card').forEach((c, i) => c.style.setProperty('--i', String(Math.min(i, 5)))));
  setupQuickAddAccess();
  if (document.readyState === 'complete') startCharts();
  else window.addEventListener('load', startCharts, { once: true });
}

init().catch((e) => { console.error(e); banner($('banners'), 'fatal', `Dashboard failed to start: ${e.message}`, 'error'); });
