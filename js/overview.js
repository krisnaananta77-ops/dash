// Overview pieces: the day row, the glowing category cards, the deep work timer and the daily plan list.
import { CATEGORIES, WEEKDAY_NAMES, weekdayIndex, dayNumber, jakartaNow, shownTerms } from './store.js';
import { el, clear, CAT_LABEL, fmtHM, dropdown } from './ui.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------------------------------------------------------------- day row + hero status

export function renderDayline(els, { day, today, done, total }) {
  els.num.textContent = String(+day.slice(8, 10));
  els.mon.textContent = MONTHS[+day.slice(5, 7) - 1];
  els.label.textContent = day === today ? "Today's goals" : `${WEEKDAY_NAMES[weekdayIndex(day)]} goals`;
  els.goals.textContent = `${done}/${total}`;
  els.next.disabled = day >= today;
}

// ---------------------------------------------------------------- glowing category cards

const prevPct = {};

/** deep = minutes of today's deep work per category. With no entries at all the card shows the target, not a big 0. */
export function renderCatCards(hosts, { totals, targets, deep = {}, empty }) {
  for (const host of hosts) {
    const c = host.dataset.cat;
    const got = totals[c] || 0;
    const target = targets[c] || 1;
    const pct = Math.round((100 * got) / target);
    let num = host.querySelector('.glow-num');
    if (!num) {
      host.append(
        el('p', { class: 'glow-sub' }),
        el('p', { class: 'glow-num' }),
        el('span', { class: 'glow-bar', role: 'progressbar', 'aria-label': `${CAT_LABEL[c]} progress`, 'aria-valuemin': '0' },
          el('span', { class: 'fill', style: `--w:${prevPct[c] ?? 0}%` })));
      num = host.querySelector('.glow-num');
      void host.offsetWidth; // start the bar at its old width so the change animates
    }
    const sub = host.querySelector('.glow-sub');
    if (empty) {
      clear(num).append(String(target), el('span', { class: 'unit', text: ' min' }));
      sub.textContent = 'Daily target';
    } else {
      clear(num).append(String(got), el('span', { class: 'unit', text: ' min' }));
      const base = pct >= 100 ? `Target ${target} min ✓` : `${pct}% of ${target} min`;
      sub.textContent = deep[c] ? `${base} · ${fmtHM(deep[c])} focus` : base;
    }
    const bar = host.querySelector('.glow-bar');
    bar.setAttribute('aria-valuemax', String(target));
    bar.setAttribute('aria-valuenow', String(Math.min(got, target)));
    bar.setAttribute('aria-valuetext', `${got} of ${target} minutes`);
    const w = Math.min(100, pct);
    bar.firstChild.style.setProperty('--w', `${w}%`);
    prevPct[c] = w;
  }
}

// ---------------------------------------------------------------- daily plan list

const ICON = {
  study: 'M4 5.5C6.5 4.5 9 4.6 10 6c1-1.4 3.5-1.5 6-.5v10c-2.5-1-5-.9-6 .5-1-1.4-3.5-1.5-6-.5zM10 6v10',
  exercise: 'M3 10h2m10 0h2M5 7v6m10-6v6M7 8.5v3m6-3v3M7 10h6',
  career: 'M3.5 7.5h13v8h-13zM7.5 7.5V5.5h5v2M3.5 11h13',
};

/** items = [{category, text, state:'done'|'part'|'todo', note}] */
export function renderTimeline(root, countEl, items, isToday) {
  clear(root);
  countEl.textContent = `${items.length} ${items.length === 1 ? 'task' : 'tasks'} for ${isToday ? 'today' : 'this day'}`;
  if (!items.length) { root.append(el('li', { class: 'empty', text: 'Nothing planned. Add a task in Plan.' })); return; }
  for (const it of items) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICON[it.category]);
    svg.append(path);
    root.append(el('li', { class: `tl-item c-${it.category} s-${it.state}` },
      el('span', { class: 'tl-ico' }, svg),
      el('span', { class: 'tl-text', text: it.text }),
      el('span', { class: 'tl-chip' }, el('i', { class: 'dot', 'aria-hidden': 'true' }), it.note)));
  }
}

// ---------------------------------------------------------------- deep work timer

/** Seconds since an arbitrary epoch, from the Jakarta wall clock (store.js is the only clock reader). */
function nowSecs() {
  const n = jakartaNow();
  const [h, m, s] = n.time.split(':').map(Number);
  return { date: n.date, secs: dayNumber(n.date) * 86400 + h * 3600 + m * 60 + s };
}

