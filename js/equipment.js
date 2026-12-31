// Which weights exist at the gym, and how to move between them.

export const DEFAULT_EQUIPMENT = {
  barWeight: 20,
  ezWeight: 10,
  smallestPlate: 2.5,
  dumbbellMax: 60,
  dial: true,          // machines have the small +1.1 / 2.3 / 3.4 dial
  cableShuffled: true, // cable labels are out of order from the 6th plate
};

export const MACHINE = [4.5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 54, 63, 72, 81, 90, 99, 108, 117, 126, 135];
export const DIAL = [0, 1.1, 2.3, 3.4];
// Printed labels from top to bottom, as in the photo. The pin lifts its plate and
// all those above, so the real weight is the sorted value at the same position.
export const CABLE_LABELS = [1.1, 3.4, 5.7, 7.9, 10.2, 23.8, 26.1, 28.4, 30.6, 32.9, 35.2, 37.4, 39.7, 42, 44.2, 12.5, 14.7, 17, 19.3, 21.6];
export const CABLE = [...CABLE_LABELS].sort((a, b) => a - b);

export const EQUIP_NAMES = {
  dumbbell: 'Dumbbell', barbell: 'Barbell', ez: 'EZ bar', tbar: 'T-bar', legpress: 'Leg press (plates)',
  machine: 'Machine', cable: 'Cable', bodyload: 'Bodyweight, assisted or weighted',
  heels: 'Bodyweight or weight at heels', bodyweight: 'Bodyweight',
};

const r1 = (n) => Math.round(n * 10) / 10;
const range = (from, to, step) => {
  const out = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
};

function machineLadder(dial) {
  if (!dial) return MACHINE;
  const all = MACHINE.flatMap((w) => DIAL.map((d) => r1(w + d)));
  return [...new Set(all)].sort((a, b) => a - b);
}

export function hasDial(ex, eq) {
  return ex.equip === 'machine' && (ex.dial ?? eq.dial);
}

export function ladder(ex, eq = DEFAULT_EQUIPMENT) {
  const plate = eq.smallestPlate;
  const dumbbells = [...range(1, 10, 1), ...range(12.5, eq.dumbbellMax, 2.5)];
  switch (ex.equip) {
    case 'dumbbell': return dumbbells;
    case 'barbell': return range(eq.barWeight, eq.barWeight + 240, plate * 2);
    case 'ez': return range(eq.ezWeight, eq.ezWeight + 100, plate * 2);
    case 'tbar': return range(plate, 200, plate);
    case 'legpress': return range(0, 500, plate * 2);
    case 'machine': return machineLadder(hasDial(ex, eq));
    case 'cable': return CABLE;
    // Negative numbers are assistance: -14 means the machine takes away 14 kg.
    case 'bodyload': return [...MACHINE.map((w) => -w).reverse(), ...range(0, 80, plate)];
    case 'heels': return [0, ...dumbbells.filter((w) => w >= 2 && w <= 20)];
    default: return [];
  }
}

const EPS = 0.049;

/** Next weight up that makes a useful difference, or null at the top. */
export function stepUp(ex, w, eq) {
  const min = hasDial(ex, eq) ? w * 1.02 : w + EPS;
  return ladder(ex, eq).find((v) => v > w + EPS && v >= min - 1e-9) ?? null;
}

/** Next weight down that makes a useful difference, or null at the bottom. */
export function stepDown(ex, w, eq) {
  const max = hasDial(ex, eq) ? w * 0.95 : w - EPS;
  const all = ladder(ex, eq);
  return all.filter((v) => v < w - EPS && v <= max + 1e-9).pop() ?? all.filter((v) => v < w - EPS).pop() ?? null;
}

/** Neighbouring weight for the + and - buttons: every weight, no minimum change. */
export function nudge(ex, w, dir, eq) {
  const all = ladder(ex, eq);
  if (!all.length) return w;
  if (w == null) return ex.equip === 'bodyload' || ex.equip === 'heels' ? 0 : all[0];
  return (dir > 0 ? all.find((v) => v > w + EPS) : all.filter((v) => v < w - EPS).pop()) ?? w;
}

/** Heaviest available weight that is not above w. */
export function floorTo(ex, w, eq) {
  const all = ladder(ex, eq);
  return all.filter((v) => v <= w + EPS).pop() ?? all[0] ?? w;
}

/** More than 10% heavier. Bodyweight lifts are excluded: the added part is small next to the body. */
export function isBigStep(ex, from, to) {
  if (to == null || from <= 0 || ex.equip === 'bodyload' || ex.equip === 'heels') return false;
  return (to - from) / from > 0.1 + 1e-9;
}

export const fmt = (n) => String(Math.round(n * 10) / 10);

/** Weight as it reads on screen, for example "22.5 kg", "bodyweight" or "14 kg help". */
export function weightText(ex, w, unit = true) {
  if (w == null) return '–';
  const kg = unit ? ' kg' : '';
  if (ex.equip === 'bodyload') return w === 0 ? 'bodyweight' : w < 0 ? `${fmt(-w)}${kg} help` : `+${fmt(w)}${kg}`;
  if (ex.equip === 'heels') return w === 0 ? 'bodyweight' : `${fmt(w)}${kg}`;
  return `${fmt(w)}${kg}`;
}

/** Where a cable weight sits on the stack, or null if it is not on it. */
export function cablePlate(ex, w, eq) {
  if (ex.equip !== 'cable' || w == null) return null;
  const i = CABLE.findIndex((v) => Math.abs(v - w) < 0.05);
  if (i < 0) return null;
  const shuffled = ex.cableShuffled ?? eq.cableShuffled;
  const label = shuffled ? CABLE_LABELS[i] : CABLE[i];
  return { position: i + 1, label, mismatch: Math.abs(label - w) > 0.05 };
}

/** How to set the weight up, in one short line. */
export function setupHint(ex, w, eq) {
  if (w == null) return '';
  const near = (a, b) => Math.abs(a - b) < 0.05;
  // A total these plates can't make has no "per side" to explain.
  if (['barbell', 'ez', 'legpress'].includes(ex.equip) && !ladder(ex, eq).some((v) => near(v, w))) return '';
  switch (ex.equip) {
    case 'cable': {
      const p = cablePlate(ex, w, eq);
      if (!p) return 'Not a weight on the stack';
      return p.mismatch ? `Plate ${p.position} from the top, labelled ${fmt(p.label)}` : `Plate ${p.position} from the top`;
    }
    case 'machine': {
      if (MACHINE.some((m) => near(m, w))) return hasDial(ex, eq) ? `Pin at ${fmt(w)}, dial at 0` : `Pin at ${fmt(w)}`;
      for (const m of [...MACHINE].reverse()) {
        const d = DIAL.find((x) => x && near(r1(m + x), w));
        if (d && hasDial(ex, eq)) return `Pin at ${fmt(m)}, dial at +${fmt(d)}`;
      }
      return '';
    }
    case 'barbell': case 'ez': {
      const bar = ex.equip === 'ez' ? eq.ezWeight : eq.barWeight;
      return w > bar ? `${fmt((w - bar) / 2)} kg per side on the ${fmt(bar)} kg bar` : 'Empty bar';
    }
    case 'legpress': return w > 0 ? `${fmt(w / 2)} kg per side, sled not counted` : 'Empty sled';
    case 'tbar': return 'Plates only';
    case 'dumbbell': return ex.mult >= 2 && !(ex.uni && ex.mult === 2) ? 'Each dumbbell' : 'One dumbbell';
    default: return '';
  }
}
