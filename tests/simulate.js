// Trains the whole routine through the app's own code, for trying screens with data.
// Browser console on localhost only: (await import('./tests/simulate.js')).simulate('2027-01-20')
// It ERASES the data in this browser first.
import { S, app, load, startWorkout, finishActive, save, exOf } from '../js/store.js';
import { replaceAll } from '../js/db.js';
import { ladder, floorTo } from '../js/equipment.js';

const START = { dumbbell: 16, barbell: 40, ez: 25, tbar: 25, legpress: 100, machine: 36, cable: 14.7, bodyload: 0, heels: 0 };

export async function simulate(until, { seed = 11 } = {}) {
  if (!/^(127\.0\.0\.1|(.+\.)?localhost)$/.test(location.hostname)) throw new Error('Only for local tests');
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const realNow = Date.now;
  const equipment = { barWeight: 20, ezWeight: 10, smallestPlate: 2.5, dumbbellMax: 60, dial: true, cableShuffled: true }; // as phones saved it before each gym had its own weights
  await replaceAll({ kv: { settings: { equipment } }, workouts: [] });
  await load();
  const problems = [];
  const max = {}; // true one-rep max per exercise, growing slowly
  const end = new Date(`${until}T22:00`).getTime();
  try {
    for (let day = new Date(2026, 11, 21, 18, 0); day.getTime() < end; day.setDate(day.getDate() + 1)) {
      const d = S.routine.days.find((x) => x.weekday === day.getDay());
      if (!d) continue;
      let t = day.getTime();
      Date.now = () => t;
      await startWorkout(d.id);
      for (const e of S.active.entries) {
        const ex = exOf(e.exId);
        if (e.optional && rnd() < 0.5) continue;
        const loaded = e.kind === 'load' || e.kind === 'distance';
        if (loaded && e.target.w == null) e.target.w = floorTo(ex, (START[ex.equip] ?? 10) * (ex.compound ? 1.3 : ex.equip === 'dumbbell' ? 0.5 : 1), S.settings.equipment);
        const body = ex.equip === 'bodyload' ? 75 : ex.equip === 'heels' ? 25 : 0;
        const w = loaded ? e.target.w : null;
        if (loaded && !ladder(ex, S.settings.equipment).some((v) => Math.abs(v - w) < 0.05)) problems.push(`${ex.id} ${w} not available`);
        max[ex.id] ??= (body + (w ?? 0)) * (1 + (e.hi + 1.5) / 30);
        max[ex.id] *= 1.007;
        for (let i = 0; i < e.planned; i++) {
          t += (e.rest || 60) * 1000 + 45000;
          if (!loaded) { e.sets.push({ w: null, reps: e.kind === 'time' ? 60 : 18 + Math.floor(rnd() * 6), rpe: null, t }); continue; }
          if (e.kind === 'distance') { e.sets.push({ w, reps: 30 + 5 * Math.floor(rnd() * 3), rpe: 8, t }); continue; }
          const fail = Math.max(1, (max[ex.id] * (1 - 0.012 * i) / (body + w || 1) - 1) * 30 + rnd() - 0.5);
          const goal = e.target.reps[i] ?? e.hi;
          const cap = e.caps[i] ?? 8;
          const reps = Math.max(1, Math.min(goal, Math.round(fail - (10 - cap) + 0.4)));
          e.sets.push({ w, reps, rpe: Math.max(6, Math.min(10, Math.round(10 - (fail - reps)))), t });
        }
      }
      t += 60000;
      const w = await finishActive();
      if (!w) problems.push(`day ${d.id} not saved`);
    }
  } finally { Date.now = realNow; }
  const shift = end - 1800000 - realNow.call(Date);
  Date.now = () => realNow.call(Date) + shift; // the clock keeps running from the end of the simulation
  S.settings.firstUse = Date.now(); await save('settings');
  app.render();
  return { workouts: S.workouts.length, problems };
}
