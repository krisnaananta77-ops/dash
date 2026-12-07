// Desktop: "Pop out" puts the Focus timer in a small always-on-top window (Document Picture-in-Picture, Chrome/Edge 116+).
// The window is one circle with the time; a click on it starts or pauses. Saving stays on the dashboard card.
// It only mirrors the card and presses the card's own button, so all timer logic stays in overview.js.
// Browsers without the API (Android, Firefox, Safari) never see the button.
import { el } from './ui.js';

const SIZE = 120;

/** "0h 05m 09s" -> "05:09"; "1h 02m 03s" -> "1:02:03". */
function compact(label) {
  const [h, m, s] = (label.match(/\d+/g) || ['0', '0', '0']).map(Number);
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

export function initFocusPip(card) {
  const pop = card.querySelector('#dw-pop');
  if (!pop || !('documentPictureInPicture' in window)) return;
  const srcTime = card.querySelector('#dw-time');
  const srcToggle = card.querySelector('#dw-toggle');
  let win = null;
  pop.hidden = false;
  pop.addEventListener('click', () => (win ? win.close() : open()));

  async function open() {
    try {
      win = await window.documentPictureInPicture.requestWindow({ width: SIZE, height: SIZE });
    } catch {
      win = null;
      return;
    }
    const doc = win.document;
    doc.title = 'Focus timer';
    doc.documentElement.classList.add('pip-doc');
    for (const l of document.querySelectorAll('link[rel="stylesheet"]')) doc.head.append(el('link', { rel: 'stylesheet', href: l.href }));

    const time = el('span', { class: 'pip-time', role: 'timer' });
    const dial = el('button', { type: 'button', class: 'pip-dial' }, time);
    doc.body.append(dial);
    dial.addEventListener('click', () => srcToggle.click());

    function mirror() {
      const label = srcTime.getAttribute('aria-label') || '0h 00m 00s';
      time.textContent = compact(label);
      const running = card.classList.contains('running');
      dial.classList.toggle('running', running);
      dial.disabled = srcToggle.disabled;
      dial.setAttribute('aria-label', `${label}. ${running ? 'Pause' : 'Start'} focus timer`);
    }
    const watch = new MutationObserver(mirror);
    watch.observe(card, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-label'] });
    mirror();
    dial.focus();

    pop.textContent = 'Bring back';
    win.addEventListener('pagehide', () => {
      watch.disconnect();
      win = null;
      pop.textContent = 'Pop out';
    });
  }
}
