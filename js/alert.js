// Focus session alert: a short chime, a vibration and (when the app is in the background) a system notification.
// Browsers only allow sound after a tap, so unlock() runs on the timer's Start tap.

let audio = null;

export function unlockSound() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { audio = null; }
}

function chime() {
  if (!audio) return;
  const t0 = audio.currentTime + 0.02;
  // Two soft bell tones, a fifth apart.
  for (const [freq, at] of [[880, 0], [1318.5, 0.22]]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t0 + at);
    gain.gain.linearRampToValueAtTime(0.22, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 1.1);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + 1.2);
  }
}

/** Ask once, from a tap (picking a session length). Quietly does nothing where notifications are missing. */
export function askNotify() {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  Notification.requestPermission().catch(() => {});
}

export async function sessionAlert({ title, body }) {
  chime();
  if (navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate?.([220, 120, 220]); } catch { /* ignore */ }
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, tag: 'dash-focus', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', vibrate: [220, 120, 220] };
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch { /* ignore */ }
}
