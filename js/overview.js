// Today: the timer list. One big total, then a play button per Study subject and Career activity.
import {
  toSecs, readTimer, startTimer, stopTimer, mergeTimer, timerRows, timerKey, timerTarget, shownTerms,
} from './store.js';
import { el, clear, CAT_LABEL, UI_CATS, fmtHM, prettyDate, itemName, toast, svgIcon, setText } from './ui.js';

const two = (n) => String(n).padStart(2, '0');
/** Running clocks read 1:05:09. */
export const fmtClock = (secs) => `${Math.floor(secs / 3600)}:${two(Math.floor(secs / 60) % 60)}:${two(secs % 60)}`;

const PLAY = 'M8.5 5.6c0-1.1 1.2-1.8 2.2-1.2l8.6 5.6c.9.6.9 1.9 0 2.5l-8.6 5.6c-1 .6-2.2-.1-2.2-1.2z';
const STOP = 'M8.5 7h7A1.5 1.5 0 0 1 17 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 15.5v-7A1.5 1.5 0 0 1 8.5 7z';
const DOTS = 'M12 5.5v.01M12 12v.01M12 18.5v.01';
const PEN = 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z';
const NOUN = { study: 'subject', career: 'activity' };

/**
 * ctx = {
 *   key, store:{get,set}, getNow() -> {date,time}, getConfig(),
 *   saveEntries(entries) -> added,   keep them and return the new ones (an id that exists is left alone); null = could not store
 *   editEntry(id), addMissed(target), openTarget(cat),
 *   addTerm(cat, text) -> {value}|{error}, hideTerm(cat, value) -> {}|{error},
 *   fresh() -> Promise,              hear from the account first when this device has been away
 *   onChange(),                      the timer changed: redraw the page
 *   chip,                            header button that shows the running timer on the other tabs
 * }
 * The state is read from storage on every action, so a second tab cannot undo the first.
 */
