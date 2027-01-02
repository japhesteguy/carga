// Rules for the sets of the open workout. No screen here: the workout screen and the phone's notification share them.
import { S } from './store.js';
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

/** Adds a new set, a warm-up one while there are any left, and prepares the next. Returns its rest: none after the last set of the workout. */
export function addSet(entries, e, set) {
  const rest = restAfter(e);
  if (warmLeft(e)) {
    (e.warm ??= []).push(set);
    e.draft = nextDraft(e);
    return rest;
  }
  e.sets.push(set);
  e.draft = { w: set.w ?? e.draft.w, reps: nextReps(e, set) };
  return entries.every(isDone) ? 0 : rest;
}

/** The same in the open workout. The rest counts from set.t. The caller saves. */
export function logSet(e, set) {
  const rest = addSet(S.active.entries, e, set);
  if (rest) startRest(rest, set.t); else S.active.rest = null;
}
