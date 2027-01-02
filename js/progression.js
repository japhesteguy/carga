// Automatic progressive overload. Pure functions: history in, next target out.
// The state is always replayed from the full history, so correcting a past set
// corrects every later target.
import { stepUp, stepDown, isBigStep, floorTo, weightText, DEFAULT_EQUIPMENT } from './equipment.js';

const DAY = 86400000;
export const EXTRA_REPS = 3;   // reps past the top before a big jump, and allowed under the minimum after it
export const VOLUME_LIMIT = 18; // weekly sets per muscle above which no more sets are suggested

/** An exercise with the same rep range shares one progression across days. */
export const trackKey = (exId, lo, hi) => `${exId}|${lo ?? 'max'}-${hi ?? 'max'}`;

/** 00:00 on the day the block starts. */
export function blockStart(block) {
  const [y, m, d] = block.start.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** 00:00 on the first day of the week that contains t. Weeks begin on the weekday the block starts on. */
export function weekStart(t, block) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - new Date(blockStart(block)).getDay() + 7) % 7));
  return d.getTime();
}

/** Week number and phase inside the training block. */
export function blockWeek(block, t) {
  const week = Math.round((weekStart(t, block) - blockStart(block)) / (7 * DAY)) + 1;
  const total = block.phases.length;
  const inside = week >= 1 && week <= total;
  return { week, total, inside, phase: inside ? block.phases[week - 1] : 'full' };
}

/** Warm-up sets by how many there are: share of the working weight, and reps. */
export const WARM_UPS = [[], [[50, 10]], [[50, 10], [70, 5]], [[40, 10], [60, 6], [80, 3]], [[40, 10], [55, 6], [70, 4], [85, 2]]]
  .map((list) => list.map(([pct, reps]) => ({ pct, reps })));

/** Weight and reps of each warm-up set of a slot, for a working weight of w. */
export function warmSets(slot, ex, w, eq = DEFAULT_EQUIPMENT) {
  if (ex.kind !== 'load') return [];
  const weight = (pct) => {
    if (w == null) return null;
    if (ex.equip === 'heels') return 0;
    // Bodyweight lifts: no added weight, or more help from the machine.
    if (ex.equip === 'bodyload') return w < 0 ? floorTo(ex, w * (2 - pct / 100), eq) : 0;
    return floorTo({ ...ex, dial: false }, (w * pct) / 100, eq); // the pin is enough to warm up
  };
  return (slot.warm ?? []).map(({ pct, reps }) => ({ pct, w: weight(pct), reps }));
}

/** What the slot asks for this week: sets and the RPE ceiling of each. */
export function prescribe(slot, phase, halved = false) {
  let sets = slot.sets;
  let caps = null;
  if (phase === 'calibration' && sets >= 4) sets -= 1;
  if (phase === 'deload' || halved) sets = Math.ceil(slot.sets / 2);
  if (slot.rpe) {
    const [, high] = slot.rpe;
    caps = Array.from({ length: sets }, (_, i) => (i === sets - 1 ? slot.rpeLast ?? high : high));
    if (phase === 'calibration') caps = caps.map(() => 7);
    if (phase === 'deload') caps = caps.map(() => 6);
  }
  const skip = phase === 'deload' && slot.kind === 'max';
  return { sets: skip ? 0 : sets, caps, skip, counts: phase !== 'deload' };
}

/** Top of the range at this weight, stretched when the next weight is a big jump. */
export function topReps(ex, lo, hi, w, eq) {
  if (ex.equip === 'heels' && w === 0) return Math.max(20, hi);
  if (ex.kind !== 'load' || ex.compound || w == null) return hi;
  return isBigStep(ex, w, stepUp(ex, w, eq)) ? hi + EXTRA_REPS : hi;
}

function mainWeight(sets) {
  const count = new Map();
  for (const s of sets) count.set(s.w, (count.get(s.w) || 0) + 1);
  return [...count].reduce((best, cur) => (cur[1] >= best[1] ? cur : best))[0];
}

const START = { w: null, targets: null, topStreak: 0, lowStreak: 0, grace: 0, restBonus: 0, change: 'start', reason: '' };

