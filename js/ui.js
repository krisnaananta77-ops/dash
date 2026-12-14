// DOM rendering and events. No business logic: numbers come from store.js, text goes in via textContent.
import {
  CATEGORIES, INTENSITIES, WEEKDAY_NAMES, weekdayIndex,
  parseDuration, validateEntry, makeEntry, resolveAlias, shownTerms,
} from './store.js';

export const CAT_LABEL = { study: 'Study', exercise: 'Exercise', career: 'Career' };
/** Categories the dashboard offers. Exercise stays readable in old entries and the CLI, but is no longer offered or tracked here. */
export const UI_CATS = CATEGORIES.filter((c) => c !== 'exercise');
/** Entries the dashboard counts in totals, charts and streaks (UI_CATS only). */
export const trackedOnly = (entries) => entries.filter((e) => UI_CATS.includes(e.category));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    // CSSOM, not a style attribute: the page CSP has no 'unsafe-inline' for styles.
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
  return n;
}

export const clear = (n) => { n.replaceChildren(); return n; };
export const prettyDate = (iso) => `${WEEKDAY_NAMES[weekdayIndex(iso)]} ${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
export const niceName = (s) => String(s).replace(/-/g, ' ');
const fmt = (n) => String(Number.isFinite(n) ? n : 0);

// ---------------------------------------------------------------- today

export function renderStreaks(root, s) {
  clear(root);
  for (const [key, label] of [['study', 'Study'], ['career', 'Career']]) {
    const v = s[key];
    root.append(el('li', { class: `streak c-${key}` },
      el('span', { class: 'streak-n', text: fmt(v.current) }),
      el('span', { class: 'streak-l', text: label }),
      el('span', { class: 'muted streak-b', text: `best ${fmt(v.longest)}` }),
    ));
  }
}

/** Progress tab: three numbers (this week, best day, daily average) and time per subject this month. */
export function renderSummary(root, s) {
  clear(root);
  const d = s.week.delta;
  const vs = vsLastWeek(d, s.week.lastMinutes);
  const tile = (label, value, sub, cls = '') => el('li', { class: `sum-tile ${cls}` },
    el('span', { class: 'sum-l', text: label }), el('span', { class: 'sum-n', text: value }), el('span', { class: 'sum-s muted', text: sub }));
  root.append(
    tile('This week', fmtHM(s.week.minutes), vs, d > 0 ? 'up' : d < 0 ? 'down' : ''),
    tile('Best day', s.best ? fmtHM(s.best.minutes) : '\u2013', s.best ? prettyDate(s.best.date) : 'no time yet'),
    tile('Daily average', fmtHM(s.avg.minutes), `last 30 days \u00b7 ${s.avg.activeDays} active`),
  );
}

/** "Loss Models", "CV", "Case competition": the same names the "This month by subject" list uses. */
function itemName(category, raw0) {
  const raw = category === 'career' ? niceName(raw0) : raw0;
  return raw.length <= 3 ? raw.toUpperCase() : raw[0].toUpperCase() + raw.slice(1);
}

/** Weekly review card (store.js weeklyReview): Study and Career vs the same days last week, what moved most, active days. */
export function renderReview(root, rangeEl, r) {
  clear(root);
  const first = WEEKDAY_NAMES[0];
  const lastDay = WEEKDAY_NAMES[r.days - 1];
  rangeEl.textContent = r.days === 1 ? `${first} only, both weeks` : `${first}–${lastDay}, both weeks`;
  const tiles = el('ul', { class: 'rv-tiles' }, r.rows.map((row) => el('li', { class: `rv-tile c-${row.category}${row.delta > 0 ? ' up' : row.delta < 0 ? ' down' : ''}` },
    el('span', { class: 'rv-l' }, el('i', { class: 'rv-dot', 'aria-hidden': 'true' }), CAT_LABEL[row.category]),
    el('span', { class: 'rv-n', text: fmtHM(row.now) }),
    el('span', { class: 'rv-d', text: vsLastWeek(row.delta, row.last) }),
    el('span', { class: 'rv-s', text: `last week ${fmtHM(row.last)}` }))));
  const moved = el('div', { class: 'rv-moved' }, el('h3', { class: 'sub', text: 'Moved most' }),
    r.moved.length
      ? el('ul', { class: 'rv-list' }, r.moved.map((m) => el('li', { class: `rv-row c-${m.category}` },
        el('span', { class: 'rv-name' }, el('i', { class: 'rv-dot', 'aria-hidden': 'true' }), itemName(m.category, m.name)),
        el('span', { class: 'rv-from', text: `${fmtHM(m.last)} → ${fmtHM(m.now)}` }),
        el('b', { class: `rv-delta${m.delta < 0 ? ' down' : ''}`, text: `${m.delta > 0 ? '+' : '−'}${fmtHM(Math.abs(m.delta))}` }))))
      : el('p', { class: 'muted rv-none', text: 'Nothing changed yet this week.' }));
  const foot = el('p', { class: 'rv-foot' }, el('span', { class: 'muted', text: 'Active days ' }), el('b', { text: `${r.activeDays.now} of ${r.days}` }),
    el('span', { class: 'muted', text: ` · last week ${r.activeDays.last} of ${r.days}` }));
  root.append(el('div', { class: 'rv-main' }, tiles, foot), moved);
}

export function renderByItem(root, rows, emptyText) {
  clear(root);
  if (!rows.length) { root.append(el('p', { class: 'empty muted', text: emptyText })); return; }
  const top = rows[0].minutes;
  for (const r of rows.slice(0, 8)) {
    const name = itemName(r.category, r.name);
    root.append(el('li', { class: `by-row c-${r.category}` },
      el('span', { class: 'by-name' }, el('span', { class: 'by-cat', text: CAT_LABEL[r.category] }), ` ${name}`),
      el('b', { class: 'by-n', text: fmtHM(r.minutes) }),
      el('span', { class: 'by-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.max(3, Math.round((100 * r.minutes) / top))}%` })),
    ));
  }
}

