// App state in memory, mirrored to IndexedDB after every change.
import * as db from './db.js';
import { DEFAULT_EQUIPMENT, upgradeGym, floorTo } from './equipment.js';
import { blockWeek, blockStart, nextTarget, warmSets, trackKey, trackSessions, findStall, weekStart, VOLUME_LIMIT } from './progression.js';
import { muscleSets } from './stats.js';
import { checkFile, ID, dayText, dayNumber, nextWeekday } from './draft.js';

const DAY = 86400000;
const DEFAULT_SETTINGS = { equipment: DEFAULT_EQUIPMENT, sound: true, alt: {}, lastBackup: 0, firstUse: 0 };
const DEFAULT_ADJUST = { halved: {}, stallAck: {} };

/**
 * library: every exercise Carga knows, by id. The routine keeps its own copy of the ones it uses.
 * settings.setup: the step of the first setup to show, only until it ends. settings.lang: es or en, missing on phones from before it existed.
 */
export const S = { library: {}, routine: null, settings: null, adjust: null, workouts: [], active: null };
/** The router fills these in, so views can call them without importing it. saved(what) runs after each change is on disk. */
export const app = { render() {}, go() {}, saveFailed() {}, saved() {} };

const withIds = (r) => { for (const [id, e] of Object.entries(r.exercises)) e.id = id; return r; };
const copy = (x) => JSON.parse(JSON.stringify(x));

/** A routine without days means there is none yet. */
export const emptyRoutine = () => ({ version: 0, name: '', block: { start: dayText(new Date(Date.now())), phases: ['full', 'full', 'full', 'full'] }, exercises: {}, days: [] });
export const hasRoutine = () => S.routine.days.length > 0;

export async function load() {
  const [library, routine, settings, adjust, active, workouts] = await Promise.all([
    fetch('data/exercises.json').then((r) => r.json()),
    db.getKV('routine'), db.getKV('settings'), db.getKV('adjust'), db.getKV('active'), db.getWorkouts(),
  ]);
  S.library = Object.fromEntries(Object.entries(library).map(([id, e]) => [id, { id, ...e }]));
  S.routine = withIds(routine ?? emptyRoutine());
  const isNew = !routine && !settings && !active && !workouts.length;
  S.settings = { ...DEFAULT_SETTINGS, ...(isNew ? { setup: 'welcome', lang: navigator.language?.startsWith('es') ? 'es' : 'en' } : settings), equipment: copy(settings ? upgradeGym(settings.equipment) : DEFAULT_EQUIPMENT) };
  S.adjust = { ...DEFAULT_ADJUST, ...adjust };
  S.active = active ?? null;
  S.workouts = workouts.sort((a, b) => a.start - b.start);
  if (!S.settings.firstUse) { S.settings.firstUse = Date.now(); await save('settings'); }
}

/** what: routine, settings, adjust or active */
export async function save(what) {
  try { await db.setKV(what, copy(S[what])); } catch (e) { console.error(e); app.saveFailed(); return; }
  app.saved(what);
}
export async function saveWorkout(w) {
  try { await db.putWorkout(copy(w)); } catch (e) { console.error(e); app.saveFailed(); return; }
  app.saved('workouts');
}
export async function removeWorkout(id) {
  await db.deleteWorkout(id);
  S.workouts = S.workouts.filter((w) => w.id !== id);
  app.saved('workouts');
}

export const exs = () => S.routine.exercises;
export const exOf = (id) => S.routine.exercises[id] ?? { id, name: id, equip: 'bodyweight', kind: 'load', primary: null, secondary: [], mult: 1 };
export const eq = () => S.settings.equipment;
/** The name of a library exercise in the language of this phone. */
export const libraryName = (e) => (S.settings.lang === 'en' ? e.en : e.name);
/** Copies an exercise of the library into the routine, so its history never depends on the library. */
export async function adopt(id) {
  if (exs()[id] || !S.library[id]) return;
  const { en, gif, similar, ...ex } = S.library[id];
  exs()[id] = { ...copy(ex), name: libraryName(S.library[id]) };
  await save('routine');
}
/** Sets and reps for an exercise the routine has never used. */
export function defaultSlot(ex) {
  const [lo, hi] = { max: [null, null], time: [30, 30], distance: [30, 40] }[ex.kind] ?? [10, 12];
  const rated = !['max', 'time'].includes(ex.kind);
  return { sets: 3, lo, hi, rpe: rated ? [8, 9] : null, rpeLast: rated ? 9 : null, rest: 90, note: '' };
}
export const dayOf = (id) => S.routine.days.find((d) => d.id === id);
export const phaseNow = (t = Date.now()) => blockWeek(S.routine.block, t);
export const chosenEx = (slot) => (slot.alts?.includes(S.settings.alt[slot.id]) ? S.settings.alt[slot.id] : slot.ex);
export const isHalved = (slotId) => (S.adjust.halved[slotId] ?? 0) > Date.now();

