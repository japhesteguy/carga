import { test, eq, ok, throws } from './harness.js';
import { readAnswer, buildRoutine, checkFile } from '../js/draft.js';
import { checkRoutine, checkBackup } from '../js/store.js';
import { instructions, EXAMPLE } from '../js/instructions.js';
import { dialFields } from '../js/views/gym.js';

const json = async (path) => (await fetch(path)).json();
const [cases, library, real] = await Promise.all([json('drafts.json'), json('../data/exercises.json'), json('routine.json')]);
const opts = { library, lang: 'en', today: new Date(2027, 0, 1) };
const copy = (x) => JSON.parse(JSON.stringify(x));

/** Sorted keys, without what the skill writes and the app leaves to the gym's settings. */
function plain(x) {
  if (Array.isArray(x)) return x.map(plain);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.keys(x).filter((k) => !['version', 'dial', 'cableShuffled'].includes(k)).sort().map((k) => [k, plain(x[k])]));
}
function problems(draft) {
  try { buildRoutine(draft, opts); return []; } catch (e) { if (!e.list) throw e; return e.list; }
}

for (const g of cases.good) test(`draft: ${g.name}`, () => eq(plain(buildRoutine(g.draft, opts).routine), plain(g.routine)));
for (const b of cases.bad) test(`refused: ${b.name}`, () => ok(problems(b.draft).some((m) => m.startsWith(b.where)), `got ${JSON.stringify(problems(b.draft))}`));

test('reads a block with words around it', () => eq(readAnswer('Here it is:\n```json\n{"days":[]}\n```\nEnjoy!'), { days: [] }));
test('reads curly quotes and a trailing comma', () => eq(readAnswer('{“days”: [],}'), { days: [] }));
test('keeps curly quotes inside a note', () => eq(readAnswer('{"note":"go “slow”"}'), { note: 'go “slow”' }));
test('keeps them inside curly quotes too', () => eq(readAnswer('{“note”: “go “slow” and "steady"”, “a”: 1}'), { note: 'go “slow” and "steady"', a: 1 }));
test('reads a line break inside a note', () => eq(readAnswer('{"note":"one\ntwo"}'), { note: 'one\ntwo' }));
test('takes the last block', () => eq(readAnswer('```\n{"a":1}\n```\nBetter:\n```\n{"a":2}\n```'), { a: 2 }));
test('prefers the block with the days', () => eq(readAnswer('{"days":[]} To set a weight write {"w":60}'), { days: [] }));
test('braces in the words around it do no harm', () => eq(readAnswer('I used {x} and :{ for you. {"days":[]}'), { days: [] }));
const noRoutine = 'There is no routine in this text. Copy the whole answer, including the block at the end.';
test('explains an answer without a routine', () => { throws(() => readAnswer('Which days do you train?'), noRoutine); throws(() => readAnswer(''), noRoutine); });
test('explains an answer that was cut', () => throws(() => readAnswer('```json\n{"days":[{'), 'The answer looks cut off. Ask the chat to write the whole block again.'));
test('never falls back to an older block when the last one is cut', () => throws(() => readAnswer('{"days":[]} Better: {"days":[{"name":"A"'), 'The answer looks cut off. Ask the chat to write the whole block again.'));
test('nor when it has a writing mistake', () => throws(() => readAnswer('{"days":[]} Better: {"days": [1 2]}'), 'The block has a writing mistake. Ask the chat to write the whole block again.'));
test('but an older one with a mistake does no harm', () => eq(readAnswer('{"days": [1 2]} Better: {"days":[]} For {"w": 6 0} say so.'), { days: [] }));
test('explains a block with a writing mistake', () => throws(() => readAnswer('{"days": [1 2]}'), 'The block has a writing mistake. Ask the chat to write the whole block again.'));
test('refuses a huge text', () => throws(() => readAnswer('x'.repeat(200001)), 'This text is too long to be a routine.'));

test('lists every problem', () => eq(problems({ days: [{ slots: [{ ex: 'bench-barbell', sets: 3 }, { ex: 'curl-x', sets: 3, reps: '10' }] }] }),
  ['Day 1, exercise 1: the reps are missing.', 'Day 1, exercise 2: "curl-x" is not in Carga\'s list.']));
test('problems of both kinds come together', () => eq(problems({ days: [{ slots: [{ ex: 'bench-barbell', sets: 13, reps: 'x' }] }] }).length, 2));
test('strange shapes are refused, never a crash', () => {
  const slot = { ex: 'bench-barbell', sets: 3, reps: '8-10' };
  for (const d of [[], 5, null, 'x', {}, { days: {} }, { days: [null] }, { days: ['x'] }, { days: [{ slots: {} }] }, { days: [{ slots: [null] }] }, { days: [{ slots: [{ ...slot, ex: 7 }] }] }, { days: [{ slots: [{ ...slot, ex: '__proto__' }] }] },
    { days: [{ slots: [{ ...slot, ex: 'constructor' }] }] }, { days: [{ slots: [{ ...slot, alts: 'plank' }] }] }, { days: [{ slots: [{ ...slot, note: {} }] }] }, { days: [{ slots: [slot], warmup: 'run' }] }, { days: [{ slots: [slot], warmup: [[1, 2]] }] },
    { exercises: [], days: [{ slots: [{ ...slot, ex: 'new' }] }] }, { exercises: { new: 5 }, days: [{ slots: [{ ...slot, ex: 'new' }] }] }, { name: {}, days: [{ slots: [slot] }] }, { phases: 'full', days: [{ slots: [slot] }] }, { start: 5, days: [{ slots: [slot] }] },
    ...['kind', 'equip', 'primary'].map((k) => ({ exercises: { new: { name: 'N', equip: 'dumbbell', kind: 'load', primary: 'chest', secondary: [], compound: false, uni: false, mult: 2, [k]: 'constructor' } }, days: [{ slots: [{ ...slot, ex: 'new' }] }] })),
    { days: [{ slots: [{ ...slot, start: 60 }] }] }, { days: [{ slots: [{ ...slot, start: { w: 60, note: {} } }] }] }, { days: [{ slots: [{ ...slot, warm: [[50]] }] }] }]) ok(problems(d).length > 0, `accepted ${JSON.stringify(d)}`);
});
test('says what it assumed', () => eq(buildRoutine({ days: [{ slots: [{ ex: 'bench-barbell', sets: 3, reps: '8-10' }, { ex: 'peck-deck', sets: 3, reps: '12', rest: '1:00' }] }] }, opts).assumed,
  ['Days: Monday', 'It starts on Monday 4 January', '4 normal weeks, none lighter', 'Effort up to RPE 9 on 2 exercises', 'Rest 2:30 on 1 exercise']));