/** "3h 10m", "45m", "2h". */
export const fmtHM = (min) => {
  const m = Math.max(0, Math.round(min || 0));
  if (m < 60) return `${m}m`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
};

/** "+7h 25m vs last week" (same days of both weeks). Today and Progress both use it, so they say the same thing. */
export function vsLastWeek(delta, lastMinutes) {
  if (lastMinutes === 0 && delta === 0) return 'nothing last week either';
  if (delta === 0) return 'same as last week';
  return `${delta > 0 ? '+' : '−'}${fmtHM(Math.abs(delta))} vs last week`;
}

// ---------------------------------------------------------------- pending bar

/** badge = {text, warn}; local = count of entries kept only in this browser (device-only and test modes). */
export function renderPendingBar(root, { badge, local, showLocal }, exportable) {
  root.badge.textContent = badge.text;
  root.badge.classList.toggle('has', !!badge.warn);
  root.count.textContent = String(local);
  root.pendingBtn.disabled = local === 0;
  root.pendingBtn.title = local === 0 ? 'Nothing pending' : '';
  for (const n of document.querySelectorAll('.data-local')) n.hidden = !showLocal;
  for (const b of [root.csvBtn, root.xlsxBtn]) {
    if (!exportable) { b.disabled = true; b.title = 'Nothing to export yet'; }
  }
}

// ---------------------------------------------------------------- liquid glass hover

// ---------------------------------------------------------------- toast and banners

/** action = {label, onClick, ms}: adds one button (e.g. Undo) and keeps the toast for ms. */
export function toast(msg, kind = 'ok', action) {
  const host = document.getElementById('toasts');
  const t = el('p', { class: `toast ${kind}${action ? ' has-action' : ''}` }, el('span', { text: msg }));
  let timer = 0;
  if (action) {
    t.append(el('button', {
      type: 'button', class: 'toast-act', text: action.label,
      onclick: () => { clearTimeout(timer); t.remove(); action.onClick(); },
    }));
  }
  host.append(t);
  timer = setTimeout(() => t.remove(), action?.ms ?? (kind === 'error' ? 7000 : 4000));
}

/**
 * Glass confirm popup (same look as the save sheet) instead of the browser's plain confirm box.
 * Resolves true only on the OK button; Cancel, Escape and a tap outside resolve false. Cancel has focus first.
 */
let confirmCount = 0;
export function confirmSheet({ title, text, ok, cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const id = `cf-${++confirmCount}`;
    let result = false;
    const d = el('dialog', { class: 'sheet confirm', 'aria-labelledby': `${id}-h`, 'aria-describedby': `${id}-p` });
    const no = el('button', { type: 'button', class: 'btn ghost', text: cancel, onclick: () => d.close() });
    const yes = el('button', { type: 'button', class: `btn ${danger ? 'danger' : 'primary'}`, text: ok, onclick: () => { result = true; d.close(); } });
    d.append(el('h2', { id: `${id}-h`, text: title }), el('p', { id: `${id}-p`, class: 'confirm-text', text }), el('div', { class: 'submit-row' }, no, yes));
    d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    document.body.append(d);
    d.showModal();
    no.focus();
  });
}