export function target(slot, exId = chosenEx(slot), phase = phaseNow().phase) {
  return nextTarget({ workouts: S.workouts, ex: exOf(exId), slot, eq: eq(), phase, halved: isHalved(slot.id), since: blockStart(S.routine.block) });
}

/** Days finished since this training week began. Day ids repeat between routines, so the workout must also have an exercise of the day. */
export function doneThisWeek(now = Date.now()) {
  const from = weekStart(now, S.routine.block);
  const ofDay = (w) => w.entries.some((e) => dayOf(w.dayId)?.slots.some((s) => s.ex === e.exId || s.alts?.includes(e.exId)));
  return new Set(S.workouts.filter((w) => w.start >= from && w.start <= now && ofDay(w)).map((w) => w.dayId));
}

/** The day to open on: today's, or on a rest day the first one still pending. */
export function suggestedDay(now = Date.now()) {
  const wd = new Date(now).getDay();
  const today = S.routine.days.find((d) => d.weekday === wd);
  const done = doneThisWeek(now);
  return { today, day: today ?? S.routine.days.find((d) => !done.has(d.id)) ?? S.routine.days[0] };
}

export function newEntry(slot, exId = chosenEx(slot)) {
  const ex = exOf(exId);
  const t = target(slot, exId);
  const warmPlan = warmSets(slot, ex, t.w, eq());
  return {
    slotId: slot.id, exId, kind: ex.kind, lo: slot.lo, hi: slot.hi, rpe: slot.rpe, rpeLast: slot.rpeLast, caps: t.plan.caps,
    planned: t.plan.sets, counts: t.plan.counts && !isHalved(slot.id), rest: t.rest, note: slot.note, optional: !!slot.optional,
    target: { w: t.w, reps: t.reps }, change: t.change, from: t.from ?? null, reason: t.reason,
    // Warm-up sets live apart from the real ones, so they never touch progression, records or volume.
    warmPlan, warm: [], draft: warmPlan.length ? { ...warmPlan[0] } : { w: t.w, reps: t.reps[0] ?? 0 }, sets: [], skipped: false,
  };
}

export async function startWorkout(dayId) {
  const day = dayOf(dayId);
  const { week, phase, inside } = phaseNow();
  S.active = {
    id: Date.now(), dayId, dayNumber: day.number, name: day.name, start: Date.now(), week: inside ? week : null, phase, cur: 0,
    entries: day.slots.map((s) => newEntry(s)).filter((e) => e.planned > 0), rest: null,
  };
  await save('active');
}

/** Moves the active workout to history. Returns it, or null when nothing was logged. */
export async function finishActive() {
  const a = S.active;
  const entries = a.entries.filter((e) => e.sets.length).map(({ draft, skipped, extra, fails, warmPlan, warm, workW, ...e }) => ({ ...e, ...(warm?.length && { warm }), ...(extra > 0 && { extra }) }));
  if (!entries.length) { S.active = null; await save('active'); return null; }
  const lastSet = Math.max(...entries.flatMap((e) => e.sets.map((s) => s.t)));
  const now = Date.now();
  // Forgot to press Finish: count until the last set instead.
  const end = now - lastSet > 20 * 60000 ? lastSet : now;
  const { rest, cur, seen, ...head } = a;
  const workout = { ...head, end, entries };
  try { await db.finishWorkout(copy(workout)); } catch (e) { console.error(e); app.saveFailed(); return undefined; }
  S.workouts.push(workout);
  S.workouts.sort((x, y) => x.start - y.start);
  S.active = null;
  app.saved('active'); app.saved('workouts');
  return workout;
}

export function stallOf(e) {
  const ex = exOf(e.exId);
  return findStall(trackSessions(S.workouts, e.exId, e.lo, e.hi), ex, S.adjust.stallAck[trackKey(e.exId, e.lo, e.hi)] ?? 0);
}

/** Planned weekly sets per muscle, without optional exercises. */
export const plannedSets = () => muscleSets(S.routine.days.flatMap((d) => d.slots).filter((s) => !s.optional), exs(), (s) => s.sets);
export const slotOf = (id) => S.routine.days.flatMap((d) => d.slots).find((s) => s.id === id);

