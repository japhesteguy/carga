// Which weights exist at the gym, and how to move between them.

const r2 = (n) => Math.round(n * 100) / 100;
/** Every weight of a stack where all plates weigh the same. */
export const makeStack = (first, step) => Array.from({ length: 30 }, (_, i) => r2(first + i * step));
/** The two numbers behind a stack, or null if its plates are irregular. */
export function stackParts(list) {
  const first = list[0], step = r2(list[1] - first);
  return JSON.stringify(makeStack(first, step)) === JSON.stringify(list) ? { first, step } : null;
}

export const DEFAULT_EQUIPMENT = {
  barWeight: 20, ezWeight: 10, smallestPlate: 1.25, dumbbellMax: 40,
  dial: [], // what the small dial of a machine adds
  machineStack: makeStack(5, 5), cableStack: makeStack(5, 5),
};

// The one gym Carga knew before each gym could have its own weights. Its cable labels are printed out of order, from top
// to bottom here. The pin lifts its plate and all those above, so the real weight is the sorted value at the same position.
const OLD_LABELS = [1.1, 3.4, 5.7, 7.9, 10.2, 23.8, 26.1, 28.4, 30.6, 32.9, 35.2, 37.4, 39.7, 42, 44.2, 12.5, 14.7, 17, 19.3, 21.6];
export const OLD_GYM = {
  barWeight: 20, ezWeight: 10, smallestPlate: 2.5, dumbbellMax: 60, dial: [1.1, 2.3, 3.4], cableShuffled: true,
  machineStack: [4.5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 54, 63, 72, 81, 90, 99, 108, 117, 126, 135],
  cableStack: [...OLD_LABELS].sort((a, b) => a - b), cableLabels: OLD_LABELS,
};
/** Equipment saved by an older Carga gets the weights it always had. */
export function upgradeGym(saved) {
  if (saved?.machineStack) return saved;
  return { ...OLD_GYM, ...saved, dial: saved?.dial === false ? [] : OLD_GYM.dial };
}

export const EQUIP_NAMES = {
  dumbbell: 'Dumbbell', barbell: 'Barbell', ez: 'EZ bar', tbar: 'T-bar', legpress: 'Leg press (plates)',
  machine: 'Machine', cable: 'Cable', bodyload: 'Bodyweight, assisted or weighted',
  heels: 'Bodyweight or weight at heels', bodyweight: 'Bodyweight',
};

const range = (from, to, step) => {
  const out = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(r2(v));
  return out;
};

/** The stack of this machine or cable: its own, or the gym's. */
export const stackOf = (ex, eq) => (ex.stack ? makeStack(ex.stack.first, ex.stack.step) : ex.equip === 'cable' ? eq.cableStack : eq.machineStack);
/** What the dial of this machine adds. Empty: no dial. */
export function dialOf(ex, eq) {
  if (ex.equip !== 'machine' || !(ex.dial ?? eq.dial.length > 0)) return [];
  return eq.dial.length ? eq.dial : OLD_GYM.dial;
}
const hasDial = (ex, eq) => dialOf(ex, eq).length > 0;
function machineLadder(ex, eq) {
  const all = stackOf(ex, eq).flatMap((w) => [0, ...dialOf(ex, eq)].map((d) => r2(w + d)));
  return [...new Set(all)].sort((a, b) => a - b);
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
    case 'machine': return machineLadder(ex, eq);
    case 'cable': return stackOf(ex, eq);
    // Negative numbers are assistance: -14 means the machine takes away 14 kg.
    case 'bodyload': return [...eq.machineStack.map((w) => -w).reverse(), ...range(0, 80, plate)];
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

/** One decimal, or two for the quarter kilos of small plates. */
export const fmt = (n) => String(Math.abs(n * 4 - Math.round(n * 4)) < 1e-6 ? r2(n) : Math.round(n * 10) / 10);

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
  const stack = stackOf(ex, eq);
  const i = stack.findIndex((v) => Math.abs(v - w) < 0.05);
  if (i < 0) return null;
  const shuffled = eq.cableLabels && !ex.stack && (ex.cableShuffled ?? eq.cableShuffled);
  const label = (shuffled ? eq.cableLabels : stack)[i];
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
      const stack = stackOf(ex, eq);
      if (stack.some((m) => near(m, w))) return hasDial(ex, eq) ? `Pin at ${fmt(w)}, dial at 0` : `Pin at ${fmt(w)}`;
      for (const m of [...stack].reverse()) {
        const d = dialOf(ex, eq).find((x) => near(m + x, w));
        if (d) return `Pin at ${fmt(m)}, dial at +${fmt(d)}`;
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
