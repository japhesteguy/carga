import { S, app, load, save, backupData } from './store.js';
import { esc, initSheet, closeSheet, toast, icon, mmss, gifSheet, keepDemo, loadDemo } from './ui.js';
import { home, afterHome, day, homeActions } from './views/home.js';
import { train, done, trainActions, resetEditing, isEditing, restBar } from './views/train.js';
import { history as historyView, detail, historyActions } from './views/history.js';
import { progress, records, exercise, progressActions, progressChanges, progressInputs, dragLine } from './views/progress.js';
import { routine, plan, settings, afterSettings, copiesText, routineActions, routineChanges } from './views/routine.js';
import { gymActions, gymChanges } from './views/gym.js';
import { days, daysActions } from './views/days.js';
import { setup, afterSetup, setupDetour, setupBack, setupActions } from './views/setup.js';
import { ai, aiActions, aiInputs } from './views/ai.js';
import { tick, keepAwake } from './timer.js';
import { isAndroid, send, on, copies } from './native.js';
import { connect, publish } from './remote.js';
import { swipeRows } from './swipe.js';

const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
const TABS = [['home', 'Home'], ['history', 'History'], ['progress', 'Progress'], ['routine', 'Routine']];
const ROUTES = {
  home: { view: home, after: afterHome, tab: 'home' },
  day: { view: day, tab: 'home' },
  train: { view: train },
  done: { view: done },
  history: { view: historyView, tab: 'history' },
  log: { view: detail, tab: 'history' },
  progress: { view: progress, tab: 'progress' },
  records: { view: records, tab: 'progress' },
  exercise: { view: exercise, tab: 'progress' },
  routine: { view: routine, tab: 'routine' },
  plan: { view: plan, tab: 'routine' },
  days: { view: days, tab: 'routine' },
  ai: { view: ai, tab: 'routine' },
  setup: { view: setup, after: afterSetup },
  settings: { view: settings, after: afterSettings, tab: 'routine' },
};

const parse = () => {
  const [name, ...rest] = location.hash.slice(1).split('/');
  return ROUTES[name] ? { name, arg: decodeURIComponent(rest.join('/')) } : { name: 'home', arg: '' };
};
let shownHash = null;
let shownDate = null;
const scrolls = {};

function render() {
  let { name, arg } = parse();
  const detour = setupDetour(name, arg);
  if (detour) { window.history.replaceState(null, '', `#${detour}`); ({ name, arg } = parse()); }
  const r = ROUTES[name];
  const hash = location.hash;
  const moved = hash !== shownHash;
  const keepY = moved ? scrolls[hash] ?? 0 : window.scrollY;
  const date = new Date(Date.now()).toDateString();
  // Keep the card you swiped to, except on a new day: then open on today's.
  const daysX = date === shownDate ? document.getElementById('days')?.scrollLeft : null;
  shownDate = date;
  if (moved && name !== 'train') resetEditing();
  main.className = `v-${name}`;
  const gif = main.querySelector('.demo');
  const sets = main.querySelector('.train-main'), setsY = sets?.scrollTop;
  main.innerHTML = r.view(arg);
  keepDemo(gif);
  const now = main.querySelector('.train-main');
  if (now && now.dataset.key === sets?.dataset.key) now.scrollTop = setsY;
  tabs.hidden = !r.tab || !!S.settings.setup;
  tabs.innerHTML = TABS.map(([id, label]) => `<a href="#${id}" class="${r.tab === id ? 'on' : ''}" ${r.tab === id ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span></a>`).join('')
    + (S.active && r.tab ? `<a href="#train" class="open-workout"><b>${esc(S.active.name)}</b><span>Workout open, tap to resume</span></a>` : '');
  r.after?.();
  if (!moved && daysX != null && document.getElementById('days')) document.getElementById('days').scrollLeft = daysX;
  window.scrollTo(0, keepY);
  shownHash = hash;
  keepAwake(!!S.active);
}
app.render = render;
app.go = (to) => {
  scrolls[`#${to}`] = 0;
  if (location.hash === `#${to}`) { render(); return; }
  // A finished or closed workout is not a place to go back to.
  if (['train', 'done'].includes(parse().name) && to !== 'train') { location.replace(`#${to}`); return; }
  location.hash = to;
};
app.saveFailed = () => toast("Couldn't save on this phone. Free some space and try again.", { ms: 8000 });

