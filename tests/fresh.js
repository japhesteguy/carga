// A new person: opens Carga with nothing saved. Localhost only, ERASES this browser's data.
// Run it with py tools/run_tests.py
import { useSample } from './sample.js';
import { S, app, load, save, adopt, emptyRoutine, hasRoutine, backupData, checkBackup, restore, addBackup, routineFromDays, startWorkout, applyRoutine, exOf, slotOf, target } from '../js/store.js';
import { DEFAULT_EQUIPMENT, OLD_GYM, makeStack } from '../js/equipment.js';
import { getKV, replaceAll } from '../js/db.js';
import { dayTitle } from '../js/ui.js';
import { instructions, EXAMPLE } from '../js/instructions.js';
import { simulate } from './simulate.js';

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const click = async (s, ms) => { const el = $(s); if (!el) throw new Error(`Not on screen: ${s}`); el.click(); await wait(ms); };
const go = async (h) => { location.hash = h; await wait(120); };
/** The next file picker gets this text, or is cancelled. */
function pickFile(content) {
  HTMLInputElement.prototype.click = function () {
    delete HTMLInputElement.prototype.click;
    if (content == null) { this.oncancel(); return; }
    const files = new DataTransfer();
    files.items.add(new File([content], 'x.json'));
    this.files = files.files;
    this.onchange();
  };
}
const copy = (x) => JSON.parse(JSON.stringify(x));

