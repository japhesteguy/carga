// Numbers for History and Progress, all derived from the logged workouts.
import { oneRepMax, trackSessions, replay, weekStart, blockStart, trackKey } from './progression.js';
import { weightText, fmt } from './equipment.js';

export const MUSCLES = {
  'chest': 'Chest', 'lats': 'Lats', 'mid-back': 'Mid back', 'front-delts': 'Front delts', 'side-delts': 'Side delts',
  'rear-delts': 'Rear delts', 'biceps': 'Biceps', 'triceps': 'Triceps', 'forearms': 'Forearms', 'abs': 'Abs',
  'obliques': 'Obliques', 'quads': 'Quads', 'hamstrings': 'Hamstrings', 'glutes': 'Glutes', 'glute-med': 'Glute medius',
  'adductors': 'Adductors', 'calves': 'Calves',
};

export function entryVolume(e, ex) {
  if (!ex || ex.kind !== 'load') return 0;
  return e.sets.reduce((sum, s) => sum + Math.max(0, s.w ?? 0) * s.reps * ex.mult, 0);
}
export const workoutVolume = (wk, exs) => wk.entries.reduce((sum, e) => sum + entryVolume(e, exs[e.exId]), 0);
export const workoutSets = (wk) => wk.entries.reduce((n, e) => n + e.sets.length, 0);
export const workoutMinutes = (wk) => Math.max(0, Math.round((wk.end - wk.start) / 60000));

/** Sets per muscle. direct: main muscle. total: direct plus half of the indirect sets. */
export function muscleSets(entries, exs, count = (e) => e.sets.length) {
  const out = {};
  const add = (m, d, t) => { const o = (out[m] ??= { direct: 0, total: 0 }); o.direct += d; o.total += t; };
  for (const e of entries) {
    const ex = exs[e.exId ?? e.ex];
    const n = count(e);
    if (!ex || !ex.primary || !n) continue;
    add(ex.primary, n, n);
    ex.secondary.forEach((m) => add(m, 0, n / 2));
  }
  return out;
}

/** Colour level 0 to 3 for the muscle map. */
export function mapLevels(muscles) {
  return Object.fromEntries(Object.entries(muscles).map(([m, { total }]) => [m, total >= 7 ? 3 : total >= 3.5 ? 2 : total > 0 ? 1 : 0]));
}

/** Records in date order. The first session of an exercise sets the baseline and is not a record. */
export function allRecords(workouts, exs) {
  const best = Object.create(null);
  const out = [];
  for (const wk of [...workouts].sort((a, b) => a.start - b.start)) {
    for (const e of wk.entries) {
      const ex = exs[e.exId];
      if (!ex || !e.sets.length) continue;
      const b = (best[e.exId] ??= { sessions: 0, w: -Infinity, max: 0, reps: new Map() });
      const found = {};
      for (const s of e.sets) {
        const w = s.w ?? 0;
        const max = ex.kind === 'load' ? oneRepMax(w, s.reps) : 0;
        if (ex.kind === 'load' || ex.kind === 'distance') {
          if (w > b.w + 0.04) found.weight = s;
          if (max > b.max + 0.01) found.max = s;
        }
        if (b.reps.has(w) && s.reps > b.reps.get(w)) found.reps = s;
        b.w = Math.max(b.w, w);
        b.max = Math.max(b.max, max);
        b.reps.set(w, Math.max(b.reps.get(w) ?? 0, s.reps));
      }
      const type = found.weight ? 'weight' : found.max ? 'max' : found.reps ? 'reps' : null;
      if (b.sessions && type) out.push({ exId: e.exId, workoutId: wk.id, t: wk.start, type, set: found[type] });
      b.sessions++;
    }
  }
  return out;
}
export const RECORD_NAMES = { weight: 'Heaviest weight', max: 'Best estimated max', reps: 'Most reps at this weight' };

export function setText(ex, s) {
  if (ex.kind === 'time') return `${s.reps} s`;
  if (ex.kind === 'max') return `${s.reps} reps`;
  if (ex.kind === 'distance') return `${weightText(ex, s.w)} × ${s.reps} m`;
  return `${weightText(ex, s.w)} × ${s.reps}`;
}

/** Best values of one exercise over all its sessions. */
export function exerciseBests(sessions, ex) {
  const sets = sessions.flatMap((s) => s.sets.map((x) => ({ ...x, t: s.start })));
  if (!sets.length) return [];
  const top = (f) => sets.reduce((a, b) => (f(b) > f(a) ? b : a));
  if (ex.kind === 'max' || ex.kind === 'time') { const s = top((x) => x.reps); return [{ name: 'Best set', text: setText(ex, s), t: s.t }]; }
  const heavy = top((x) => (x.w ?? 0) * 1000 + x.reps);
  const out = [{ name: 'Heaviest set', text: setText(ex, heavy), t: heavy.t }];
  const m = top((x) => oneRepMax(x.w, x.reps));
  const max = oneRepMax(m.w, m.reps);
  if (ex.kind === 'load' && max > 0) out.push({ name: 'Estimated max', text: `${fmt(max)} kg`, t: m.t });
  return out;
}

