import { test, eq, ok } from './harness.js';
import { OLD_GYM as E, DEFAULT_EQUIPMENT as N, ladder, stepUp, stepDown, cablePlate, setupHint, nudge, makeStack, stackParts, upgradeGym, weightText } from '../js/equipment.js';
import { nextTarget, prescribe, blockWeek, findStall, trackSessions, topReps, weekStart, warmSets, WARM_UPS } from '../js/progression.js';

const routine = await (await fetch('routine.json')).json();
const EX = Object.fromEntries(Object.entries(routine.exercises).map(([id, e]) => [id, { id, ...e }]));
const slotOf = (id, day) => routine.days[day - 1].slots.find((s) => s.ex === id);
const WEEK = 7 * 86400000;
const T0 = new Date(2026, 11, 28, 18).getTime();

/** Builds workouts one week apart. Each session: [weight or weights, reps, rpe or rpes, options]. */
function log(id, slot, list) {
  return list.map(([w, reps, rpe, o = {}], i) => ({
    start: T0 + i * WEEK,
    entries: [{
      exId: id, lo: o.lo ?? slot.lo, hi: o.hi ?? slot.hi, planned: o.planned ?? slot.sets,
      caps: prescribe({ ...slot, kind: EX[id].kind }, 'full').caps, counts: o.counts ?? true,
      ...(o.extra && { extra: o.extra }), sets: reps.map((r, j) => ({ w: Array.isArray(w) ? w[j] : w, reps: r, rpe: Array.isArray(rpe) ? rpe[j] : rpe })),
    }],
  }));
}
function after(id, day, list, opts = {}) {
  const slot = slotOf(id, day);
  const t = nextTarget({ workouts: log(id, slot, list), ex: { ...EX[id], ...opts.ex }, slot, eq: { ...E, ...opts.eq }, phase: opts.phase });
  return { w: t.w, reps: t.reps, change: t.change, rest: t.rest, t };
}
const pick = (r) => [r.w, r.reps.join(' '), r.change];

// Examples from PLAN.md
const top = [22.5, [10, 10, 10, 10], 8];
test('plan: adds a rep on each set', () => eq(pick(after('press-plano-manc', 1, [[22.5, [10, 9, 8, 8], 8]])), [22.5, '10 10 9 9', 'same']));
test('plan: first time at the top repeats', () => eq(pick(after('press-plano-manc', 1, [top])), [22.5, '10 10 10 10', 'confirm']));
test('plan: second time at the top goes up', () => eq(pick(after('press-plano-manc', 1, [top, top])), [25, '8 8 8 8', 'up']));
test('plan: fewer reps accepted after the jump', () => eq(pick(after('press-plano-manc', 1, [top, top, [25, [7, 6, 6, 5], 8]])), [25, '8 7 7 6', 'same']));
test('plan: last set short, rest longer', () => {
  const r = after('press-plano-manc', 1, [[22.5, [10, 9, 8, 7], 8]]);
  eq([r.w, r.rest, r.change], [22.5, 210, 'same']);
});
test('plan: too hard, repeat', () => eq(pick(after('press-plano-manc', 1, [[22.5, [9, 9, 9, 8], 9]])), [22.5, '9 9 9 8', 'same']));
test('plan: too heavy, go down', () => { const r = after('press-plano-manc', 1, [[25, [7, 7, 6, 6], 8]]); eq([r.w, r.change], [22.5, 'down']); });
test('plan: barbell row goes 40 to 45', () => {
  const t = [40, [10, 10, 10, 10], 8];
  eq(pick(after('remo-barra', 2, [t, t])), [45, '8 8 8 8', 'up']);
  eq(after('remo-barra', 2, [t, t, [45, [6, 6, 5, 5], 8]]).w, 45);
});