/** Android shows the sets left, and keeps a dated copy of everything after each change. Sets reach the copy when the workout is finished. */
app.saved = (what) => {
  if (['active', 'settings'].includes(what)) publish(isEditing());
  if (!isAndroid || what === 'active' || !S.workouts.length) return;
  const d = new Date(Date.now());
  const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  send('backup', { name: `carga-backup-${date}.json`, text: JSON.stringify(backupData()) });
};
on('copied', ({ ok, at }) => {
  const changed = ok !== copies.ok;
  Object.assign(copies, { ok, at });
  const line = document.getElementById('copies'); // only this line: the rest may hold numbers you are typing
  if (line) line.textContent = copiesText();
  if (changed && parse().name === 'home') render();
});

const actions = {
  ...homeActions, ...trainActions, ...historyActions, ...progressActions, ...routineActions, ...gymActions, ...daysActions, ...setupActions, ...aiActions,
  go: (d) => { closeSheet(); app.go(d.to); },
  back: () => { if (S.settings.setup) setupBack(parse().name); else if (window.history.length > 1) window.history.back(); else app.go(ROUTES[parse().name].tab ?? 'home'); },
  'close-sheet': closeSheet,
  gif: (d) => gifSheet(d.id),
  'reload-gif': () => loadDemo(),
};
const inputs = { ...progressInputs, ...aiInputs };
const changes = { ...progressChanges, ...routineChanges, ...gymChanges };

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act]?.(el.dataset, el);
});
document.addEventListener('change', (e) => { const k = e.target.dataset?.change; if (k) changes[k]?.(e.target.value, e.target); });
document.addEventListener('input', (e) => { const k = e.target.dataset?.input; if (k) inputs[k]?.(e.target.value); });
document.addEventListener('pointerdown', (e) => { const svg = e.target.closest?.('[data-drag="line"]'); if (svg) dragLine(svg, e.clientX); });
document.addEventListener('pointermove', (e) => { const svg = e.buttons || e.pointerType === 'mouse' ? e.target.closest?.('[data-drag="line"]') : null; if (svg) dragLine(svg, e.clientX); });
window.addEventListener('online', () => loadDemo(document.querySelector('.demo.failed')));
window.addEventListener('hashchange', () => { if (shownHash) scrolls[shownHash] = window.scrollY; closeSheet(); render(); });
document.addEventListener('visibilitychange', () => { if (S.routine && document.visibilityState === 'visible') { keepAwake(!!S.active); if (parse().name === 'home') render(); } });

on('back', () => {
  if (document.getElementById('sheet').open) closeSheet();
  else if (S.settings.setup) { if (!setupBack(parse().name)) send('leave'); } else if (parse().name === 'home') send('leave');
  else actions.back();
});

setInterval(() => tick((left, total) => {
  const t = document.getElementById('rest-time');
  if (!t) return;
  t.textContent = mmss(left);
  document.getElementById('rest-fill').style.width = `${Math.min(100, (left / total) * 100)}%`;
}, (late) => {
  const box = document.getElementById('rest');
  if (box) box.outerHTML = restBar(S.active.entries[S.active.cur]);
  if (late) return;
  const f = document.getElementById('flash');
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  if (parse().name !== 'train') toast('Rest is over.');
}), 250);

function serviceWorker() {
  if (isAndroid || !('serviceWorker' in navigator)) return; // the Android app already holds every file
  if (location.hostname === 'localhost' && !location.search.includes('sw')) return; // keep local previews fresh
  const hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const ask = (w) => w && toast('A new version is ready.', { action: 'Update', ms: 0, onAction: () => w.postMessage('activate') });
    if (reg.waiting && hadOne) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((e) => console.error(e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne) location.reload(); });
}

initSheet();
swipeRows();
window.history.scrollRestoration = 'manual';
try {
  await load();
  await connect({
    isEditing,
    openWorkout: () => app.go('train'),
    changed: () => { if (['home', 'train'].includes(parse().name)) render(); }, // other screens don't show sets, and may hold what you are typing
  });
  render();
  navigator.storage?.persist?.();
  serviceWorker();
  if (S.active) save('active');
} catch (e) {
  console.error(e);
  main.innerHTML = '<div class="empty-page"><p>The app could not open its data. Close it completely and open it again. If you are in a private tab, use a normal one.</p></div>';
}