export function initTimer(root, ctx) {
  const dateEl = root.querySelector('#tm-date');
  const totalEl = root.querySelector('#tm-total');
  const groups = Object.fromEntries(UI_CATS.map((c) => [c, buildGroup(c)]));
  const rows = new Map(); // key -> {li, play, time}
  let entries = [];
  let st;
  let tick = null;
  let busy = false;
  let shownDay = '';
  let shownMin = 0; // full minutes of the running session at the last redraw of the page

  const now = () => toSecs(ctx.getNow());
  const listOf = (c) => shownTerms(c === 'study' ? ctx.getConfig().subjects : ctx.getConfig().careerActivities);
  const termKey = (c, x) => timerKey({ category: c, detail: c === 'study' ? x.name : x.id });
  const fallback = () => ({ category: 'study', detail: listOf('study')[0].name });
  const label = (key) => { const t = timerTarget(key); return itemName(t.category, t.detail); };
  const raw = () => { try { return JSON.parse(ctx.store.get(ctx.key) || 'null'); } catch { return null; } };

  /** Keep the entries first, then the state: if storing fails, the timer keeps running. */
  function commit(r, write = ctx.store.set) {
    const added = r.entries.length ? ctx.saveEntries(r.entries) : [];
    if (!added) return false;
    if (!write(ctx.key, JSON.stringify(r.state))) { toast('Could not save the timer in this browser.', 'error'); return false; }
    st = r.state;
    if (added.length) tellSaved(added);
    return true;
  }
  function load() {
    const r = readTimer(raw(), fallback(), now());
    st = r.state;
    if (r.entries.length) commit(r);
  }

  function tellSaved(list) {
    const last = list[list.length - 1];
    const name = itemName(last.category, last.subject || last.activity);
    const sum = fmtHM(list.reduce((n, e) => n + e.minutes, 0));
    if (list.length > 1) { toast(`Saved ${sum} of ${name} over ${list.length} days.`, 'ok', { tag: 'timer', ms: 6000 }); return; }
    const on = last.date === ctx.getNow().date ? '' : ` on ${prettyDate(last.date)}`;
    toast(`Saved ${sum} of ${name}${on}.`, 'ok', { tag: 'timer', ms: 6000, label: 'Edit', onClick: () => ctx.editEntry(last.id) });
  }

  function stop() {
    load();
    if (st.since === null) return true;
    const key = timerKey(st.target);
    const r = stopTimer(st, now());
    if (!commit(r)) return false;
    if (!r.entries.length && st.carry[key]) toast(`${label(key)}: ${st.carry[key]}s kept. Your hours count from 1 minute.`, 'ok', { tag: 'timer' });
    return true;
  }

  async function tap(key) {
    if (busy) return;
    const seen = st.since;
    const ending = seen !== null && timerKey(st.target) === key;
    if (seen !== null) {
      busy = true;
      try { await ctx.fresh(); } finally { busy = false; }
    }
    if (!ending) { load(); commit(startTimer(st, timerTarget(key), now())); } else {
      load();
      if (st.since === seen) stop(); // else another device already stopped it
    }
    changed();
  }
  function changed() {
    clearInterval(tick);
    tick = setInterval(step, st.since === null ? 30000 : 1000);
    ctx.onChange();
  }
  const minutesNow = () => (st.since === null ? 0 : Math.floor((now() - st.since + (st.carry[timerKey(st.target)] || 0)) / 60));
  /** The clock moves every second; the week line, the calendar and the charts follow every minute. */
  function step() {
    const live = ['overview', 'goals'].includes(document.body.dataset.active);
    if (ctx.getNow().date !== shownDay || (live && minutesNow() !== shownMin)) ctx.onChange(); else paint();
  }

  // ------------------------------------------------------------ rows

  function buildGroup(c) {
    const box = root.querySelector(`.tm-group[data-cat=${c}]`);
    const goalText = el('span', {});
    const goal = el('button', { type: 'button', class: 'tm-goal', onclick: () => ctx.openTarget(c) }, goalText, svgIcon(PEN));
    const fill = el('span', { class: 'fill' });
    const bar = el('span', { class: 'stat-bar', role: 'progressbar', 'aria-label': `${CAT_LABEL[c]} today`, 'aria-valuemin': '0' }, fill);
    const ul = el('ul', { class: 'tm-list', 'aria-label': CAT_LABEL[c] });
    box.querySelector('.card-head').append(goal);
    box.append(bar, ul, addRow(c));
    return { goal, goalText, bar, fill, ul };
  }

  function addRow(c) {
    const id = `tm-new-${c}`;
    const input = el('input', { id, type: 'text', maxlength: '40', autocomplete: 'off', enterkeyhint: 'done', placeholder: c === 'study' ? 'e.g. Loss Models' : 'e.g. Networking', 'aria-describedby': `${id}-err` });
    const err = el('p', { class: 'err', id: `${id}-err`, 'aria-live': 'polite' });
    const open = el('button', { type: 'button', class: 'tm-add', onclick: () => show(true) }, svgIcon('M12 5v14M5 12h14'), `Add ${NOUN[c]}`);
    const fail = (msg) => { err.textContent = msg; if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
    const form = el('form', {
      class: 'term-add', novalidate: true, hidden: true,
      onsubmit: (ev) => {
        ev.preventDefault();
        const r = ctx.addTerm(c, input.value);
        fail(r.error || '');
        if (!r.error) input.value = '';
        input.focus();
      },
    }, el('label', { class: 'sr', for: id, text: `New ${NOUN[c]}` }), input,
    el('button', { type: 'submit', class: 'btn', text: 'Add' }), el('button', { type: 'button', class: 'link-btn', text: 'Close', onclick: () => show(false) }));
    form.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') show(false); });
    function show(on) { form.hidden = !on; open.hidden = on; fail(''); if (on) input.focus(); else { input.value = ''; open.focus(); } }
    return el('div', { class: 'tm-new' }, open, form, err);
  }

  /** Every listed subject, plus any that is running or has time today although it was taken off the list. */
  function keysOf(c, secs) {
    const keys = listOf(c).map((x) => termKey(c, x));
    for (const k of Object.keys(secs)) if (k.startsWith(`${c}:`) && !keys.includes(k)) keys.push(k);
    return keys;
  }

  /** Rows are rebuilt only when the list itself changes, so a tick or a sync never takes a button from under a finger. */
  function layout(secs) {
    for (const c of UI_CATS) {
      const keys = keysOf(c, secs);
      const g = groups[c];
      const sig = JSON.stringify(keys);
      if (g.sig === sig) continue;
      g.sig = sig;
      const held = g.ul.contains(document.activeElement) ? [document.activeElement.closest('li').dataset.key, document.activeElement.className] : null;
      const at = held ? [...g.ul.children].indexOf(document.activeElement.closest('li')) : 0;
      for (const li of g.ul.children) rows.delete(li.dataset.key);
      clear(g.ul).append(...keys.map((key) => {
        const play = el('button', { type: 'button', class: 'tm-play', onclick: () => tap(key) }, svgIcon(PLAY, 'i-play'), svgIcon(STOP, 'i-stop'));
        const time = el('span', { class: 'tm-time' });
        const li = el('li', { class: 'tm-row', 'data-key': key }, play, el('span', { class: 'tm-name', text: label(key) }), time,
          el('button', { type: 'button', class: 'tm-more', 'aria-label': `More for ${label(key)}`, onclick: () => openMenu(key) }, svgIcon(DOTS)));
        rows.set(key, { li, play, time });
        return li;
      }));
      // A removed row hands the focus to the one that took its place.
      if (held) (rows.get(held[0])?.li ?? g.ul.children[Math.min(at, keys.length - 1)])?.querySelector(`.${held[1]}`)?.focus({ preventScroll: true });
    }
  }

  function paint() {
    const secs = timerRows(st, entries, now());
    layout(secs);
    const running = st.since === null ? null : timerKey(st.target);
    for (const [key, r] of rows) {
      const on = key === running;
      setText(r.time, fmtClock(secs[key] || 0));
      r.li.classList.toggle('running', on);
      r.li.classList.toggle('zero', !secs[key] && !on);
      const say = `${on ? 'Stop' : 'Start'} ${label(key)}`;
      if (r.play.getAttribute('aria-label') !== say) r.play.setAttribute('aria-label', say);
    }
    setText(totalEl, fmtClock(Object.values(secs).reduce((a, b) => a + b, 0)));
    totalEl.classList.toggle('running', !!running);
    ctx.chip.hidden = !running;
    if (running) {
      setText(ctx.chip.querySelector('.now-name'), label(running));
      setText(ctx.chip.querySelector('.now-time'), fmtClock(secs[running] || 0));
      const say = `${label(running)} is running. Open Today`;
      if (ctx.chip.getAttribute('aria-label') !== say) ctx.chip.setAttribute('aria-label', say);
    }
    for (const c of UI_CATS) {
      const g = groups[c];
      const got = Object.entries(secs).reduce((n, [k, v]) => (k.startsWith(`${c}:`) ? n + Math.floor(v / 60) : n), 0);
      const target = ctx.getConfig().targets[c];
      const text = `${fmtHM(got)} of ${fmtHM(target)}`;
      if (g.goalText.textContent === text) continue;
      g.goalText.textContent = text;
      g.goal.setAttribute('aria-label', `${CAT_LABEL[c]} today: ${text}. Change the daily target`);
      g.bar.setAttribute('aria-valuemax', String(target));
      g.bar.setAttribute('aria-valuenow', String(Math.min(got, target)));
      g.bar.setAttribute('aria-valuetext', text);
      g.fill.style.setProperty('--w', `${Math.min(100, Math.round((100 * got) / target))}%`);
    }
  }

  // ------------------------------------------------------------ the 3-dot sheet

  function openMenu(key) {
    const t = timerTarget(key);
    const listed = listOf(t.category).some((x) => termKey(t.category, x) === key);
    const only = listed && listOf(t.category).length <= 1;
    const id = 'tm-menu-h';
    const d = el('dialog', { class: 'sheet confirm', 'aria-labelledby': id });
    const item = (text, fn, props = {}) => el('button', { type: 'button', class: 'btn', text, onclick: () => { d.close(); fn(); }, ...props });
    d.append(el('h2', { id, text: label(key) }), el('div', { class: 'tm-menu' },
      item('Add missed time', () => ctx.addMissed(t)),
      listed
        ? item('Remove from list', () => removeRow(key, t), { disabled: only })
        : item('Put back on the list', () => ctx.addTerm(t.category, t.detail)),
      only ? el('p', { class: 'muted', text: `Keep at least one ${NOUN[t.category]} on the list.` }) : null,
      el('button', { type: 'button', class: 'btn ghost', text: 'Cancel', onclick: () => d.close() })));
    d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  }

  function removeRow(key, t) {
    if (st.since !== null && timerKey(st.target) === key) { if (!stop()) return; changed(); }
    const r = ctx.hideTerm(t.category, t.detail);
    if (r.error) { toast(r.error, 'error'); return; }
    const stays = rows.has(key) ? ' It stays here today because it has time.' : ' Its past time is kept.';
    toast(`Removed ${label(key)} from the list.${stays}`, 'ok', { label: 'Undo', ms: 6000, onClick: () => ctx.addTerm(t.category, t.detail) });
  }

  load();
  tick = setInterval(step, st.since === null ? 30000 : 1000);
  return {
    /** list = saved entries (any dates). */
    render(list) { entries = list; shownDay = ctx.getNow().date; shownMin = minutesNow(); setText(dateEl, `Today, ${prettyDate(shownDay)}`); paint(); },
    /** What stopping now would save: Progress counts the running session with it. */
    preview: () => stopTimer(st, now()).entries,
    /** Storage changed in another tab. */
    reload() { load(); clearInterval(tick); tick = setInterval(step, st.since === null ? 30000 : 1000); },
    /** The account's timer arrived: true when the account needs the merged result. */
    merge(remote, write) {
      const r = mergeTimer(raw(), remote, fallback(), now());
      const stored = commit(r, write);
      this.reload();
      return stored && r.push;
    },
  };
}

// ---------------------------------------------------------------- daily target sheet

const STEP = 15;
const PRESETS = [30, 60, 90, 120, 180];

/**
 * The "Daily target" sheet for Study or Career.
 * ctx = {getTarget(cat) -> minutes, getDefault(cat) -> minutes, isCustom(cat) -> bool, save(cat, minutes|null) -> {}|{error}}
 */
export function openTarget(ctx, cat) {
  const name = CAT_LABEL[cat];
  let mins = ctx.getTarget(cat);
  const id = `tg-${cat}`;
  const input = el('input', {
    id: `${id}-min`, class: 'tg-input', type: 'number', inputmode: 'numeric', min: '1', max: '1440', step: '1', value: String(mins),
    'aria-describedby': `${id}-read ${id}-err`,
  });
  const read = el('p', { class: 'tg-read', id: `${id}-read`, 'aria-live': 'polite' });
  const err = el('p', { class: 'form-err', id: `${id}-err`, role: 'alert' });
  const chips = PRESETS.map((m) => el('button', { type: 'button', class: 'chip-btn', 'data-m': String(m), text: fmtHM(m), onclick: () => set(m) }));
  const minus = el('button', { type: 'button', class: 'btn tg-step', 'aria-label': `${STEP} minutes less`, text: '−', onclick: () => set(Math.max(STEP, Math.ceil(mins / STEP) * STEP - STEP)) });
  const plus = el('button', { type: 'button', class: 'btn tg-step', 'aria-label': `${STEP} minutes more`, text: '+', onclick: () => set(Math.min(1440, Math.floor(mins / STEP) * STEP + STEP)) });

  function show() {
    const ok = Number.isInteger(mins) && mins >= 1 && mins <= 1440;
    read.textContent = ok ? `${fmtHM(mins)} a day · ${fmtHM(mins * 7)} a week` : 'Type minutes from 1 to 1440.';
    for (const c of chips) c.setAttribute('aria-pressed', String(+c.dataset.m === mins));
    minus.disabled = !ok || mins <= STEP;
    plus.disabled = !ok || mins >= 1440;
  }
  function set(m) { mins = m; input.value = String(m); err.textContent = ''; show(); }
  input.addEventListener('input', () => { mins = Number(input.value); err.textContent = ''; show(); });

  const d = el('dialog', { class: `sheet tg-sheet c-${cat}`, 'aria-labelledby': `${id}-h` });
  const finish = (value) => {
    const r = ctx.save(cat, value);
    if (r?.error) { err.textContent = r.error; input.focus(); return; }
    d.close();
  };
  const def = ctx.getDefault(cat);
  d.append(
    el('h2', { id: `${id}-h`, text: `Daily ${name} target` }),
    el('form', { class: 'tg-form', novalidate: true, onsubmit: (ev) => { ev.preventDefault(); finish(mins); } },
      el('label', { class: 'sr', for: `${id}-min`, text: 'Minutes a day' }),
      el('div', { class: 'tg-stepper' }, minus, el('div', { class: 'tg-field' }, input, el('span', { class: 'tg-unit', text: 'min' })), plus),
      read,
      el('div', { class: 'presets tg-presets', role: 'group', 'aria-label': 'Quick picks' }, chips),
      err,
      ctx.isCustom(cat)
        ? el('button', { type: 'button', class: 'link-btn tg-reset', text: `Back to default (${fmtHM(def)})`, onclick: () => finish(null) })
        : null,
      el('div', { class: 'submit-row' },
        el('button', { type: 'button', class: 'btn ghost', text: 'Cancel', onclick: () => d.close() }),
        el('button', { type: 'submit', class: 'btn primary', text: 'Save target' }))));
  d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  show();
  d.showModal();
  input.focus();
  input.select();
}
