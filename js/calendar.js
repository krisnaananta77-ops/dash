// Progress: the study-hours calendar. A month of days shaded by time; Day, Week or Month totals for the chosen day.
import { WEEKDAY_NAMES, monthCells, periodReport, addMonths, addDays, monthEnd } from './store.js';
import { el, clear, fmtHM, prettyDate, renderByItem, setText } from './ui.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const hmm = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
const monthName = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

/** ctx = {onEditDay(date)}. Returns {render(entries, today, savedIds)}: entries may hold the running session, which is not in savedIds. The chosen day and mode live here. */
export function initCalendar(root, ctx) {
  const $ = (sel) => root.querySelector(sel);
  const grid = $('#cal-grid');
  const prev = $('#cal-prev');
  const next = $('#cal-next');
  const edit = $('#cal-edit');
  const seg = $('#cal-mode');
  let entries = [];
  let saved = new Set();
  let today = '';
  let sel = '';
  let mode = 'day';
  let built = ''; // the month on screen
  const cells = new Map(); // date -> {btn, time}

  $('#cal-week').append(...WEEKDAY_NAMES.map((n) => el('span', { text: n })));

  function build(month) {
    const m = monthCells([], month, today);
    cells.clear();
    clear(grid).append(...Array.from({ length: m.lead }, () => el('span', { 'aria-hidden': 'true' })), ...m.days.map((d) => {
      const time = el('span', { class: 'cal-t' });
      const btn = el('button', { type: 'button', 'data-date': d.date, onclick: () => choose(d.date) }, el('span', { class: 'cal-d', text: String(+d.date.slice(8)) }), time);
      cells.set(d.date, { btn, time });
      return btn;
    }));
    built = month;
  }

  function draw() {
    const month = sel.slice(0, 7);
    if (month !== built) build(month);
    setText($('#cal-title'), monthName(month));
    next.disabled = month >= today.slice(0, 7);
    const r = periodReport(entries, sel, mode, today);
    for (const d of monthCells(entries, month, today).days) {
      const { btn, time } = cells.get(d.date);
      // Week totals: mark the seven days they count.
      btn.className = `cal-cell l${d.level}${mode === 'week' && d.date >= r.from && d.date <= r.to ? ' in-week' : ''}`;
      time.textContent = d.total ? hmm(d.total) : '';
      btn.disabled = d.future;
      btn.tabIndex = d.date === sel ? 0 : -1;
      btn.setAttribute('aria-pressed', String(d.date === sel));
      btn.setAttribute('aria-label', `${prettyDate(d.date)}, ${d.total ? fmtHM(d.total) : 'no time'}`);
      if (d.date === today) btn.setAttribute('aria-current', 'date'); else btn.removeAttribute('aria-current');
    }
    setText($('#cal-label'), mode === 'day' ? (sel === today ? `Today, ${prettyDate(sel)}` : prettyDate(sel))
      : mode === 'week' ? `${prettyDate(r.from)} to ${prettyDate(r.to)}` : monthName(month));
    setText($('#cal-total'), fmtHM(r.total));
    setText($('#cal-active'), mode === 'day' ? '' : `${r.active} of ${r.days} ${r.days === 1 ? 'day' : 'days'} with time`);
    renderByItem($('#cal-items'), r.items, entries.length ? 'No time here.' : 'No time yet. Tap play on Today.');
    edit.hidden = !(mode === 'day' && entries.some((e) => e.date === sel && saved.has(e.id)));
  }

  function choose(date, focus = false) {
    sel = date;
    draw();
    if (focus) cells.get(date).btn.focus();
  }
  /** Another month opens on its first day, or on today in the current month, so the totals match what is on screen. */
  function turn(n) {
    const month = addMonths(sel.slice(0, 7), n);
    choose(month === today.slice(0, 7) ? today : `${month}-01`);
  }

  prev.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => { turn(1); if (next.disabled) prev.focus(); });
  edit.addEventListener('click', () => ctx.onEditDay(sel));
  seg.addEventListener('change', (ev) => {
    mode = ev.target.value;
    seg.style.setProperty('--i', String([...seg.querySelectorAll('input')].indexOf(ev.target)));
    draw();
  });
  grid.addEventListener('keydown', (ev) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    const to = addDays(sel, step);
    if (to >= `${built}-01` && to <= monthEnd(built) && to <= today) choose(to, true);
  });

  return {
    render(list, day, savedIds) {
      entries = list;
      saved = savedIds;
      if (!sel || sel === today) sel = day; // stay on today when midnight passes
      today = day;
      draw();
    },
  };
}