/** Applies the answer to the stall checklist. Returns what was done, in words. */
export async function resolveStall(e, recovering) {
  const slot = slotOf(e.slotId);
  const ex = exOf(e.exId);
  S.adjust.stallAck[trackKey(e.exId, e.lo, e.hi)] = Date.now();
  let msg = 'Noted.';
  if (!recovering && slot) {
    S.adjust.halved[slot.id] = Date.now() + 8 * DAY;
    msg = 'Half the sets on this exercise for one week.';
  } else if (slot && ex.primary) {
    const total = plannedSets()[ex.primary]?.total ?? 0;
    if (total >= VOLUME_LIMIT) msg = `No extra set: this muscle already gets ${Math.round(total)} sets a week.`;
    else { slot.sets += 1; await save('routine'); msg = `Now ${slot.sets} sets.`; }
  }
  await save('adjust');
  return msg;
}

/** The next routine plus the exercises and equipment details already on this phone. */
function mergeRoutine(next) {
  const old = S.routine.exercises;
  const merged = { ...old };
  for (const [id, e] of Object.entries(copy(next.exercises))) {
    merged[id] = { ...e };
    for (const k of ['dial', 'cableShuffled', 'stack']) if (old[id]?.[k] !== undefined) merged[id][k] = old[id][k];
  }
  return withIds({ ...copy(next), exercises: merged });
}

/** The open workout under another routine. Ids repeat between routines, so it must not take another exercise's slot for its own. */
function detached(active, routine) {
  const slots = routine.days.flatMap((d) => d.slots);
  const mine = (e) => { const s = slots.find((x) => x.id === e.slotId); return s && (s.ex === e.exId || s.alts?.includes(e.exId)); };
  return { ...active, dayId: active.entries.some(mine) ? active.dayId : 'old', entries: active.entries.map((e, i) => (mine(e) ? e : { ...e, slotId: `old-${i}` })) };
}

/** A copy whose starting weights exist in this gym, and how many had to change. */
export function fitStarts(next) {
  const routine = copy(next), { exercises } = mergeRoutine(next);
  let changed = 0;
  for (const s of routine.days.flatMap((d) => d.slots)) {
    if (!s.start) continue;
    const w = floorTo(exercises[s.ex], s.start.w, eq());
    if (Math.abs(w - s.start.w) > 0.05) changed++;
    s.start.w = w;
  }
  return { routine, changed };
}

/** Switches to a new routine. Exercises keep their ids, so history and weights carry over. False if the phone couldn't save it: then nothing changes. */
export async function applyRoutine(next) {
  S.routine = mergeRoutine(next);
  S.settings.alt = {};
  delete S.settings.setup; // with a routine, the first setup is over
  S.adjust.halved = {};
  if (S.active) {
    S.active = detached(S.active, S.routine);
  }
  const { routine, settings, adjust, active } = S;
  const kv = { routine, settings, adjust, ...(active && { active }) };
  try { await db.addAll({ kv: copy(kv), workouts: [] }); } catch (e) { console.error(e); await load(); app.saveFailed(); return false; }
  for (const what of Object.keys(kv)) app.saved(what);
  return true;
}

// Days of a routine made here
/** Weekdays in the order people plan them, with Sunday last. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DEFAULT_NAME = /^(Day|Día) \d+$/;
const newDay = (id, number, weekday) => ({ id, number, name: `${S.settings.lang === 'en' ? 'Day' : 'Día'} ${number}`, weekday, slots: [], warmup: [], cooldown: [] });
export function routineFromDays(weekdays, today = new Date(Date.now())) {
  const days = WEEK.filter((w) => weekdays.includes(w)).map((w, i) => newDay(`d${i + 1}`, i + 1, w));
  return {
    ...emptyRoutine(), version: dayNumber(today), name: S.settings.lang === 'en' ? 'My routine' : 'Mi rutina', days,
    block: { start: dayText(nextWeekday(days[0].weekday, today)), phases: ['full', 'full', 'full', 'full'] },
  };
}
/** Puts a day where its weekday goes, and numbers them all. Days only called "Day 2" follow their number. */
function placeDay(day) {
  const list = S.routine.days.filter((d) => d !== day);
  if (day) { const i = list.findIndex((d) => WEEK.indexOf(d.weekday) > WEEK.indexOf(day.weekday)); list.splice(i < 0 ? list.length : i, 0, day); }
  list.forEach((d, i) => { d.number = i + 1; if (DEFAULT_NAME.test(d.name)) d.name = d.name.replace(/\d+$/, i + 1); });
  S.routine.days = list;
  return save('routine');
}
export async function addDay(weekday) {
  const day = newDay(`d${Date.now()}`, 1, weekday);
  await placeDay(day);
  return day.id;
}
export async function editDay(id, { name, weekday }) {
  const day = dayOf(id), moved = day.weekday !== weekday;
  Object.assign(day, { name, weekday });
  await (moved ? placeDay(day) : save('routine'));
}
export async function removeDay(id) {
  S.routine.days = S.routine.days.filter((d) => d.id !== id);
  await placeDay();
}

