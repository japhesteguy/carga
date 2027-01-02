// A new person: opens Carga with nothing saved. Localhost only, ERASES this browser's data.
// Run it with py tools/run_tests.py
import { useSample } from './sample.js';
import { S, app, load, save, adopt, emptyRoutine, hasRoutine, backupData, checkBackup, restore, addBackup } from '../js/store.js';
import { DEFAULT_EQUIPMENT, OLD_GYM } from '../js/equipment.js';
import { getKV, replaceAll } from '../js/db.js';
import { dayTitle } from '../js/ui.js';

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const go = async (h) => { location.hash = h; await wait(120); };
const copy = (x) => JSON.parse(JSON.stringify(x));

export async function fresh() {
  const out = [];
  const check = (name, got, want = true) => out.push(JSON.stringify(got) === JSON.stringify(want) ? `ok   ${name}` : `FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  const text = () => $('#main').innerText;
  const newPhone = async () => { await replaceAll({ kv: {}, workouts: [] }); await load(); };
  const noSetup = async () => { delete S.settings.setup; await save('settings'); };

  // Nothing saved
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
  return out;
}
