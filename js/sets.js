// Rules for the sets of the open workout. No screen here: the workout screen and the phone's notification share them.
import { S, exOf, eq } from './store.js';
import { warmSets, WARM_UPS } from './progression.js';
import { startRest } from './timer.js';

/** extra: sets added today, or taken away when it is below zero. The routine doesn't change. */
export const total = (e) => Math.max(e.planned + (e.extra ?? 0), e.sets.length);
export const isDone = (e) => e.skipped || e.sets.length >= total(e);
/** Warm-up sets still to do. Once a real set is logged, the warm-up is over. */
export const warmLeft = (e) => (e.sets.length ? 0 : Math.max(0, (e.warmPlan?.length ?? 0) - (e.warm?.length ?? 0)));
export const loaded = (e) => e.kind === 'load' || e.kind === 'distance';
/** No weight known yet: ask for the one of the real sets, and work out the warm-up from it. */
export const needsWorkWeight = (e) => warmLeft(e) > 0 && e.draft.w == null;
export const restAfter = (e, warming = warmLeft(e) > 0) => (warming ? Math.min(60, e.rest) : e.rest);

export function nextReps(e, s) {
  const goal = e.target.reps[e.sets.length] ?? e.target.reps[e.target.reps.length - 1];
  if (e.kind === 'max') return s.reps;
  return s.w === e.target.w && goal ? goal : s.reps;
}

/** What to do next: a warm-up set, the first real set, or one after the last. */
export function nextDraft(e) {
  if (warmLeft(e)) {
    const i = e.warm?.length ?? 0;
    return { w: e.warmPlan[i].w, reps: e.warmPlan[i].reps };
  }
  const s = e.sets[e.sets.length - 1];
  return s ? { w: s.w, reps: nextReps(e, s) } : { w: e.workW ?? e.target.w, reps: e.target.reps[0] ?? 0 };
}

/** A failure set is a real set like the others, with an F. Nothing was left, so its effort is 10. */
export const asFailure = (e, set) => ({ ...set, rpe: e.caps ? 10 : null, fail: true });

/** e.fails marks failure sets by position, also the ones still to do. */
function insertMark(e, i, fail) {
  e.fails ??= [];
  while (e.fails.length < i) e.fails.push(false);
  e.fails.splice(i, 0, fail);
}
const placeByTime = (list, s) => { const i = list.findIndex((x) => x.t > s.t); return i < 0 ? list.length : i; };

/** Takes a set away for today, done or still to do. One real set always stays. Returns what brings it back. */
export function removeSet(e, i, warm) {
  if (warm) {
    const [plan] = e.warmPlan.splice(i, 1); // deleted on purpose, so don't ask for it again
    const [s] = e.warm?.splice(i, 1) ?? [];
    return () => { e.warmPlan.splice(i, 0, plan); if (s) e.warm.splice(i, 0, s); };
  }
  const n = total(e), fail = !!e.fails?.[i];
  const [s] = e.sets.splice(i, 1);
  e.fails?.splice(i, 1);
  e.extra = Math.max(1, n - 1) - e.planned;
  const gone = n - total(e);
  return () => {
    const back = total(e) + gone;
    if (s) e.sets.splice(i, 0, s);
    insertMark(e, i, fail);
    e.extra = back - e.planned;
  };
}

/** A set still to do can only become a warm-up before the first real set: after it, the warm-up is over. */
export const canWarm = (e, i, warm) => warm || i < e.sets.length || !e.sets.length;

/** Makes a set a warm-up (warm), a real one (set) or a failure set (fail). Returns where a saved real set is now. */
export function setType(e, i, warm, type) {
  const n = total(e);
  e.warm ??= []; e.warmPlan ??= [];
  if (type === 'warm') {
    if (warm || !canWarm(e, i, warm)) return null;
    const [s] = e.sets.splice(i, 1);
    if (s) {
      const { fail, ...set } = s, at = placeByTime(e.warm, s);
      e.warm.splice(at, 0, { ...set, rpe: null });
      e.warmPlan.splice(at, 0, { pct: WARM_UPS[1][0].pct, w: s.w, reps: s.reps });
    } else {
      const w = e.workW ?? e.target.w;
      e.warmPlan.push(warmSets({ warm: WARM_UPS[1] }, exOf(e.exId), w, eq())[0] ?? { pct: 100, w, reps: e.target.reps[0] ?? 0 });
    }
    e.fails?.splice(i, 1);
    e.extra = Math.max(1, n - 1) - e.planned;
    return null;
  }
  let at = i;
  if (warm) {
    const [s] = e.warm.splice(i, 1);
    e.warmPlan.splice(i, 1);
    at = s ? placeByTime(e.sets, s) : 0;
    if (s) e.sets.splice(at, 0, s);
    insertMark(e, at, false);
    e.extra = n + 1 - e.planned;
  }
  (e.fails ??= [])[at] = type === 'fail';
  const s = e.sets[at];
  if (!s) return null;
  if (type === 'fail') e.sets[at] = asFailure(e, s);
  else if (s.fail) { delete s.fail; s.rpe = null; }
  return at;
}

/** Adds a new set, a warm-up one while there are any left, and prepares the next. Returns its rest: none after the last set of the workout. */
export function addSet(entries, e, set) {
  const rest = restAfter(e);
  if (warmLeft(e)) {
    (e.warm ??= []).push(set);
    e.draft = nextDraft(e);
    return rest;
  }
  e.sets.push(e.fails?.[e.sets.length] ? asFailure(e, set) : set);
  e.draft = { w: set.w ?? e.draft.w, reps: nextReps(e, set) };
  return entries.every(isDone) ? 0 : rest;
}

/** The same in the open workout. The rest counts from set.t. The caller saves. */
export function logSet(e, set) {
  const rest = addSet(S.active.entries, e, set);
  if (rest) startRest(rest, set.t); else S.active.rest = null;
}
