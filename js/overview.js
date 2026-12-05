// Overview pieces: the day row, the glowing category cards, the deep work timer and the daily plan list.
import { CATEGORIES, WEEKDAY_NAMES, weekdayIndex, dayNumber, jakartaNow, shownTerms } from './store.js';
import { el, clear, CAT_LABEL, fmtHM, dropdown } from './ui.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------------------------------------------------------------- day row + hero status

export function renderDayline(els, { day, today, done, total }) {
  els.num.textContent = String(+day.slice(8, 10));
  els.mon.textContent = MONTHS[+day.slice(5, 7) - 1];
  els.label.textContent = day === today ? 'Your daily goals' : `${WEEKDAY_NAMES[weekdayIndex(day)]} goals`;
  els.goals.textContent = `${done}/${total}`;
  els.next.disabled = day >= today;
}

/** Real numbers instead of slogans: "3-day streak · 2h 10m this week" over "2/6 goals today · 45m logged". */
export function renderStatus(els, { done, total, minutes, isToday, day, streak, weekMinutes, empty }) {
  let t;
  if (empty) t = 'No sessions logged yet';
  else if (streak > 1) t = `${streak}-day streak · ${fmtHM(weekMinutes)} this week`;
  else t = `${fmtHM(weekMinutes)} this week`;
  const when = isToday ? 'today' : `on ${WEEKDAY_NAMES[weekdayIndex(day)]}`;
  const parts = [];
  if (total) parts.push(`${done}/${total} goals ${when}`);
  if (minutes) parts.push(`${fmtHM(minutes)} logged`);
  else if (!total) parts.push(`nothing planned ${when}`);
  els.title.textContent = t;
  els.sub.textContent = parts.join(' · ');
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
      sub.textContent = deep[c] ? `${base} · ${fmtHM(deep[c])} deep` : base;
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
  if (!items.length) { root.append(el('li', { class: 'empty', text: 'Nothing planned. Add a task in Planner.' })); return; }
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
const fmtTarget = (t) => (t.category === 'study' ? `Study \u00b7 ${t.detail}` : `Career \u00b7 ${t.detail.replace(/-/g, ' ')}`);

/**
 * ctx = {key, store:{get,set}, getConfig(), onSave({secs, minutes, target})}. Tracks focus time for the current Jakarta day.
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
  let st = load();
  let tick = null;
  let menu = null;

  function load() {
    try {
      const v = JSON.parse(ctx.store.get(ctx.key) || 'null');
      if (v && typeof v.date === 'string' && Number.isFinite(v.secs)) return v;
    } catch { /* ignore */ }
    return { date: nowSecs().date, secs: 0, since: null };
  }
  const save = () => ctx.store.set(ctx.key, JSON.stringify(st));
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
    toggle.setAttribute('aria-label', running ? 'Pause deep work timer' : 'Start deep work timer');
    toggle.setAttribute('aria-pressed', String(running));
    logBtn.disabled = e < 60;
    resetBtn.disabled = e === 0;
    hint.textContent = running ? `Counting toward ${st.target ? fmtTarget(st.target) : 'nothing yet'}. Pause any time.`
      : e === 0 ? 'Press play to start. Stop, then save it to your Log.'
      : e < 60 ? 'Paused. Run at least a minute to save it.'
      : 'Paused. Save it to your Log, or press play to continue.';
  }

  function run(on) {
    if (on && st.since === null) st.since = nowSecs().secs;
    if (!on && st.since !== null) { st.secs = elapsed(); st.since = null; }
    save();
    clearInterval(tick);
    tick = on ? setInterval(paint, 1000) : null;
    paint();
  }

  toggle.addEventListener('click', () => run(st.since === null));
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
  run(st.since !== null);
  return {
    /** State changed on another device: pick it up without writing it back. */
    refreshTargets() { buildPicker(); },
    reload() { st = load(); buildPicker(); clearInterval(tick); tick = st.since !== null ? setInterval(paint, 1000) : null; paint(); },
    setTodayDeep(text) { root.querySelector('#dw-today').textContent = text; },
    /** The session was saved as a Log entry: start the next one from zero, same target. */
    done() { st = { date: nowSecs().date, secs: 0, since: null, target: st.target }; run(false); },
    label: fmtTarget,
  };
}