export async function fresh() {
  const out = [];
  const check = (name, got, want = true) => out.push(JSON.stringify(got) === JSON.stringify(want) ? `ok   ${name}` : `FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  const text = () => $('#main').innerText;
  const newPhone = async () => { await replaceAll({ kv: {}, workouts: [] }); await load(); };
  const noSetup = async () => { delete S.settings.setup; await save('settings'); };

  // Nothing saved
  check('a new phone opens on Welcome, without tabs', [location.hash, $('#main h1')?.textContent, $('#tabs').hidden], ['#setup/welcome', 'Welcome to Carga!', true]);
  check('a new phone has no routine, and starts the setup', [hasRoutine(), S.settings.setup, S.settings.equipment], [false, 'welcome', DEFAULT_EQUIPMENT]);
  check('the language of the phone is saved', (await getKV('settings')).lang, navigator.language.startsWith('es') ? 'es' : 'en');

  // Without a routine
  await noSetup(); await load();
  check('a phone that finished the setup doesn\'t start it again', 'setup' in S.settings, false);
  await go('history'); await go('home');
  check('Home asks for a routine, three ways', [text().includes('Add your routine'), document.querySelectorAll('#main .choices button').length], [true, 3]);
  check('and shows nothing about days', /Week|Rest day|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|undefined/.test(text()), false);
  for (const page of ['home', 'history', 'progress', 'records', 'settings', 'routine']) {
    await go(page);
    check(`${page} works without a routine`, [/undefined|NaN|null|\[object/.test(text()), document.documentElement.scrollWidth <= window.innerWidth + 1, text().length > 10], [false, true, true]);
  }
  check('the Routine tab has the same three', document.querySelectorAll('#main .choices button').length, 3);

  // Backups
  const bare = copy(backupData());
  await restore(checkBackup(bare));
  check('a backup without a routine can be restored', [hasRoutine(), 'setup' in S.settings], [false, false]);
  const halfway = copy(bare); halfway.settings.setup = 'machines'; halfway.settings.equipment.barWeight = 15;
  await restore(checkBackup(halfway));
  check('a backup made during the setup doesn\'t bring it back', ['setup' in S.settings, 'setup' in (await getKV('settings')), S.settings.equipment.barWeight], [false, false, 15]);

  // A phone from before
  await useSample(); await load(); await go('history'); await go('home');
  check('a phone from before keeps its gym and sees no setup', ['setup' in S.settings, 'lang' in S.settings, S.settings.equipment], [false, false, OLD_GYM]);
  await go('day/d1');
  check('and its day names', $('#main h1').textContent, `Día 1: ${S.routine.days[0].name}`);
  const full = copy(backupData());

  await newPhone(); S.settings.setup = 'routine'; await save('settings');
  full.routine.version = 0; // whatever its number, it is better than none
  await addBackup(checkBackup(full));
  check('adding a backup brings its routine to a phone without one', [S.routine.days.length, 'setup' in S.settings], [5, false]);
  await addBackup(checkBackup(bare));
  check('and one without a routine takes nothing away', S.routine.days.length, 5);

  // An old backup on a phone whose own routine is newer
  const old = copy(full);
  old.routine.version = 2;
  old.routine.exercises['own-5'] = { id: 'own-5', name: 'Mi remo', equip: 'cable', kind: 'load', primary: 'lats', secondary: [], compound: true, uni: false, mult: 1 };
  old.routine.exercises.plank = { ...old.routine.exercises['own-5'], id: 'plank', name: 'Otra' };
  const sets = [{ w: 20, reps: 8, rpe: 8, t: 1 }];
  old.workouts = [{ id: 1, dayId: 'd1', dayNumber: 1, name: 'Old', start: 1, end: 2, entries: [{ slotId: 'x', exId: 'own-5', kind: 'load', lo: 8, hi: 10, planned: 1, target: { w: 20, reps: [8] }, sets }] }];
  await newPhone(); await noSetup(); await adopt('plank'); await applyRoutine(routineFromDays([1]));
  S.workouts = [{ ...copy(old.workouts[0]), id: 9, start: 9 * 86400000, entries: [{ ...copy(old.workouts[0].entries[0]), exId: 'plank' }] }];
  await go('settings'); pickFile(JSON.stringify(old)); await click('[data-act="restore"]', 150);
  check('it says that the routine here stays', $('#sheet').textContent.includes('brings 1 missing workout. Your routine here stays.'));
  await click('#add-backup', 250);
  check('its exercises keep their names', [S.routine.days.length, exOf('own-5').name, (await getKV('routine')).exercises['own-5']?.name, exOf('plank').name === 'Otra'], [1, 'Mi remo', 'Mi remo', false]);

  // A backup with a newer routine while a workout is open
  const newer = copy(old); newer.routine.version = 99999999; newer.workouts = [];
  const [s0] = newer.routine.days[0].slots;
  await startWorkout('d1');
  S.active.entries = [{ ...copy(old.workouts[0].entries[0]), slotId: s0.id, draft: {}, warmPlan: [], warm: [] }]; await save('active');
  await addBackup(checkBackup(newer));
  check('the open workout doesn\'t take the place of another exercise', [S.active.entries[0].exId === s0.ex, S.active.entries[0].slotId, S.active.entries[0].sets.length, (await getKV('active')).entries[0].slotId], [false, 'old-0', 1, 'old-0']);

  // Names
  for (const [lang, name] of [['en', S.library.plank.en], ['es', S.library.plank.name], [undefined, S.library.plank.name]]) {
    await newPhone();
    if (lang) S.settings.lang = lang; else delete S.settings.lang;
    await adopt('plank');
    check(`an exercise added with language ${lang ?? 'missing'}`, S.routine.exercises.plank.name, name);
  }
  check('day titles', [{ number: 2, name: 'Push' }, { number: 2, name: 'Day 2' }, { number: 1, name: 'Día 1' }].map(dayTitle), ['Día 2: Push', 'Day 2', 'Día 1']);
  S.settings.lang = 'en';
  check('in English too', dayTitle({ number: 2, name: 'Push' }), 'Day 2: Push');
  check('an empty routine is complete enough to save', [emptyRoutine().days, emptyRoutine().block.phases.length, emptyRoutine().version], [[], 4, 0]);

  // Building a routine in the app
  await newPhone(); await noSetup(); S.settings.lang = 'en'; await save('settings');
  const friday = new Date(2027, 0, 1);
  const made = routineFromDays([5, 1, 3], friday);
  check('three days, from Monday', [made.days.map((d) => [d.number, d.name, d.weekday]), made.block.start, made.version], [[[1, 'Day 1', 1], [2, 'Day 2', 3], [3, 'Day 3', 5]], '2027-01-04', 20270101]);
  check('a day that is today starts today', routineFromDays([5], friday).block.start, '2027-01-01');
  check('Sunday goes last', routineFromDays([0, 6], friday).days.map((d) => d.weekday), [6, 0]);

  const pressed = () => [...document.querySelectorAll('.weekdays [aria-pressed="true"]')].map((b) => b.textContent);
  await go('days');
  check('seven days to choose', document.querySelectorAll('.weekdays button').length, 7);
  await click('[data-act="create-days"]');
  check('at least one', [$('#toast').textContent, hasRoutine()], ['Choose at least one day.', false]);
  for (const d of [1, 3, 5, 5]) await click(`.weekdays [data-day="${d}"]`);
  check('a second tap takes it away', pressed(), ['Monday', 'Wednesday']);
  await click('.weekdays [data-day="5"]');
  const create = $('[data-act="create-days"]'); create.click(); create.click(); await wait(200);
  check('two taps make one routine, without questions', [S.routine.days.length, $('#sheet').open, location.hash, (await getKV('routine')).days.length], [3, false, '#routine', 3]);
  check('the days are listed once by name', [...document.querySelectorAll('#main .list b')].map((b) => b.textContent), ['Day 1', 'Day 2', 'Day 3']);

  const [one, two] = S.routine.days.map((d) => d.id);
  const card = (id) => $(`.day-card[data-day="${id}"]`);
  await go('home');
  check('an empty day asks for exercises', [card(one).textContent.includes('Add exercises'), !!card(one).querySelector('[data-act="start"]')], [true, false]);
  await go(`day/${one}`);
  check('also on its own page', [$('#main .sticky').textContent.trim(), text().includes('0 st')], ['Add exercises', false]);
  await click('#main .sticky button', 150);
  check('and takes you there', location.hash, `#plan/${one}`);
  const addExercise = async (id) => {
    await click('[data-act="add-slot"]'); $('#sheet .search').value = S.library[id].en; $('#sheet .search').dispatchEvent(new Event('input')); await wait();
    await click(`#ex-list [data-id="${id}"]`, 120); await click('#sheet [data-act="close-sheet"]');
  };
  await addExercise('bench-barbell');
  await go('home');
  check('with one, it can start', !!card(one).querySelector('[data-act="start"]'));
  await click(`.day-card[data-day="${one}"] [data-act="start"]`, 150);
  check('and the workout opens', [location.hash, S.active.entries.length, $('#main h1').textContent], ['#train', 1, S.library['bench-barbell'].en]);

  // Editing days
  const finishIt = async () => { S.active.entries[0].sets.push({ w: 20, reps: 8, rpe: 8, t: Date.now() }); await go('home'); await go('train'); await click('.pill[data-act="finish"]'); if ($('#yes')) await click('#yes'); await wait(200); return S.workouts.at(-1).id; };
  const editDay = async (id) => { await go(`plan/${id}`); await click('[data-act="edit-day"]'); };
  await editDay(one); await click('#remove-day');
  check('the day of the open workout stays', [$('#toast').textContent, S.routine.days.length], ['Finish the open workout first.', 3]);
  if ($('#sheet').open) await click('#sheet [data-act="close-sheet"]');
  await finishIt();
  await editDay(one);
  $('#day [name="name"]').value = '<b>x</b>'; await click('#day .primary', 120);
  check('a name is shown as typed', [$('#main h1').textContent, $('#main h1 b')], ['Day 1: <b>x</b>', null]);
  await go('routine'); check('everywhere', $('#main .list .row b').textContent, 'Day 1: <b>x</b>');
  await go('home'); check('on Home too', card(one).querySelector('strong').textContent, '<b>x</b>');
  await editDay(one); $('#day [name="name"]').value = '  '; await click('#day .primary', 120);
  check('a name can\'t be empty', [$('#toast').textContent, S.routine.days[0].name], ['Write a name for this day.', '<b>x</b>']);
  await click('#sheet [data-act="close-sheet"]');
  await editDay(one); $('#day [name="weekday"]').value = '4'; await click('#day .primary', 120);
  check('another weekday moves it', S.routine.days.map((d) => [d.number, d.id === one, d.name, d.weekday]), [[1, false, 'Day 1', 3], [2, true, '<b>x</b>', 4], [3, false, 'Day 3', 5]]);

  await go(`plan/${two}`); await addExercise('plank');
  await startWorkout(two); await go('train'); S.active.entries[0].sets.push({ w: null, reps: 30, rpe: null, t: Date.now() });
  await go('home'); await go('train'); await click('.pill[data-act="finish"]'); if ($('#yes')) await click('#yes'); await wait(200);
  const past = S.workouts.at(-1);
  await editDay(two); await click('#remove-day'); await click('#yes', 150);
  check('removing a day numbers the rest again', [S.routine.days.map((d) => [d.number, d.name]), location.hash], [[[1, '<b>x</b>'], [2, 'Day 2']], '#routine']);
  check('its workouts stay', [S.workouts.includes(past), S.workouts.length], [true, 2]);
  for (const page of [`log/${past.id}`, `done/${past.id}`]) { await go(page); check(`${page.split('/')[0]} of a removed day opens`, [/undefined|NaN|not found/.test(text()), text().includes('Stretches')], [false, false]); }

  await go('routine');
  const had = S.routine.days.length, add = $('[data-act="add-day"]'); add.click(); add.click(); await wait(200); await go('routine');
  check('two taps add one day', S.routine.days.length, had + 1);
  for (let i = 0; i < 4; i++) { await click('[data-act="add-day"]', 150); await go('routine'); }
  check('up to seven days, each on a free one', [S.routine.days.map((d) => d.weekday), !!$('[data-act="add-day"]')], [[1, 2, 3, 4, 5, 6, 0], false]);
  await go('home'); check('seven days fit', document.documentElement.scrollWidth <= window.innerWidth + 1);

  // Another routine in its place, with a workout open
  await startWorkout(one); S.active.entries[0].sets.push({ w: 20, reps: 8, rpe: 8, t: Date.now() }); await save('active');
  await go('days'); await click('.weekdays [data-day="2"]'); await click('[data-act="create-days"]');
  check('replacing asks first', [$('#sheet h2').textContent, S.routine.days.length], ['Replace your routine?', 7]);
  await click('#yes', 200);
  check('the history and the open workout stay', [S.routine.days.length, S.workouts.length, S.active.entries.length, !!S.routine.exercises.plank], [1, 2, 1, true]);
  await go('home'); await go('train'); await click('.pill[data-act="finish"]'); if ($('#yes')) await click('#yes'); await wait(200);
  check('and it can be finished', [S.workouts.length, S.active], [3, null]);
  await go('home'); check('the new day is not done', card(S.routine.days[0].id).textContent.includes('Done'), false);

  // A day with nothing for a lighter week
  S.routine.block.phases = ['deload']; await go(`plan/${S.routine.days[0].id}`); await addExercise('flexiones-fallo');
  S.routine.block.start = new Date(Date.now()).toLocaleDateString('sv'); await go('home');
  await click('.day-card [data-act="start"]', 150);
  check('nothing to do in a lighter week is explained', [S.active, location.hash, $('#toast').textContent], [null, '#home', 'This day has no sets in a lighter week.']);

  await editDay(S.routine.days[0].id); await click('#remove-day'); await click('#yes', 150); await go('home');
  check('without days, Home asks for a routine again', [text().includes('Add your routine'), text().includes('Past workouts')], [true, true]);

  // The setup
  const restart = async () => { await newPhone(); window.history.replaceState(null, '', '#'); app.render(); await wait(120); };
  const reopen = async () => { S.settings = null; await load(); window.history.replaceState(null, '', '#'); app.render(); await wait(120); };
  const title = () => $('#main h1')?.textContent;
  const next = () => click('#setup .primary', 450);
  const set = (name, value) => { $(`#setup [name="${name}"]`).value = value; };
  const disk = async () => (await getKV('settings'));

  await restart();
  await click('[data-act="setup-next"]', 450); check('1 of 3', [title(), text().includes('1 of 3'), $('#setup [name="smallestPlate"]').value], ['Bars and plates', true, '1.25']);
  await click('[data-act="setup-next"]', 450); check('2 of 3', [title(), text().includes('2 of 3'), $('#setup [name="stackFirst"]').value, $('#dial-values').hidden], ['Machines', true, '5', true]);
  await click('[data-act="setup-next"]', 450); check('3 of 3', [title(), text().includes('3 of 3'), document.querySelectorAll('.choices button').length], ['Add your routine', true, 3]);
  await click('[data-act="setup-next"]', 450);
  check('skipping everything ends on a Home that works', [location.hash, text().includes('Add your routine'), $('#tabs').hidden, 'setup' in await disk(), S.settings.equipment], ['#home', true, false, false, DEFAULT_EQUIPMENT]);
  await go('setup/bars'); check('the setup is over for good', location.hash, '#home');

  await restart(); await click('[data-act="setup-next"]', 200); await click('[data-act="setup-next"]', 450);
  check('a double tap on Welcome skips nothing', title(), 'Bars and plates');
  await click('[data-act="setup-next"]', 200); await click('[data-act="setup-next"]', 200);
  check('nor does one on Skip', title(), 'Machines');
  await wait(300); await click('[data-act="back"]', 200); $('#setup .primary').click(); await wait(300); check('or after Back', title(), 'Bars and plates');

  await restart(); await click('[data-act="setup-next"]', 450);
  set('barWeight', 'x'); await next(); check('a letter is refused', [$('#toast').textContent, title()], ['Check the numbers.', 'Bars and plates']);
  set('barWeight', '15'); set('ezWeight', '7,5'); set('dumbbellMax', '50');
  $('#setup .primary').click(); $('#setup .primary').click(); await wait(150);
  check('two taps on Next are one step', title(), 'Machines');
  check('the step before is saved', (({ barWeight, ezWeight, smallestPlate, dumbbellMax }) => [barWeight, ezWeight, smallestPlate, dumbbellMax])((await disk()).equipment), [15, 7.5, 1.25, 50]);
  await reopen(); check('closing the app comes back to the same step', [title(), S.settings.equipment.barWeight], ['Machines', 15]);
  for (const page of ['home', 'settings', 'routine', 'setup/routine', 'setup/x', 'train']) { await go(page); check(`#${page} waits until the setup ends`, title(), 'Machines'); }
  await click('[data-act="back"]', 450); check('Back goes one step back, also after closing', [title(), $('#setup [name="barWeight"]').value], ['Bars and plates', '15']);
  await next();
  set('stackFirst', ''); await next(); check('half an answer is refused', title(), 'Machines');
  set('stackFirst', '7'); set('stackStep', '7'); await click('#setup [name="dial"]');
  check('the dial shows its values', [...document.querySelectorAll('[name="dialValue"]')].map((x) => x.value), ['1.1', '2.3', '3.4']);
  await click('#dial-values > div:nth-of-type(2) button'); await click('[data-act="dial-add"]'); document.querySelectorAll('[name="dialValue"]')[2].value = '5';
  await next();
  const gym = (await disk()).equipment;
  check('machines and cables get the same plates', [gym.machineStack.slice(0, 3), gym.cableStack.slice(0, 3), gym.dial], [[7, 14, 21], [7, 14, 21], [1.1, 3.4, 5]]);
  await click('[data-act="back"]', 450); check('what you wrote is there', [$('#setup [name="stackFirst"]').value, $('#setup [name="dial"]').checked], ['7', true]);
  await click('#setup [name="dial"]'); await next(); check('no dial', (await disk()).equipment.dial, []);

  await click('.choices [data-to="days"]', 150); check('choosing days has no tabs either', [location.hash, $('#tabs').hidden], ['#days', true]);
  await click('[data-act="back"]', 450); check('and goes back to step 3', title(), 'Add your routine');
  await click('.choices [data-to="days"]', 150); await click('.weekdays [data-day="1"]'); await click('[data-act="create-days"]', 200);
  check('creating days ends the setup', [location.hash, $('#tabs').hidden, 'setup' in await disk()], ['#routine', false, false]);

  // Files, from step 3 and from Welcome
  const routineFile = copy(full.routine); routineFile.version = 20261221;
  await restart(); S.settings.setup = 'routine'; await save('settings'); await reopen();
  check('the address follows the step', location.hash, '#setup/routine');
  pickFile('{"days":[]}'); await click('[data-act="load-routine"]', 150); check('a broken routine changes nothing', [title(), hasRoutine()], ['Add your routine', false]);
  pickFile(JSON.stringify(routineFile)); await click('[data-act="load-routine"]', 150); await click('#yes', 250);
  check('a good one ends the setup on Home', [location.hash, S.routine.days.length, 'setup' in await disk(), !!$('.day-card')], ['#home', 5, false, true]);

  await restart();
  for (const bad of [null, 'x', '{}']) { pickFile(bad); await click('[data-act="restore"]', 150); check(`a backup that is ${bad ?? 'cancelled'} stays on Welcome`, [title(), S.settings.setup], ['Welcome to Carga!', 'welcome']); }
  pickFile(JSON.stringify(full)); await click('[data-act="restore"]', 150); await click('#yes', 300);
  check('a good backup ends the setup', [location.hash, S.routine.days.length, 'setup' in await disk()], ['#home', 5, false]);
  await useSample(); await reopen(); check('a phone from before never sees it', [location.hash === '#home' || location.hash === '', !!$('.day-card')], [true, true]);
  await go('settings'); check('Settings has the three ways too', document.querySelectorAll('.choices button').length, 3);

  // With an AI chat
  let clipboard = null, refuse = false;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { async writeText(t) { if (refuse) throw new Error('no'); clipboard = t; } } });
  const answer = async (t) => { $('#answer').value = t; $('#answer').dispatchEvent(new Event('input', { bubbles: true })); await click('[data-act="check-answer"]', 150); };
  const sheet = () => $('#sheet').innerText;

  await restart(); S.settings.lang = 'en'; S.settings.setup = 'routine'; await save('settings'); await reopen();
  await click('.choices [data-to="ai"]', 150);
  check('the AI screen, without tabs', [title(), $('#tabs').hidden, (await disk()).setup], ['Use an AI chat', true, 'ai']);
  await click('[data-act="copy-ai"]');
  check('the instructions are copied', [clipboard === instructions({ library: S.library, lang: 'en' }), $('[data-act="copy-ai"]').textContent], [true, 'Copied']);
  await reopen(); check('coming back from the chat opens it again', [location.hash, title()], ['#ai', 'Use an AI chat']);
  refuse = true; await click('[data-act="copy-ai"]');
  const shown = $('#sheet textarea');
  check('if the phone refuses, the text is there to copy', [$('#sheet h2').textContent, shown.value === clipboard, shown.selectionEnd - shown.selectionStart === clipboard.length], ['Copy this text.', true, true]);
  await click('#sheet [data-act="close-sheet"]'); refuse = false;

  await answer(''); check('nothing pasted', $('#problems').textContent.includes('There is no routine in this text'));
  await answer(clipboard); check('the instructions are not an answer', $('#problems').textContent.includes('These are the instructions'));
  await answer('```\n{"days":[{"slots":[{"ex":"bench-barbell","sets":3},{"ex":"curl-<x>","sets":3,"reps":"10"}]}]}\n```');
  const wrong = ['Day 1, exercise 1: the reps are missing.', 'Day 1, exercise 2: "curl-<x>" is not in Carga\'s list.'];
  check('every problem is listed', [...document.querySelectorAll('#problems li')].map((x) => x.textContent), wrong);
  await click('[data-act="copy-problems"]');
  check('and can go back to the chat', clipboard, `Carga found these problems. Fix them and write the whole block again:\n- ${wrong.join('\n- ')}`);

  const good = { name: 'Two days', exercises: { 'landmine-press': { name: 'Landmine <img src=x onerror="window.hacked=1">', equip: 'tbar', kind: 'load', primary: 'front-delts', secondary: [], compound: true, uni: true, mult: 2 } }, days: [
    { name: 'Push', slots: [{ ex: 'bench-barbell', sets: 4, reps: '6-8', rest: '3:00', warm: 2, note: 'Pause on the chest' }, { ex: 'landmine-press', sets: 3, reps: '10' }] },
    { name: 'Pull', slots: [{ ex: 'plank', sets: 2, reps: '45 s', optional: true }] }] };
  const message = `Here it is:\n${JSON.stringify(good)}\nEnjoy!`;
  await answer(message);
  const seen = sheet();
  check('the preview has everything', ['Day 1: Push', 'Day 2: Pull', 'Monday', 'Thursday', S.library['bench-barbell'].en, '4 sets, 6–8 reps', 'RPE 9', 'rest 3:00', 'Pause on the chest', 'Landmine <img', '2 sets, 0:45', 'optional', 'Carga assumed', 'Days: Monday, Thursday', '4 normal weeks'].filter((x) => !seen.includes(x)), []);
  check('with its warm-up sets', $('#sheet .warm-mark').parentElement.textContent.includes('W2'));
  check('nothing is saved yet', [hasRoutine(), (await getKV('routine'))?.days.length ?? 0], [false, 0]);
  await click('#sheet .btn[data-act="close-sheet"]');
  check('Cancel keeps what you pasted', [$('#answer').value === message, hasRoutine(), (await disk()).setup], [true, false, 'ai']);
  await click('[data-act="check-answer"]', 150);
  const use = $('#yes'); use.click(); use.click(); await wait(300);
  check('two taps use it once', [S.routine.days.length, 'setup' in await disk(), location.hash, $('#sheet').open, (await getKV('routine')).days.length], [2, false, '#home', false, 2]);
  const box = $('#days'), open = card((S.routine.days.find((d) => d.weekday === new Date().getDay()) ?? S.routine.days[0]).id), at = open.offsetLeft - (box.clientWidth - open.offsetWidth) / 2;
  check('Home opens on its first day, or today\'s', Math.abs(Math.max(0, Math.min(at, box.scrollWidth - box.clientWidth)) - box.scrollLeft) < 3);
  check('strange names are only text', 'hacked' in window, false);
  await go('ai'); check('the answer is gone once used', $('#answer').value, '');

  // Another one later, with a workout open
  await startWorkout('d1'); S.active.entries[0].sets.push({ w: 60, reps: 8, rpe: 8, t: Date.now() }); await save('active');
  const logged = S.workouts.length;
  await go('ai'); check('the tabs are back', $('#tabs').hidden, false);
  await answer(JSON.stringify({ days: [{ slots: [{ ex: 'plank', sets: 1, reps: '30 s' }] }] }));
  check('it says what it replaces', sheet().includes('It replaces your 2 days. Your history and weights stay.'));
  await click('#yes', 300);
  await go('train'); check('the open workout stays', [S.active.entries.length, $('#main h1').textContent], [2, S.library['bench-barbell'].en]);
  await click('.pill[data-act="finish"]'); if ($('#yes')) await click('#yes'); await wait(200);
  check('and can be finished', [S.workouts.length, S.active], [logged + 1, null]);
  await go('ai'); await answer(JSON.stringify(full.routine)); await click('#yes', 300);
  check('a complete routine file can be pasted too', S.routine.days.length, 5);

  // Starting weights this gym doesn't have
  await newPhone(); await noSetup(); S.settings.equipment.machineStack = makeStack(7, 7); await save('settings');
  const starts = { days: [{ slots: [{ ex: 'bench-barbell', sets: 3, reps: '8-10', start: { w: '135 lb' } }, { ex: 'crunch-machine', sets: 3, reps: '8-10', start: { w: 60 } }, { ex: 'peck-deck', sets: 3, reps: '8-10', start: { w: 21 } }] }] };
  await go('home'); await go('ai'); await answer(JSON.stringify(starts));
  check('become ones it has, before you accept', ['Starts at 60 kg', 'Starts at 56 kg', 'Starts at 21 kg', 'Starting weights changed to ones your gym has, on 2 exercises'].filter((x) => !sheet().includes(x)), []);

  // No space left on the phone
  const { put } = IDBObjectStore.prototype;
  IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
  await click('#yes', 300);
  check('a full phone is not called a success', [$('#toast').textContent.startsWith("Couldn't save"), $('#answer').value.length > 0, hasRoutine(), location.hash], [true, true, false, '#ai']);
  IDBObjectStore.prototype.put = put;
  await click('[data-act="check-answer"]', 150); await click('#yes', 300);
  check('and it works once there is space', [S.routine.days[0].slots.map((s) => target(slotOf(s.id)).w), (await getKV('routine')).days.length, location.hash], [[60, 56, 21], 1, '#home']);

  // Privacy: the instructions depend on the exercises, never on what you logged
  await go('home'); await simulate('2027-01-20');
  const own = { id: 'own-7', name: 'Mi remo', equip: 'cable', kind: 'load', primary: 'lats', secondary: [], compound: true, uni: false, mult: 1 };
  S.routine.exercises['own-7'] = own; S.workouts[0].entries[0].note = 'secret'; S.routine.days[0].slots[0].note = 'secret';
  await go('ai'); await click('[data-act="copy-ai"]');
  check('with workouts, the same text and your own exercise', clipboard === instructions({ library: S.library, lang: 'es', own: { 'own-7': own } }) && clipboard.includes('own-7 = Mi remo') && !clipboard.includes('secret'));
  return out;
}
