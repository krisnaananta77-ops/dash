// Desktop: "Pop out" puts the Focus timer in a small always-on-top window (Document Picture-in-Picture, Chrome/Edge 116+).
// The mini window only mirrors the card on the page and presses the card's own buttons, so all timer logic stays in
// overview.js and the timer keeps syncing as before. Browsers without the API (Android, Firefox, Safari) never see the button.
import { el } from './ui.js';

export function initFocusPip(card) {
  const pop = card.querySelector('#dw-pop');
  if (!pop || !('documentPictureInPicture' in window)) return;
  const src = {
    time: card.querySelector('#dw-time'),
    toggle: card.querySelector('#dw-toggle'),
    save: card.querySelector('#dw-log'),
    hint: card.querySelector('#dw-hint'),
  };
  let win = null;
  pop.hidden = false;
  pop.addEventListener('click', () => (win ? win.close() : open()));

  async function open() {
    try {
      win = await window.documentPictureInPicture.requestWindow({ width: 300, height: 230 });
    } catch {
      win = null;
      return;
    }
    const doc = win.document;
    doc.title = 'Focus timer';
    doc.documentElement.classList.add('pip-doc');
    for (const l of document.querySelectorAll('link[rel="stylesheet"]')) doc.head.append(el('link', { rel: 'stylesheet', href: l.href }));

    const toggle = src.toggle.cloneNode(true);
    toggle.removeAttribute('id');
    const target = el('p', { class: 'pip-for' });
    const time = el('p', { class: 'glow-num dw-time', role: 'timer' });
    const hint = el('p', { class: 'dw-hint', 'aria-live': 'polite' });
    const save = el('button', { type: 'button', class: 'btn dw-save', text: 'Save time' });
    const box = el('main', { class: 'glow g-deep pip' }, toggle, target, time, hint, el('div', { class: 'dw-actions' }, save));
    doc.body.append(box);

    toggle.addEventListener('click', () => src.toggle.click());
    // The save popup lives on the page: open it there and bring the page back.
    save.addEventListener('click', () => { src.save.click(); window.focus(); win.close(); });
    doc.addEventListener('keydown', (ev) => {
      if (ev.key === ' ' && ev.target === doc.body) { ev.preventDefault(); src.toggle.click(); }
    });

    function mirror() {
      time.replaceChildren(...[...src.time.childNodes].map((n) => n.cloneNode(true)));
      time.setAttribute('aria-label', src.time.getAttribute('aria-label') || '');
      box.classList.toggle('running', card.classList.contains('running'));
      for (const a of ['aria-label', 'aria-pressed']) toggle.setAttribute(a, src.toggle.getAttribute(a) || '');
      toggle.disabled = src.toggle.disabled;
      save.disabled = src.save.disabled;
      hint.textContent = src.hint.textContent;
      const cat = card.querySelector('.dd-cat')?.textContent;
      const val = card.querySelector('.dd-val')?.textContent;
      target.textContent = cat && val ? `${cat} · ${val}` : 'Add your Study & CV list first';
    }
    const watch = new MutationObserver(mirror);
    watch.observe(card, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-label', 'aria-pressed'] });
    mirror();

    pop.textContent = 'Bring back';
    win.addEventListener('pagehide', () => {
      watch.disconnect();
      win = null;
      pop.textContent = 'Pop out';
    });
  }
}
