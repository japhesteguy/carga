import { S, app, save, exOf, exs, eq, dayOf, applyRoutine, checkRoutine, backupData, checkBackup, restore, addBackup, planMerge, hasLogs, hasRoutine, defaultSlot } from '../store.js';
import { esc, icon, plural, mmss, topBar, exerciseSheet, openSheet, closeSheet, sheetHead, confirmSheet, toast, rangeText, rpeText, relDate, norm, warmText, webLink, field, pick, toggle, dayTitle } from '../ui.js';
import { choicesHtml } from './setup.js';
import { EQUIP_NAMES, dialOf, makeStack, stackParts } from '../equipment.js';
import { plateFields, readPlates, stackFields, readStack, dialFields, readDial } from './gym.js';
import { MUSCLES } from '../stats.js';
import { WARM_UPS } from '../progression.js';
import { weekText } from './home.js';
import { isAndroid, send, on, copies } from '../native.js';

const caps = (s) => (s.rpe ? [s.rpe[1], s.rpeLast ?? s.rpe[1]] : null);

export function routine() {
  return `${topBar('Routine', { back: false, right: `<button class="round" data-act="go" data-to="settings" aria-label="Settings">${icon('gear')}</button>` })}
  ${hasRoutine() ? '' : `<p class="muted lead">Add your routine</p>${choicesHtml()}`}
  ${hasRoutine() ? `<p class="muted lead">${weekText()}</p>
  <div class="list">${S.routine.days.map((d) => `<button class="row" data-act="go" data-to="plan/${d.id}"><span class="grow"><b>${esc(dayTitle(d))}</b><small>${plural(d.slots.length, 'exercise')}, ${plural(d.slots.filter((s) => !s.optional).reduce((n, s) => n + s.sets, 0), 'main set')}</small></span>${icon('next')}</button>`).join('')}</div>${S.routine.days.length < 7 ? '<button class="btn" data-act="add-day">Add a day</button>' : ''}` : ''}`;
}

export function plan(dayId) {
  const d = dayOf(dayId);
  if (!d) return topBar('Day not found');
  return `${topBar(dayTitle(d))}<p class="muted lead">${d.slots.length ? 'Tap an exercise to change it.' : 'No exercises yet.'}</p>
  <div class="list">${d.slots.map((s, i) => {
    const ex = exOf(s.ex);
    return `<div class="row"><button class="grow" data-act="edit-slot" data-day="${d.id}" data-slot="${s.id}"><b>${esc(ex.name)}</b><small>${plural(s.sets, 'set')}${warmText(s, ex)}, ${rangeText({ ...s, kind: ex.kind, uni: ex.uni })}${s.rpe ? `, ${rpeText(caps(s))}` : ''}${s.optional ? ', optional' : ''}</small></button>
    <button class="round small" data-act="move-slot" data-day="${d.id}" data-i="${i}" data-d="-1" aria-label="Move up" ${i ? '' : 'disabled'}>${icon('up2')}</button><button class="round small" data-act="move-slot" data-day="${d.id}" data-i="${i}" data-d="1" aria-label="Move down" ${i < d.slots.length - 1 ? '' : 'disabled'}>${icon('down2')}</button></div>`;
  }).join('')}</div><button class="btn" data-act="add-slot" data-day="${d.id}">Add an exercise</button><button class="btn" data-act="edit-day" data-day="${d.id}">Change this day</button>`;
}