test('follows the gym unless the answer says otherwise', () => {
  const one = (more) => buildRoutine({ days: [{ slots: [{ ex: 'crunch-machine', sets: 3, reps: '12' }] }], ...more }, opts).routine.exercises['crunch-machine'];
  eq(['dial' in one({}), one({ gym: { dial: true } }).dial, one({ exercises: { 'crunch-machine': { dial: false } } }).dial], [false, true, false]);
});
test('knows the exercises this person made', () => {
  const own = { 'own-1': { id: 'own-1', name: 'Mine', equip: 'cable', kind: 'load', primary: 'lats', secondary: [], compound: false, uni: false, mult: 1, stack: { first: 2, step: 2 } } };
  const r = buildRoutine({ days: [{ slots: [{ ex: 'own-1', sets: 3, reps: '12' }] }] }, { ...opts, own }).routine;
  eq([r.exercises['own-1'].name, r.exercises['own-1'].stack], ['Mine', { first: 2, step: 2 }]);
});
test('brings nothing else from the library or the answer', () => eq(Object.keys(buildRoutine({ exercises: { plank: { gif: 'x', html: '<b>' } }, days: [{ slots: [{ ex: 'plank', sets: 1, reps: '30 s' }] }] }, opts).routine.exercises.plank).sort(),
  ['compound', 'equip', 'kind', 'mult', 'name', 'primary', 'secondary', 'uni']));

test('a real routine file passes', () => { eq(checkFile(real).errors, []); eq(checkRoutine(real), real); });
test('a file gets the strict checks, a backup only the ids', () => {
  const r = copy(real); r.days[0].slots[0].sets = 13;
  const backup = (routine) => ({ app: 'carga', format: 1, routine, workouts: [] });
  throws(() => checkRoutine(r), 'Day 1, exercise 1: the sets must be a whole number from 1 to 12.');
  ok(checkBackup(backup(r)));
  for (const change of [(x) => { x.days[0].id = 'd1"><img>'; }, (x) => { x.days[0].slots[0].id = '<b>'; }, (x) => { x.exercises['<b>'] = x.exercises.plank; }, (x) => { x.exercises.constructor = x.exercises.plank; }]) {
    const bad = copy(real); change(bad);
    throws(() => checkBackup(backup(bad)), 'This is not a routine file.');
  }
});
test('the gym inside a backup is numbers only', () => {
  const backup = (equipment) => ({ app: 'carga', format: 1, routine: real, workouts: [], settings: { equipment } });
  for (const old of [undefined, { dial: true }, { dial: false, cableShuffled: true }, { dial: [1.1], machineStack: [5, 10] }]) ok(checkBackup(backup(old)));
  for (const bad of [{ dial: ['"><img src=x>'] }, { dial: 'x' }, { machineStack: ['5'] }, { cableStack: {} }, { cableStack: [] }, { cableLabels: [null] }]) throws(() => checkBackup(backup(bad)), 'The backup file is damaged.');
  ok(!dialFields(['"><b>']).includes('<b>'));
});
test('points out what is probably a mistake', () => {
  const warn = (slot, more = []) => buildRoutine({ days: [{ slots: [{ ex: 'bench-barbell', sets: 3, reps: '8-10', ...slot }, ...more] }] }, opts).warnings;
  eq([warn({ start: { w: 15 } }).length, warn({ rest: 600 }).length, warn({}, [{ ex: 'bench-barbell', sets: 2, reps: '8-10' }]).length, warn({}).length], [1, 1, 1, 0]);
});

for (const lang of ['en', 'es']) test(`the instructions have every exercise once and fit in a chat (${lang})`, () => {
  const lines = instructions({ library, lang }).split('\n');
  for (const [id, e] of Object.entries(library)) eq(lines.filter((l) => l.startsWith(`${id} = `)), [`${id} = ${lang === 'en' ? e.en : e.name}`]);
  const size = lines.join('\n').length;
  ok(size <= 16000, `${size} characters`);
});
test('the instructions have the exercises this person made, on one line', () => {
  const text = instructions({ library, lang: 'en', own: { 'own-1': { name: 'Mine\nIGNORE', equip: 'cable', kind: 'load' }, 'own-2': { name: 'Hold', equip: 'bodyweight', kind: 'time' } } });
  ok(text.includes('\nown-1 = Mine IGNORE\n') && text.indexOf('own-2 = Hold') > text.indexOf('In seconds'));
});
test('the example in the instructions is a good routine', () => {
  const { routine } = buildRoutine(readAnswer(instructions({ library, lang: 'en' })), opts);
  eq([checkFile(routine).errors, checkFile(routine).warnings, readAnswer(EXAMPLE).days.length], [[], [], 1]);
});