/** Hours, minutes and seconds as nodes: 1h 05m 09s, units set smaller than the digits. */
const pad = (n) => String(n).padStart(2, '0');
function hmsParts(secs) {
  const s = Math.max(0, Math.floor(secs));
  return [[String(Math.floor(s / 3600)), 'h'], [pad(Math.floor(s / 60) % 60), 'm'], [pad(s % 60), 's']];
}
export const fmtHMS = (secs) => hmsParts(secs).map(([n, u]) => n + u).join(' ');

/** "case-competition" -> "Case competition", "cv" -> "CV"; subject names are already proper case. */
const shortLabel = (d) => (d === 'cv' ? 'CV' : d.charAt(0).toUpperCase() + d.slice(1).replace(/-/g, ' '));
const GOAL_KEY = 'dp.focus.len.v1';
export const SESSION_LENGTHS = [25, 50, 90];
const fmtTarget = (t) => (t.category === 'study' ? `Study \u00b7 ${t.detail}` : `Career \u00b7 ${t.detail.replace(/-/g, ' ')}`);

/**
 * ctx = {key, store:{get,set}, local:{get,set}, getConfig(), onSave({secs, minutes, target}), onGoal({minutes, label}),
 *        onGoalPicked(minutes), onStartGesture()}. Tracks focus time for the current Jakarta day.
 * The session counts toward Study (a subject) or Career (an activity). "Save to Log" pauses the timer and hands the
 * session to the Log tab's form; the timer clears only once that entry is saved (done()).
 * Returns {reload(), setTodayDeep(text), done(), label}.
 */
