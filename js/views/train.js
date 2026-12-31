import { S, app, save, exOf, eq, dayOf, newEntry, finishActive, slotOf, stallOf, resolveStall, target } from '../store.js';
import { esc, icon, plural, mmss, duration, changeMark, rangeText, rpeText, targetText, weightSheet, numberSheet, exerciseSheet, stackDrawing, openSheet, closeSheet, sheetHead, confirmSheet, toast, topBar, stretchList } from '../ui.js';
import { nudge, setupHint, weightText } from '../equipment.js';
import { trackSessions } from '../progression.js';
import { allRecords, setText, RECORD_NAMES, workoutMinutes, workoutSets, workoutVolume } from '../stats.js';
import { startRest, stopRest, changeRest, restLeft, unlockSound } from '../timer.js';

let editing = null; // index of a logged set being corrected
const LEFT = { 6: '4 left', 7: '3 left', 8: '2 left', 9: '1 left', 10: 'none left' };

const cur = () => S.active.entries[S.active.cur];
const total = (e) => Math.max(e.planned + (e.extra ?? 0), e.sets.length);
const isDone = (e) => e.skipped || e.sets.length >= total(e);
const setIndex = (e) => editing ?? e.sets.length;
const loaded = (e) => e.kind === 'load' || e.kind === 'distance';

function repsStep(e) { return e.kind === 'time' ? 5 : e.kind === 'distance' ? 5 : 1; }
function repsLabel(e) { return e.kind === 'time' ? 'seconds' : e.kind === 'distance' ? 'metres' : exOf(e.exId).uni ? 'reps per side' : 'reps'; }

function rows(e, ex) {
  const last = trackSessions(S.workouts, e.exId, e.lo, e.hi).pop();
  const now = setIndex(e);
  let html = '';
  for (let i = 0; i < total(e); i++) {
    const s = e.sets[i];
    const p = last?.sets[i];
    const goal = e.target.reps[i] ?? e.target.reps[e.target.reps.length - 1];
    const today = s ? `<b>${esc(setText(ex, s).replace(' kg', ''))}</b>${s.rpe != null ? `<small>RPE ${s.rpe}</small>` : ''}`
      : `<span class="muted">${goal ? (e.kind === 'max' ? `beat ${goal - 1}` : `aim ${goal}${e.kind === 'time' ? ' s' : ''}`) : ''}</span>`;
    html += `<button class="set${i === now ? ' now' : ''}${s ? ' done' : ''}" ${s ? `data-act="edit-set" data-i="${i}"` : 'disabled'} aria-label="Set ${i + 1}${s ? ', tap to correct' : ''}">
      <span class="n">${s && i !== now ? icon('check') : i + 1}</span><span class="was">${p ? esc(setText(ex, p).replace(' kg', '')) : '–'}</span><span class="is">${today}</span></button>`;
  }
  return `<div class="sets"><div class="set-head"><span></span><span>Last time</span><span>Today</span></div>${html}</div>`;
}

