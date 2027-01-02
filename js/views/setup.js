// The first time: welcome, the gym, and the ways of adding a routine.
import { S, app, save, eq, endSetup } from '../store.js';
import { icon, topBar, toast } from '../ui.js';
import { makeStack, stackParts } from '../equipment.js';
import { plateFields, readPlates, stackFields, readStack, dialFields, readDial } from './gym.js';

/** In order. S.settings.setup holds the one to show, so closing the app in the middle loses nothing. */
const STEPS = ['welcome', 'bars', 'machines', 'routine', 'ai'];

const choice = (title, text, attrs) => `<button class="row" ${attrs}><span class="grow"><b>${title}</b><small>${text}</small></span>${icon('next')}</button>`;
/** The three ways of adding a routine: in the setup, in Settings, and wherever there is none. */
export const choicesHtml = () => `<div class="list choices">
  ${choice('Use an AI chat', 'From a photo, a spreadsheet or text. Or ask it for a routine.', 'data-act="go" data-to="ai"')}
  ${choice('Build it here', 'Choose your days and exercises.', 'data-act="go" data-to="days"')}
  ${choice('Load a routine file', 'If someone sent you one.', 'data-act="load-routine"')}</div>`;

const head = (n, title, text) => `${topBar(title, { right: `<span class="muted">${n} of 3</span>` })}${text ? `<p class="muted lead">${text}</p>` : ''}`;
const skip = (step) => `<button type="button" class="link" data-act="setup-next" data-step="${step}">Skip</button>`;
const form = (step, fields) => `<form id="setup" class="fields" data-step="${step}">${fields}<button class="btn primary">Next</button>${skip(step)}</form>`;
const SCREENS = {
  welcome: () => `<div class="welcome"><img src="icons/icon-192.png" width="96" height="96" alt=""><h1>Welcome to Carga!</h1><p class="muted">Your AI-assisted workout companion</p>
    <button class="btn primary" data-act="setup-next" data-step="welcome">Set up Carga</button><button class="btn" data-act="restore">I have a Carga backup</button></div>`,
  bars: () => head(1, 'Bars and plates', 'Carga only suggests weights your gym can make.') + form('bars', plateFields(eq())),
  machines: () => head(2, 'Machines', 'Look at one machine. You can correct each one later.') + form('machines', stackFields('stack', stackParts(eq().machineStack)) + dialFields(eq().dial)),
  routine: () => `${head(3, 'Add your routine')}${choicesHtml()}${skip('routine')}`,
};
export const setup = (step) => SCREENS[step]();

/** Saves what was written on a step. False if something can't be right. */
const SAVE = {
  bars(f) {
    const plates = readPlates(f);
    return !!plates && !!Object.assign(eq(), plates);
  },
  machines(f) {
    const stack = readStack(f, 'stack'), dial = readDial(f);
    return !!stack && !!dial && !!Object.assign(eq(), { dial, machineStack: makeStack(stack.first, stack.step), cableStack: makeStack(stack.first, stack.step) });
  },
};

const address = (step) => (step === 'ai' ? 'ai' : `setup/${step}`);
let shownAt = -Infinity;
/** False for a tap on a step already left, or on one that appeared under the finger in a double tap. */
const ready = (step) => S.settings.setup === step && performance.now() - shownAt > 400;
async function show(step) {
  shownAt = performance.now();
  S.settings.setup = step;
  await save('settings');
  location.replace(`#${address(step)}`); // no trail of steps in the browser's history
}
async function next(step) {
  if (step === 'routine') { await endSetup(); location.replace('#home'); } else await show(STEPS[STEPS.indexOf(step) + 1]);
}

export function afterSetup() {
  const el = document.getElementById('setup');
  if (!el) return;
  el.onsubmit = (e) => {
    e.preventDefault();
    const { step } = el.dataset;
    if (!ready(step)) return;
    if (!SAVE[step](new FormData(el))) { toast('Check the numbers.'); return; }
    next(step);
  };
}

/** During the setup only its own screens open. Returns the address to show instead of this one, or null. */
export function setupDetour(name, arg) {
  const now = S.settings.setup;
  if (!now) return name === 'setup' ? 'home' : null;
  if (name === 'days') return null;
  const asked = name === 'ai' ? 'ai' : name === 'setup' && arg !== 'ai' ? arg : '';
  const at = STEPS.indexOf(asked);
  if (at < 0 || (name === 'setup' && at > STEPS.indexOf(now))) return address(now);
  if (asked !== now) { S.settings.setup = asked; save('settings'); }
  return null;
}

/** One step back, whatever the browser's history says: it is empty after the phone closes the app. False on Welcome. */
export function setupBack(name) {
  const at = name === 'days' ? STEPS.indexOf('ai') : STEPS.indexOf(S.settings.setup);
  if (at < 1) return false;
  show(STEPS[at - 1]);
  return true;
}

export const setupActions = { 'setup-next': (d) => ready(d.step) && next(d.step) };