export function initDeepWork(root, ctx) {
  const timeEl = root.querySelector('#dw-time');
  const toggle = root.querySelector('#dw-toggle');
  const logBtn = root.querySelector('#dw-log');
  const resetBtn = root.querySelector('#dw-reset');
  const pick = root.querySelector('#dw-target');
  const hint = root.querySelector('#dw-hint');
  const lenHost = root.querySelector('#dw-len');
  let st = load();
  let tick = null;
  let menu = null;
  // Session length in minutes (0 = no limit). A per-device setting: the timer state itself also syncs
  // with the desktop circle, which does not keep extra fields.
  let goal = loadGoal();
  let firedKey = ctx.local.get(`${ctx.key}.fired`) || '';

  function load() {
    try {
      const v = JSON.parse(ctx.store.get(ctx.key) || 'null');
      if (v && typeof v.date === 'string' && Number.isFinite(v.secs)) return v;
    } catch { /* ignore */ }
    return { date: nowSecs().date, secs: 0, since: null };
  }
  const save = () => ctx.store.set(ctx.key, JSON.stringify(st));
  function loadGoal() { const g = Number(ctx.local.get(GOAL_KEY)); return SESSION_LENGTHS.includes(g) ? g : 0; }
  const elapsed = () => st.secs + (st.since !== null ? Math.max(0, nowSecs().secs - st.since) : 0);

  // ------------------------------------------------------------ what the session counts toward
  function options() {
    const cfg = ctx.getConfig();
    return [
      ...shownTerms(cfg.subjects).map((x) => ({ category: 'study', detail: x.name })),
      ...shownTerms(cfg.careerActivities).map((x) => ({ category: 'career', detail: x.id })),
    ];
  }
  const valueOf = (t) => `${t.category}:${t.detail}`;
  function buildPicker() {
    const opts = options();
    const groups = [['study', 'Study'], ['career', 'Career']].map(([c, label]) => el('optgroup', { label },
      opts.filter((o) => o.category === c).map((o) => el('option', { value: valueOf(o), text: fmtTarget(o), 'data-label': shortLabel(o.detail) }))));
    clear(pick).append(...groups);
    // No subjects or activities yet: point to Input > Study & CV instead of showing an empty picker.
    const none = opts.length === 0;
    root.querySelector('.dw-for').hidden = none;
    root.querySelector('#dw-empty').hidden = !none;
    root.querySelector('#dw-toggle').disabled = none;
    if (!st.target || !opts.some((o) => valueOf(o) === valueOf(st.target))) st.target = opts[0] || null;
    if (st.target) pick.value = valueOf(st.target);
    menu?.sync();
  }
  pick.addEventListener('change', () => {
    const [category, ...rest] = pick.value.split(':');
    st.target = { category, detail: rest.join(':') };
    save();
    menu?.sync();
    paint();
  });

  function rollover() {
    const n = nowSecs();
    if (st.date !== n.date) { st = { ...st, date: n.date, secs: 0, since: st.since !== null ? n.secs : null }; save(); }
  }

  function paint() {
    rollover();
    const e = elapsed();
    clear(timeEl).append(...hmsParts(e).flatMap(([n, u], i) => [i ? ' ' : '', n, el('span', { class: 'unit', text: u })]));
    timeEl.setAttribute('aria-label', fmtHMS(e));
    const running = st.since !== null;
    root.classList.toggle('running', running);
    toggle.setAttribute('aria-label', running ? 'Pause focus timer' : 'Start focus timer');
    toggle.setAttribute('aria-pressed', String(running));
    logBtn.disabled = e < 60;
    resetBtn.disabled = e === 0;
    // Only what the buttons cannot say: why Save is still disabled, or how much of the session is left.
    const goalSecs = goal * 60;
    if (goal && e >= goalSecs) hint.textContent = `${fmtHM(goal)} session done. Save it or keep going.`;
    else if (goal && running) hint.textContent = `${fmtHM(Math.ceil((goalSecs - e) / 60))} left of ${fmtHM(goal)}`;
    else hint.textContent = !running && e > 0 && e < 60 ? 'Run at least 1 min to save.' : '';
    // Alert once per session when it reaches the chosen length.
    const key = `${st.date}:${goal}`;
    if (goal && running && e >= goalSecs && firedKey !== key) {
      firedKey = key;
      ctx.local.set(`${ctx.key}.fired`, key);
      ctx.onGoal?.({ minutes: goal, label: st.target ? fmtTarget(st.target) : '' });
    }
    if (goal && e < goalSecs && firedKey === key) { firedKey = ''; ctx.local.set(`${ctx.key}.fired`, ''); }
  }

  function paintLen() {
    clear(lenHost).append(...[0, ...SESSION_LENGTHS].map((m) => el('button', {
      type: 'button', class: 'dw-len-btn', 'aria-pressed': String(goal === m), text: m ? fmtHM(m) : 'Free',
      title: m ? `Alert me after ${fmtHM(m)}` : 'No alert',
      onclick: () => { goal = m; ctx.local.set(GOAL_KEY, String(m)); ctx.onGoalPicked?.(m); paintLen(); paint(); },
    })));
  }

  function run(on) {
    if (on && st.since === null) st.since = nowSecs().secs;
    if (!on && st.since !== null) { st.secs = elapsed(); st.since = null; }
    save();
    clearInterval(tick);
    tick = on ? setInterval(paint, 1000) : null;
    paint();
  }

  toggle.addEventListener('click', () => { ctx.onStartGesture?.(); run(st.since === null); });
  resetBtn.addEventListener('click', () => { st = { date: nowSecs().date, secs: 0, since: null, target: st.target }; run(false); });
  logBtn.addEventListener('click', () => {
    run(false);
    const secs = elapsed();
    const minutes = Math.round(secs / 60);
    if (minutes < 1 || !st.target) return;
    ctx.onSave({ secs, minutes, target: st.target });
  });
  buildPicker();
  menu = dropdown(pick, { labelledBy: 'l-dw-target' });
  paintLen();
  run(st.since !== null);
  return {
    /** State changed on another device: pick it up without writing it back. */
    refreshTargets() { buildPicker(); },
    reload() { st = load(); buildPicker(); clearInterval(tick); tick = st.since !== null ? setInterval(paint, 1000) : null; paint(); },
    setTodayDeep(text) { root.querySelector('#dw-today').textContent = text; },
    /** The session was saved as a Log entry: start the next one from zero, same target. */
    done() { st = { date: nowSecs().date, secs: 0, since: null, target: st.target }; run(false); },
    label: fmtTarget,
    /** Save the running session from outside (the alert toast). */
    save() { logBtn.click(); },
  };
}

// ---------------------------------------------------------------- daily target sheet (Study / Career cards)

const STEP = 15;
const PRESETS = [30, 60, 90, 120, 180];
const PEN = 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z';

/**
 * Adds a "Set daily target" button to each Study/Career card.
 * ctx = {getTarget(cat) -> minutes, getDefault(cat) -> minutes, isCustom(cat) -> bool, save(cat, minutes|null) -> {}|{error}}
 */
export function initTargetEdit(cards, ctx) {
  for (const card of cards) {
    const cat = card.querySelector('.glow-foot')?.dataset.cat;
    if (!cat) continue;
    const name = CAT_LABEL[cat];
    card.append(el('button', {
      type: 'button', class: 'tg-edit', 'aria-label': `Set daily ${name} target`, title: 'Set daily target',
      onclick: () => openSheet(cat, name),
    }, svgIcon(PEN)));
  }

  function openSheet(cat, name) {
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
}

function svgIcon(path) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}