function slotSheet(dayId, slotId) {
  const d = dayOf(dayId);
  const s = d.slots.find((x) => x.id === slotId);
  const ex = exOf(s.ex);
  const range = ex.kind === 'load' || ex.kind === 'distance';
  const rpes = [6, 7, 8, 9, 10].map((n) => [n, n]);
  const hadDial = dialOf(ex, eq()).length > 0, shuffled = ex.cableShuffled ?? eq().cableShuffled;
  openSheet(`${sheetHead(ex.name)}<form id="slot" class="fields">
    ${ex.kind === 'load' ? `<div class="two">${field('Sets', 'sets', s.sets)}${pick('Warm-up sets', 'warm', WARM_UPS.map((_, n) => [n, n]), s.warm?.length ?? 0)}</div>` : field('Sets', 'sets', s.sets)}
    ${range ? `<div class="two">${field(ex.kind === 'distance' ? 'Metres from' : 'Reps from', 'lo', s.lo)}${field('to', 'hi', s.hi)}</div>` : ex.kind === 'time' ? field('Seconds', 'hi', s.hi) : ''}
    ${s.rpe ? `<div class="two">${pick('RPE at most', 'rpe', rpes, s.rpe[1])}${pick('Last set at most', 'last', rpes, s.rpeLast ?? s.rpe[1])}</div>` : ''}
    ${field('Rest, minutes', 'rest', mmss(s.rest), 'inputmode="text" placeholder="1:30"')}
    ${pick('Equipment', 'equip', Object.entries(EQUIP_NAMES), ex.equip)}
    ${ex.equip === 'machine' ? toggle('This machine has the small dial', 'dial', hadDial) : ''}
    ${['machine', 'cable'].includes(ex.equip) ? stackFields('stack', ex.stack, 'Empty: the same as the rest of your gym.') : ''}
    ${ex.equip === 'cable' && eq().cableLabels ? toggle('Labels out of order', 'shuffled', shuffled, 'Turn off if this station is labelled in order') : ''}
    ${toggle('Optional', 'optional', s.optional)}
    <label><span>Note</span><textarea name="note" rows="2">${esc(s.note)}</textarea></label>
    <button class="btn primary">Save changes</button></form><button class="btn danger" id="remove-slot">Remove from this day</button>`);
  document.getElementById('slot').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const int = (k) => Math.round(parseFloat(f.get(k)));
    const rest = parseRest(f.get('rest'));
    const sets = int('sets');
    const lo = range ? int('lo') : s.lo;
    const hi = range || ex.kind === 'time' ? int('hi') : s.hi;
    const stack = f.has('stackFirst') ? readStack(f, 'stack') : null;
    if (!(sets >= 1 && sets <= 12) || rest == null || (range && !(lo >= 1 && hi >= lo && hi <= 200)) || (ex.kind === 'time' && !(hi >= 5 && hi <= 900)) || stack === undefined) { toast('Check the numbers.'); return; }
    Object.assign(s, { sets, lo: ex.kind === 'time' ? hi : lo, hi, rest, note: f.get('note').trim(), optional: f.has('optional') });
    if (f.has('warm') && int('warm') !== (s.warm?.length ?? 0)) s.warm = WARM_UPS[int('warm')].map((x) => ({ ...x }));
    if (s.rpe) { const top = int('rpe'); s.rpe = [Math.min(s.rpe[0], top), top]; s.rpeLast = Math.max(top, int('last')); }
    const equip = f.get('equip');
    if (equip === ex.equip) {
      // Only what you changed here: the rest keeps following the gym's settings.
      if (equip === 'machine' && f.has('dial') !== hadDial) ex.dial = !hadDial;
      if (equip === 'cable' && eq().cableLabels && f.has('shuffled') !== shuffled) ex.cableShuffled = !shuffled;
      if (stack) ex.stack = stack; else delete ex.stack;
    } else { ex.equip = equip; delete ex.dial; delete ex.cableShuffled; delete ex.stack; }
    await save('routine'); closeSheet(); app.render(); toast('Changes saved.');
  };
  document.getElementById('remove-slot').onclick = async () => {
    if (!(await confirmSheet('Remove this exercise?', `${ex.name} leaves ${dayTitle(d)}. Its history stays.`, 'Remove exercise', true))) return;
    d.slots = d.slots.filter((x) => x !== s);
    await save('routine'); app.render(); toast('Exercise removed.');
  };
}
export function parseRest(v) {
  const m = String(v).trim().match(/^(\d+)(?::([0-5]?\d))?$/);
  if (!m) return null;
  const sec = +m[1] * 60 + +(m[2] ?? 0);
  return sec <= 900 ? sec : null;
}

function newExerciseSheet() {
  return new Promise((resolve) => {
    let out = null;
    openSheet(`${sheetHead('New exercise')}<form id="new-ex" class="fields">${field('Name', 'name', '', 'required maxlength="60"')}
      ${pick('Equipment', 'equip', Object.entries(EQUIP_NAMES), 'dumbbell')}${pick('Main muscle', 'primary', Object.entries(MUSCLES), 'chest')}
      ${pick('Type', 'compound', [['', 'Isolation'], ['1', 'Compound']], '')}
      ${toggle('One arm or leg at a time', 'uni', false)}
      <button class="btn primary">Create exercise</button></form>`, { closed: () => resolve(out) });
    document.getElementById('new-ex').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const name = f.get('name').trim();
      if (!name) return;
      if ([...Object.values(exs()), ...Object.values(S.library)].some((x) => [x.name, x.en ?? ''].some((n) => norm(n) === norm(name)))) { toast('You already have an exercise with that name.'); return; }
      const equip = f.get('equip'), uni = f.has('uni');
      const id = `own-${Date.now()}`;
      exs()[id] = { id, name, equip, kind: 'load', primary: f.get('primary'), secondary: [], compound: !!f.get('compound'), uni, mult: (equip === 'dumbbell' || uni) ? 2 : 1 };
      await save('routine'); out = id; closeSheet();
    };
  });
}

