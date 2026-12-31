// Small wrapper around IndexedDB. Everything stays on this device.
let dbPromise;

function open() {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('carga', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv');
      req.result.createObjectStore('workouts', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      req.result.onclose = () => { dbPromise = null; };
      resolve(req.result);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
  }));
}

async function tx(stores, mode, fn, retry = true) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const out = fn(t);
      t.oncomplete = () => resolve(out?.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } catch (e) {
    // iOS can drop the connection while the app is in the background: reopen once.
    if (retry && e?.name === 'InvalidStateError') { dbPromise = null; return tx(stores, mode, fn, false); }
    throw e;
  }
}

export const getKV = (key) => tx('kv', 'readonly', (t) => t.objectStore('kv').get(key));
export const setKV = (key, value) => tx('kv', 'readwrite', (t) => { t.objectStore('kv').put(value, key); });
export const getWorkouts = () => tx('workouts', 'readonly', (t) => t.objectStore('workouts').getAll());
export const putWorkout = (w) => tx('workouts', 'readwrite', (t) => { t.objectStore('workouts').put(w); });
export const deleteWorkout = (id) => tx('workouts', 'readwrite', (t) => { t.objectStore('workouts').delete(id); });

/** Saves the workout and clears the active one together, so neither can be lost. */
export const finishWorkout = (w) => tx(['kv', 'workouts'], 'readwrite', (t) => {
  t.objectStore('workouts').put(w);
  t.objectStore('kv').put(null, 'active');
});

/** Writes these on top of what is there, in one transaction: it all succeeds or nothing changes. */
export const addAll = ({ kv, workouts }) => tx(['kv', 'workouts'], 'readwrite', (t) => {
  for (const [k, v] of Object.entries(kv)) t.objectStore('kv').put(v, k);
  for (const w of workouts) t.objectStore('workouts').put(w);
});

/** Replaces everything in one transaction: it all succeeds or nothing changes. */
export const replaceAll = ({ kv, workouts }) => tx(['kv', 'workouts'], 'readwrite', (t) => {
  t.objectStore('kv').clear();
  t.objectStore('workouts').clear();
  for (const [k, v] of Object.entries(kv)) t.objectStore('kv').put(v, k);
  for (const w of workouts) t.objectStore('workouts').put(w);
});
