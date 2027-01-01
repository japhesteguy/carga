// Talks to the Android app around these screens. In a browser there is none, and nothing here does anything.
const port = window.CargaAndroid;
const handlers = {};

export const isAndroid = !!port;
/** The automatic copies Android keeps in Download/Carga: whether the last one worked, and when the last good one was made. */
export const copies = { ok: true, at: 0 };
export function send(type, data = {}) { port?.postMessage(JSON.stringify({ type, ...data })); }
/** One handler per type: a new one replaces the last. */
export function on(type, fn) { handlers[type] = fn; }

if (port) port.onmessage = (e) => { const m = JSON.parse(e.data); handlers[m.type]?.(m); };
