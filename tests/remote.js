// The steps for the lock-screen notification and its taps, with tests/remote.before.js in place of Android.
// Run it with py tools/run_tests.py
import { simulate } from './simulate.js';
import { S, app, save, startWorkout, exOf } from '../js/store.js';
import { getKV } from '../js/db.js';
import { isEditing } from '../js/views/train.js';

const { sent, fromAndroid } = window;
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const click = async (s, ms) => { const el = $(s); if (!el) throw new Error(`Not on screen: ${s}`); el.click(); await wait(ms); };
const go = async (h) => { location.hash = h; await wait(120); };

export async function remote() {
  const out = [];
  const check = (name, got, want = true) => out.push(JSON.stringify(got) === JSON.stringify(want) ? `ok   ${name}` : `FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);

  // Start
  const waited = performance.now() - window.helloAt.time;
  check('says hello before showing anything', window.helloAt.empty);
  check('opens even if Android never answers', [waited > 1800, !!$('#main h1')], [true, true]);

  const messages = () => sent.filter((m) => m.type === 'workout');
  const last = () => messages().at(-1) ?? { workout: { steps: [] } };
  const steps = () => last().workout?.steps ?? [];
  let given = 0; // the newest id Android has given
  const state = async (more = {}, ms) => { fromAndroid({ type: 'state', last: given, events: [], open: null, notifications: true, canAsk: false, late: false, ...more }); await wait(ms); };
  const event = (step, more = {}) => ({ id: ++given, workout: S.active?.id, slot: step.slot, ex: step.ex, key: step.key, w: step.w, reps: step.reps, rpe: 8, t: Date.now(), ...more });
  const tap = async (step, more) => { const e = event(step, more); await state({ events: [e] }); return e; };
  const entry = (i = S.active.cur) => S.active.entries[i];
  /** The simulation skips some optional exercises, so they may have no weight yet. */
  const weigh = () => { for (const e of S.active.entries) if (['load', 'distance'].includes(e.kind) && e.target.w == null) { e.target.w = 20; for (const x of [e.draft, ...e.warmPlan]) x.w = 20; } };
  const start = async (day) => { S.active = null; await startWorkout(day); weigh(); await go('home'); await go('train'); await save('active'); };

  await state();
  check('without a workout there is nothing to show', last().workout, null);
  await simulate('2027-01-20');

  // The steps
  await start('d1');
  const name = (i) => exOf(entry(i).exId).name;
  check('which workout it is', [last().workout.id, last().workout.name, last().workout.sound, last().workout.rest], [S.active.id, S.active.name, true, null]);
  check('warm-up, then set 1', steps().slice(0, 2).map((s) => s.key), ['w0', 's0']);
  check('warm-up button', steps()[0].buttons, [{ label: 'Save warm-up set', rpe: null }]);
  check('warm-up text', [steps()[0].title, steps()[0].text], [name(0), `Warm-up, ${entry(0).draft.w} kg × ${entry(0).draft.reps}`]);
  check('effort buttons', steps()[1].buttons, [7, 8, 9].map((rpe) => ({ label: `RPE ${rpe}`, rpe })));
  check('set title and text', [steps()[1].title, steps()[1].text], [`${name(0)}, set 1 of 4`, `${entry(0).target.w} kg × ${entry(0).target.reps[0]}`]);
  check('a set without effort', steps().find((s) => s.ex === 'flexiones-fallo').buttons, [{ label: 'Save set', rpe: null }]);
  check('no rest after the last one', [steps()[0].rest, steps()[1].rest, steps().at(-1).rest], [60, entry(0).rest, 0]);

  // The list must match what tapping through the app shows, also from the middle and with an exercise skipped
  for (const [day, from, skipped] of [['d1', 0, -1], ['d2', 3, 5]]) {
    await start(day);
    S.active.cur = from; if (skipped >= 0) entry(skipped).skipped = true;
    app.render(); await save('active');
    const wrong = [], list = steps();
    for (const s of list) {
      const e = entry();
      if (e.slotId !== s.slot || e.draft.w !== s.w && s.w != null || e.draft.reps !== s.reps) wrong.push(`${s.title}: ${JSON.stringify(e.draft)} not ${s.w} ${s.reps}`);
      await click(s.buttons[0].rpe ? '.rpe [data-rpe="8"]' : '.btn[data-act="log"]', 5);
      if ((S.active.rest?.total ?? 0) !== s.rest) wrong.push(`${s.title}: rest ${S.active.rest?.total}, not ${s.rest}`);
      if ($('.done-box [data-act="jump"]')) await click('.done-box [data-act="jump"]', 5);
    }
    await wait();
    check(`steps match the workout screen (${day})`, [wrong, list.length > 30, steps()], [[], true, []]);
  }

  // Taps
  await start('d1');
  const warm = steps()[0], t = Date.now() - 20000;
  const first = await tap(warm, { rpe: null, t });
  check('a warm-up tap is saved', [entry(0).warm, entry(0).sets, S.active.rest], [[{ w: warm.w, reps: warm.reps, rpe: null, t }], [], { end: t + 60000, total: 60 }]);
  check('the screen and the phone follow', [!!$('.rpe'), last().seen, steps()[0].key, last().workout.rest], [true, first.id, 's0', { end: t + 60000, total: 60 }]);
  const set1 = steps()[0];
  const second = await tap(set1, { rpe: 9 });
  check('a tap is saved', [entry(0).sets, S.active.rest.end, last().seen], [[{ w: set1.w, reps: set1.reps, rpe: 9, t: second.t }], second.t + entry(0).rest * 1000, second.id]);
  check('on disk too', (await getKV('active')).entries[0].sets.length, 1);
  await state({ events: [second] });
  check('the same tap twice is one set', entry(0).sets.length, 1);
  await click('.set.done:not(.warm)'); await click('[data-act="delete-set"]');
  await state({ events: [second] });
  check('a tap already seen never brings back a set you deleted', entry(0).sets.length, 0);
  await click('[data-act="extra-set"]');
  await tap(set1); await tap(set1);
  check('a tap for a step already done changes nothing', [entry(0).sets.length, last().seen], [1, given]);
  const old = await tap(steps()[0], { workout: 1 });
  check('nor one for another workout', [entry(0).sets.length, last().seen], [1, old.id]);
  await tap(steps()[0], { ex: 'prensa' });
  check('nor one for an exercise you swapped', [entry(0).sets.length, last().seen], [1, given]);
  const two = [event(steps()[0]), event(steps()[1])];
  await state({ events: two });
  check('two taps come in order', [entry(0).sets.length, last().seen, steps()[0].key], [3, two[1].id, 's3']);
  const next = steps().find((s) => s.slot === entry(1).slotId);
  await tap(next);
  check('a tap in another exercise opens it', [S.active.cur, entry(1).sets.length, $('#main h1').textContent], [1, 1, name(1)]);
  given = 1;
  await state({ events: [{ ...event(steps()[0]), id: 1 }], last: 1 });
  check('a phone that starts counting again is heard', [entry(1).sets.length, last().seen], [2, 1]);

  // While a set is being corrected
  await start('d1');
  await tap(steps()[0], { rpe: null }); await tap(steps()[0]);
  await click('.set.done:not(.warm)'); await click('[data-act="reps"][data-d="1"]');
  const fixed = entry(0).draft.reps, was = entry(0).sets[0].reps;
  check('the steps don\'t take the correction for the next set', [fixed, steps()[0].key, steps()[0].reps], [was + 1, 's1', entry(0).target.reps[1]]);
  await tap(steps()[0]);
  check('a tap leaves the correction open', [entry(0).sets.length, isEditing(), entry(0).draft.reps, $('[data-act="pick-reps"] b').textContent], [2, true, fixed, String(fixed)]);
  await tap(steps().find((s) => s.slot === entry(1).slotId));
  check('also one in another exercise', [S.active.cur, entry(1).sets.length, isEditing(), entry(0).draft.reps], [0, 1, true, fixed]);
  await click('.rpe [data-rpe="8"]');
  check('and saving it changes that set', [entry(0).sets.length, entry(0).sets[0].reps, isEditing()], [2, fixed, false]);

  // Changes in the app
  await click('[data-act="weight"][data-d="1"]');
  const w = entry(0).draft.w;
  check('a new weight reaches the sets left', [w > entry(0).target.w, steps().filter((s) => s.slot === entry(0).slotId).map((s) => s.w)], [true, [w, w]]);
  await click('[data-act="extra-set"]');
  check('so does a set added today', steps()[0].title, `${name(0)}, set 3 of 5`);
  await start('d1');
  const e0 = entry(0);
  e0.draft.reps = 0; await save('active'); await wait();
  check('no reps known: only in the app', steps().map((s) => [s.title, s.text, s.buttons]), [[name(0), 'Open to set the reps', []]]);
  Object.assign(e0, { draft: { w: null, reps: 10 }, target: { ...e0.target, w: null }, warmPlan: e0.warmPlan.map((x) => ({ ...x, w: null })) });
  await save('active');
  check('no weight known: only in the app', steps().map((s) => [s.key, s.text, s.w, s.buttons]), [['w0', 'Open to set the weight', null, []]]);
  e0.skipped = true; S.active.cur = 1;
  Object.assign(entry(2), { draft: { w: null, reps: 10 }, warmPlan: [], target: { ...entry(2).target, w: null } });
  await save('active');
  check('the list stops there', [steps().at(-1).slot, steps().at(-1).title, steps().at(-1).text, steps().filter((s) => !s.buttons.length).length], [entry(2).slotId, `${name(2)}, set 1 of 3`, 'Open to set the weight', 1]);

  // A failure set
  await start('d1');
  await click('[data-act="skip-warm"]'); await click('[data-act="set-type"]'); await click('#sheet [data-type="fail"]');
  check('a failure set has one button', [steps()[0].buttons, steps()[1].buttons.length], [[{ label: 'Save failure set', rpe: 10 }], 3]);
  await tap(steps()[0], { rpe: 10 });
  check('and is saved as one', [entry(0).sets[0].fail, entry(0).sets[0].rpe, steps()[0].key], [true, 10, 's1']);

  // A save that fails
  await start('d1');
  const { put } = IDBObjectStore.prototype, before = messages().length, step = steps()[0];
  IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
  const lost = await tap(step, { rpe: null });
  IDBObjectStore.prototype.put = put;
  check('a failed save tells Android nothing', [messages().length, $('#toast').textContent.startsWith("Couldn't save")], [before, true]);
  await state({ events: [lost] });
  check('and the next one counts the tap once', [entry(0).warm.length, last().seen], [1, lost.id]);

  // What Android asks to open
  await go('home'); await state({ open: 'train' }, 150);
  check('the notification opens the workout', location.hash, '#train');
  await go('ai'); $('#answer').value = 'half'; await state();
  check('coming back keeps what you were typing', $('#answer').value, 'half');
  await go('settings'); await click('[data-change="sound"]');
  check('the sound switch reaches Android', last().workout.sound, false);
  await click('[data-change="sound"]');
  await go('train'); await tap(steps()[0]);
  await click('.pill[data-act="finish"]'); await click('#yes', 200);
  check('finishing takes it away', [last().workout, 'seen' in S.workouts.at(-1), S.workouts.at(-1).entries[0].sets.length], [null, false, 1]);
  await state({ open: 'train', events: [{ id: ++given, workout: S.workouts.at(-1).id, slot: 'd1-1', ex: 'press-plano-manc', key: 's1', w: 20, reps: 8, rpe: 8, t: Date.now() }] }, 150);
  check('a tap for a finished workout is only forgotten', [S.active, S.workouts.at(-1).entries[0].sets.length, last().seen, location.hash.startsWith('#done')], [null, 1, given, true]);
  await start('d1');
  await click('.round[data-act="discard"]'); await click('#yes', 200);
  check('discarding takes it away', last().workout, null);
  return out;
}