function controls(e, ex) {
  if (editing == null && isDone(e)) {
    const next = S.active.entries.findIndex((x, i) => i > S.active.cur && !isDone(x));
    const pending = next < 0 ? S.active.entries.findIndex((x) => !isDone(x)) : next;
    return `<div class="done-box">${pending >= 0
      ? `<button class="btn primary" data-act="jump" data-i="${pending}">Next: ${esc(exOf(S.active.entries[pending].exId).name)}</button>`
      : '<button class="btn primary" data-act="finish">Finish workout</button>'}
      ${e.skipped ? '<button class="btn" data-act="unskip">Do it after all</button>' : `<button class="btn" data-act="extra-set">Add a set</button>`}</div>`;
  }
  const d = e.draft;
  const weight = loaded(e) ? `<div class="stepper"><button data-act="weight" data-d="-1" aria-label="Less weight">${icon('minus')}</button>
      <button class="value" data-act="pick-weight"><b${d.w == null ? ' class="unset"' : ''}>${d.w == null ? 'Set weight' : esc(weightText(ex, d.w, false))}</b><small>${d.w == null ? '' : ex.equip === 'bodyload' || (ex.equip === 'heels' && d.w === 0) ? '' : 'kg'}</small></button>
      <button data-act="weight" data-d="1" aria-label="More weight">${icon('plus')}</button></div>
      <p class="hint">${d.w == null ? '&nbsp;' : esc(setupHint(ex, d.w, eq())) || '&nbsp;'}</p>` : '';
  const reps = `<div class="stepper"><button data-act="reps" data-d="-1" aria-label="Fewer">${icon('minus')}</button>
      <button class="value" data-act="pick-reps"><b>${d.reps ?? 0}</b><small>${repsLabel(e)}</small></button>
      <button data-act="reps" data-d="1" aria-label="More">${icon('plus')}</button></div>`;
  const i = setIndex(e);
  const cap = e.caps?.[i] ?? e.caps?.[e.caps.length - 1];
  const verb = editing != null ? 'Update' : 'Save';
  const rate = e.caps
    ? `<div class="rate"><p id="rate-label">Tap the effort to ${verb.toLowerCase()} set ${i + 1}</p><div class="rpe" role="group" aria-labelledby="rate-label">${[6, 7, 8, 9, 10].map((n) => `<button data-act="log" data-rpe="${n}" class="${n > cap ? 'over' : n === cap ? 'goal' : ''}"><b>${n}</b><small>${LEFT[n]}</small></button>`).join('')}</div></div>`
    : `<button class="btn primary" data-act="log">${verb} set ${i + 1}</button>`;
  const edit = editing != null
    ? '<div class="two"><button class="btn small" data-act="delete-set">Delete set</button><button class="btn small" data-act="cancel-edit">Cancel</button></div>'
    : e.caps ? '<button class="link" data-act="log">Save without RPE</button>' : '';
  return `${weight}${reps}${rate}${edit}`;
}

export const restBar = (e) => {
  const left = restLeft();
  if (left != null && left > 0) {
    return `<div class="rest on" id="rest"><i id="rest-fill" style="width:${(left / S.active.rest.total) * 100}%"></i><span>Rest</span><b id="rest-time">${mmss(left)}</b><button data-act="rest-less" aria-label="15 seconds less">−15</button><button data-act="rest-more" aria-label="15 seconds more">+15</button><button data-act="rest-stop">Skip</button></div>`;
  }
  if (left != null) return '<div class="rest over" id="rest"><b>Rest is over</b><button data-act="rest-stop">OK</button></div>';
  return e.rest ? `<div class="rest" id="rest"><span>Rest ${mmss(e.rest)}, starts when you save</span><button data-act="rest-start">Start now</button></div>` : '<div class="rest" id="rest"></div>';
};

export function train() {
  const a = S.active;
  if (!a) return `${topBar('No workout open')}<p class="empty">Start one from Home.</p><button class="btn primary" data-act="go" data-to="home">Go to Home</button>`;
  const e = cur();
  const ex = exOf(e.exId);
  const slot = slotOf(e.slotId);
  const stall = !e.sets.length && stallOf(e);
  const first = a.cur === 0 && !e.sets.length && dayOf(a.dayId)?.warmup.length;
  return `<div class="train"><header class="top"><button class="round" data-act="go" data-to="home" aria-label="Back to Home, the workout stays open">${icon('down')}</button>
    <button class="where" data-act="exercise-list"><b>${a.cur + 1} of ${a.entries.length}</b>${icon('list')}</button><button class="round" data-act="discard" aria-label="Discard workout">${icon('trash')}</button><button class="pill finish" data-act="finish">Finish</button></header>
  <div class="segs" aria-hidden="true">${a.entries.map((x, i) => `<i class="${i === a.cur ? 'cur' : isDone(x) ? 'ok' : ''}"></i>`).join('')}</div>
  <div class="train-main">
    <div class="name"><h1>${esc(ex.name)}</h1><button class="round small" data-act="swap" aria-label="Swap exercise">${icon('swap')}</button></div>
    <p class="presc">${plural(e.planned, 'set')}, ${rangeText(e)}${e.caps ? `, ${rpeText(e.caps)}` : ''}${e.optional ? ' (optional)' : ''}</p>
    ${e.reason ? `<p class="reason ${e.change}">${['up', 'down'].includes(e.change) ? changeMark(e.change) : ''}${esc(e.reason)}</p>` : ''}
    ${stall ? `<button class="notice" data-act="stall"><b>No progress in ${plural(stall.sessions, 'session')}</b><span>See what to check.</span></button>` : ''}
    ${first ? '<button class="notice" data-act="warmup"><b>Warm-up</b><span>Do this before the first set.</span></button>' : ''}
    <div class="sets-wrap">${rows(e, ex)}${ex.equip === 'cable' ? stackDrawing(ex, e.draft.w) : ''}</div>
    ${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}
    ${e.optional && !e.sets.length && !e.skipped ? '<button class="link" data-act="skip">Skip this one today</button>' : ''}
    ${slot?.alts?.length && !e.sets.length ? `<button class="link" data-act="swap">Or do ${esc([slot.ex, ...slot.alts].filter((x) => x !== e.exId).map((x) => exOf(x).name).join(', '))}</button>` : ''}
  </div>
  <div class="train-foot">${controls(e, ex)}${restBar(e)}</div></div>`;
}

