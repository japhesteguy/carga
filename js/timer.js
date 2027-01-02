// Rest timer, end-of-rest sound and keeping the screen on.
import { S, save } from './store.js';
import { isAndroid } from './native.js';

let ctx = null;
let lock = null;
let rang = null;

/** Must run inside a tap: iOS only lets sound start from one. Android rings by itself, so the page stays silent there. */
export function unlockSound() {
  if (isAndroid || !S.settings.sound) return;
  try {
    if ('audioSession' in navigator) navigator.audioSession.type = 'transient'; // play over music without stopping it
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();
  } catch { ctx = null; }
}
function beep() {
  if (!S.settings.sound || !ctx || ctx.state !== 'running') return;
  [0, 0.22, 0.44].forEach((d, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + d;
    o.frequency.value = i === 2 ? 1175 : 880;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.2);
  });
}

export function startRest(seconds, from = Date.now()) {
  if (!S.active || !seconds) return;
  S.active.rest = { end: from + seconds * 1000, total: seconds };
  rang = null;
}
export function changeRest(delta) {
  const r = S.active?.rest;
  if (!r) return;
  r.end = Math.max(Date.now(), r.end + delta * 1000);
  r.total = Math.max(1, r.total + delta);
  save('active');
}
export function stopRest() { if (S.active) { S.active.rest = null; save('active'); } }
export const restLeft = () => (S.active?.rest ? Math.ceil((S.active.rest.end - Date.now()) / 1000) : null);

/** Runs four times a second. onEnd fires once when the rest is over. */
export function tick(onTick, onEnd) {
  const left = restLeft();
  if (left == null) return;
  if (left > 0) { onTick(left, S.active.rest.total); return; }
  const end = S.active.rest.end;
  if (rang === end) return;
  rang = end;
  const late = Date.now() - end > 5000; // finished while the phone was locked
  if (!late) beep();
  onEnd(late);
}

/** Android keeps time with the screen off, so there it can turn off. */
export async function keepAwake(on) {
  if (isAndroid) return;
  try {
    if (on && !lock && document.visibilityState === 'visible' && 'wakeLock' in navigator) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