/** One finished session of an exercise turns the previous state into the next. */
export function advance(prev, session, ex, eq = DEFAULT_EQUIPMENT) {
  const { lo, hi, caps, planned } = session;
  const sets = session.sets;
  if (!sets.length) return prev;

  if (ex.kind === 'max') {
    const best = Math.max(prev.best || 0, ...sets.map((s) => s.reps));
    return { ...prev, best, w: null, targets: [best + 1], change: 'same', reason: `Your best is ${best}. Beat it.` };
  }
  if (ex.kind === 'time') {
    const done = sets.length >= planned && sets.every((s) => s.reps >= hi);
    return { ...START, targets: sets.map(() => hi), change: 'same', reason: done ? 'Goal reached. Keep it.' : 'Work up to the full time on every set.' };
  }

  const unit = ex.kind === 'distance' ? 'm' : 'reps';
  const inc = ex.kind === 'distance' ? 5 : 1;
  const slack = ex.kind === 'distance' ? 10 : EXTRA_REPS;
  const w = mainWeight(sets);
  const reps = sets.map((s) => s.reps);
  const n = sets.length;
  const mixed = sets.some((s) => s.w !== w);
  const top = topReps(ex, lo, hi, w, eq);
  const sameWeight = prev.w != null && prev.lastW === w;
  const jumped = prev.lastW != null && isBigStep(ex, prev.lastW, w);
  const grace = jumped ? 2 : sameWeight ? prev.grace : 0;
  const min = grace > 0 ? lo - slack : lo;
  const topStreak = sameWeight ? prev.topStreak : 0;
  const lowStreak = sameWeight ? prev.lowStreak : 0;
  const base = { ...START, lastW: w, grace: Math.max(0, grace - 1), w };
  const text = (kg) => weightText(ex, kg);

  const lower = (reason) => {
    const down = stepDown(ex, w, eq);
    if (down == null) {
      return { ...base, targets: reps.map((r) => Math.max(lo, r)), change: 'same', reason: `${reason} This is the lightest available, so stay and build reps.` };
    }
    return { ...base, w: down, grace: 0, targets: reps.map((r) => Math.min(hi, Math.max(lo, r + 2 * inc))), change: 'down', from: w, reason };
  };

  // 1. Too heavy
  const low = reps.map((r) => r < min);
  const lowCount = low.filter(Boolean).length;
  if (low[0] || lowCount * 2 >= n) return lower(`Down from ${text(w)}: reps fell below ${min}.`);

  // 2. Only later sets fell short
  if (lowCount) {
    if (lowStreak + 1 >= 2) return lower(`Down from ${text(w)}: later sets fell below ${min} twice in a row.`);
    return { ...base, lowStreak: lowStreak + 1, restBonus: 30, targets: reps.map((r) => Math.max(lo, r)), change: 'same', reason: `Same weight. Rest 30 s longer so the last sets reach ${lo}.` };
  }

  // 3. In range but harder than planned
  const over = sets.findIndex((s, i) => caps && s.rpe != null && s.rpe > (caps[i] ?? caps[caps.length - 1]));
  if (over >= 0) {
    const cap = caps[over] ?? caps[caps.length - 1];
    return { ...base, targets: reps, change: 'same', reason: `Same weight and ${unit} until set ${over + 1} feels like RPE ${cap} or less.` };
  }

  // 4. Every set at the top
  if (reps.every((r) => r >= top)) {
    const targets = reps.map(() => top);
    if (n < planned) return { ...base, topStreak, targets, change: 'same', reason: `Finish all ${planned} sets at ${top} to move up.` };
    if (mixed) return { ...base, targets, change: 'same', reason: `Use one weight for every set to move up.` };
    if (caps && sets.some((s) => s.rpe == null)) return { ...base, topStreak, targets, change: 'same', reason: 'Top of the range. Log RPE on every set to move up.' };
    const next = stepUp(ex, w, eq);
    if (next == null) return { ...base, topStreak: topStreak + 1, targets, change: 'same', reason: 'Heaviest weight available. Slow the lowering down.' };
    if (topStreak + 1 < 2) return { ...base, topStreak: topStreak + 1, targets, change: 'confirm', reason: `All sets at ${top}. Repeat once, then go to ${text(next)}.` };
    const big = isBigStep(ex, w, next);
    return {
      ...base, w: next, targets: reps.map(() => lo), change: 'up', from: w,
      reason: `Up from ${text(w)}: every set at ${top} twice in a row.${big ? ` It's a big jump, so ${lo - slack} ${unit} is fine at first.` : ''}`,
    };
  }

  // 5. In range: add reps
  const targets = reps.map((r) => Math.min(r + inc, top));
  const stretch = top > hi && reps.every((r) => r >= hi) && ex.equip !== 'heels';
  return {
    ...base, targets, change: 'same',
    reason: stretch ? `The next weight is a big jump, so build to ${top} first.` : `Same weight, ${inc === 1 ? 'one more rep' : `${inc} m more`} on each set below ${top}.`,
  };
}