function listSheet() {
  const a = S.active;
  openSheet(`${sheetHead('This workout')}<div class="list">${a.entries.map((e, i) => `<div class="row${i === a.cur ? ' cur' : ''}"><button class="grow" data-act="jump" data-i="${i}"><b>${esc(exOf(e.exId).name)}</b><small>${e.skipped ? 'Skipped' : `${e.sets.length} of ${total(e)} sets`}</small></button>
    <button class="round small" data-act="move" data-i="${i}" data-d="-1" aria-label="Move up" ${i ? '' : 'disabled'}>${icon('up2')}</button><button class="round small" data-act="move" data-i="${i}" data-d="1" aria-label="Move down" ${i < a.entries.length - 1 ? '' : 'disabled'}>${icon('down2')}</button></div>`).join('')}</div>
    <button class="btn primary" data-act="finish">Finish workout now</button><button class="btn" data-act="add-exercise">Add an exercise</button><button class="btn" data-act="${cur().skipped ? 'unskip' : 'skip'}">${cur().skipped ? 'Do' : 'Skip'} ${esc(exOf(cur().exId).name)}</button><button class="btn danger" data-act="discard">Discard workout</button>`);
}

function rebuild(entry, exId, slotId) {
  // Rep range of the new exercise: from the slot when it is one of its alternatives, else from where the routine uses it.
  const slot = slotOf(slotId);
  const known = S.routine.days.flatMap((d) => d.slots).find((s) => s.ex === exId || s.alts?.includes(exId));
  const base = slot && (slot.ex === exId || slot.alts?.includes(exId)) ? slot
    : known ? { ...known, id: slotId, sets: entry?.planned ?? known.sets }
      : { id: slotId, sets: entry?.planned ?? 3, lo: entry?.lo ?? 10, hi: entry?.hi ?? 12, rpe: [8, 9], rpeLast: 9, rest: entry?.rest || 90, note: '', optional: false };
  return newEntry({ ...base, alts: [] }, exId);
}

const refresh = () => { save('active'); app.render(); };
function show(i) { editing = null; S.active.cur = i; closeSheet(); refresh(); window.scrollTo(0, 0); }

