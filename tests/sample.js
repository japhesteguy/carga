// A phone that had Carga before the setup existed: a real routine, and the settings as they were saved then.
import { replaceAll } from '../js/db.js';

/** ERASES the data in this browser. Call load() after it. */
export async function useSample() {
  const routine = await (await fetch(new URL('routine.json', import.meta.url))).json();
  const equipment = { barWeight: 20, ezWeight: 10, smallestPlate: 2.5, dumbbellMax: 60, dial: true, cableShuffled: true };
  await replaceAll({ kv: { routine, settings: { equipment } }, workouts: [] });
}
