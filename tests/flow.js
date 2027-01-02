// Uses the app like a person would and checks the result. Localhost only, ERASES this browser's data.
// Browser console: (await import('./tests/flow.js')).flow()
import { simulate } from './simulate.js';
import { ladder } from '../js/equipment.js';
import { S, load, save, app, backupData, checkBackup, restore, addBackup, planMerge, target, slotOf, startWorkout, exOf, stallOf } from '../js/store.js';
import { getWorkouts, getKV } from '../js/db.js';
import { logSet } from '../js/sets.js';
import { isEditing } from '../js/views/train.js';

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const click = async (s, ms) => { const el = $(s); if (!el) throw new Error(`Not on screen: ${s}`); el.click(); await wait(ms); };
const go = async (h) => { location.hash = h; await wait(120); };

export async function flow() {
  const out = [];
  const check = (name, got, want = true) => out.push(JSON.stringify(got) === JSON.stringify(want) ? `ok   ${name}` : `FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);

  await go('home');
  const sim = await simulate('2027-01-20');
  check('simulation has no invalid weights', sim.problems, []);
  const before = S.workouts.length;

  // A whole workout by tapping
  await go('home');
  check('home opens at the top', window.scrollY, 0);
  await click('.day-card[data-day="d5"] [data-act="start"]', 150);
  check('start opens the workout', location.hash, '#train');
  const planned = S.active.entries.filter((e) => !e.optional).map((e) => e.planned);
  let guard = 0;
  while (S.active && guard++ < 200) {
    if ($('.rpe [data-rpe="8"]')) await click('.rpe [data-rpe="8"]', 5);
    else if ($('[data-act="log"]')) await click('[data-act="log"]', 5);
    else if ($('.done-box [data-act="jump"]')) await click('.done-box [data-act="jump"]', 5);
    else if ($('.done-box [data-act="finish"]')) await click('.done-box [data-act="finish"]', 150);
  }
  check('finish opens the summary', location.hash.startsWith('#done/'));
  check('one workout more', S.workouts.length, before + 1);
  const w = S.workouts[S.workouts.length - 1];
  check('warm-up sets are saved apart', w.entries.filter((e) => e.warm).map((e) => [e.exId, e.warm.length]), [['estocada-inversa', 1], ['prensa-pies-altos', 1]]);
  check('no workout-only fields are saved', w.entries.some((e) => 'warmPlan' in e || 'workW' in e || 'draft' in e), false);
  check('every planned set was saved', w.entries.map((e) => e.sets.length), planned);
  check('it is on disk', (await getWorkouts()).length, before + 1);
  check('no workout left open', await getKV('active'), null);
  await wait(100);
  await go('home');
  check('home shows the day as done', $('.week-dots [data-day="d5"]').className, 'done');

  // Closing the app in the middle of a workout
  await startWorkout('d4'); app.go('train'); await wait(120);
  await click('[data-act="log"]'); // the warm-up set
  await click('.rpe [data-rpe="8"]');
  await click('.rpe [data-rpe="8"]');
  S.active = null; S.workouts = [];
  await load(); app.render(); await wait();
  check('reopening keeps the open workout', [S.active?.entries[0].sets.length, S.active?.entries[0].warm.length], [2, 1]);
  check('reopening keeps the history', S.workouts.length, before + 1);
  check('rest timer survives', S.active.rest.end > Date.now());

  // Correcting and deleting a set in the open workout
  await click('.set.done:not(.warm)[data-i="0"]');
  await click('[data-act="reps"][data-d="-1"]');
  const reps = S.active.entries[0].draft.reps;
  await click('.rpe [data-rpe="9"]');
  check('correct a set', [S.active.entries[0].sets.length, S.active.entries[0].sets[0].reps, S.active.entries[0].sets[0].rpe], [2, reps, 9]);
  await click('.set.done:not(.warm)[data-i="1"]');
  await click('[data-act="delete-set"]');
  check('delete a set', S.active.entries[0].sets.length, 1);

  // Swap, add, reorder, skip
  await click('[data-act="exercise-list"]');
  await click('#sheet [data-act="jump"][data-i="1"]');
  await click('[data-act="swap"]');
  await click('#ex-list [data-id="cruce-poleas-bajo"]');
  check('swap to the alternative', S.active.entries[1].exId, 'cruce-poleas-bajo');
  check('the alternative is remembered', S.settings.alt['d4-2'], 'cruce-poleas-bajo');
  const n = S.active.entries.length;
  await click('[data-act="exercise-list"]');
  await click('#sheet [data-act="add-exercise"]');
  await click('#ex-list [data-id="peck-deck"]');
  check('add an exercise', [S.active.entries.length, S.active.entries[S.active.cur].exId], [n + 1, 'peck-deck']);
  await click('[data-act="exercise-list"]');
  await click(`#sheet [data-act="move"][data-i="${S.active.cur}"][data-d="-1"]`);
  check('move it up', [S.active.entries[1].exId, S.active.cur], ['peck-deck', 1]);
  await click('#sheet [data-act="skip"]');
  check('skip it', S.active.entries[1].skipped);

  // Off the plan, for today only: fewer sets, more sets, an exercise less
  const plan = JSON.stringify(S.routine);
  S.active = null; await startWorkout('d1'); await go('home'); await go('train');
  const now0 = () => S.active.entries[0];
  const setRows = () => document.querySelectorAll('.set:not(.warm)').length;
  await click('[data-act="skip-warm"]');
  await click('[data-act="less-set"]');
  check('one set less', [setRows(), $('.presc').textContent.startsWith('3 sets'), now0().planned], [3, true, 4]);
  await click('[data-act="extra-set"]'); await click('[data-act="extra-set"]');
  check('and more, before finishing', [setRows(), $('.presc').textContent.startsWith('5 sets')], [5, true]);
  for (let i = 0; i < 4; i++) await click('[data-act="less-set"]');
  check('the last one stays', [setRows(), !!$('[data-act="less-set"]')], [1, false]);
  await click('.rpe [data-rpe="8"]');
  check('the exercise is done with fewer sets', [!!$('.done-box'), !!$('[data-act="less-set"]')], [true, false]);
  await click('.done-box [data-act="extra-set"]'); await click('.rpe [data-rpe="8"]'); await click('.done-box [data-act="extra-set"]');
  check('logged sets are never removed this way', (await click('[data-act="less-set"]'), now0().sets.length), 2);

  const ids = () => S.active.entries.map((e) => e.exId), all = ids();
  await click('[data-act="exercise-list"]'); await click('#sheet [data-act="remove-exercise"][data-i="2"]');
  check('remove an exercise', [ids(), S.active.cur, $('#sheet').open, document.querySelectorAll('#sheet .row').length], [all.filter((_, i) => i !== 2), 0, true, all.length - 1]);
  check('it is on disk', (await getKV('active')).entries.length, all.length - 1);
  await click('#toast button');
  check('Undo brings it back', [ids(), document.querySelectorAll('#sheet .row').length], [all, all.length]);
  await click('#sheet [data-act="remove-exercise"][data-i="0"]');
  check('with sets logged it asks', [$('#sheet h2').textContent, $('#sheet p').textContent], [`Remove ${exOf(all[0]).name}?`, 'The 2 sets you logged will be deleted. This cannot be undone.']);
  await click('#sheet .btn[data-act="close-sheet"]');
  check('Cancel keeps it', [ids(), now0().sets.length], [all, 2]);
  await click('#sheet [data-act="jump"][data-i="3"]'); await click('[data-act="exercise-list"]');
  await click('#sheet [data-act="remove-exercise"][data-i="0"]'); await click('#yes');
  check('removing one before keeps your place', [ids(), S.active.entries[S.active.cur].exId], [all.slice(1), all[3]]);
  await click('#sheet [data-act="jump"][data-i="' + (all.length - 2) + '"]'); await click('[data-act="exercise-list"]');
  await click(`#sheet [data-act="remove-exercise"][data-i="${all.length - 2}"]`);
  check('removing the last one shows the one before', [S.active.cur, $('#main h1').textContent], [all.length - 3, exOf(all.at(-2)).name]);
  while (S.active.entries.length > 1) await click('#sheet [data-act="remove-exercise"][data-i="0"]', 10);
  check('one exercise always stays', $('#sheet [data-act="remove-exercise"]').disabled);
  await click('#sheet [data-act="close-sheet"]');
  S.active.entries[0].skipped = true; app.render();
  await click('.done-box [data-act="add-exercise"]'); await click('#ex-list [data-id="peck-deck"]');
  check('add one when everything is done', ids(), [all.at(-2), 'peck-deck']);
  check('the routine is the same', JSON.stringify({ ...S.routine, exercises: 0 }) === JSON.stringify({ ...JSON.parse(plan), exercises: 0 }));

  // An extra set done tired: in the history, but not against the next weight
  S.active = null; await startWorkout('d1');
  const own1 = slotOf('d1-1'), goal1 = now0().target, hist = S.workouts;
  now0().sets = goal1.reps.map((reps) => ({ w: goal1.w, reps, rpe: 8, t: Date.now() }));
  S.workouts = [...hist, { ...S.active, entries: [JSON.parse(JSON.stringify(now0()))] }];
  const fair = target(own1, own1.ex, 'full'); S.workouts = hist;
  await go('home'); await go('train');
  for (let i = 0; i < 4; i++) { await click('[data-act="extra-set"]'); now0().draft.reps = 1; await click('.rpe [data-rpe="10"]'); }
  await click('.pill[data-act="finish"]'); await click('#yes', 200);
  const tired = S.workouts.at(-1);
  const real = target(own1, own1.ex, 'full');
  check('extra sets are kept', [tired.entries[0].sets.length, tired.entries[0].planned], [8, 4]);
  check('and never lower the next weight', [real.w, real.reps, real.change], [fair.w, fair.reps, fair.change]);
  await click('[data-act="go"][data-to="home"]'); await go(`log/${tired.id}`);
  await click('[data-act="delete-workout"]'); await click('#yes', 150);

  // Warm-up sets: yellow W, one tap, corrected, skipped, added
  S.active = null;
  await startWorkout('d1'); await go('home'); await go('train');
  const e0 = () => S.active.entries[0];
  const labels = () => [...document.querySelectorAll('.set .n')].map((x) => x.textContent.trim());
  const work = e0().target.w;
  check('W comes before set 1', labels(), ['W', '1', '2', '3', '4']);
  check('W is yellow', getComputedStyle($('.set.warm .n')).color, 'rgb(240, 193, 75)');
  check('no effort rating on a warm-up', [!!$('.rpe'), $('.btn[data-act="log"]').textContent], [false, 'Save warm-up set']);
  check('it is lighter', e0().draft.w < work);
  await click('.btn[data-act="log"]');
  check('one tap saves it', [e0().warm.length, e0().sets.length, e0().draft.w, e0().draft.reps], [1, 0, work, e0().target.reps[0]]);
  check('short rest after it', S.active.rest.total, 60);
  check('then the real sets start', !!$('.rpe'));
  await click('.set.warm');
  await click('[data-act="reps"][data-d="1"]');
  await click('.btn[data-act="log"]');
  check('correct a warm-up set', [e0().warm.length, e0().warm[0].reps, e0().draft.w], [1, 11, work]);
  await click('[data-act="weight"][data-d="1"]');
  const picked = e0().draft.w;
  await click('[data-act="add-warm"]');
  check('add one', labels().slice(0, 3), ['W', 'W', '1']);
  await click('[data-act="skip-warm"]');
  check('skip it and keep the weight you picked', [labels()[1], e0().draft.w], ['1', picked]);
  await click('.set.warm'); await click('[data-act="delete-set"]');
  check('delete one', [labels(), e0().draft.w], [['1', '2', '3', '4'], picked]);
  await click('.rpe [data-rpe="8"]');
  check('the first real set is set 1', [e0().sets.length, e0().sets[0].w, e0().warm.length], [1, picked, 0]);
  check('full rest after a real set', S.active.rest.total, e0().rest);
  const open = [isEditing()];
  await click('.set.done'); open.push(isEditing());
  await click('[data-act="cancel-edit"]'); open.push(isEditing());
  check('knows when a set is being corrected', open, [false, true, false]);

  // The same rules without the screen
  const early = Date.now() - 30000, n0 = e0().sets.length;
  logSet(e0(), { w: picked, reps: 8, rpe: 8, t: early });
  check('a set logged earlier starts its rest then', [e0().sets.length, S.active.rest.end], [n0 + 1, early + e0().rest * 1000]);
  const e1 = S.active.entries[1];
  Object.assign(e1, { planned: 1, extra: 0, warm: [], warmPlan: [{ w: 10, reps: 8 }], draft: { w: 10, reps: 8 } });
  logSet(e1, { w: 10, reps: 8, rpe: null, t: early });
  check('a warm-up set goes to the warm-up, with a short rest', [e1.warm.length, e1.sets.length, S.active.rest, e1.draft.w], [1, 0, { end: early + 60000, total: 60 }, e1.target.w]);
  S.active.entries = [e1];
  logSet(e1, { w: 20, reps: 8, rpe: 8, t: early });
  check('no rest after the last set of the workout', [e1.sets.length, S.active.rest], [1, null]);

  // The type of a set: touch its W or number
  {
  S.active = null; await startWorkout('d1'); await go('home'); await go('train');
  const real = e0().target.w, full = e0().planned;
  const pick = async (i, type) => { document.querySelectorAll('.set .n')[i].click(); await wait(); await click(`#sheet [data-type="${type}"]`); };
  const ready = () => $('.train-foot .btn[data-act="log"]')?.textContent;
  check('starts with a warm-up and 4 sets', [labels(), full], [['W', '1', '2', '3', '4'], 4]);
  await pick(0, 'set');
  check('a warm-up still to do becomes set 1', [labels(), e0().draft.w, !!$('.rpe')], [['1', '2', '3', '4', '5'], real, true]);
  await pick(0, 'warm');
  check('and back', [labels(), e0().draft.w < real, ready()], [['W', '1', '2', '3', '4'], true, 'Save warm-up set']);
  await click('.set .n');
  check('the list says which one it is', $('#sheet [aria-current]').dataset.type, 'warm');
  await click('#sheet [data-act="close-sheet"]');
  await click('[data-act="log"]');
  await pick(1, 'fail');
  check('a failure set has an F and one button', [labels(), ready(), !!$('.rpe')], [['W', 'F', '2', '3', '4'], 'Save failure set', false]);
  await click('[data-act="weight"][data-d="1"]');
  const heavier = e0().draft.w;
  await click('.train-foot .btn[data-act="log"]');
  check('it is saved as a real set, with nothing left', [e0().sets.map((x) => [x.w, x.rpe, x.fail]), e0().warm.length], [[[heavier, 10, true]], 1]);
  check('the next one is a normal set', [labels(), !!$('.rpe')], [['W', 'F', '2', '3', '4'], true]);
  await click('.set.fail'); await click('[data-act="reps"][data-d="1"]'); await click('.train-foot .btn[data-act="log"]');
  check('correcting it keeps the F', [e0().sets[0].fail, e0().sets[0].rpe], [true, 10]);
  await pick(1, 'set');
  check('back to normal it asks for the effort', [isEditing(), $('#rate-label').textContent, e0().sets[0].rpe, 'fail' in e0().sets[0]], [true, 'Tap the effort to update set 1', null, false]);
  await click('.rpe [data-rpe="8"]'); check('and takes it', e0().sets[0].rpe, 8);
  await click('.rpe [data-rpe="8"]');
  document.querySelectorAll('.set .n')[3].click(); await wait();
  check('no warm-up to do once real sets started', $('#sheet [data-type="warm"]').disabled); await click('#sheet [data-act="close-sheet"]');
  const saved = e0().sets[0];
  await pick(1, 'warm');
  check('a saved set can be a warm-up', [labels().length, labels()[1], e0().warm.length, e0().warm[1].w, e0().sets.length], [5, 'W', 2, saved.w, 1]);
  await pick(1, 'set');
  check('and a saved warm-up a real set, in its place', [labels().length, e0().warm.length, e0().sets.map((x) => x.t === saved.t)], [5, 1, [true, false]]);
  await click('.rpe [data-rpe="8"]');

  // Swipe a set to the left to delete it
  const swipe = async (i, dx, dy = 0) => {
    const el = document.querySelectorAll('.set .vals')[i], at = el.getBoundingClientRect(), x = at.right - 10, y = at.top + 10;
    const send = (type, k) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 7, button: 0, buttons: 1, clientX: x + dx * k, clientY: y + dy * k }));
    send('pointerdown', 0); send('pointermove', 0.5); send('pointermove', 1); send('pointerup', 1); await wait(90);
    return document.querySelectorAll('.set-row.open').length;
  };
  check('scrolling or a short swipe shows nothing', [await swipe(1, -20, 80), await swipe(1, -25)], [0, 0]);
  check('a swipe shows Delete', [await swipe(1, -90), getComputedStyle($('.set-row.open .swipe-delete')).visibility, isEditing()], [1, 'visible', false]);
  check('one at a time', [await swipe(2, -90), [...document.querySelectorAll('.set-row')].findIndex((x) => x.classList.contains('open'))], [1, 2]);
  check('swiping back hides it', await swipe(2, 90), 0);
  const two = JSON.stringify(e0().sets);
  await swipe(1, -90); await click('.set-row.open .swipe-delete');
  check('the set is gone', [labels().length, e0().sets.length, JSON.stringify(e0().sets[0]) === JSON.stringify(JSON.parse(two)[1])], [4, 1, true]);
  check('on disk too', (await getKV('active')).entries[0].sets.length, 1);
  await click('#toast button');
  check('Undo brings it back', [labels().length, JSON.stringify(e0().sets) === two], [5, true]);
  await swipe(4, -90); await click('.set-row.open .swipe-delete');
  check('also one still to do', [labels().length, e0().sets.length], [4, 2]);
  await swipe(0, -90); await click('.set-row.open .swipe-delete');
  check('and a warm-up', [labels().length, e0().warm.length, e0().sets.length], [3, 0, 2]);
  await click('#toast button'); check('which comes back as well', [labels()[0], e0().warm.length], ['W', 1]);
  await pick(2, 'fail'); await click('.pill[data-act="finish"]'); await click('#yes', 200);
  const mixed = S.workouts.at(-1), e5 = mixed.entries[0];
  check('history keeps W and F apart', [e5.warm.length, e5.sets.map((x) => !!x.fail), 'fails' in e5], [1, [false, true], false]);
  await go(`log/${mixed.id}`);
  check('and shows them', [$('.chips .warm-mark').textContent, $('.chips .fail-mark').textContent, $('.stats div:nth-child(2) b').textContent], ['W', 'F', '2']);
  const asNormal = JSON.parse(JSON.stringify(S.workouts)); delete asNormal.at(-1).entries[0].sets[1].fail;
  const own2 = slotOf('d1-1'), withF = target(own2, own2.ex, 'full'), logs = S.workouts;
  S.workouts = asNormal; const without = target(own2, own2.ex, 'full'); S.workouts = logs;
  check('a failure set counts exactly like a normal one', withF, without);
  await click('[data-act="delete-workout"]'); await click('#yes', 150);
  // The last one
  await startWorkout('d1'); await go('home'); await go('train'); await click('[data-act="skip-warm"]');
  for (let i = 0; i < 3; i++) { await swipe(0, -90); await click('.set-row.open .swipe-delete'); }
  await swipe(0, -90); await click('.set-row.open .swipe-delete');
  check('one set always stays', [labels(), $('#toast').textContent.startsWith('One set always stays')], [['1'], true]);
  await pick(0, 'warm'); check('also when it becomes a warm-up', labels(), ['W', '1']);
  S.active = null; await save('active'); await go('home');
  }

  S.active = null;
  await startWorkout('d4'); S.active.entries[0].sets.push({ w: 0, reps: 8, rpe: 8, t: Date.now() }); await go('home'); await go('train');

  // First time with an exercise: one question, for the weight of the real sets
  const keep = S.active, trained = S.workouts;
  S.workouts = []; S.active = null;
  const s1 = slotOf('d1-1'), had = [s1.warm, s1.start];
  s1.warm = [{ pct: 50, reps: 10 }, { pct: 70, reps: 5 }]; delete s1.start;
  await startWorkout('d1'); await go('home'); await go('train');
  check('first time asks for the real weight', $('.hint').textContent, 'For your real sets. The warm-up is worked out from it.');
  await click('.btn[data-act="log"]');
  $('#sheet input').value = '30'; await click('#sheet form button');
  check('and works out the warm-up', [e0().draft.w, e0().warmPlan.map((x) => x.w), e0().warm.length], [15, [15, 20], 0]);
  await click('.btn[data-act="log"]'); check('the second one is heavier', e0().draft.w, 20);
  await click('.btn[data-act="log"]'); check('set 1 has the weight you gave', [e0().draft.w, !!$('.rpe')], [30, true]);
  [s1.warm] = had; if (had[1]) s1.start = had[1];
  S.workouts = trained; S.active = keep; await go('home'); await go('train');

  // Finish early
  await click('.pill[data-act="finish"]');
  check('asks before finishing early', $('#sheet h2')?.textContent, 'Finish now?');
  await click('#yes', 200);
  check('early finish saves only what was done', S.workouts[S.workouts.length - 1].entries.length, 1);

  // Ending with nothing logged, from Home
  const count = S.workouts.length;
  await startWorkout('d1'); await go('home'); app.render(); await wait();
  await click('.day-card[data-day="d1"] [data-act="finish"]');
  check('ending an empty workout asks first', $('#sheet h2')?.textContent, 'End this workout?');
  await click('#yes', 200);
  check('ending an empty workout saves nothing', [S.active, S.workouts.length, await getKV('active'), location.hash], [null, count, null, '#home']);

  // Finishing from the last exercise, through the exercise list
  await startWorkout('d1'); await go('train');
  S.active.entries[0].sets.push({ w: 20, reps: 8, rpe: 8, t: Date.now() });
  await click('[data-act="exercise-list"]');
  await click(`#sheet [data-act="jump"][data-i="${S.active.entries.length - 1}"]`);
  await click('[data-act="exercise-list"]');
  await click('#sheet [data-act="finish"]');
  check('finishing early says what is saved', $('#sheet p')?.textContent.startsWith('1 set will be saved'));
  await click('#yes', 200);
  check('finish from any exercise', [S.active, S.workouts.length, location.hash.startsWith('#done/')], [null, count + 1, true]);

  // Discarding, from the workout and from Home: always asks, and Cancel keeps everything
  const kept = S.workouts.length;
  await startWorkout('d1'); await go('train');
  S.active.entries[0].sets.push({ w: 20, reps: 8, rpe: 8, t: Date.now() });
  await click('.train .top [data-act="discard"]');
  check('discard asks first', [$('#sheet h2')?.textContent, $('#sheet p')?.textContent.startsWith('The set you logged')], ['Discard this workout?', true]);
  await click('#sheet .btn[data-act="close-sheet"]');
  check('cancel keeps the workout', S.active?.entries[0].sets.length, 1);
  await go('home');
  await click('.day-card[data-day="d1"] [data-act="discard"]');
  await click('#yes', 200);
  check('discard deletes only the open workout', [S.active, await getKV('active'), S.workouts.length, (await getWorkouts()).length, location.hash], [null, null, kept, kept, '#home']);

  // Correct a past set: the next target must follow
  const slot = slotOf('d5-1');
  const t1 = target(slot, slot.ex, 'full');
  await go(`log/${w.id}`);
  await click('[data-act="edit-past"]:not([data-warm])[data-e="0"][data-s="0"]');
  $('#edit-set [name="reps"]').value = '2';
  $('#edit-set .primary').click(); await wait(100);
  const t2 = target(slot, slot.ex, 'full');
  check('correcting the past lowers the next weight', t2.w < t1.w && t2.change === 'down');
  check('the correction is on disk', (await getWorkouts()).find((x) => x.id === w.id).entries[0].sets[0].reps, 2);

  // Backup, wipe, restore
  const copy = JSON.stringify(backupData());
  const total = S.workouts.length;
  await click('[data-act="delete-workout"]'); await click('#yes', 150);
  check('delete a workout', S.workouts.length, total - 1);
  await restore(checkBackup(JSON.parse(copy))); app.render();
  check('restore brings everything back', JSON.stringify({ ...backupData(), date: 0 }) === JSON.stringify({ ...JSON.parse(copy), date: 0 }));
  const bad = [{}, { app: 'carga', format: 1, workouts: [{ id: 'x' }], routine: S.routine }, { app: 'carga', format: 1, workouts: [] }].map((b) => { try { checkBackup(b); return 'accepted'; } catch { return 'refused'; } });
  check('broken backups are refused', bad, ['refused', 'refused', 'refused']);

  // Adding a backup: this phone's workouts win, the missing ones arrive
  const mine = S.workouts[S.workouts.length - 1];
  const past = { ...JSON.parse(JSON.stringify(mine)), id: 1, start: new Date(2026, 11, 21, 12).getTime(), end: new Date(2026, 11, 21, 13).getTime() };
  const twin = { ...JSON.parse(JSON.stringify(mine)), id: 2, start: mine.start + 60000 };
  const file = JSON.parse(JSON.stringify({ ...backupData(), workouts: [past, twin], settings: { sound: false }, active: null }));
  file.routine.version += 0.1;
  file.routine.days[0].slots[0].start = { w: 22.5, reps: 8 };
  file.routine.block.start = '2027-01-23';
  const own = S.workouts.length, sound = S.settings.sound;
  check('a backup knows what is missing', [planMerge(checkBackup(file)).added.map((x) => x.id), planMerge(file).newRoutine], [[1], true]);
  await addBackup(file); app.render();
  check('adding keeps this phone and brings the rest', [S.workouts.length, S.workouts.some((x) => x.id === mine.id), S.workouts.some((x) => x.id === 2), S.settings.sound, (await getWorkouts()).length], [own + 1, true, false, sound, own + 1]);
  check('its planned weights arrive', [target(slotOf('d1-1')).w, target(slotOf('d1-1')).change], [22.5, 'plan']);
  await addBackup(file);
  check('adding it twice changes nothing', S.workouts.length, own + 1);
  await restore(checkBackup(JSON.parse(copy))); app.render();

  // Routine editing
  await go('plan/d1');
  await click('[data-act="edit-slot"][data-slot="d1-1"]');
  $('#slot [name="sets"]').value = '5'; $('#slot [name="rest"]').value = '2:45';
  await click('#slot .primary', 120);
  check('edit an exercise', [slotOf('d1-1').sets, slotOf('d1-1').rest, slotOf('d1-1').warm.length], [5, 165, 1]);
  await click('[data-act="edit-slot"][data-slot="d1-1"]');
  $('#slot [name="warm"]').value = '0'; await click('#slot .primary', 120);
  await load();
  check('warm-up sets can be turned off for good', slotOf('d1-1').warm, []);
  await go(`log/${w.id}`);
  check('history shows the W', $('.chips .warm-mark')?.textContent, 'W');
  await click('[data-act="edit-past"][data-warm="1"]');
  check('a past warm-up has no RPE', [$('#sheet h2').textContent, !!$('#edit-set [name="rpe"]')], ['Warm-up set', false]);
  await click('#sheet [data-act="close-sheet"]');

  // The gym's own weights
  const gymBefore = JSON.stringify(S.settings.equipment), routineBefore = JSON.stringify(S.routine);
  const box = (name) => $(`#equipment [name="${name}"]`);
  const saveGym = () => click('#equipment button:not([type])', 120);
  await go('settings');
  check('irregular plates show as the gym\'s own list', [box('machineFirst').value, $('#equipment').textContent.includes('Your gym has its own list of weights')], ['', true]);
  await saveGym();
  check('saving without changes changes nothing', JSON.stringify((await getKV('settings')).equipment) === gymBefore);
  for (const [first, step, name] of [['0', '5', 'zero'], ['x', '5', 'a letter'], ['5', '', 'half an answer']]) {
    box('machineFirst').value = first; box('machineStep').value = step; await saveGym();
    check(`${name} is refused`, [$('#toast').textContent, JSON.stringify(S.settings.equipment) === gymBefore], ['Check the numbers.', true]);
    $('#toast').innerHTML = '';
  }
  box('machineFirst').value = '7'; box('machineStep').value = '7'; box('dialValue').value = '1,25'; await saveGym();
  const gym = (await getKV('settings')).equipment;
  check('new machine plates, same cables', [gym.machineStack.slice(0, 3), gym.cableStack.length, gym.cableLabels.length, gym.dial], [[7, 14, 21], 20, 20, [1.25, 2.3, 3.4]]);
  check('they show in Settings', [box('machineFirst').value, box('machineStep').value, box('cableFirst').value], ['7', '7', '']);
  await click('[data-act="dial-remove"]'); await click('[data-act="dial-add"]');
  check('a value can go and another come', document.querySelectorAll('#equipment [name="dialValue"]').length, 3);
  for (let i = 0; i < 3; i++) await click('[data-act="dial-add"]');
  check('six at most', [document.querySelectorAll('#equipment [name="dialValue"]').length, getComputedStyle($('[data-act="dial-add"]')).display], [6, 'none']);
  await click('#equipment [name="dial"]'); check('no dial hides its values', $('#dial-values').hidden);
  box('cableFirst').value = '5'; box('cableStep').value = '5'; await saveGym();
  check('no dial, and plain cables', [S.settings.equipment.dial, S.settings.equipment.cableStack[29], 'cableLabels' in S.settings.equipment, 'cableShuffled' in S.settings.equipment], [[], 150, false, false]);
  check('nobody else is asked about cable labels', !$('#equipment [name="cableShuffled"]'));
  S.active = null; await startWorkout('d1'); S.active.cur = S.active.entries.findIndex((e) => exOf(e.exId).equip === 'cable');
  await go('home'); await go('train'); await click('[data-act="pick-weight"]');
  check('the cable picker has every plate', [document.querySelectorAll('.plate').length, $('.plates').textContent.includes('labelled')], [30, false]);
  await click('.plate[data-w="30"]'); check('the drawing fits', $('.stack svg').getBBox().height <= 121);
  S.active = null; await save('active');
  const onMachine = S.routine.days.flatMap((d) => d.slots.map((s) => [d.id, s])).find(([, s]) => exOf(s.ex).equip === 'machine');
  const openSlot = async () => { await go('home'); await go(`plan/${onMachine[0]}`); await click(`[data-act="edit-slot"][data-slot="${onMachine[1].id}"]`); };
  await openSlot(); $('#slot [name="stackFirst"]').value = '10'; $('#slot [name="stackStep"]').value = '2.5'; await click('#slot .primary', 120);
  check('one machine can have its own plates', ladder({ ...(await getKV('routine')).exercises[onMachine[1].ex], dial: false }, S.settings.equipment).slice(0, 2), [10, 12.5]);
  await openSlot(); $('#slot [name="stackStep"]').value = ''; await click('#slot .primary', 120);
  check('but not half of them', $('#toast').textContent, 'Check the numbers.');
  $('#slot [name="stackFirst"]').value = ''; await click('#slot .primary', 120);
  check('empty goes back to the gym\'s', 'stack' in exOf(onMachine[1].ex), false);
  S.settings.equipment = JSON.parse(gymBefore); S.routine = JSON.parse(routineBefore); await save('settings'); await save('routine');

  // The exercise library: found in either language, with units that suit the exercise
  const find = async (text) => { $('#sheet .search').value = text; $('#sheet .search').dispatchEvent(new Event('input')); await wait(); return [...document.querySelectorAll('#ex-list [data-id]')].map((x) => x.dataset.id); };
  await go('plan/d1');
  const before1 = JSON.stringify(S.routine);
  await click('[data-act="add-slot"]');
  check('the library has every exercise once', (await find('')).length, new Set([...Object.keys(S.library), ...Object.keys(S.routine.exercises)]).size);
  check('search in English and in Spanish', [(await find('zottman curl')).length, (await find('press banca barra')).includes('bench-barbell')], [1, true]);
  await find('plank'); await click('#ex-list [data-id="plank"]', 120);
  const added = S.routine.days[0].slots.at(-1);
  check('a timed exercise starts in seconds', [added.ex, added.lo, added.hi, added.rpe], ['plank', 30, 30, null]);
  check('the routine keeps its own copy', (await getKV('routine')).exercises.plank, { id: 'plank', ...(({ id, en, gif, similar, ...e }) => e)(S.library.plank) });
  await click('#sheet [data-act="close-sheet"]');
  check('both sides only when there are two', [...document.querySelectorAll('.list small')].at(-1).textContent, '3 sets, 0:30');
  await go('exercise/plank'); await click('[data-act="gif"]');
  check('the GIF comes from ExerciseDB, with credit', [$('.gif img').src, $('#sheet .credit a').textContent], [`https://static.exercisedb.dev/media/${S.library.plank.gif}.gif`, 'AscendAPI (ExerciseDB)']);
  await click('#sheet [data-act="close-sheet"]');
  S.routine = JSON.parse(before1); await save('routine');

  // The GIF on the workout screen: there without a tap, kept while logging, and a reload icon when it can't load
  await startWorkout('d1'); await go('train');
  const gif = $('.demo img'), first = S.active.entries[0].exId;
  check('the GIF is there without a tap', gif.src, `https://static.exercisedb.dev/media/${S.library[first].gif}.gif`);
  check('with its credit', $('.demo figcaption').textContent, 'GIF: AscendAPI (ExerciseDB)');
  const reload = () => getComputedStyle($('.demo .round')).visibility;
  gif.onerror(); check('no connection shows the reload icon', reload(), 'visible');
  await click('[data-act="reload-gif"]', 0); check('a tap loads it again', [reload(), $('.demo img') === gif], ['hidden', true]);
  gif.onerror(); window.dispatchEvent(new Event('online')); check('so does getting signal back', reload(), 'hidden');
  $('.train-main').scrollTop = 40; const y = $('.train-main').scrollTop;
  await click('[data-act="log"]');
  check('logging keeps the GIF and the scroll', [$('.demo img') === gif, $('.train-main').scrollTop], [true, y]);
  await click('[data-act="exercise-list"]'); await click('#sheet [data-act="jump"][data-i="1"]');
  check('the next exercise has its own', [$('.demo').dataset.id, $('.demo img') === gif], [S.active.entries[1].exId, false]);
  S.active = null; await save('active'); await go('home');

  // Lighter week
  const clock = Date.now;
  Date.now = () => new Date(2027, 1, 1, 18).getTime();
  await startWorkout('d1');
  check('lighter week halves the sets', S.active.entries.slice(0, 3).map((e) => [e.planned, e.caps[0], e.counts]), [[3, 6, false], [2, 6, false], [2, 6, false]]);
  check('lighter week has no push-ups to failure', S.active.entries.some((e) => e.kind === 'max'), false);
  S.active = null; Date.now = clock;

  // Every page renders for every exercise and day
  const pages = ['home', 'history', 'progress', 'records', 'routine', 'settings', ...S.routine.days.flatMap((d) => [`day/${d.id}`, `plan/${d.id}`]), ...Object.keys(S.routine.exercises).map((id) => `exercise/${id}`), ...S.workouts.slice(-5).flatMap((x) => [`log/${x.id}`, `done/${x.id}`])];
  const broken = [];
  for (const p of pages) {
    location.hash = p; await wait(12);
    const text = $('#main').innerText;
    if (/undefined|NaN|null|\[object/.test(text) || document.documentElement.scrollWidth > window.innerWidth + 1) broken.push(p);
  }
  check(`${pages.length} pages without broken text or sideways scroll`, broken, []);
  check('stall check runs', S.workouts.flatMap((x) => x.entries).every((e) => { stallOf(e); return !!exOf(e.exId); }));
  await go('home');
  return out;
}