export async function endSetup() { delete S.settings.setup; await save('settings'); }

/** A routine file can come from anyone, so it gets every check. */
export function checkRoutine(r) {
  const [error] = checkFile(r).errors;
  if (error) throw new Error(error);
  return r;
}
/** A routine inside a backup was already in use: only what would break the app or the page is refused. */
function checkSavedRoutine(r) {
  const okWarm = (list) => list === undefined || (Array.isArray(list) && list.length <= 4
    && list.every((x) => typeof x?.pct === 'number' && typeof x.reps === 'number' && x.pct >= 0 && x.pct <= 100 && x.reps > 0));
  const okId = (id) => typeof id === 'string' && ID.test(id);
  const okSlot = (s) => s && okId(s.id) && r.exercises[s.ex] && s.sets > 0 && okWarm(s.warm);
  if (!r || typeof r.exercises !== 'object' || !Array.isArray(r.days) || !r.block?.start || !Array.isArray(r.block.phases)
    || !Object.keys(r.exercises).every(okId) || !r.days.every((d) => okId(d.id) && Array.isArray(d.slots) && d.slots.every(okSlot))) throw new Error('This is not a routine file.');
}

export function backupData() {
  return { app: 'carga', format: 1, date: new Date().toISOString(), routine: S.routine, settings: S.settings, adjust: S.adjust, active: S.active, workouts: S.workouts };
}
export function checkBackup(b) {
  if (b?.app !== 'carga' || b.format !== 1 || !Array.isArray(b.workouts)) throw new Error('This is not a backup from this app.');
  checkSavedRoutine(b.routine);
  const gym = b.settings?.equipment ?? {};
  const okList = (list) => list === undefined || (Array.isArray(list) && list.every(Number.isFinite));
  if (!okList(typeof gym.dial === 'boolean' ? [] : gym.dial) || ['machineStack', 'cableStack', 'cableLabels'].some((k) => !okList(gym[k]) || gym[k]?.length === 0)) throw new Error('The backup file is damaged.');
  const okSet = (s) => typeof s.reps === 'number' && (s.w == null || typeof s.w === 'number') && (s.rpe == null || typeof s.rpe === 'number');
  if (!b.workouts.every((w) => typeof w.id === 'number' && typeof w.start === 'number' && Array.isArray(w.entries) && w.entries.every((e) => Array.isArray(e.sets) && e.sets.every(okSet)
    && (e.warm === undefined || (Array.isArray(e.warm) && e.warm.every(okSet)))))) {
    throw new Error('The backup file is damaged.');
  }
  return b;
}
export async function restore(b) {
  const { setup, ...settings } = b.settings ?? {}; // whoever restores a backup is not new
  await db.replaceAll({ kv: { routine: b.routine, settings, adjust: b.adjust, active: b.active ?? null }, workouts: b.workouts });
  await load();
  app.saved('active'); app.saved('workouts');
}
const setsIn = (w) => w.entries.reduce((n, e) => n + e.sets.length, 0);
/** Something here that replacing everything would lose. */
export const hasLogs = () => S.workouts.length > 0 || (S.active != null && setsIn(S.active) > 0);

/** What adding a backup would do. A workout already on this phone wins over the same day in the backup. */
export function planMerge(b) {
  const date = (w) => new Date(w.start).toDateString();
  const here = S.active && setsIn(S.active) ? [...S.workouts, S.active] : S.workouts;
  const added = b.workouts.filter((w) => !here.some((x) => x.id === w.id || (x.dayId === w.dayId && date(x) === date(w))));
  return { added, newRoutine: b.routine.days.length > 0 && (!hasRoutine() || b.routine.version > S.routine.version) };
}

/** Adds a backup to what is on this phone. Settings and the open workout stay. */
export async function addBackup(b) {
  const { added, newRoutine } = planMerge(b);
  const { setup, ...settings } = S.settings;
  const kv = { settings: copy(settings) };
  if (newRoutine) {
    kv.routine = copy(mergeRoutine(b.routine));
    kv.settings.alt = {};
    kv.adjust = copy({ ...S.adjust, halved: {} });
    if (S.active) kv.active = setsIn(S.active) ? copy(detached(S.active, kv.routine)) : null; // opened with the old targets, nothing logged
  } else {
    // The routine here stays, but the workouts that arrive need the exercises it doesn't have.
    kv.routine = copy({ ...S.routine, exercises: { ...b.routine.exercises, ...S.routine.exercises } });
  }
  await db.addAll({ kv, workouts: copy(added) });
  await load();
  app.saved('active'); app.saved('workouts');
  return added.length;
}
export const backupDue = () => S.workouts.length > 0 && Date.now() - Math.max(S.settings.lastBackup, S.settings.firstUse) > 7 * DAY;