export const copiesText = () => (copies.at ? `Saved automatically in Download/Carga on this phone. Last copy: ${relDate(copies.at).toLowerCase()}.`
  : 'After your first workout, copies are saved automatically in Download/Carga on this phone.');

const OWN_LIST = 'Your gym has its own list of weights. Fill in both to replace it.';

export function settings() {
  const e = eq();
  const b = S.settings.lastBackup;
  return `${topBar('Settings')}
  <h2>Backup</h2><div class="card pad">${isAndroid ? `<p id="copies">${copiesText()}</p><p>If you lose the phone you lose them too, so keep one somewhere else now and then.</p>`
    : `<p>${b ? `Last backup: ${relDate(b).toLowerCase()}.` : 'No backup yet.'} Your workouts are only on this phone, so save a copy to iCloud Drive now and then.</p>`}
  <button class="btn primary" data-act="backup">Back up now</button><button class="btn" data-act="restore">Restore from a backup</button></div>
  <h2>Equipment</h2><form class="card pad fields" id="equipment">
    ${plateFields(e)}
    ${stackFields('machine', stackParts(e.machineStack), stackParts(e.machineStack) ? '' : OWN_LIST)}
    ${stackFields('cable', stackParts(e.cableStack), stackParts(e.cableStack) ? '' : OWN_LIST)}
    ${dialFields(e.dial)}
    ${e.cableLabels ? toggle('Cable labels are out of order', 'cableShuffled', e.cableShuffled, 'Shows the plate position and its real weight') : ''}
    <button class="btn">Save equipment</button></form>
  <h2>Workout</h2><div class="card pad fields">${toggle('Sound when rest ends', 'sound', S.settings.sound).replace('<input', '<input data-change="sound"')}
    ${hasRoutine() ? `<label><span>Block starts on</span><input type="date" data-change="block-start" value="${esc(S.routine.block.start)}"></label>` : ''}</div>
  <h2>New routine</h2><div class="card pad"><p>Load a routine file. Exercises that stay keep their history and weights.</p><button class="btn" data-act="load-routine">Load routine file</button></div>
  <p class="muted small credit">${plural(S.workouts.length, 'workout')} on this phone. Some exercise names are adapted from ${webLink('wger', 'https://wger.de')}, ${webLink('CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0')}.${isAndroid ? '' : ` GIFs come from ${webLink('AscendAPI (ExerciseDB)', 'https://ascendapi.com')} over the internet, when an exercise is on screen.`}</p>`;
}

export function afterSettings() {
  const form = document.getElementById('equipment');
  if (!form) return;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const gym = S.settings.equipment;
    const plates = readPlates(f), dial = readDial(f), machine = readStack(f, 'machine'), cable = readStack(f, 'cable');
    // Empty means "leave my list as it is", so a gym with regular plates can't be left without them.
    const kept = (stack, old) => stack || (stack === null && !stackParts(old));
    if (!plates || !dial || !kept(machine, gym.machineStack) || !kept(cable, gym.cableStack)) { toast('Check the numbers.'); return; }
    Object.assign(gym, plates, { dial });
    if (machine) gym.machineStack = makeStack(machine.first, machine.step);
    if (f.has('cableShuffled') || gym.cableLabels) gym.cableShuffled = f.has('cableShuffled');
    if (cable) { gym.cableStack = makeStack(cable.first, cable.step); delete gym.cableLabels; delete gym.cableShuffled; }
    await save('settings'); app.render(); toast('Equipment saved.');
  };
}