// Edges
test('grace ends after two sessions', () => {
  const s = [25, [7, 7, 6, 6], 8];
  eq(after('press-plano-manc', 1, [top, top, s, s]).w, 25);
  eq(after('press-plano-manc', 1, [top, top, s, s, s]).w, 22.5);
});
test('short last sets twice in a row go down', () => {
  const s = [22.5, [10, 9, 8, 7], 8];
  eq(after('press-plano-manc', 1, [s, s]).w, 20);
});
test('top sessions must be consecutive', () => eq(after('press-plano-manc', 1, [top, [22.5, [10, 10, 10, 9], 8], top]).change, 'confirm'));
test('missing RPE never raises the weight', () => {
  const s = [22.5, [10, 10, 10, 10], null];
  eq([after('press-plano-manc', 1, [s, s, s]).w, after('press-plano-manc', 1, [top, s, top]).change], [22.5, 'up']);
});
test('unfinished sets never raise the weight', () => eq(after('press-plano-manc', 1, [top, [22.5, [10, 10], 8]]).w, 22.5));
test('sets added on the day, lighter or tired, never change the next weight', () => {
  const more = [[22.5, 22.5, 22.5, 22.5, 10, 10, 10], [10, 10, 10, 10, 3, 2, 1], 8, { extra: 3 }];
  eq(pick(after('press-plano-manc', 1, [top, more])), [25, '8 8 8 8', 'up']);
});
test('older workouts with more sets than planned count as before', () => eq(after('press-plano-manc', 1, [[22.5, [10, 10, 10, 10, 3, 3, 3, 3], 8]]).change, 'down'));
test('mixed weights never raise the weight', () => eq(after('press-plano-manc', 1, [top, [[25, 22.5, 22.5, 22.5], [10, 10, 10, 10], 8]]).w, 22.5));
test('uses the weight you really lifted', () => eq(after('press-plano-manc', 1, [top, top, [27.5, [9, 8, 8, 8], 8]]).w, 27.5));
test('last isolation set may reach RPE 10', () => {
  const s = [45, [15, 15, 15], [9, 9, 10]];
  eq(after('peck-deck', 1, [s, s]).change, 'up');
  eq(after('peck-deck', 1, [[45, [15, 15, 15], [10, 9, 9]]]).change, 'same');
});
test('lighter week is ignored by progression', () => {
  eq(after('press-plano-manc', 1, [top, [22.5, [5, 5], 6, { counts: false }], top]).change, 'up');
});
test('lighter week: half the sets, same weight', () => {
  const r = after('press-plano-manc', 1, [top], { phase: 'deload' });
  eq([r.w, r.reps.length, r.t.plan.caps], [22.5, 2, [6, 6]]);
  eq(prescribe({ ...slotOf('peck-deck', 1), kind: 'load' }, 'deload').sets, 2);
  eq(prescribe({ ...slotOf('flexiones-fallo', 1), kind: 'max' }, 'deload').skip, true);
});
test('small dumbbells build 3 extra reps before a big jump', () => {
  const s15 = [5, [15, 15, 15, 15], 9];
  const s18 = [5, [18, 18, 18, 18], 9];
  eq(pick(after('vuelos-lat-manc', 1, [s15, s15])), [5, '16 16 16 16', 'same']);
  eq(pick(after('vuelos-lat-manc', 1, [s18, s18])), [6, '12 12 12 12', 'up']);
  eq(after('vuelos-lat-manc', 1, [s18, s18, [6, [9, 9, 9, 9], 9]]).w, 6);
});
test('no extra reps when the step is small', () => eq(topReps(EX['crunch-polea'], 12, 15, 26.1, E), 15));
test('leg press goes up 5 kg, one plate per side', () => {
  const s = [90, [12, 12, 12, 12], 9];
  eq(after('prensa', 3, [s, s]).w, 95);
  eq(setupHint(EX.prensa, 95, E), '47.5 kg per side, sled not counted');
});
test('machine dial steps', () => {
  const m = EX['ext-cuadriceps'];
  eq([stepUp(m, 45, E), stepDown(m, 45, E), stepUp(m, 90, E)], [46.1, 42.1, 92.3]);
  eq([stepUp({ ...m, dial: false }, 45, E), stepDown({ ...m, dial: false }, 45, E)], [54, 41]);
  eq(setupHint(m, 47.3, E), 'Pin at 45, dial at +2.3');
});
test('cable follows position, not label', () => {
  const c = EX['crunch-polea'];
  eq(stepUp(c, 10.2, E), 12.5);
  eq(cablePlate(c, 12.5, E), { position: 6, label: 23.8, mismatch: true });
  eq(cablePlate(c, 35.2, E), { position: 16, label: 12.5, mismatch: true });
  eq(cablePlate(c, 10.2, E).mismatch, false);
  eq(cablePlate({ ...c, cableShuffled: false }, 12.5, E), { position: 6, label: 12.5, mismatch: false });
  eq(E.cableStack.length, 20);
});
test('pull-ups: less help, bodyweight, added weight', () => {
  const t = (w) => [w, [10, 10, 10, 10], 8];
  eq(after('dominadas-neutro', 2, [t(-4.5), t(-4.5)]).w, 0);
  eq(after('dominadas-neutro', 2, [t(0), t(0)]).w, 2.5);
  eq(after('dominadas-neutro', 2, [[0, [5, 4, 4, 3], 8]]).w, -4.5);
});
test('leg raises build to 20, then add weight', () => {
  eq(pick(after('elev-piernas', 1, [[0, [12, 12, 12], 9]])), [0, '13 13 13', 'same']);
  eq(after('elev-piernas', 1, [[0, [20, 20, 20], 9], [0, [20, 20, 20], 9]]).w, 2);
});
test('push-ups show the record to beat', () => eq(after('flexiones-fallo', 1, [[null, [22], null], [null, [19], null]]).reps, [23]));
test('plank keeps one minute', () => eq(after('plancha-lateral', 5, [[null, [50, 60, 60], null]]).reps, [60, 60, 60]));
test('farmer walk adds metres', () => eq(pick(after('paseo-granjero', 2, [[25, [30, 30, 30], 8]])), [25, '35 35 35', 'same']));
test('first time has no weight and says so', () => {
  const r = after('press-plano-manc', 1, []);
  eq([r.w, r.reps.join(' ')], [null, '8 8 8 8']); ok(r.t.reason.startsWith('First time'));
});
test('new rep range starts from the other range', () => {
  const s3 = slotOf('curl-femoral', 3);
  const t = nextTarget({ workouts: log('curl-femoral', s3, [[45, [12, 11, 10, 10], 9]]), ex: EX['curl-femoral'], slot: slotOf('curl-femoral', 5), eq: E });
  eq(t.change, 'estimate'); ok(t.w < 45 && t.w > 35, `got ${t.w}`);
});
test('same range on two days shares progression', () => {
  const s1 = slotOf('crunch-polea', 1);
  const t = nextTarget({ workouts: log('crunch-polea', s1, [[26.1, [15, 15, 15], 9], [26.1, [15, 15, 15], 9]]), ex: EX['crunch-polea'], slot: slotOf('crunch-polea', 5), eq: E });
  eq([t.w, t.change], [28.4, 'up']);
});
test('block weeks', () => {
  const at = (y, m, d) => { const b = blockWeek(routine.block, new Date(y, m - 1, d, 12).getTime()); return [b.week, b.phase, b.inside]; };
  eq(at(2026, 12, 31), [0, 'full', false]);
  eq(at(2027, 1, 1), [0, 'full', false]);
  eq(at(2027, 1, 2), [1, 'full', true]);
  eq(at(2027, 1, 8), [1, 'full', true]);
  eq(at(2027, 1, 9), [2, 'full', true]);
  eq(at(2027, 1, 29), [4, 'full', true]);
  eq(at(2027, 1, 30), [5, 'deload', true]);
  eq(at(2027, 2, 5), [5, 'deload', true]);
  eq(at(2027, 2, 6), [6, 'full', false]);
});
test('training days follow the document', () => eq(routine.days.map((d) => d.weekday), [6, 0, 1, 3, 5]));
test('weeks run Saturday to Friday, or Monday to Sunday if the block starts on a Monday', () => {
  const day = (block, d) => new Date(weekStart(new Date(2027, 0, d, 20).getTime(), block)).getDate();
  eq([2, 5, 8, 9].map((d) => day(routine.block, d)), [2, 2, 2, 9]);
  eq([4, 10, 11].map((d) => day({ start: '2027-01-04' }, d)), [4, 4, 11]);
});
test('a planned Week 1 weight rules until the block has a session', () => {
  const slot = { ...slotOf('press-plano-manc', 1), start: { w: 22.5, reps: 8 } };
  const run = (list, since) => nextTarget({ workouts: log('press-plano-manc', slot, list), ex: EX['press-plano-manc'], slot, eq: E, since });
  const old = [27.5, [10, 10, 10, 10], 8];
  eq(pick(run([], T0)), [22.5, '8 8 8 8', 'plan']);
  eq(pick(run([old, old], T0 + 2 * WEEK)), [22.5, '8 8 8 8', 'plan']);
  eq(pick(run([old, [22.5, [9, 9, 8, 8], 8]], T0 + WEEK)), [22.5, '10 10 9 9', 'same']);
  eq(nextTarget({ workouts: [], ex: EX['press-inclinado-manc'], slot, eq: E }).change, 'start');
});
test('quad extension progresses apart on Día 3 and Día 5', () => {
  const [a, b] = [slotOf('ext-cuadriceps', 3), slotOf('ext-cuadriceps', 5)];
  ok(a.lo !== b.lo);
});
test('no "per side" for a total the plates cannot make', () => eq([setupHint(EX.prensa, 93, E), setupHint(EX['predicador-ez'], 17.5, E), setupHint(EX['predicador-ez'], 20, E)], ['', '', '5 kg per side on the 10 kg bar']));
test('stall after 3 sessions without improvement', () => {
  const slot = slotOf('press-plano-manc', 1);
  const s = [22.5, [9, 9, 9, 8], 9];
  const f = (list) => findStall(trackSessions(log('press-plano-manc', slot, list), 'press-plano-manc', slot.lo, slot.hi), EX['press-plano-manc']);
  eq(f([s, s, s]), null);
  eq(f([s, s, s, s]).falling, false);
  eq(f([s, [22.5, [9, 9, 8, 8], 9], [22.5, [9, 8, 8, 8], 9], [22.5, [8, 8, 8, 8], 9]]).falling, true);
  eq(f([s, s, s, [22.5, [9, 9, 9, 9], 9]]), null);
});
test('every suggestion exists at the gym', () => {
  // Random training for every exercise: the next weight must always be on the ladder.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const day of routine.days) for (const slot of day.slots) for (const id of [slot.ex, ...slot.alts]) {
    const ex = EX[id];
    if (ex.kind !== 'load' && ex.kind !== 'distance') continue;
    const all = ladder(ex, E);
    for (let run = 0; run < 15; run++) {
      const list = [];
      let w = all[Math.floor(rnd() * all.length)];
      for (let i = 0; i < 12; i++) {
        const base = slot.lo - 3 + rnd() * (slot.hi - slot.lo + 7);
        list.push([w, Array.from({ length: slot.sets }, () => Math.max(1, Math.round(base + rnd() * 2))), 7 + Math.floor(rnd() * 4)]);
        const t = nextTarget({ workouts: log(id, slot, list), ex, slot, eq: E });
        if (!all.some((v) => Math.abs(v - t.w) < 0.05)) throw new Error(`${id}: ${t.w} does not exist`);
        if (t.reps.length !== slot.sets || t.reps.some((r) => !(r > 0))) throw new Error(`${id}: bad reps ${t.reps}`);
        w = t.w;
      }
    }
  }
});
const warm = (id, w, list = [[50, 10]], eqp = E) => warmSets({ warm: list.map(([pct, reps]) => ({ pct, reps })) }, EX[id], w, eqp).map((s) => s.w);
test('warm-up weight: half, rounded down to what the gym has', () => {
  eq([warm('press-plano-manc', 22.5), warm('remo-barra', 50), warm('remo-barra', 55), warm('prensa', 215.7), warm('crunch-polea', 26.1)], [[10], [25], [25], [105], [12.5]]);
  eq(warm('remo-barra', 30), [20]); // never under the empty bar
  eq(warm('ext-cuadriceps', 50), [23]); // pin only, no dial
});
test('warm-up on bodyweight lifts: no added weight, or more help', () => {
  eq([warm('fondos-pecho', 10), warm('fondos-pecho', 0), warm('fondos-pecho', -14), warm('elev-piernas', 6)], [[0], [0], [-23], [0]]);
});
test('0% is the empty bar', () => eq([warm('remo-barra', 60, [[0, 8]]), warm('curl-barra', 30, [[0, 8]])], [[20], [10]]));
test('warm-up waits for a weight, and only loaded exercises have one', () => {
  eq([warm('press-plano-manc', null), warm('plancha-lateral', null), warm('flexiones-fallo', null)], [[null], [], []]);
  eq(warmSets({}, EX['press-plano-manc'], 20, E), []);
});
test('every warm-up weight exists at the gym', () => {
  for (const ex of Object.values(EX)) for (const w of ladder(ex, E)) for (const scheme of WARM_UPS) for (const s of warmSets({ warm: scheme }, ex, w, E)) {
    ok(ladder(ex, E).some((v) => Math.abs(v - s.w) < 0.05), `${ex.id} ${w}: ${s.w}`);
  }
});
test('logged warm-up sets never change the next weight', () => {
  const slot = slotOf('press-plano-manc', 1);
  const run = (extra) => { const l = log('press-plano-manc', slot, [top, top]); l.forEach((x) => Object.assign(x.entries[0], extra)); return nextTarget({ workouts: l, ex: EX['press-plano-manc'], slot, eq: E }); };
  eq(run({ warm: [{ w: 10, reps: 3, rpe: null }] }), run({}));
});
test('a new gym starts plain', () => {
  const m = { equip: 'machine' };
  eq([ladder(m, N).slice(0, 3), stepUp(m, 45, N), setupHint(m, 45, N)], [[5, 10, 15], 50, 'Pin at 45']);
});
test('any machine plates', () => {
  const g = { ...N, machineStack: makeStack(7, 7) };
  eq(ladder({ equip: 'machine' }, g).slice(0, 3), [7, 14, 21]);
  eq(ladder({ equip: 'machine', stack: { first: 10, step: 2.5 } }, g).slice(0, 3), [10, 12.5, 15]);
});
test('any dial', () => {
  const g = { ...N, dial: [2.5] };
  eq(ladder({ equip: 'machine' }, g).slice(0, 4), [5, 7.5, 10, 12.5]);
  eq(setupHint({ equip: 'machine' }, 47.5, g), 'Pin at 45, dial at +2.5');
  eq(ladder({ equip: 'machine', dial: false }, g).slice(0, 2), [5, 10]);
  eq(ladder({ equip: 'machine', dial: true }, N).slice(0, 4), [5, 6.1, 7.3, 8.4]); // this machine has one, the gym's others don't
});
test('an old phone keeps its gym', () => {
  const old = { barWeight: 20, ezWeight: 10, smallestPlate: 2.5, dumbbellMax: 60, dial: true, cableShuffled: true };
  eq(upgradeGym(old), E);
  eq(upgradeGym({ ...old, dial: false }).dial, []);
  eq(upgradeGym(E), E);
});
test('only the old gym has mixed-up cable labels', () => eq(cablePlate({ equip: 'cable' }, 30, N), { position: 6, label: 30, mismatch: false }));
test('a cable with its own plates has its own labels', () => eq(cablePlate({ equip: 'cable', stack: { first: 5, step: 5 } }, 30, E), { position: 6, label: 30, mismatch: false }));
test('regular plates are recognised', () => eq([stackParts(makeStack(5, 5)), stackParts(E.machineStack)], [{ first: 5, step: 5 }, null]));
test('quarter kilos are not rounded away', () => eq([setupHint({ equip: 'barbell' }, 22.5, N), weightText({ equip: 'tbar' }, 1.25)], ['1.25 kg per side on the 20 kg bar', '1.25 kg']));
test('+ and - walk the ladder', () => eq([nudge(EX['press-plano-manc'], 10, 1, E), nudge(EX['press-plano-manc'], 12.5, -1, E), nudge(EX['remo-barra'], 20, -1, E)], [12.5, 10, 20]));