/** All finished sessions of one progression, oldest first. */
export function trackSessions(workouts, exId, lo, hi) {
  const key = trackKey(exId, lo, hi);
  const out = [];
  for (const wk of workouts) {
    for (const e of wk.entries) {
      if (e.exId === exId && e.sets.length && trackKey(e.exId, e.lo, e.hi) === key) out.push({ ...e, start: wk.start });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Sets added on the day count as work done, not as a test of the weight. Workouts from before they were marked stay as they were. */
const withoutExtra = (s) => (s.extra > 0 ? { ...s, sets: s.sets.slice(0, s.planned) } : s);

export function replay(sessions, ex, eq) {
  return sessions.filter((s) => s.counts !== false).reduce((st, s) => advance(st, ex.kind === 'max' ? s : withoutExtra(s), ex, eq), START);
}

export const oneRepMax = (w, reps) => (w > 0 && reps > 0 ? w * (1 + reps / 30) : 0);

/** First target for a rep range you have not trained yet, from the same exercise in another range. */
function estimate(workouts, ex, lo, hi, eq) {
  if (ex.kind !== 'load' || ex.equip === 'bodyload' || ex.equip === 'heels') return null;
  const last = workouts.filter((wk) => wk.entries.some((e) => e.exId === ex.id && e.counts !== false && e.sets.some((s) => s.w > 0)))
    .sort((a, b) => b.start - a.start)[0];
  if (!last) return null;
  const e = last.entries.find((x) => x.exId === ex.id && x.sets.some((s) => s.w > 0));
  const max = Math.max(...e.sets.map((s) => oneRepMax(s.w, s.reps + (s.rpe != null ? 10 - s.rpe : 0))));
  const w = floorTo(ex, max / (1 + (hi + 1) / 30), eq);
  return { ...START, w, targets: [lo], change: 'estimate', reason: `Estimated from your ${e.lo}–${e.hi} rep sets. Adjust it if needed.` };
}

/**
 * Next target for a slot: weight, reps per set, rest, and why.
 * slot.start is a weight the plan sets by hand. It rules until the exercise is trained once after `since`, the block start.
 */
export function nextTarget({ workouts, ex, slot, eq, phase = 'full', halved = false, since = 0 }) {
  const plan = prescribe({ ...slot, kind: ex.kind }, phase, halved);
  const sessions = trackSessions(workouts, ex.id, slot.lo, slot.hi);
  let st = replay(sessions, ex, eq);
  if (slot.start && ex.id === slot.ex && !sessions.some((s) => s.start >= since && s.counts !== false)) {
    st = { ...START, best: st.best, w: slot.start.w, targets: [slot.start.reps], change: 'plan', reason: `Week 1 weight from your plan. ${slot.start.note ?? ''}`.trim() };
  }
  if (!st.targets) st = estimate(workouts, ex, slot.lo, slot.hi, eq) ?? st;
  const last = st.targets?.[st.targets.length - 1];
  const fallback = ex.kind === 'max' ? null : ex.kind === 'time' ? slot.hi : slot.lo;
  let reps = Array.from({ length: plan.sets }, (_, i) => st.targets?.[i] ?? last ?? fallback);
  let reason = st.reason;
  if (phase === 'deload' && ex.kind === 'load') {
    reps = reps.map(() => slot.lo);
    reason = 'Lighter week: same weight, half the sets, stop well before it gets hard.';
  }
  if (!sessions.length && st.change === 'start') {
    reason = ex.kind === 'max' ? 'As many as you can.' : ex.kind === 'time' ? '' : ex.equip === 'heels' ? 'Start with no weight.'
      : `First time here: pick a weight you can lift ${slot.lo}–${slot.hi} ${ex.kind === 'distance' ? 'm' : 'times'}.`;
  }
  const w = st.w ?? (ex.equip === 'heels' ? 0 : null);
  return { w, reps, plan, rest: slot.rest + st.restBonus, change: st.change, from: st.from, reason, best: st.best };
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function score(s) {
  const w = mainWeight(s.sets) ?? 0;
  const rpes = s.sets.filter((x) => x.rpe != null).map((x) => x.rpe);
  return { w, reps: avg(s.sets.map((x) => x.reps)), rpe: rpes.length ? avg(rpes) : null };
}

function better(a, b) {
  if (Math.abs(a.w - b.w) > 0.04) return a.w > b.w;
  if (Math.abs(a.reps - b.reps) > 0.01) return a.reps > b.reps;
  return a.rpe != null && b.rpe != null && a.rpe < b.rpe - 0.01;
}

/** No improvement over at least 3 sessions and 2 weeks. `since` skips a stall already dealt with. */
export function findStall(sessions, ex, since = 0) {
  if (ex.kind === 'max' || ex.kind === 'time') return null;
  const list = sessions.filter((s) => s.counts !== false && s.start > since).map(withoutExtra);
  if (list.length < 4) return null;
  let best = score(list[0]);
  let at = 0;
  list.forEach((s, i) => {
    const sc = score(s);
    if (i && better(sc, best)) { best = sc; at = i; }
  });
  const after = list.length - 1 - at;
  const days = (list[list.length - 1].start - list[at].start) / DAY;
  if (after < 3 || days < 13.5) return null;
  const strength = list.slice(-3).map((s) => avg(s.sets.map((x) => oneRepMax(x.w, x.reps) || x.reps)));
  const falling = strength[2] < strength[1] - 0.01 && strength[1] < strength[0] - 0.01;
  return { sessions: after, days: Math.round(days), falling };
}