/** Asks whether a backup joins what is on this phone or replaces it. Returns 'add', 'replace' or null. */
function restoreSheet(b) {
  const from = `The backup from ${b.date.slice(0, 10)} has ${plural(b.workouts.length, 'workout')}.`;
  if (!hasLogs()) return confirmSheet('Restore this backup?', `${from} This phone has none.`, 'Restore backup').then((ok) => (ok ? 'replace' : null));
  const { added, newRoutine } = planMerge(b);
  const what = `Adding keeps what you logged here and brings ${added.length ? plural(added.length, 'missing workout') : 'no new workouts'}${newRoutine ? ', plus its newer routine' : ''}.`;
  return new Promise((resolve) => {
    let out = null;
    openSheet(`${sheetHead('Restore this backup?', `${from} ${what}`)}<button class="btn primary" id="add-backup">Add to this phone</button><button class="btn danger" id="replace-all">Replace everything</button><button class="btn" data-act="close-sheet">Cancel</button>`, { closed: () => resolve(out) });
    document.getElementById('add-backup').onclick = () => { out = 'add'; closeSheet(); };
    document.getElementById('replace-all').onclick = () => { out = 'replace'; closeSheet(); };
  });
}

function pickFile() {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => { const f = i.files[0]; resolve(f ? await f.text() : null); };
    i.oncancel = () => resolve(null);
    i.click();
  });
}
async function readFile(check) {
  const text = await pickFile();
  if (text == null) return null;
  let data;
  try { data = JSON.parse(text); } catch { toast("The file can't be read."); return null; }
  try { return check(data); } catch (e) { toast(e instanceof TypeError ? 'This file has the wrong format.' : e.message); return null; }
}

export const routineActions = {
  'edit-slot': (d) => slotSheet(d.day, d.slot),
  async 'move-slot'(d) {
    const list = dayOf(d.day).slots, i = +d.i, j = i + +d.d;
    [list[i], list[j]] = [list[j], list[i]];
    await save('routine'); app.render();
  },
  async 'add-slot'(d) {
    let id = await exerciseSheet('Add an exercise', { allowNew: true });
    if (id === 'new') id = await newExerciseSheet();
    if (!id) return;
    const ex = exOf(id);
    const used = S.routine.days.flatMap((x) => x.slots).find((s) => s.ex === id);
    const base = used ? { ...used } : defaultSlot(ex);
    const slot = { ...base, id: `s${Date.now()}`, ex: id, alts: [], optional: false };
    dayOf(d.day).slots.push(slot);
    await save('routine'); app.render(); slotSheet(d.day, slot.id);
  },
  async 'load-routine'() {
    const r = await readFile(checkRoutine);
    if (r && await confirmSheet('Use this routine?', `${plural(r.days.length, 'day')}, starting ${r.block.start}.${hasRoutine() ? ' It replaces your current days. Your history and weights stay.' : ''}`, 'Use this routine')) { await applyRoutine(r); app.go('routine'); toast('New routine ready.'); }
  },
  async backup() {
    const name = `carga-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const text = JSON.stringify(backupData());
    if (isAndroid) {
      send('saveFile', { name, text });
      const { ok } = await new Promise((resolve) => on('saved', resolve));
      if (ok === null) return; // cancelled
      if (!ok) { toast("The backup couldn't be saved. Try again."); return; }
    } else try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    } catch (e) { if (e.name !== 'AbortError') toast("The backup couldn't be saved. Try again."); return; }
    S.settings.lastBackup = Date.now(); await save('settings'); app.render(); toast('Backup created.');
  },
  async restore() {
    const b = await readFile(checkBackup);
    if (!b) return;
    const how = await restoreSheet(b);
    if (!how) return;
    if (how === 'replace' && hasLogs() && !(await confirmSheet('Replace everything on this phone?', `${S.active ? 'The open workout and ' : ''}${plural(S.workouts.length, 'workout')} on this phone will be deleted. This cannot be undone.`, 'Replace everything', true))) return;
    try {
      if (how === 'add') { const n = await addBackup(b); app.go('home'); toast(n ? `${plural(n, 'workout')} added.` : 'Backup added.'); return; }
      await restore(b); app.go('home'); toast(`${plural(S.workouts.length, 'workout')} restored.`); } catch (e) { console.error(e); toast("The backup couldn't be restored. Nothing changed."); }
  },
};
export const routineChanges = {
  async sound(_, el) { S.settings.sound = el.checked; await save('settings'); },
  async 'block-start'(v) { if (!/^\d{4}-\d\d-\d\d$/.test(v)) return; S.routine.block.start = v; await save('routine'); toast(weekText()); },
};
