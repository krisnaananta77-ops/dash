// Overview pieces: the day row, the glowing category cards, the deep work timer and the daily plan list.
import { CATEGORIES, WEEKDAY_NAMES, weekdayIndex, dayNumber, jakartaNow } from './store.js';
import { el, clear, CAT_LABEL } from './ui.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------------------------------------------------------------- day row + hero status

export function renderDayline(els, { day, today, done, total }) {
  els.num.textContent = String(+day.slice(8, 10));
  els.mon.textContent = MONTHS[+day.slice(5, 7) - 1];
  els.label.textContent = day === today ? 'Your daily goals' : `${WEEKDAY_NAMES[weekdayIndex(day)]} goals`;
  els.goals.textContent = `${done}/${total}`;
  els.next.disabled = day >= today;
}

export function renderStatus(els, { done, total, minutes, isToday }) {
  let t; let s;
  if (total && done === total) { t = isToday ? 'All done for today!' : 'Every goal was done.'; s = `${minutes} min logged. Nice work.`; }
  else if (done) { t = 'Keep it going!'; s = `${done} of ${total} goals done, ${minutes} min logged.`; }
  else if (total) { t = isToday ? "Let's get started" : 'Nothing finished'; s = `${total} goals planned${isToday ? ' for today' : ''}.`; }
  else { t = 'A free day'; s = minutes ? `${minutes} min logged.` : 'Nothing planned yet.'; }
  els.title.textContent = t;
  els.sub.textContent = s;
}

// ---------------------------------------------------------------- glowing category cards

const prevPct = {};

export function renderCatCards(hosts, { totals, targets }) {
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
    clear(num).append(String(got), el('span', { class: 'unit', text: ' min' }));
    host.querySelector('.glow-sub').textContent = pct >= 100 ? `Target ${target} min ✓` : `${pct}% of ${target} min`;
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

const fmtDuration = (secs) => {
  const m = Math.floor(secs / 60);
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m`;
};

/** ctx = {key, store:{get,set}, onLog(minutes)}. Tracks focus time for the current Jakarta day. */
export function initDeepWork(root, ctx) {
  const timeEl = root.querySelector('#dw-time');
  const toggle = root.querySelector('#dw-toggle');
  const logBtn = root.querySelector('#dw-log');
  const resetBtn = root.querySelector('#dw-reset');
  let st = load();
  let tick = null;

  function load() {
    try {
      const v = JSON.parse(ctx.store.get(ctx.key) || 'null');
      if (v && typeof v.date === 'string' && Number.isFinite(v.secs)) return v;
    } catch { /* ignore */ }
    return { date: nowSecs().date, secs: 0, since: null };
  }
  const save = () => ctx.store.set(ctx.key, JSON.stringify(st));
  const elapsed = () => st.secs + (st.since !== null ? Math.max(0, nowSecs().secs - st.since) : 0);

  function rollover() {
    const n = nowSecs();
    if (st.date !== n.date) { st = { date: n.date, secs: 0, since: st.since !== null ? n.secs : null }; save(); }
  }

  function paint() {
    rollover();
    const e = elapsed();
    timeEl.textContent = fmtDuration(e);
    const running = st.since !== null;
    root.classList.toggle('running', running);
    toggle.setAttribute('aria-label', running ? 'Pause deep work timer' : 'Start deep work timer');
    toggle.setAttribute('aria-pressed', String(running));
    logBtn.disabled = e < 60;
    resetBtn.disabled = e === 0;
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
  resetBtn.addEventListener('click', () => { st = { date: nowSecs().date, secs: 0, since: null }; run(false); });
  logBtn.addEventListener('click', () => {
    const mins = Math.round(elapsed() / 60);
    if (mins < 1) return;
    st = { date: nowSecs().date, secs: 0, since: null };
    run(false);
    ctx.onLog(mins);
  });
  run(st.since !== null);
}
