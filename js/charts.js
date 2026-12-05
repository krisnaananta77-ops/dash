// Week chart (Chart.js, optional) and 12-week heatmap (plain DOM + CSS grid).
import { WEEKDAY_NAMES } from './store.js';
import { el, clear, CAT_LABEL, UI_CATS, fmtHM } from './ui.js';

let chart = null;
let lastCanvas = null;
let wrapRef = null;

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function weekTable(report) {
  const head = el('tr', {}, el('th', { scope: 'col', text: 'Day' }), ...UI_CATS.map((c) => el('th', { scope: 'col', text: CAT_LABEL[c] })), el('th', { scope: 'col', text: 'Total' }));
  const rows = report.days.map((d, i) => el('tr', {},
    el('th', { scope: 'row', text: WEEKDAY_NAMES[i] }),
    ...UI_CATS.map((c) => el('td', { text: fmtHM(d.totals[c]) })),
    el('td', { text: fmtHM(d.totals.total) })));
  return el('table', { class: 'week-table' }, el('caption', { class: 'sr', text: 'Time per day this week' }), el('thead', {}, head), el('tbody', {}, rows));
}

/** report = weekReport(...). Redraws in place; falls back to a table without Chart.js. */
// Vertical glow: full colour at the top of each bar, fading toward the base.
function glowFill(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const rgba = (a) => `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  return (ctx) => {
    const { chartArea, ctx: g } = ctx.chart;
    if (!chartArea) return hex;
    const grad = g.createLinearGradient(0, chartArea.bottom, 0, chartArea.top);
    grad.addColorStop(0, rgba(0.4));
    grad.addColorStop(0.55, rgba(0.85));
    grad.addColorStop(1, rgba(1));
    return grad;
  };
}

export function renderWeekChart(canvas, report, dailyTarget) {
  wrapRef = canvas.parentElement || wrapRef;
  const wrap = wrapRef;
  if (!window.Chart) {
    if (chart) { chart.destroy(); chart = null; }
    wrap.classList.add('fallback');
    clear(wrap).append(weekTable(report));
    return;
  }
  if (!canvas.isConnected) { clear(wrap).append(canvas); wrap.classList.remove('fallback'); }
  const colors = Object.fromEntries(UI_CATS.map((c) => [c, css(`--${c}`)]));
  const text = css('--muted');
  const grid = css('--border');
  const labels = report.days.map((d, i) => WEEKDAY_NAMES[i]);
  const datasets = UI_CATS.map((c) => ({
    type: 'bar', label: CAT_LABEL[c], data: report.days.map((d) => d.totals[c]),
    backgroundColor: glowFill(colors[c]), borderWidth: 0, borderRadius: 8, borderSkipped: false, stack: 'min',
  }));
  datasets.push({
    type: 'line', label: `Daily target (${fmtHM(dailyTarget)})`, data: labels.map(() => dailyTarget),
    borderColor: text, borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, fill: false,
  });
  canvas.setAttribute('aria-label', `Time per day this week: ${report.days.map((d, i) => `${WEEKDAY_NAMES[i]} ${fmtHM(d.totals.total)}`).join(', ')}`);
  if (chart && lastCanvas === canvas) {
    chart.data.labels = labels;
    chart.data.datasets = datasets;
    chart.options.scales.x.ticks.color = text;
    chart.options.scales.y.ticks.color = text;
    chart.options.scales.y.grid.color = grid;
    chart.options.plugins.legend.labels.color = text;
    chart.update('none');
    return;
  }
  if (chart) chart.destroy();
  lastCanvas = canvas;
  window.Chart.defaults.font.family = css('--font');
  chart = new window.Chart(canvas, {
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: text } },
        // data stays in minutes; ticks every hour, labelled in hours
        y: { stacked: true, beginAtZero: true, ticks: { color: text, stepSize: 60, callback: (v) => (v ? `${v / 60}h` : '0') }, grid: { color: grid } },
      },
      plugins: {
        legend: { position: 'bottom', labels: { color: text, boxWidth: 12 } },
        tooltip: { callbacks: { label: (c) => (c.dataset.type === 'line' ? c.dataset.label : `${c.dataset.label}: ${fmtHM(c.parsed.y)}`) } },
      },
    },
  });
}

// ---------------------------------------------------------------- heatmap

const LEGEND = [['0', '0'], ['Under 2h', '1'], ['2–4h', '2'], ['4–6h', '3'], ['6–8h', '4'], ['8h+', '5']];

const heatText = (c) => `${c.date}: ${c.total ? fmtHM(c.total) : 'no time'}`;

/** cells = heatCells(...) (col-major, 7 rows). */
export function renderHeatmap(root, cells, targetSum) {
  const keepScroll = root.querySelector('.heat')?.scrollLeft;
  clear(root);
  const grid = el('div', { class: 'heat-grid', role: 'grid', 'aria-label': 'Learning time per day, last 12 weeks. Arrow keys move between days.' });
  const detail = el('p', { class: 'heat-detail muted', 'aria-live': 'polite', text: '' });
  const btns = new Map();
  const live = cells.filter((c) => !c.future);
  const tabCell = live.length ? live[live.length - 1] : null;
  for (const c of cells) {
    if (c.future) { grid.append(el('span', { class: 'heat-cell future', 'aria-hidden': 'true' })); continue; }
    const b = el('button', {
      type: 'button', class: `heat-cell l${c.level}`, 'data-col': c.col, 'data-row': c.row,
      'aria-label': heatText(c), tabindex: c === tabCell ? '0' : '-1',
      title: heatText(c),
    }, el('span', { class: 'dot' }));
    b.addEventListener('focus', () => { detail.textContent = heatText(c); });
    b.addEventListener('click', () => { detail.textContent = heatText(c); });
    btns.set(`${c.col},${c.row}`, b);
    grid.append(b);
  }
  grid.addEventListener('keydown', (ev) => {
    const t = ev.target.closest('.heat-cell');
    if (!t || !t.dataset.col) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (!d) return;
    ev.preventDefault();
    const next = btns.get(`${+t.dataset.col + d[0]},${+t.dataset.row + d[1]}`);
    if (!next) return;
    t.tabIndex = -1; next.tabIndex = 0; next.focus();
  });
  const rowLabels = el('div', { class: 'heat-rows', 'aria-hidden': 'true' }, WEEKDAY_NAMES.map((n, i) => el('span', { text: i % 2 === 0 ? n : '' })));
  const legend = el('ul', { class: 'heat-legend' }, LEGEND.map(([range, lvl]) => el('li', {}, el('span', { class: `swatch l${lvl}` }), ` ${range}`)));
  const heat = el('div', { class: 'heat' }, rowLabels, grid);
  root.append(heat, detail, legend);
  // On phones the grid scrolls inside the card: open at the newest weeks (right edge) and keep the position on re-render.
  heat.scrollLeft = keepScroll ?? heat.scrollWidth;
}