export function banner(host, id, text, kind = 'warn') {
  host.querySelector(`[data-banner="${id}"]`)?.remove();
  if (text) host.append(el('p', { class: `banner ${kind}`, 'data-banner': id, text }));
}

// ---------------------------------------------------------------- table

function detailNodes(e) {
  const parts = [];
  let main = '';
  if (e.category === 'study') main = e.subject + (e.topic ? ` – ${e.topic}` : '');
  else if (e.category === 'exercise') main = e.type + (e.intensity ? ` (${e.intensity})` : '');
  else main = niceName(e.activity);
  parts.push(el('span', { class: 'd-main', text: main }));
  if (e.notes) parts.push(el('span', { class: 'd-notes', text: e.category === 'study' && e.topic ? ` | ${e.notes}` : ` – ${e.notes}` }));
  if (e.output && /^https?:\/\/\S+$/.test(e.output)) {
    parts.push(' ', el('a', { href: e.output, target: '_blank', rel: 'noopener noreferrer', class: 'd-link', text: 'link' }));
  }
  return parts;
}

/** marks = {pendingIds:Set, removableIds:Set, pendingLabel} */
export function renderTable(root, entries, marks, onRemove, emptyText, sort, onSort) {
  const { pendingIds, removableIds, pendingLabel = 'pending', onEdit } = marks;
  clear(root);
  if (!entries.length) { root.append(el('p', { class: 'empty', text: emptyText })); return; }
  const frag = document.createDocumentFragment();
  const rows = document.createDocumentFragment();
  for (const e of entries) {
    const isPending = pendingIds.has(e.id);
    const tags = el('td', { class: 'c-tags', 'data-label': 'Tags' });
    if (isPending) tags.append(el('span', { class: 'tag t-pending', text: pendingLabel }));
    if (e.deep) tags.append(el('span', { class: 'tag t-deep', text: 'focus' }));
    if (e.sample) tags.append(el('span', { class: 'tag t-sample', text: 'sample' }));
    if (removableIds.has(e.id)) {
      if (onEdit) {
        tags.append(el('button', {
          type: 'button', class: 'btn small', text: 'Edit', 'data-id': e.id,
          'aria-label': `Edit: ${e.date} ${e.category} ${e.minutes} minutes`,
          onclick: () => onEdit(e),
        }));
      }
      tags.append(el('button', {
        type: 'button', class: 'btn small ghost', text: 'Remove', 'data-id': e.id,
        'aria-label': `Remove: ${e.date} ${e.category} ${e.minutes} minutes`,
        onclick: () => onRemove(e.id),
      }));
    }
    rows.append(el('tr', { class: `row c-${e.category}`, style: `view-transition-name:r${String(e.id).replace(/[^a-zA-Z0-9_-]/g, '')}` },
      el('td', { class: 'c-date', 'data-label': 'Date', text: e.date }),
      el('td', { class: 'c-cat', 'data-label': 'Category' }, el('span', { class: `tag cat-tag c-${e.category}`, text: CAT_LABEL[e.category] })),
      el('td', { class: 'c-min num', 'data-label': 'Minutes' }, el('b', { text: String(e.minutes) }), el('span', { class: 'muted', text: ' min' })),
      el('td', { class: 'c-detail', 'data-label': 'Detail' }, detailNodes(e)),
      el('td', { class: 'c-src muted', 'data-label': 'Source', text: e.source }),
      tags,
    ));
  }
  const sortable = { Date: 'date', Category: 'category', Min: 'minutes', Detail: 'detail' };
  const th = (h) => {
    const key = sortable[h];
    if (!key) return el('th', { scope: 'col', text: h });
    const active = sort && sort.key === key;
    return el('th', { scope: 'col', 'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none' },
      el('button', { type: 'button', class: 'th-btn', 'data-key': key, onclick: () => onSort(key) }, h, el('span', { class: 'arrow', 'aria-hidden': 'true', text: active ? (sort.dir === 'asc' ? ' \u25B2' : ' \u25BC') : '' })));
  };
  const head = el('thead', {}, el('tr', {}, ...['Date', 'Category', 'Min', 'Detail', 'Src', 'Tags'].map(th)));
  frag.append(el('table', { class: 'log' }, head, el('tbody', {}, rows)));
  root.append(frag);
}

// ---------------------------------------------------------------- quick add

const PRESETS = [30, 45, 60, 90];
const PATH_TO_FIELD = { minutes: 'minutes', subject: 'detail', type: 'detail', activity: 'detail', topic: 'extra', intensity: 'extra', output: 'extra', notes: 'notes', date: 'date' };