export const trainActions = {
  weight(d) { const e = cur(); e.draft.w = nudge(exOf(e.exId), e.draft.w, +d.d, eq()); refresh(); },
  reps(d) { const e = cur(); e.draft.reps = Math.max(0, (e.draft.reps ?? 0) + repsStep(e) * +d.d); refresh(); },
  async 'pick-weight'() {
    const e = cur();
    if (editing == null && isDone(e)) return;
    const w = await weightSheet(exOf(e.exId), e.draft.w);
    if (w != null) { e.draft.w = w; refresh(); }
  },
  async 'pick-reps'() {
    const e = cur();
    const n = await numberSheet(repsLabel(e)[0].toUpperCase() + repsLabel(e).slice(1), e.draft.reps, { max: 600 });
    if (n != null) { e.draft.reps = n; refresh(); }
  },
  async log(d) {
    unlockSound();
    const e = cur();
    if (loaded(e) && e.draft.w == null) { await trainActions['pick-weight'](); return; }
    if (!e.draft.reps) { toast(`Set the ${repsLabel(e)} first.`); return; }
    const set = { w: loaded(e) ? e.draft.w : null, reps: e.draft.reps, rpe: d.rpe ? +d.rpe : null, t: Date.now() };
    if (editing != null) {
      e.sets[editing] = { ...set, t: e.sets[editing].t };
      editing = null;
    } else {
      e.sets.push(set);
      const allDone = S.active.entries.every(isDone);
      if (e.rest && !allDone) startRest(e.rest); else S.active.rest = null;
    }
    e.draft = { w: set.w ?? e.draft.w, reps: nextReps(e, set) };
    refresh();
  },
  'edit-set'(d) { const e = cur(); editing = +d.i; const s = e.sets[editing]; e.draft = { w: s.w, reps: s.reps }; app.render(); },
  'cancel-edit'() { const e = cur(); const s = e.sets[editing]; editing = null; e.draft = { w: s.w, reps: nextReps(e, s) }; refresh(); },
  'delete-set'() { const e = cur(); const [s] = e.sets.splice(editing, 1); editing = null; e.draft = { w: s.w, reps: s.reps }; refresh(); },
  'extra-set'() { const e = cur(); e.extra = total(e) - e.planned + 1; e.draft.reps ||= e.sets[e.sets.length - 1]?.reps; refresh(); },
  jump: (d) => show(+d.i),
  skip() { cur().skipped = true; const n = S.active.entries.findIndex((x, i) => i > S.active.cur && !isDone(x)); show(n < 0 ? S.active.cur : n); },
  unskip() { cur().skipped = false; closeSheet(); refresh(); },
  'exercise-list': listSheet,
  move(d) {
    const a = S.active, i = +d.i, j = i + +d.d, on = cur();
    [a.entries[i], a.entries[j]] = [a.entries[j], a.entries[i]];
    a.cur = a.entries.indexOf(on);
    refresh(); listSheet();
  },
  async swap() {
    const e = cur();
    if (e.sets.length) { toast('Sets are already logged here. Add another exercise instead.'); return; }
    const slot = slotOf(e.slotId);
    const alts = [slot?.ex, ...(slot?.alts ?? [])].filter((x) => x && x !== e.exId);
    const muscle = exOf(e.exId).primary;
    const similar = Object.values(S.routine.exercises).filter((x) => muscle && x.primary === muscle && x.id !== e.exId && !alts.includes(x.id)).map((x) => x.id);
    const id = await exerciseSheet('Swap for today', { first: [...alts, ...similar] });
    if (!id) return;
    if (slot && (slot.ex === id || slot.alts?.includes(id))) { S.settings.alt[slot.id] = id; save('settings'); }
    S.active.entries[S.active.cur] = { ...rebuild(e, id, e.slotId), optional: e.optional };
    refresh();
  },
  async 'add-exercise'() {
    const id = await exerciseSheet('Add for today');
    if (!id) return;
    S.active.entries.splice(S.active.cur + 1, 0, rebuild(null, id, `x${Date.now()}`));
    show(S.active.cur + 1);
  },
  warmup() { openSheet(`${sheetHead('Warm-up')}${stretchList(dayOf(S.active.dayId).warmup)}<button class="btn primary" data-act="close-sheet">Ready</button>`); },
  stall() { stallSheet(cur()); },
  async discard() {
    if (!S.active) return;
    const sets = S.active.entries.reduce((n, e) => n + e.sets.length, 0);
    const text = sets ? `${sets === 1 ? 'The set' : `The ${sets} sets`} you logged will be deleted. This cannot be undone.` : 'You have no sets logged. It will not appear in your history.';
    if (!(await confirmSheet('Discard this workout?', text, 'Discard workout', true))) return;
    editing = null;
    S.active = null; await save('active'); app.go('home'); toast('Workout discarded.');
  },
  async finish() {
    const a = S.active;
    if (!a) return;
    const missing = a.entries.filter((e) => !isDone(e) && !e.optional).length;
    const sets = a.entries.reduce((n, e) => n + e.sets.length, 0);
    if (!sets) {
      if (!(await confirmSheet('End this workout?', "You haven't saved any sets, so nothing goes to your history.", 'End workout'))) return;
    } else if (missing && !(await confirmSheet('Finish now?', `${plural(sets, 'set')} will be saved. Stopping early won't lower your next weights.`, 'Finish workout'))) return;
    editing = null;
    const w = await finishActive();
    if (w) app.go(`done/${w.id}`);
    else if (w === null) { app.go('home'); toast('Workout ended.'); }
  },
  'rest-start'() { unlockSound(); startRest(cur().rest); refresh(); },
  'rest-more'() { changeRest(15); app.render(); },
  'rest-less'() { changeRest(-15); app.render(); },
  'rest-stop'() { stopRest(); app.render(); },
  async 'stall-ok'(d) { await answerStall(d, true); },
  async 'stall-tired'(d) { await answerStall(d, false); },
};

