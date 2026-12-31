// Uses the app like a person would and checks the result. Localhost only, ERASES this browser's data.
// Browser console: (await import('./tests/flow.js')).flow()
import { simulate } from './simulate.js';
import { S, load, app, backupData, checkBackup, restore, addBackup, planMerge, target, slotOf, startWorkout, exOf, stallOf } from '../js/store.js';
import { getWorkouts, getKV } from '../js/db.js';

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
  check('every planned set was saved', w.entries.map((e) => e.sets.length), planned);
  check('it is on disk', (await getWorkouts()).length, before + 1);
  check('no workout left open', await getKV('active'), null);
  await wait(100);
  await go('home');
  check('home shows the day as done', $('.week-dots [data-day="d5"]').className, 'done');

  // Closing the app in the middle of a workout
  await startWorkout('d4'); app.go('train'); await wait(120);
  await click('.rpe [data-rpe="8"]');
  await click('.rpe [data-rpe="8"]');
  S.active = null; S.workouts = [];
  await load(); app.render(); await wait();
  check('reopening keeps the open workout', S.active?.entries[0].sets.length, 2);
  check('reopening keeps the history', S.workouts.length, before + 1);
  check('rest timer survives', S.active.rest.end > Date.now());

  // Correcting and deleting a set in the open workout
  await click('.set.done[data-i="0"]');
  await click('[data-act="reps"][data-d="-1"]');
  const reps = S.active.entries[0].draft.reps;
  await click('.rpe [data-rpe="9"]');
  check('correct a set', [S.active.entries[0].sets.length, S.active.entries[0].sets[0].reps, S.active.entries[0].sets[0].rpe], [2, reps, 9]);
  await click('.set.done[data-i="1"]');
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
  await click('[data-act="edit-past"][data-e="0"][data-s="0"]');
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
  check('edit an exercise', [slotOf('d1-1').sets, slotOf('d1-1').rest], [5, 165]);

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