/**
 * ctx = {getConfig(), today, last, getNow(), getTasks(date), onSubmit(entry, lastValues, fromTimer, editing, taskId), addTerm(cat, text), hideTerm(cat, value)}
 * Returns {focusMinutes, setToday(date)}.
 */
export function initQuickAdd(form, ctx) {
  const cfg = () => ctx.getConfig();
  const last = ctx.last || {};
  const $ = (sel) => form.querySelector(sel);
  const minutes = $('#f-minutes');
  const notes = $('#f-notes');
  const dateEl = $('#f-date');
  const catHost = $('.cat-chips');
  const memo = { study: {}, exercise: {}, career: {} };
  const strip = $('#qa-timer');
  let linked = null; // the Deep Work session this form is saving, if any
  let editing = null; // the saved entry being changed, if any
  const sheet = form.closest('dialog');
  const MODES = {
    timer: ['Save focus time', 'Save time'],
    manual: ['Add missed time', 'Add time'],
    edit: ['Edit time', 'Save changes'],
  };
  function setMode(m) {
    form.dataset.mode = m;
    minutes.readOnly = m === 'timer';
    if (sheet) sheet.querySelector('h2').textContent = MODES[m][0];
    form.querySelector('[type=submit]').textContent = MODES[m][1];
    dateEl.closest('details').open = m !== 'timer';
  }
  // Closing an edit without saving must not leave its values for the next timer save.
  sheet?.addEventListener('close', () => {
    if (form.dataset.mode !== 'edit') return;
    editing = null;
    minutes.value = '';
    notes.value = '';
    clearErrors();
    setMode('timer');
  });
  let category = UI_CATS.includes(last.category) ? last.category : 'study';

  // Plan task: link the saved time to an open task from Plan > Daily. Picking one fills the form;
  // saving ticks the task. Hidden when the day has no open tasks, and when editing a saved entry.
  const taskBox = $('.f-task');
  const taskSel = $('#f-task');
  let tasks = [];
  function fillTasks() {
    tasks = form.dataset.mode === 'edit' ? [] : (ctx.getTasks?.(dateEl.value || ctx.today) || []);
    const keep = taskSel.value;
    clear(taskSel).append(el('option', { value: '', text: 'No task' }),
      ...tasks.map((t) => el('option', { value: t.id, text: `${CAT_LABEL[t.category]} · ${t.text}${t.minutes ? ` · ${fmtHM(t.minutes)}` : ''}` })));
    taskSel.value = tasks.some((t) => t.id === keep) ? keep : '';
    taskBox.hidden = !tasks.length;
  }
  /** The listed subject a task text names: its full name, a short alias as a word ("lm"), or a longer alias
   *  inside a word ("stat" in "Mathstat"). The longest match wins. */
  function subjectIn(text) {
    const low = text.toLowerCase();
    const words = low.split(/[^a-z0-9]+/);
    let best = null; let bestLen = 0;
    for (const s of shownTerms(cfg().subjects)) {
      for (const k of [s.name, ...(s.aliases || [])].map((x) => x.toLowerCase())) {
        const hit = low.includes(k) && (k.length >= 4 || words.includes(k));
        if (hit && k.length > bestLen) { best = s.name; bestLen = k.length; }
      }
    }
    return best;
  }
  taskSel.addEventListener('change', () => {
    const t = tasks.find((x) => x.id === taskSel.value);
    if (!t) return;
    setCategory(t.category);
    if (t.category === 'study') {
      const s = subjectIn(t.text);
      if (s) getDetail().value = s;
      const x = getExtra();
      if (x) x.value = t.text.slice(0, 80);
    } else if (!notes.value.trim()) {
      notes.value = t.text.slice(0, 280);
    }
    saveMemo();
    if (!linked && !minutes.value.trim() && t.minutes) { minutes.value = String(t.minutes); syncPresets(); }
  });
  dateEl.addEventListener('change', fillTasks);

  dateEl.max = ctx.today;
  dateEl.value = ctx.today;
  if (last.minutes) minutes.value = String(last.minutes);
  memo.study.detail = last.subject;
  memo.exercise.detail = last.type;
  memo.career.detail = last.activity;

  // category radios
  for (const c of UI_CATS) {
    catHost.append(el('label', { class: `chip c-${c}` },
      el('input', { type: 'radio', name: 'category', value: c, checked: c === category }),
      el('span', { text: CAT_LABEL[c] })));
  }
  catHost.append(el('span', { class: 'pill', 'aria-hidden': 'true' }));
  const syncPill = () => { catHost.dataset.cat = category; };
  syncPill();
  function setCategory(c) {
    saveMemo();
    category = c;
    for (const r of catHost.querySelectorAll('input')) r.checked = r.value === c;
    syncPill();
    buildCategory();
  }
  catHost.addEventListener('change', (ev) => {
    if (ev.target.name === 'category') setCategory(ev.target.value);
  });

  // Deep Work hand-off: the timer fills this form; the entry is saved from here like any other.
  function showLinked() {
    strip.hidden = !linked;
    if (!linked) return;
    clear(strip.querySelector('.qa-timer-t')).append(
      el('b', { text: linked.time }), ` from the focus timer · ${linked.label}`);
  }
  strip.querySelector('.qa-timer-x')?.addEventListener('click', () => {
    linked = null;
    minutes.value = '';
    syncPresets();
    showLinked();
    minutes.focus();
  });

  // presets
  const presetHost = $('.presets');
  for (const p of PRESETS) {
    presetHost.append(el('button', {
      type: 'button', class: 'chip-btn', text: String(p), 'aria-label': `${p} minutes`,
      onclick: () => { minutes.value = String(p); syncPresets(); minutes.focus(); },
    }));
  }
  const syncPresets = () => {
    const r = parseDuration(minutes.value);
    for (const b of presetHost.children) b.setAttribute('aria-pressed', String(r.ok && String(r.value) === b.textContent));
  };
  minutes.addEventListener('input', syncPresets);

  const getDetail = () => form.querySelector('#f-detail');
  const getExtra = () => {
    if (category === 'exercise') return form.querySelector('input[name="intensity"]:checked');
    return form.querySelector('#f-extra');
  };
  function saveMemo() {
    const d = getDetail();
    const x = getExtra();
    if (d) memo[category].detail = d.value;
    if (x) memo[category].extra = x.value;
  }

  function buildCategory() {
    const lDetail = $('#l-detail');
    const lExtra = $('#l-extra');
    const slotD = $('.slot-detail');
    const slotX = $('.slot-extra');
    clear(slotD); clear(slotX);
    const m = memo[category];
    let detail;
    if (category === 'study') {
      lDetail.textContent = 'Subject';
      detail = el('select', { id: 'f-detail', name: 'detail', 'aria-describedby': 'e-detail' }, shownTerms(cfg().subjects).map((s) => el('option', { value: s.name, text: s.name })));
    } else if (category === 'career') {
      lDetail.textContent = 'Activity';
      detail = el('select', { id: 'f-detail', name: 'detail', 'aria-describedby': 'e-detail' }, shownTerms(cfg().careerActivities).map((a) => el('option', { value: a.id, text: niceName(a.id) })));
    } else {
      lDetail.textContent = 'Type';
      detail = el('input', { id: 'f-detail', name: 'detail', type: 'text', list: 'dl-types', placeholder: 'gym, run, or your own', maxlength: '40', 'aria-describedby': 'e-detail' });
      slotD.append(el('datalist', { id: 'dl-types' }, (cfg().exerciseTypes || []).map((t) => el('option', { value: t.name }))));
    }
    slotD.prepend(detail);
    if (m.detail !== undefined) detail.value = m.detail;
    if (detail.tagName === 'SELECT' && detail.selectedIndex < 0) detail.selectedIndex = 0;
    if (category !== 'exercise') slotD.append(termTools());

    if (category === 'exercise') {
      lExtra.textContent = 'Intensity (optional)';
      lExtra.removeAttribute('for');
      const grp = el('div', { class: 'chips intensity', role: 'radiogroup', 'aria-labelledby': 'l-extra' });
      for (const v of ['', ...INTENSITIES]) {
        grp.append(el('label', { class: 'chip' },
          el('input', { type: 'radio', name: 'intensity', value: v, checked: v === (m.extra || '') }),
          el('span', { text: v || 'None' })));
      }
      slotX.append(grp);
    } else {
      lExtra.setAttribute('for', 'f-extra');
      slotX.append(category === 'study'
        ? el('input', { id: 'f-extra', name: 'extra', type: 'text', maxlength: '80', placeholder: 'e.g. aggregate loss ch.9', 'aria-describedby': 'e-extra', value: m.extra || '' })
        : el('input', { id: 'f-extra', name: 'extra', type: 'text', inputmode: 'url', maxlength: '300', placeholder: 'https://', 'aria-describedby': 'e-extra', value: m.extra || '' }));
      lExtra.textContent = category === 'study' ? 'Topic' : 'Link';
    }
    for (const id of ['detail', 'extra']) showError(id, '');
  }

  // Study subjects and Career activities are editable here: add your own, or take one off the list.
  function termTools() {
    const noun = category === 'study' ? 'subject' : 'activity';
    const list = category === 'study' ? cfg().subjects : cfg().careerActivities;
    const box = el('div', { class: 'term-tools' });
    const back = () => { showError('detail', ''); showButtons(); getDetail()?.focus(); };
    function showButtons() {
      clear(box).append(
        el('button', { type: 'button', class: 'link-btn term-new', onclick: showInput }, el('span', { class: 'term-plus', 'aria-hidden': 'true', text: '+' }), `New ${noun}`),
        el('button', { type: 'button', class: 'link-btn term-del', text: 'Remove from list', disabled: shownTerms(list).length <= 1, onclick: remove }),
      );
    }
    function showInput() {
      const input = el('input', {
        type: 'text', class: 'term-input', maxlength: '40', autocomplete: 'off', enterkeyhint: 'done',
        placeholder: category === 'study' ? 'e.g. DCF' : 'e.g. financial modelling', 'aria-label': `New ${noun} name`,
      });
      const add = () => {
        const r = ctx.addTerm(category, input.value);
        if (r.error) { showError('detail', r.error); input.focus(); return; }
        saveMemo();
        memo[category].detail = r.value;
        buildCategory();
        getDetail().focus();
        toast(`Added ${niceName(r.value)} to ${CAT_LABEL[category]}.`);
      };
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); add(); } else if (ev.key === 'Escape') { ev.preventDefault(); back(); }
      });
      clear(box).append(input,
        el('button', { type: 'button', class: 'btn term-ok', text: 'Add', onclick: add }),
        el('button', { type: 'button', class: 'link-btn', text: 'Cancel', onclick: back }));
      input.focus();
    }
    function remove() {
      const value = getDetail().value;
      const r = ctx.hideTerm(category, value);
      if (r.error) { showError('detail', r.error); return; }
      saveMemo();
      memo[category].detail = undefined;
      buildCategory();
      toast(`Removed ${niceName(value)} from the list. Your past time stays.`);
    }
    showButtons();
    return box;
  }

  function showError(field, msg) {
    const p = form.querySelector(`#e-${field}`);
    if (p) p.textContent = msg;
    const input = field === 'detail' ? getDetail() : field === 'extra' ? getExtra() : field === 'form' ? null : form.querySelector(`#f-${field}`);
    if (input) { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
  }
  const clearErrors = () => ['minutes', 'detail', 'extra', 'notes', 'date', 'form'].forEach((f) => showError(f, ''));

  function collect() {
    const f = { category, date: dateEl.value || ctx.today };
    const dur = minutes.value.trim() === '' ? { ok: false, error: 'enter the minutes, for example 60, 1h30 or 1.5h.' } : parseDuration(minutes.value);
    f.minutes = dur.ok ? dur.value : NaN;
    const d = (getDetail()?.value || '').trim();
    const x = (getExtra()?.value || '').trim();
    if (category === 'study') { f.subject = resolveAlias(d, cfg().subjects) || d; f.topic = x; }
    else if (category === 'exercise') {
      f.type = (resolveAlias(d, cfg().exerciseTypes) || d).toLowerCase();
      f.intensity = x;
    } else { f.activity = resolveAlias(d, cfg().careerActivities, 'id') || d; f.output = x; }
    f.notes = notes.value;
    if (linked || editing?.deep) f.deep = true;
    return { f, durError: dur.ok ? null : dur.error };
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    clearErrors();
    const { f, durError } = collect();
    const errors = [];
    if (durError) errors.push({ path: 'minutes', message: durError, raw: true });
    const entry = makeEntry({ ...f, minutes: durError ? 1 : f.minutes }, ctx.getNow(), editing ? editing.source : 'browser');
    // An edit keeps its id (so sync updates the same row) and when it was first made.
    if (editing) { entry.id = editing.id; entry.createdAt = editing.createdAt; }
    for (const e of validateEntry(entry, { config: cfg(), today: ctx.today })) {
      if (durError && e.path === 'minutes') continue;
      errors.push(e);
    }
    if (errors.length) {
      const seen = new Set();
      for (const e of errors) {
        const field = PATH_TO_FIELD[e.path] || 'form';
        if (seen.has(field)) continue;
        seen.add(field);
        showError(field, e.raw ? e.message : `${e.path ? e.path + ' ' : ''}${e.message}`);
      }
      const first = ['minutes', 'detail', 'extra', 'notes', 'date'].find((k) => seen.has(k));
      if (first === 'date') dateEl.closest('details').open = true;
      (first === 'minutes' ? minutes : first === 'detail' ? getDetail() : first === 'extra' ? getExtra() : first === 'notes' ? notes : first === 'date' ? dateEl : null)?.focus();
      return;
    }
    saveMemo();
    memo[category].detail = entry.subject || entry.type || entry.activity;
    const snapshot = { category, minutes: entry.minutes };
    snapshot.subject = memo.study.detail; snapshot.type = memo.exercise.detail; snapshot.activity = memo.career.detail;
    const fromTimer = !!linked;
    const was = editing;
    const taskId = !was && tasks.some((t) => t.id === taskSel.value && t.category === entry.category) ? taskSel.value : null;
    taskSel.value = '';
    linked = null;
    editing = null;
    showLinked();
    setMode('timer');
    ctx.onSubmit(entry, snapshot, fromTimer, was, taskId);
    minutes.value = '';
    notes.value = '';
    syncPresets();
    memo[category].extra = '';
    const x = getExtra();
    if (x && x.tagName === 'INPUT' && x.type === 'text') x.value = '';
  });

  form.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'SELECT') { ev.preventDefault(); form.requestSubmit(); }
  });

  buildCategory();
  syncPresets();
  return {
    focusMinutes: () => minutes.focus({ preventScroll: true }),
    /** session = {minutes, time, label, target:{category, detail}} from the Deep Work timer. */
    fromTimer(session) {
      clearErrors();
      editing = null;
      setMode('timer');
      memo[session.target.category].detail = session.target.detail;
      setCategory(session.target.category);
      minutes.value = String(session.minutes);
      dateEl.value = ctx.today;
      syncPresets();
      linked = session;
      showLinked();
      fillTasks();
      (getExtra() || notes).focus({ preventScroll: true });
    },
    setToday(date) { dateEl.max = date; if (!dateEl.value) dateEl.value = date; },
    /** Add time the timer missed: minutes typed by hand, date can be changed. */
    manual(today) {
      clearErrors();
      linked = null; editing = null; showLinked();
      minutes.value = ''; notes.value = '';
      dateEl.max = today; dateEl.value = today;
      memo[category].extra = '';
      buildCategory();
      setMode('manual');
      fillTasks();
      syncPresets();
      minutes.focus({ preventScroll: true });
    },
    /** Change a saved entry: same id, every field editable. */
    edit(e) {
      clearErrors();
      linked = null; showLinked();
      editing = e;
      const detail = e.subject || e.type || e.activity || '';
      memo[e.category].detail = detail;
      memo[e.category].extra = e.topic || e.intensity || e.output || '';
      setCategory(e.category);
      // A subject taken off the list since then still shows, so saving never swaps it silently.
      const d = getDetail();
      if (d && d.tagName === 'SELECT' && detail && d.value !== detail) {
        d.append(el('option', { value: detail, text: e.category === 'career' ? niceName(detail) : detail }));
        d.value = detail;
      }
      minutes.value = String(e.minutes);
      notes.value = e.notes || '';
      dateEl.value = e.date;
      setMode('edit');
      fillTasks();
      syncPresets();
      minutes.focus({ preventScroll: true });
    },
    /** Rebuild the subject/activity list after the terms changed (here or on another device). */
    refresh() { saveMemo(); buildCategory(); },
  };
}