function nextReps(e, s) {
  const goal = e.target.reps[e.sets.length] ?? e.target.reps[e.target.reps.length - 1];
  if (e.kind === 'max') return s.reps;
  return s.w === e.target.w && goal ? goal : s.reps;
}

let stallEntry = null;
function stallSheet(e) {
  stallEntry = e;
  openSheet(`${sheetHead('Check these first', exOf(e.exId).name)}<div class="checks">${[
    ['Sleep', 'Around 7 hours or more most nights'], ['Food', 'Enough protein, and not in a big deficit'],
    ['Technique', 'Same range and tempo as before'], ['Honest RPE', 'Was RPE 8 really 2 reps from failure?'],
  ].map(([a, b]) => `<label><input type="checkbox"><span><b>${a}</b><small>${b}</small></span></label>`).join('')}</div>
  <button class="btn primary" data-act="stall-ok">All fine, I recover well</button><button class="btn" data-act="stall-tired">I'm tired or getting weaker</button>`);
}
async function answerStall(_, ok) {
  const msg = await resolveStall(stallEntry, ok);
  closeSheet();
  if (S.active) {
    const i = S.active.entries.indexOf(stallEntry);
    const slot = slotOf(stallEntry.slotId);
    if (i >= 0 && slot && !stallEntry.sets.length) S.active.entries[i] = newEntry(slot, stallEntry.exId);
    save('active');
  }
  toast(msg); app.render();
}

export function done(id) {
  const w = S.workouts.find((x) => x.id === +id);
  if (!w) return topBar('Workout not found');
  const recs = allRecords(S.workouts, S.routine.exercises).filter((r) => r.workoutId === w.id);
  const day = dayOf(w.dayId);
  const nextRow = (e) => {
    const ex = exOf(e.exId);
    const slot = slotOf(e.slotId) ?? { id: e.slotId, sets: e.planned, lo: e.lo, hi: e.hi, rpe: e.rpe, rpeLast: e.rpeLast, rest: e.rest };
    const t = target({ ...slot, lo: e.lo, hi: e.hi }, e.exId, 'full');
    return `<div class="row"><span class="grow"><b>${esc(ex.name)}</b><small>${e.counts === false ? "Lighter session, so your next weight doesn't change." : esc(t.reason)}</small></span><span class="row-val">${changeMark(t.change)}${esc(targetText(ex, t))}</span></div>`;
  };
  return `<header class="done-head"><h1>${esc(w.name)} done</h1></header>
  <div class="stats"><div><b>${duration(workoutMinutes(w))}</b><span>time</span></div><div><b>${workoutSets(w)}</b><span>sets</span></div><div><b>${Math.round(workoutVolume(w, S.routine.exercises)).toLocaleString('en')}</b><span>kg lifted</span></div></div>
  ${recs.length ? `<h2>${plural(recs.length, 'new record')}</h2><div class="list">${recs.map((r) => `<div class="row"><span class="gold">${icon('trophy')}</span><span class="grow"><b>${esc(exOf(r.exId).name)}</b><small>${RECORD_NAMES[r.type]}</small></span><span class="row-val">${esc(setText(exOf(r.exId), r.set))}</span></div>`).join('')}</div>` : ''}
  <h2>Next time</h2><div class="list">${w.entries.map(nextRow).join('')}</div>
  ${day?.cooldown.length ? `<details class="card fold"><summary>Stretches <small>${day.cooldown.length}, 30 s each</small></summary>${stretchList(day.cooldown)}</details>` : ''}
  <div class="sticky"><button class="btn primary" data-act="go" data-to="home">Done</button></div>`;
}
export const resetEditing = () => { editing = null; };
