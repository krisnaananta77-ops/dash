// "Study & CV" tab on Input: the lists that fill the Focus timer and the save popup.
// Study subjects and Career/CV activities are personal terms (store.js addTerm/hideTerm), synced with the planner.
import { el, clear, niceName, toast } from './ui.js';

const GROUPS = [
  { cat: 'study', title: 'Study subjects', key: 'name', show: (x) => x.name, field: 'subject', placeholder: 'e.g. Loss Models', list: (c) => c.subjects },
  { cat: 'career', title: 'Career / CV activities', key: 'id', show: (x) => (x.id.length <= 3 ? x.id.toUpperCase() : niceName(x.id)), field: 'activity', placeholder: 'e.g. Networking', list: (c) => c.careerActivities },
];

/**
 * ctx = {getConfig(), add(cat, text) -> {value}|{error}, hide(cat, value) -> {}|{error}}
 * Returns {render()}. Typed text and errors survive a re-render.
 */
export function initTerms(root, ctx) {
  const draft = { study: '', career: '' };
  const errs = { study: '', career: '' };

  function add(cat, focusAfter) {
    const r = ctx.add(cat, draft[cat]);
    if (r.error) { errs[cat] = r.error; render(); root.querySelector(`#t-new-${cat}`)?.focus(); return; }
    draft[cat] = ''; errs[cat] = '';
    render();
    if (focusAfter) root.querySelector(`#t-new-${cat}`)?.focus();
  }

  function remove(g, item) {
    const value = item[g.key];
    const r = ctx.hide(g.cat, value);
    if (r?.error) { errs[g.cat] = r.error; render(); return; }
    errs[g.cat] = '';
    render();
    toast(`Removed ${g.show(item)}.`, 'ok', { label: 'Undo', ms: 6000, onClick: () => { ctx.add(g.cat, value); render(); } });
  }

  function group(g) {
    const items = g.list(ctx.getConfig()).filter((x) => !x.hidden);
    const id = `t-new-${g.cat}`;
    const input = el('input', {
      id, type: 'text', maxlength: '40', placeholder: g.placeholder, value: draft[g.cat], autocomplete: 'off',
      'aria-describedby': `t-err-${g.cat}`, 'aria-invalid': errs[g.cat] ? 'true' : 'false',
      oninput: (ev) => { draft[g.cat] = ev.target.value; },
    });
    const list = el('ul', { class: 'term-list', 'aria-label': g.title });
    if (!items.length) list.append(el('li', { class: 'empty', text: 'Nothing yet. Add your first one below.' }));
    for (const item of items) {
      list.append(el('li', { class: `term-item c-${g.cat}` },
        el('span', { class: 'term-name', text: g.show(item) }),
        el('button', {
          type: 'button', class: 'pl-del', 'aria-label': `Remove ${g.show(item)}`, text: '×',
          disabled: items.length <= 1, title: items.length <= 1 ? 'Keep at least one' : undefined,
          onclick: () => remove(g, item),
        })));
    }
    return el('div', { class: `term-group c-${g.cat}` },
      el('h3', { class: 'sub', text: g.title }),
      list,
      el('form', { class: 'term-add', novalidate: true, onsubmit: (ev) => { ev.preventDefault(); add(g.cat, true); } },
        el('label', { class: 'sr', for: id, text: `New ${g.field}` }),
        input,
        el('button', { type: 'submit', class: 'btn', text: 'Add' })),
      el('p', { class: 'err', id: `t-err-${g.cat}`, 'aria-live': 'polite', text: errs[g.cat] }));
  }

  function render() { clear(root).append(...GROUPS.map(group)); }
  render();
  return { render };
}