// ---------------------------------------------------------------- custom dropdown

const CHECK = 'M4.5 10.5 8.5 14.5 15.5 6';
const svgIcon = (d, cls) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('aria-hidden', 'true');
  if (cls) s.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
};

/**
 * Replaces a native <select> (kept hidden as the source of truth) with a styled listbox: a popover on wide screens,
 * a bottom sheet on phones. Options come from the select's optgroups; an option's data-label is its short name.
 * Picking an option sets select.value and fires "change". Returns {sync()} to repaint the button after the select changes.
 */
export function dropdown(select, { labelledBy } = {}) {
  const uid = select.id;
  const cat = el('span', { class: 'dd-cat' });
  const val = el('span', { class: 'dd-val' });
  const btn = el('button', {
    type: 'button', class: 'dd-btn', id: `${uid}-btn`, 'aria-haspopup': 'listbox', 'aria-expanded': 'false',
    'aria-labelledby': `${labelledBy || ''} ${uid}-btn`.trim(),
  }, el('span', { class: 'dd-text' }, cat, val), svgIcon('M5.5 8 10 12.5 14.5 8', 'dd-chev'));
  select.hidden = true;
  select.tabIndex = -1;
  select.after(btn);

  const sheet = el('div', { class: 'dd-layer', hidden: true });
  const list = el('div', { class: 'dd-menu', role: 'listbox', id: `${uid}-list`, tabindex: '-1', 'aria-labelledby': labelledBy || '' });
  sheet.append(el('div', { class: 'dd-scrim', onclick: () => close() }), list);
  document.body.append(sheet);
  let opts = [];
  let active = -1;

  const optLabel = (o) => o.dataset.label || o.textContent;
  function sync() {
    const o = select.selectedOptions[0];
    cat.textContent = o ? o.parentElement.label || '' : '';
    val.textContent = o ? optLabel(o) : 'Choose';
  }
  function build() {
    clear(list);
    opts = [];
    for (const g of select.querySelectorAll('optgroup')) {
      const gid = `${uid}-g${opts.length}`;
      const grp = el('div', { class: 'dd-group', role: 'group', 'aria-labelledby': gid }, el('p', { class: 'dd-glabel', id: gid, text: g.label }));
      for (const o of g.querySelectorAll('option')) {
        const i = opts.length;
        const row = el('div', {
          class: 'dd-opt', role: 'option', id: `${uid}-o${i}`, 'aria-selected': String(o.selected),
          onclick: () => pick(i), onpointermove: () => setActive(i, false),
        }, el('span', { text: optLabel(o) }), svgIcon(CHECK, 'dd-check'));
        opts.push({ o, row });
        grp.append(row);
      }
      list.append(grp);
    }
  }
  function setActive(i, scroll = true) {
    if (!opts.length) return;
    active = (i + opts.length) % opts.length;
    opts.forEach((x, k) => x.row.classList.toggle('active', k === active));
    list.setAttribute('aria-activedescendant', opts[active].row.id);
    if (scroll) opts[active].row.scrollIntoView({ block: 'nearest' });
  }
  const isSheet = () => window.matchMedia('(max-width: 599px)').matches;
  function place() {
    if (isSheet()) { list.style.cssText = ''; return; }
    const r = btn.getBoundingClientRect();
    const w = Math.max(r.width, 280);
    const left = Math.min(r.left, window.innerWidth - w - 12);
    const below = window.innerHeight - r.bottom - 16;
    const up = below < 260 && r.top > below;
    list.style.cssText = `left:${Math.max(12, left)}px;width:${w}px;max-height:${Math.min(360, (up ? r.top : below) - 8)}px;` +
      (up ? `bottom:${window.innerHeight - r.top + 8}px` : `top:${r.bottom + 8}px`);
  }
  function open() {
    build();
    sheet.hidden = false;
    sheet.classList.toggle('sheet', isSheet());
    place();
    btn.setAttribute('aria-expanded', 'true');
    setActive(Math.max(0, opts.findIndex((x) => x.o.selected)));
    void list.offsetWidth; // commit the closed state so the open transition runs
    sheet.classList.add('open');
    list.focus({ preventScroll: true });
    // Follow the button instead of closing: on Android the address bar sliding in or out fires scroll and resize.
    window.addEventListener('resize', reflow);
    document.addEventListener('scroll', onScroll, true);
  }
  function reflow() { sheet.classList.toggle('sheet', isSheet()); place(); }
  function onScroll(ev) { if (!list.contains(ev.target)) place(); }
  function close(refocus = true) {
    if (sheet.hidden) return;
    sheet.classList.remove('open');
    sheet.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', reflow);
    if (refocus) btn.focus({ preventScroll: true });
  }
  function pick(i) {
    const { o } = opts[i];
    if (select.value !== o.value) {
      select.value = o.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    sync();
    close();
  }
  btn.addEventListener('click', () => (sheet.hidden ? open() : close()));
  btn.addEventListener('keydown', (ev) => {
    if (['ArrowDown', 'ArrowUp'].includes(ev.key)) { ev.preventDefault(); open(); }
  });
  list.addEventListener('keydown', (ev) => {
    const k = ev.key;
    if (k === 'ArrowDown') setActive(active + 1);
    else if (k === 'ArrowUp') setActive(active - 1);
    else if (k === 'Home') setActive(0);
    else if (k === 'End') setActive(opts.length - 1);
    else if (k === 'Enter' || k === ' ') pick(active);
    else if (k === 'Escape') close();
    else if (k === 'Tab') { close(false); return; }
    else return;
    ev.preventDefault();
  });
  sync();
  return { sync, close };
}
