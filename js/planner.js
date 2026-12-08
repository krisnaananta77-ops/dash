// Planning: weekly goals + targets, and daily task lists. Stored in this browser (localStorage) and, when
// signed in, in the private user_state row (js/cloud.js); never in data/progress.json, so it stays out of the public repo.
import { WEEKDAY_NAMES, addDays, weekStart, weekdayIndex, randBase36, weekReport, planStatus } from './store.js';
import { el, clear, CAT_LABEL, prettyDate, UI_CATS, fmtHM, trackedOnly } from './ui.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
const newId = () => randBase36(10);
const empty = () => ({ version: 1, days: {}, weeks: {} });

/**
 * ctx = {key, store:{get,set}, getToday(), getEntries(), getConfig(), onError(msg)}
 * Returns {render()}.
 */
export function initPlanner(root, ctx) {
  let data = load();
  const ui = { view: 'daily', day: ctx.getToday(), week: weekStart(ctx.getToday()), draftCat: 'study', goalCat: 'study' };

  function load() {
    const raw = ctx.store.get(ctx.key);
    if (!raw) return empty();
    try {
      const d = JSON.parse(raw);
      if (d && d.version === 1 && d.days && d.weeks) return d;
    } catch { /* fall through */ }
    ctx.onError('Saved plans were unreadable, so planning starts empty.');
    return empty();
  }
  function save() {
    // Drop empty buckets so the stored object stays small.
    for (const [k, v] of Object.entries(data.days)) if (!v.length) delete data.days[k];
    for (const [k, v] of Object.entries(data.weeks)) if (!v.goals.length && !v.targets) delete data.weeks[k];
    if (!ctx.store.set(ctx.key, JSON.stringify(data))) ctx.onError('Could not save plans in this browser.');
    render();
    ctx.onChange?.();
  }
  const dayTasks = (d) => data.days[d] || (data.days[d] = []);
  const weekObj = (w) => data.weeks[w] || (data.weeks[w] = { goals: [] });

  // ------------------------------------------------------------ shared bits

  function segmented(name, options, value, onPick, label) {
    const i = Math.max(0, options.findIndex(([v]) => v === value));
    const host = el('div', { class: 'chips seg', role: 'radiogroup', 'aria-label': label, style: `--n:${options.length};--i:${i}` });
    options.forEach(([v, text], idx) => {
      host.append(el('label', { class: 'chip' },
        el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => { host.style.setProperty('--i', String(idx)); onPick(v); } }),
        el('span', { text })));
    });
    host.append(el('span', { class: 'pill', 'aria-hidden': 'true' }));
    return host;
  }

  function catSelect(id, value, onPick) {
    const s = el('select', { id, 'aria-label': 'Category', onchange: (ev) => onPick(ev.target.value) },
      UI_CATS.map((c) => el('option', { value: c, text: CAT_LABEL[c], selected: c === value })));
    return s;
  }

  function nav(label, sub, onPrev, onNext, onReset, showReset) {
    return el('div', { class: 'pl-nav' },
      el('button', { type: 'button', class: 'btn icon', 'aria-label': 'Previous', onclick: onPrev, text: '‹' }),
      el('div', { class: 'pl-nav-label' }, el('b', { text: label }), sub ? el('span', { class: 'muted', text: sub }) : null),
      el('button', { type: 'button', class: 'btn icon', 'aria-label': 'Next', onclick: onNext, text: '›' }),
      showReset ? el('button', { type: 'button', class: 'btn small ghost', onclick: onReset, text: 'Today' }) : null,
    );
  }

  function checkRow(item, onToggle, onDelete, extra) {
    return el('li', { class: `pl-item c-${item.category}${item.done ? ' done' : ''}` },
      el('button', {
        type: 'button', class: 'pl-check', 'aria-pressed': String(!!item.done),
        'aria-label': `${item.done ? 'Mark not done' : 'Mark done'}: ${item.text}`, onclick: onToggle,
      }, el('span', { 'aria-hidden': 'true', text: item.done ? '✓' : '' })),
      el('span', { class: `tag cat-tag c-${item.category}`, text: CAT_LABEL[item.category] }),
      el('span', { class: 'pl-text', text: item.text }),
      extra || null,
      el('button', { type: 'button', class: 'pl-del', 'aria-label': `Delete: ${item.text}`, onclick: onDelete, text: '×' }),
    );
  }

  // ------------------------------------------------------------ daily

  /** A weekly-plan item (config.plan): read-only, done when enough time is logged. */
  function routineRow(p) {
    const { category, subject, minutes } = p.item;
    const note = p.done ? 'Done' : p.logged ? `${fmtHM(Math.min(p.logged, minutes))} of ${fmtHM(minutes)}` : fmtHM(minutes);
    return el('li', { class: `pl-item auto c-${category}${p.done ? ' done' : ''}` },
      el('span', { class: 'pl-check', 'aria-hidden': 'true' }, el('span', { text: p.done ? '✓' : '' })),
      el('span', { class: `tag cat-tag c-${category}`, text: CAT_LABEL[category] }),
      el('span', { class: 'pl-text' }, subject || `Any ${CAT_LABEL[category].toLowerCase()} time`, el('span', { class: 'pl-src', text: ' · weekly plan' })),
      el('span', { class: 'muted pl-min', text: note }),
    );
  }

  function renderDaily(body) {
    const today = ctx.getToday();
    const d = ui.day;
    const tasks = data.days[d] || [];
    const entries = trackedOnly(ctx.getEntries());
    // The weekly plan from settings (config.plan) is part of the day too: Today's plan card shows it, so this list must as well.
    const routine = planStatus(entries, d, ctx.getConfig()).filter((p) => p.item.category !== 'exercise');
    const logged = entries.filter((e) => e.date === d).reduce((s, e) => s + e.minutes, 0);
    const planned = routine.reduce((s, p) => s + p.item.minutes, 0) + tasks.reduce((s, t) => s + (t.minutes || 0), 0);
    const total = routine.length + tasks.length;
    const done = routine.filter((p) => p.done).length + tasks.filter((t) => t.done).length;

    const left = el('div', { class: 'pl-pane' },
      nav(prettyDate(d), d === today ? 'Today' : d < today ? 'Past day' : 'Upcoming',
        () => { ui.day = addDays(ui.day, -1); render(); },
        () => { ui.day = addDays(ui.day, 1); render(); },
        () => { ui.day = today; render(); }, d !== today),
      el('div', { class: 'pl-stats' },
        el('span', {}, el('b', { text: `${done}/${total}` }), ' done'),
        el('span', {}, el('b', { text: fmtHM(planned) }), ' planned'),
        el('span', {}, el('b', { text: fmtHM(logged) }), ' logged')),
    );
    const list = el('ul', { class: 'pl-list' });
    if (!total) list.append(el('li', { class: 'empty', text: 'No tasks for this day yet. Add one.' }));
    for (const p of routine) list.append(routineRow(p));
    tasks.forEach((t, idx) => list.append(checkRow(t,
      () => { t.done = !t.done; save(); },
      () => { tasks.splice(idx, 1); save(); },
      t.minutes ? el('span', { class: 'muted pl-min', text: fmtHM(t.minutes) }) : null)));
    left.append(list);
    if (routine.length) left.append(el('p', { class: 'muted pl-hint', text: 'Weekly plan items tick themselves when you log the time.' }));

    const text = el('input', { id: 'pl-task', type: 'text', maxlength: '120', placeholder: 'e.g. Loss Models ch.9 exercises', value: ui.taskText || '', oninput: (ev) => { ui.taskText = ev.target.value; } });
    const mins = el('input', { id: 'pl-mins', type: 'text', inputmode: 'numeric', maxlength: '4', placeholder: '60', value: ui.taskMins || '', oninput: (ev) => { ui.taskMins = ev.target.value; } });
    const err = el('p', { class: 'err', 'aria-live': 'polite' });
    const form = el('form', {
      class: 'pl-form', novalidate: true, autocomplete: 'off',
      onsubmit: (ev) => {
        ev.preventDefault();
        const txt = text.value.trim();
        const m = mins.value.trim();
        if (!txt) { err.textContent = 'Write what you plan to do.'; text.focus(); return; }
        if (m && !/^\d{1,4}$/.test(m)) { err.textContent = 'Minutes must be a whole number.'; mins.focus(); return; }
        dayTasks(d).push({ id: newId(), text: txt, category: ui.draftCat, minutes: m ? +m : 0, done: false });
        ui.taskText = ''; ui.taskMins = '';
        save();
        root.querySelector('#pl-task')?.focus();
      },
    },
      el('h3', { class: 'sub', text: 'Add a task' }),
      segmented('pl-cat', UI_CATS.map((c) => [c, CAT_LABEL[c]]), ui.draftCat, (v) => { ui.draftCat = v; }, 'Task category'),
      el('div', { class: 'field' }, el('label', { for: 'pl-task', text: 'Task' }), text),
      el('div', { class: 'pl-row' },
        el('div', { class: 'field' }, el('label', { for: 'pl-mins', text: 'Minutes' }), mins),
        el('button', { type: 'submit', class: 'btn primary', text: 'Add task' })),
      err,
    );
    body.append(left, el('div', { class: 'pl-pane' }, form));
  }

  // ------------------------------------------------------------ weekly

  function renderWeekly(body) {
    const today = ctx.getToday();
    const w = ui.week;
    const end = addDays(w, 6);
    const config = ctx.getConfig();
    const wk = data.weeks[w] || { goals: [] };
    const report = weekReport(ctx.getEntries(), w, today, config);
    const thisWeek = w === weekStart(today);

    const left = el('div', { class: 'pl-pane' },
      nav(`${shortDate(w)} – ${shortDate(end)}`, thisWeek ? 'This week' : w < weekStart(today) ? 'Past week' : 'Upcoming',
        () => { ui.week = addDays(ui.week, -7); render(); },
        () => { ui.week = addDays(ui.week, 7); render(); },
        () => { ui.week = weekStart(today); render(); }, !thisWeek),
      el('h3', { class: 'sub', text: 'Weekly targets (minutes)' }),
    );
    const bars = el('ul', { class: 'bars pl-targets' });
    for (const c of UI_CATS) {
      const target = wk.targets?.[c] ?? config.targets[c] * 7;
      const got = report.totals[c] || 0;
      const pct = target ? Math.min(100, Math.round((100 * got) / target)) : 0;
      const input = el('input', {
        type: 'text', inputmode: 'numeric', maxlength: '5', class: 'pl-target', value: String(target),
        'aria-label': `${CAT_LABEL[c]} weekly target in minutes`,
        onchange: (ev) => {
          const v = ev.target.value.trim();
          if (!/^\d{1,5}$/.test(v)) { ev.target.value = String(target); return; }
          const o = weekObj(w);
          o.targets = { ...(o.targets || {}), [c]: +v };
          save();
        },
      });
      bars.append(el('li', { class: `bar-row c-${c}` },
        el('span', { class: 'bar-label', text: CAT_LABEL[c] }),
        el('span', { class: 'bar', role: 'progressbar', 'aria-label': `${CAT_LABEL[c]} this week`, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) },
          el('span', { class: 'fill', style: `width:${pct}%` })),
        el('span', { class: 'bar-num' }, el('b', { text: String(got) }), ' / ', input)));
    }
    left.append(bars);

    left.append(el('h3', { class: 'sub', text: 'Days' }));
    const strip = el('div', { class: 'pl-days' });
    for (let i = 0; i < 7; i++) {
      const d = addDays(w, i);
      const ts = data.days[d] || [];
      const n = ts.filter((t) => t.done).length;
      strip.append(el('button', {
        type: 'button', class: `pl-day${d === today ? ' is-today' : ''}${ts.length && n === ts.length ? ' all-done' : ''}`,
        'aria-label': `${prettyDate(d)}: ${n} of ${ts.length} tasks done. Open daily plan.`,
        onclick: () => { ui.day = d; ui.view = 'daily'; render(); },
      },
        el('span', { class: 'pl-day-w', text: WEEKDAY_NAMES[weekdayIndex(d)] }),
        el('span', { class: 'pl-day-n', text: String(+d.slice(8, 10)) }),
        el('span', { class: 'pl-day-c', text: ts.length ? `${n}/${ts.length}` : '–' })));
    }
    left.append(strip);

    const goals = el('ul', { class: 'pl-list' });
    if (!wk.goals.length) goals.append(el('li', { class: 'empty', text: 'No goals for this week yet.' }));
    wk.goals.forEach((g, idx) => goals.append(checkRow(g,
      () => { g.done = !g.done; save(); },
      () => { weekObj(w).goals.splice(idx, 1); save(); })));

    const text = el('input', { id: 'pl-goal', type: 'text', maxlength: '120', placeholder: 'e.g. Finish Loss Models ch.9', value: ui.goalText || '', oninput: (ev) => { ui.goalText = ev.target.value; } });
    const err = el('p', { class: 'err', 'aria-live': 'polite' });
    const form = el('form', {
      class: 'pl-form', novalidate: true, autocomplete: 'off',
      onsubmit: (ev) => {
        ev.preventDefault();
        const txt = text.value.trim();
        if (!txt) { err.textContent = 'Write the goal first.'; text.focus(); return; }
        weekObj(w).goals.push({ id: newId(), text: txt, category: ui.goalCat, done: false });
        ui.goalText = '';
        save();
        root.querySelector('#pl-goal')?.focus();
      },
    },
      el('div', { class: 'pl-row' },
        el('div', { class: 'field grow' }, el('label', { for: 'pl-goal', text: 'New goal' }), text),
        el('div', { class: 'field' }, el('label', { for: 'pl-goal-cat', text: 'Category' }), catSelect('pl-goal-cat', ui.goalCat, (v) => { ui.goalCat = v; }))),
      el('button', { type: 'submit', class: 'btn primary', text: 'Add goal' }),
      err);
    const done = wk.goals.filter((g) => g.done).length;
    body.append(left, el('div', { class: 'pl-pane' },
      el('h3', { class: 'sub first' }, 'Weekly goals ', el('span', { class: 'muted', text: wk.goals.length ? `${done}/${wk.goals.length}` : '' })),
      goals, form));
  }

  // ------------------------------------------------------------ frame

  function render() {
    const a = document.activeElement;
    const focusSel = a && root.contains(a) ? (a.id ? `#${a.id}` : a.name && a.type === 'radio' ? `input[name="${a.name}"]:checked` : '') : '';
    clear(root);
    root.append(el('div', { class: 'pl-head' },
      el('h2', { id: 'h-plan', text: 'Planning' }),
      segmented('pl-view', [['daily', 'Daily'], ['weekly', 'Weekly']], ui.view, (v) => {
        ui.view = v;
        if (v === 'weekly') ui.week = weekStart(ui.day);
        render();
      }, 'Planning view')));
    const body = el('div', { class: `pl-body pl-${ui.view}` });
    if (ui.view === 'daily') renderDaily(body); else renderWeekly(body);
    root.append(body);
    if (focusSel) root.querySelector(focusSel)?.focus();
  }

  render();
  return {
    render,
    tasksFor: (d) => (data.days[d] || []).map((t) => ({ ...t })),
    /** Add a task from outside (brain dump). Returns its id for Undo. */
    addTask(d, { text, category, minutes = 0 }) {
      const id = newId();
      dayTasks(d).push({ id, text, category, minutes, done: false });
      save();
      return id;
    },
    removeTask(d, id) { data.days[d] = (data.days[d] || []).filter((t) => t.id !== id); save(); },
    openDay(d) { ui.day = d; ui.view = 'daily'; render(); },
    /** Plans changed on another device: read them again without saving. */
    reload() { data = load(); render(); },
  };
}
