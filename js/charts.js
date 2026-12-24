// Week chart (Chart.js, optional).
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
    backgroundColor: colors[c], borderWidth: 0, borderRadius: 4, borderSkipped: false, stack: 'min',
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
