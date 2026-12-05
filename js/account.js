// Account + sync card (Log tab). Rebuilds only when what it shows changes, so typing is never interrupted.
import { el, clear } from './ui.js';

let lastSig = '';

const STATE_TEXT = {
  ok: 'Synced',
  syncing: 'Syncing…',
  offline: 'Offline',
  error: 'Sync problem',
  idle: 'Connecting…',
  signedout: 'Signed out',
};

/**
 * m = {configured, google, signedIn, email, status:{state, error, waiting}, sentTo, importCount, localCount, busy, message}
 * h = {sendLink(email), verify(email, code), google(), resetEmail(), syncNow(), signOut(), importRepo()}
 */
export function renderAccount(root, m, h) {
  const sig = JSON.stringify(m);
  if (sig === lastSig) return;
  lastSig = sig;
  clear(root);
  const add = (...kids) => root.append(...kids.filter((k) => k !== null && k !== undefined));
  add(el('h2', { id: 'h-account', text: 'Sync' }));

  if (!m.configured) {
    add(el('p', { class: 'muted', text: 'Entries, plans and the deep work timer are saved on this device. Sync across devices is not set up for this site yet (docs/SYNC_SETUP.md).' }));
    return;
  }

  if (!m.signedIn) {
    add(el('p', { class: 'muted', text: m.localCount
      ? `${m.localCount} ${m.localCount === 1 ? 'entry is' : 'entries are'} saved on this device only. Sign in and they move to your account, then stay in sync on your phone and computer.`
      : 'Saved on this device only. Sign in to keep your progress in sync on your phone and computer.' }));
    if (m.message) root.append(el('p', { class: 'err', text: m.message }));

    if (m.sentTo) {
      const code = el('input', { id: 'acc-code', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '10', placeholder: '123456' });
      add(
        el('p', {}, 'Check ', el('b', { text: m.sentTo }), '. Open the link on this device, or type the code from the email.'),
        el('form', {
          class: 'acc-row', novalidate: true,
          onsubmit: (ev) => { ev.preventDefault(); if (code.value.trim()) h.verify(m.sentTo, code.value.trim()); },
        },
          el('div', { class: 'field grow' }, el('label', { for: 'acc-code', text: 'Code' }), code),
          el('button', { type: 'submit', class: 'btn primary', disabled: m.busy, text: m.busy ? 'Checking…' : 'Sign in' })),
        el('button', { type: 'button', class: 'link-btn underline', onclick: h.resetEmail, text: 'Use another email' }),
      );
      return;
    }

    const email = el('input', { id: 'acc-email', type: 'email', inputmode: 'email', autocomplete: 'email', placeholder: 'you@example.com', maxlength: '120' });
    add(
      el('form', {
        class: 'acc-row', novalidate: true,
        onsubmit: (ev) => {
          ev.preventDefault();
          const v = email.value.trim();
          if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) h.sendLink(v);
          else { email.setAttribute('aria-invalid', 'true'); email.focus(); }
        },
      },
        el('div', { class: 'field grow' }, el('label', { for: 'acc-email', text: 'Email' }), email),
        el('button', { type: 'submit', class: 'btn primary', disabled: m.busy, text: m.busy ? 'Sending…' : 'Email me a link' })),
      m.google ? el('div', { class: 'acc-or' }, el('span', { class: 'muted', text: 'or' })) : null,
      m.google ? el('button', { type: 'button', class: 'btn acc-google', onclick: h.google, text: 'Continue with Google' }) : null,
    );
    return;
  }

  const s = m.status;
  const label = s.state === 'offline' && s.waiting ? `Offline · ${s.waiting} ${s.waiting === 1 ? 'change' : 'changes'} waiting` : STATE_TEXT[s.state] || s.state;
  add(
    el('p', { class: `acc-status st-${s.state}` }, el('i', { class: 'dot', 'aria-hidden': 'true' }), el('b', { text: label }), el('span', { class: 'muted', text: ` · ${m.email}` })),
    s.state === 'error' && s.error ? el('p', { class: 'err', text: s.error }) : null,
    el('p', { class: 'muted', text: 'Syncs on its own: after every change, every 20 seconds while open, and when you come back to the app.' }),
    el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn', onclick: h.syncNow, disabled: s.state === 'syncing', text: 'Sync now' }),
      m.importCount ? el('button', { type: 'button', class: 'btn', onclick: h.importRepo, text: `Import ${m.importCount} from data/progress.json` }) : null,
      el('button', { type: 'button', class: 'btn ghost', onclick: h.signOut, text: 'Sign out' })),
  );
}
