// DOM rendering and events. No business logic: numbers come from store.js, text goes in via textContent.
import {
  CATEGORIES, INTENSITIES, WEEKDAY_NAMES, weekdayIndex,
  parseDuration, validateEntry, makeEntry, resolveAlias,
} from './store.js';

export const CAT_LABEL = { study: 'Study', exercise: 'Exercise', career: 'Career' };
/** Categories the dashboard offers. Exercise stays readable in old entries and the CLI, but is no longer offered or tracked here. */
export const UI_CATS = CATEGORIES.filter((c) => c !== 'exercise');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
  return n;
}

export const clear = (n) => { n.replaceChildren(); return n; };
export const prettyDate = (iso) => `${WEEKDAY_NAMES[weekdayIndex(iso)]} ${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
const niceName = (s) => String(s).replace(/-/g, ' ');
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

/** "3h 10m", "45m", "2h". */
export const fmtHM = (min) => {
  const m = Math.max(0, Math.round(min || 0));
  if (m < 60) return `${m}m`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
};

/** Footer of the merged "This week" card: top subject and how many days had a session. */
export function renderWeekFoot(root, r) {
  clear(root);
  const past = r.days.filter((d) => !d.future);
  const active = past.filter((d) => d.totals.total > 0).length;
  root.append(
    el('p', {}, el('span', { class: 'muted', text: 'Top subject ' }), el('b', { text: r.topSubject ? r.topSubject.name : 'none yet' }), r.topSubject ? el('span', { class: 'muted', text: ` · ${fmtHM(r.topSubject.minutes)}` }) : null),
    el('p', {}, el('span', { class: 'muted', text: 'Days with a session ' }), el('b', { text: `${active} of ${past.length}` })),
  );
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

// ---------------------------------------------------------------- toast and banners

export function toast(msg, kind = 'ok') {
  const host = document.getElementById('toasts');
  const t = el('p', { class: `toast ${kind}`, text: msg });
  host.append(t);
  setTimeout(() => t.remove(), kind === 'error' ? 7000 : 4000);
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
  const { pendingIds, removableIds, pendingLabel = 'pending' } = marks;
  clear(root);
  if (!entries.length) { root.append(el('p', { class: 'empty', text: emptyText })); return; }
  const frag = document.createDocumentFragment();
  const rows = document.createDocumentFragment();
  for (const e of entries) {
    const isPending = pendingIds.has(e.id);
    const tags = el('td', { class: 'c-tags', 'data-label': 'Tags' });
    if (isPending) tags.append(el('span', { class: 'tag t-pending', text: pendingLabel }));
    if (e.deep) tags.append(el('span', { class: 'tag t-deep', text: 'deep work' }));
    if (e.sample) tags.append(el('span', { class: 'tag t-sample', text: 'sample' }));
    if (removableIds.has(e.id)) {
      tags.append(el('button', {
        type: 'button', class: 'btn small', text: 'Remove', 'data-id': e.id,
        'aria-label': `Remove entry: ${e.date} ${e.category} ${e.minutes} minutes`,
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
 * ctx = {config, today, last, getNow(), onSubmit(entry, lastValues)}
 * Returns {focusMinutes, setToday(date)}.
 */
export function initQuickAdd(form, ctx) {
  const { config } = ctx;
  const last = ctx.last || {};
  const $ = (sel) => form.querySelector(sel);
  const minutes = $('#f-minutes');
  const notes = $('#f-notes');
  const dateEl = $('#f-date');
  const catHost = $('.cat-chips');
  const memo = { study: {}, exercise: {}, career: {} };
  const strip = $('#qa-timer');
  const alt = document.getElementById('qa-alt');
  let linked = null; // the Deep Work session this form is saving, if any
  let category = UI_CATS.includes(last.category) ? last.category : 'study';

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
    alt.hidden = !!linked;
    if (!linked) return;
    clear(strip.querySelector('.qa-timer-t')).append(
      el('b', { text: linked.time }), ` from the Deep Work timer · ${linked.label}`);
  }
  strip.querySelector('.qa-timer-x').addEventListener('click', () => {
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
      detail = el('select', { id: 'f-detail', name: 'detail', 'aria-describedby': 'e-detail' }, config.subjects.map((s) => el('option', { value: s.name, text: s.name })));
    } else if (category === 'career') {
      lDetail.textContent = 'Activity';
      detail = el('select', { id: 'f-detail', name: 'detail', 'aria-describedby': 'e-detail' }, config.careerActivities.map((a) => el('option', { value: a.id, text: niceName(a.id) })));
    } else {
      lDetail.textContent = 'Type';
      detail = el('input', { id: 'f-detail', name: 'detail', type: 'text', list: 'dl-types', placeholder: 'gym, run, or your own', maxlength: '40', 'aria-describedby': 'e-detail' });
      slotD.append(el('datalist', { id: 'dl-types' }, (config.exerciseTypes || []).map((t) => el('option', { value: t.name }))));
    }
    slotD.prepend(detail);
    if (m.detail !== undefined) detail.value = m.detail;
    if (detail.tagName === 'SELECT' && detail.selectedIndex < 0) detail.selectedIndex = 0;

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
        : el('input', { id: 'f-extra', name: 'extra', type: 'text', inputmode: 'url', maxlength: '300', placeholder: 'https:// (optional)', 'aria-describedby': 'e-extra', value: m.extra || '' }));
      lExtra.textContent = category === 'study' ? 'Topic (optional)' : 'Link (optional)';
    }
    for (const id of ['detail', 'extra']) showError(id, '');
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
    if (category === 'study') { f.subject = resolveAlias(d, config.subjects) || d; f.topic = x; }
    else if (category === 'exercise') {
      f.type = (resolveAlias(d, config.exerciseTypes) || d).toLowerCase();
      f.intensity = x;
    } else { f.activity = resolveAlias(d, config.careerActivities, 'id') || d; f.output = x; }
    f.notes = notes.value;
    if (linked) f.deep = true;
    return { f, durError: dur.ok ? null : dur.error };
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    clearErrors();
    const { f, durError } = collect();
    const errors = [];
    if (durError) errors.push({ path: 'minutes', message: durError, raw: true });
    const entry = makeEntry({ ...f, minutes: durError ? 1 : f.minutes }, ctx.getNow(), 'browser');
    for (const e of validateEntry(entry, { config, today: ctx.today })) {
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
    linked = null;
    showLinked();
    ctx.onSubmit(entry, snapshot, fromTimer);
    minutes.value = '';
    notes.value = '';
    syncPresets();
    memo[category].extra = '';
    const x = getExtra();
    if (x && x.tagName === 'INPUT' && x.type === 'text') x.value = '';
    minutes.focus();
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
      memo[session.target.category].detail = session.target.detail;
      setCategory(session.target.category);
      minutes.value = String(session.minutes);
      dateEl.value = ctx.today;
      syncPresets();
      linked = session;
      showLinked();
      (getExtra() || notes).focus({ preventScroll: true });
    },
    setToday(date) { dateEl.max = date; if (!dateEl.value) dateEl.value = date; },
  };
}
