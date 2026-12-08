// Brain dump bar on Today: up to DUMP_MAX small, non-urgent things. Tick one to clear it (Undo in the toast).
import { DUMP_MAX, DUMP_TEXT_MAX, normalizeDump, addDump, removeDump, restoreDump } from './store.js';
import { el, clear, toast } from './ui.js';

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');

/**
 * ctx = {key, store:{get,set}}. The list is saved under key and synced inside the planner state.
 * Returns {reload()} for when another device changed it.
 */
export function initDump(root, ctx) {
  const list = root.querySelector('#bd-list');
  const form = root.querySelector('#bd-form');
  const input = root.querySelector('#bd-input');
  const addBtn = root.querySelector('#bd-add');
  const count = root.querySelector('#bd-count');
  const err = root.querySelector('#bd-err');
  input.maxLength = DUMP_TEXT_MAX;

  const load = () => { try { return normalizeDump(JSON.parse(ctx.store.get(ctx.key) || '[]')); } catch { return []; } };
  const save = (d) => ctx.store.set(ctx.key, JSON.stringify(d));
  let dump = load();

  function render() {
    count.textContent = `${dump.length}/${DUMP_MAX}`;
    const full = dump.length >= DUMP_MAX;
    input.disabled = full;
    addBtn.disabled = full;
    input.placeholder = full ? 'Full. Tick one off to add more.' : 'A small thing to do some time';
    clear(list);
    for (const item of dump) {
      list.append(el('li', { class: 'bd-item' },
        el('button', {
          type: 'button', class: 'bd-check', 'aria-label': `Done: ${item.text}`, title: 'Done',
          onclick: () => done(item),
        }, el('span', { 'aria-hidden': 'true' })),
        el('span', { class: 'bd-text', text: item.text })));
    }
  }

  function done(item) {
    const at = dump.findIndex((x) => x.id === item.id);
    dump = removeDump(dump, item.id).dump;
    save(dump);
    render();
    toast(`Cleared: ${item.text}`, 'ok', {
      label: 'Undo', ms: 6000,
      onClick: () => {
        const r = restoreDump(load(), item, at);
        if (r.error) { toast(r.error, 'error'); return; }
        dump = r.dump; save(dump); render();
      },
    });
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const r = addDump(dump, input.value, newId());
    if (r.error) { err.textContent = r.error; input.setAttribute('aria-invalid', 'true'); return; }
    dump = r.dump;
    save(dump);
    input.value = '';
    err.textContent = '';
    input.removeAttribute('aria-invalid');
    render();
    if (!input.disabled) input.focus();
  });
  input.addEventListener('input', () => { if (err.textContent) { err.textContent = ''; input.removeAttribute('aria-invalid'); } });

  render();
  return { reload() { dump = load(); render(); } };
}
