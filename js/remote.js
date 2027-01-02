// The workout on Android's lock screen: the steps left, already worked out, and the taps that come back.
import { S, save, exOf } from './store.js';
import { setText } from './stats.js';
import { isDone, total, warmLeft, loaded, nextDraft, addSet, logSet } from './sets.js';
import { isAndroid, send, on } from './native.js';

/** What Android says about its notifications. canAsk: they are off and were never asked for. late: the last rest ended late. */
export const phone = { notifications: true, canAsk: false, late: false };

let seen = 0; // newest tap handled. The open workout keeps it too, so it is saved together with the sets
let connected = false;

/** The set an exercise waits for: w0, w1… in the warm-up, then s0, s1… */
const nextKey = (e) => (warmLeft(e) ? `w${e.warm?.length ?? 0}` : `s${e.sets.length}`);

function stepOf(e) {
  const ex = exOf(e.exId), warming = warmLeft(e) > 0;
  const { reps } = e.draft, w = loaded(e) ? e.draft.w ?? null : null;
  const missing = loaded(e) && w == null ? 'weight' : !reps ? 'reps' : null;
  const buttons = warming ? [{ label: 'Save warm-up set', rpe: null }]
    : e.fails?.[e.sets.length] ? [{ label: 'Save failure set', rpe: e.caps ? 10 : null }]
    : e.caps ? [7, 8, 9].map((rpe) => ({ label: `RPE ${rpe}`, rpe })) : [{ label: 'Save set', rpe: null }];
  return {
    slot: e.slotId, ex: e.exId, key: nextKey(e), w, reps: reps ?? 0, rest: 0,
    title: warming ? ex.name : `${ex.name}, set ${e.sets.length + 1} of ${total(e)}`,
    text: missing ? `Open to set the ${missing}` : `${warming ? 'Warm-up, ' : ''}${setText(ex, { w, reps })}`,
    buttons: missing ? [] : buttons,
  };
}

/** Every step left, as if each one were done as shown. The list ends at the first that needs the app. */
export function remainingSteps(editing = false) {
  const { entries, cur } = JSON.parse(JSON.stringify(S.active));
  if (editing) entries[cur].draft = nextDraft(entries[cur]); // the draft holds the set being corrected
  const steps = [];
  for (const e of [...entries.slice(cur), ...entries.slice(0, cur)]) {
    while (!isDone(e)) {
      const step = stepOf(e);
      steps.push(step);
      if (!step.buttons.length) return steps;
      step.rest = addSet(entries, e, { w: step.w, reps: step.reps, rpe: null, t: 0 });
    }
  }
  return steps;
}

/** Runs after each successful save, never after a failed one: seen tells Android which taps it can forget. */
export function publish(editing = false) {
  if (!isAndroid || !connected) return;
  const a = S.active;
  send('workout', { seen, workout: a && { id: a.id, name: a.name, sound: S.settings.sound, rest: a.rest ?? null, steps: remainingSteps(editing) } });
}

/** Saves a tap as a set, unless that set is no longer the one its exercise waits for. */
function apply(tap, editing) {
  const a = S.active;
  const i = a && a.id === tap.workout ? a.entries.findIndex((e) => e.slotId === tap.slot && e.exId === tap.ex) : -1;
  const e = a?.entries[i];
  if (!e || isDone(e) || nextKey(e) !== tap.key) return false;
  const { draft } = e;
  logSet(e, { w: loaded(e) ? tap.w : null, reps: tap.reps, rpe: tap.rpe, t: tap.t });
  if (!editing) a.cur = i;
  else if (i === a.cur) e.draft = draft;
  return true;
}

/**
 * Says hello and listens. Resolves once the first answer is applied, or after 2 seconds without one.
 * openWorkout: the notification was tapped. changed: taps were saved after the app was already showing.
 */
export function connect({ isEditing, openWorkout, changed }) {
  if (!isAndroid) return Promise.resolve();
  return new Promise((resolve) => {
    let showing = false;
    const show = () => { connected = true; showing = true; resolve(); };
    on('state', async ({ last = 0, events = [], open = null, notifications = true, canAsk = false, late = false }) => {
      Object.assign(phone, { notifications, canAsk, late });
      seen = Math.max(seen, S.active?.seen ?? 0);
      if (seen > last) seen = 0; // a backup from another phone, or Android's data was cleared: it counts from 1 again
      let any = false;
      for (const tap of events) {
        if (tap.id <= seen) continue;
        seen = tap.id;
        any = apply(tap, isEditing()) || any;
      }
      if (S.active) S.active.seen = seen;
      connected = true;
      if (open === 'train' && S.active) openWorkout();
      if (any && showing) changed();
      await save('active'); // publishes, so the notification comes back when the app opens
      show();
    });
    send('hello');
    setTimeout(show, 2000);
  });
}