export function exerciseSessions(workouts, exId) {
  return workouts.flatMap((wk) => wk.entries.filter((e) => e.exId === exId && e.sets.length).map((e) => ({ ...e, start: wk.start, workoutId: wk.id })))
    .sort((a, b) => a.start - b.start);
}

/** One point per session: estimated max, or best reps when there is no outside weight. */
export function exerciseSeries(sessions, ex) {
  const loaded = ex.kind === 'load' && ex.equip !== 'bodyload' && sessions.some((s) => s.sets.some((x) => x.w > 0));
  const unit = loaded ? 'kg' : ex.kind === 'time' ? 's' : ex.kind === 'distance' ? 'm' : 'reps';
  const points = sessions.filter((s) => s.counts !== false).map((s) => ({
    t: s.start,
    value: Math.max(...s.sets.map((x) => (loaded ? oneRepMax(x.w, x.reps) : x.reps))),
    text: s.sets.map((x) => (loaded || ex.equip === 'bodyload' ? `${fmt(x.w ?? 0)}×${x.reps}` : x.reps)).join(', '),
  }));
  return { label: loaded ? 'Estimated max' : 'Best set', unit, points };
}

const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Date range, its bars, and the matching earlier range to compare with. */
export function periodRange(period, now, block) {
  if (period === 'week') {
    const from = weekStart(now, block);
    const bars = DAY_LABELS.map((_, i) => ({ label: DAY_LABELS[new Date(addDays(from, i)).getDay()], from: addDays(from, i), to: addDays(from, i + 1) }));
    return { from, to: addDays(from, 7), bars, prev: [addDays(from, -7), addDays(now, -7)] };
  }
  if (period === 'month') {
    const d = new Date(now);
    const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const to = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const bars = [];
    for (let s = from; s < to;) {
      const e = Math.min(addDays(weekStart(s, block), 7), to);
      bars.push({ label: `${new Date(s).getDate()}–${new Date(e - 1).getDate()}`, from: s, to: e });
      s = e;
    }
    const pFrom = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
    return { from, to, bars, prev: [pFrom, Math.min(pFrom + (now - from), from)] };
  }
  const from = blockStart(block);
  const bars = block.phases.map((_, i) => ({ label: `W${i + 1}`, from: addDays(from, i * 7), to: addDays(from, i * 7 + 7) }));
  return { from, to: addDays(from, block.phases.length * 7), bars, prev: null };
}

export function periodTotals(workouts, exs, metric, range) {
  const value = (wk) => (metric === 'volume' ? workoutVolume(wk, exs) : metric === 'sets' ? workoutSets(wk) : workoutMinutes(wk));
  const sum = (from, to) => workouts.filter((w) => w.start >= from && w.start < to).reduce((n, w) => n + value(w), 0);
  const total = sum(range.from, range.to);
  const before = range.prev ? sum(range.prev[0], range.prev[1]) : 0;
  return { total, change: before > 0 ? (total - before) / before : null, bars: range.bars.map((b) => ({ ...b, value: sum(b.from, b.to) })) };
}

/** Latest progression result of every exercise trained in a period. */
export function weightChanges(workouts, exs, eq, from, to) {
  const seen = new Map();
  for (const wk of workouts) {
    if (wk.start < from || wk.start >= to) continue;
    for (const e of wk.entries) if (e.sets.length && e.counts !== false && exs[e.exId]) seen.set(trackKey(e.exId, e.lo, e.hi), e);
  }
  const out = [];
  for (const e of seen.values()) {
    const ex = exs[e.exId];
    if (ex.kind !== 'load' && ex.kind !== 'distance') continue;
    const sessions = trackSessions(workouts, e.exId, e.lo, e.hi).filter((s) => s.start < to && s.counts !== false);
    const st = replay(sessions, ex, eq);
    const [a, b] = sessions.slice(-2);
    const total = (s) => s.sets.reduce((n, x) => n + x.reps, 0);
    const comparable = b && a.sets.length === b.sets.length && a.sets.every((x, i) => x.w === b.sets[i].w);
    out.push({ exId: e.exId, lo: e.lo, hi: e.hi, change: st.change, from: st.from, w: st.w, reason: st.reason, reps: comparable ? total(b) - total(a) : 0 });
  }
  const order = { up: 0, down: 1, confirm: 2, same: 3 };
  return out.sort((a, b) => (order[a.change] ?? 4) - (order[b.change] ?? 4));
}
