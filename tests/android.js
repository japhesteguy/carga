// The web side of the Android app, with tests/android.before.js in place of Android.
// Run it with py tools/run_tests.py
import { useSample } from './sample.js';
import { S, app, load, save, startWorkout, slotOf } from '../js/store.js';
import { openSheet } from '../js/ui.js';

const { sent, fromAndroid } = window;
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const click = async (s, ms) => { for (let i = 0; i < 40 && !$(s); i++) await wait(50); const el = $(s); if (!el) throw new Error(`Not on screen: ${s}`); el.click(); await wait(ms); };
const go = async (h) => { location.hash = h; await wait(120); };

export async function android() {
  const out = [];
  const check = (name, got, want = true) => out.push(JSON.stringify(got) === JSON.stringify(want) ? `ok   ${name}` : `FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);

  await wait(300);
  check('says hello', sent[0]?.type, 'hello');
  check('no service worker', (await navigator.serviceWorker.getRegistrations()).length, 0);
  const title = () => $('#main h1')?.textContent;
  const back = async () => { fromAndroid({ type: 'back' }); await wait(150); };
  await click('[data-act="setup-next"]', 450); await click('[data-act="setup-next"]', 450);
  check('the setup advances', title(), 'Machines');
  await back(); check('back in the setup goes one step back', title(), 'Bars and plates');
  await back(); check('down to Welcome', title(), 'Welcome to Carga!');
  check('without leaving', sent.some((m) => m.type === 'leave'), false);
  await back(); check('and there it leaves', [sent.at(-1).type, title()], ['leave', 'Welcome to Carga!']);
  await go('ai'); await click('[data-act="copy-ai"]');
  const copied = sent.filter((m) => m.type === 'copy');
  check('the instructions go to Android\'s clipboard', [copied.length, copied[0]?.text.startsWith('You are helping'), $('[data-act="copy-ai"]').textContent], [1, true, 'Copied']);
  await useSample(); await load(); app.render();

  // Back up now
  await go('settings');
  check('no iCloud on Android', $('#main').textContent.includes('iCloud'), false);
  await click('[data-act="backup"]');
  const file = sent.find((m) => m.type === 'saveFile');
  check('backup goes to Android', [/^carga-backup-\d{4}-\d\d-\d\d\.json$/.test(file?.name), JSON.parse(file?.text ?? '{}').format], [true, 1]);
  check('not done until Android says so', S.settings.lastBackup, 0);
  fromAndroid({ type: 'saved', ok: null }); await wait();
  check('cancelling is not a backup', S.settings.lastBackup, 0);
  await click('[data-act="backup"]'); fromAndroid({ type: 'saved', ok: false }); await wait();
  check('a failed save says so', [S.settings.lastBackup, $('#toast').textContent], [0, "The backup couldn't be saved. Try again."]);
  await click('[data-act="backup"]'); fromAndroid({ type: 'saved', ok: true }); await wait();
  check('saving is a backup', S.settings.lastBackup > 0);

  // Back button
  openSheet('<p>x</p>'); fromAndroid({ type: 'back' }); await wait();
  check('back closes a sheet first', [$('#sheet').open, location.hash], [false, '#settings']);
  await go('home'); await go('history'); fromAndroid({ type: 'back' }); await wait(150);
  check('back goes to the previous screen', location.hash, '#home');
  fromAndroid({ type: 'back' }); await wait();
  check('back on Home leaves', sent.at(-1)?.type, 'leave');

  // Exercises are all there, and their GIFs come over the internet
  await go('plan/d1'); await click('[data-act="add-slot"]');
  check('the library is there', document.querySelectorAll('#ex-list [data-id]').length >= Object.keys(S.library).length);
  await click('#sheet [data-act="close-sheet"]');
  await go(`exercise/${S.routine.days[0].slots[0].ex}`);
  await click('[data-act="gif"]');
  check('the GIF and its credit', [/^https:\/\/static\.exercisedb\.dev\/media\/[A-Za-z0-9]+\.gif$/.test($('.gif img')?.src), $('#sheet .credit')?.textContent], [true, 'GIF: AscendAPI (ExerciseDB) (ascendapi.com)']);
  await click('#sheet [data-act="close-sheet"]');
  check('every GIF address is one Android lets through', Object.values(S.library).every((e) => !e.gif || /^[A-Za-z0-9]+$/.test(e.gif)));
  await go('settings');
  check('no links that would do nothing', document.querySelectorAll('#main a').length, 0);

  // Automatic copies
  const copies = () => sent.filter((m) => m.type === 'backup');
  const newest = () => JSON.parse(copies().at(-1)?.text ?? '{"workouts":[]}');
  const train = async () => {
    await startWorkout('d1'); await go('train');
    S.active.entries[0].sets.push({ w: 20, reps: 8, rpe: 8, t: Date.now() });
    $('.demo img').onerror();
    check('the GIF is there, with a reload icon when it fails', getComputedStyle($('.demo .round')).visibility, 'visible');
    const before = copies().length;
    await save('active');
    check('a logged set is not a copy yet', copies().length, before);
    await click('.pill[data-act="finish"]'); await click('#yes', 200);
    return S.workouts.at(-1);
  };
  await go('settings');
  await click('[data-change="sound"]'); await click('[data-change="sound"]');
  check('an empty app makes no copy', copies().length, 0);
  check('settings say where copies will be', $('#copies')?.textContent, 'After your first workout, copies are saved automatically in Download/Carga on this phone.');
  const first = await train();
  check('a finished workout is copied', [newest().workouts.map((w) => w.id), newest().active], [[first.id], null]);
  check('one file per day, by the phone\'s date', copies().at(-1)?.name, `carga-backup-${new Date().toLocaleDateString('sv')}.json`);
  const second = await train();
  await go(`log/${first.id}`);
  await click('[data-act="edit-past"]:not([data-warm])[data-e="0"][data-s="0"]');
  $('#edit-set [name="reps"]').value = '2'; $('#edit-set .primary').click(); await wait(100);
  check('a correction is copied', newest().workouts[0]?.entries[0].sets[0].reps, 2);
  slotOf('d1-1').sets = 6; await save('routine');
  check('a routine change is copied', newest().routine?.days[0].slots[0].sets, 6);
  await click('[data-act="delete-workout"]'); await click('#yes', 150);
  check('a deletion is copied', newest().workouts.map((w) => w.id), [second.id]);
  await go('settings');
  fromAndroid({ type: 'copied', ok: true, at: Date.now() }); await wait();
  check('settings say when', $('#copies')?.textContent, 'Saved automatically in Download/Carga on this phone. Last copy: today.');
  S.settings.lastBackup = 0; S.settings.firstUse = Date.now() - 8 * 86400000;
  await go('home');
  check('no weekly reminder', !$('.notice'));
  fromAndroid({ type: 'copied', ok: false, at: 0 }); await wait();
  check('a failed copy says so', $('.notice')?.textContent, 'The automatic copy failedTap to save one yourself.');
  fromAndroid({ type: 'copied', ok: true, at: Date.now() }); await wait();
  check('and stops once one works', !$('.notice'));
  return out;
}
