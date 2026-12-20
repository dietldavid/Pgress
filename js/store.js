// Persistence: everything lives in IndexedDB on the device and is mirrored in memory (`state`).

const DB_NAME = 'pgress';
const STORES = ['workouts', 'routines', 'exercises', 'body'];

export const DEFAULT_SETTINGS = {
  uniMode: 'split', // 'split' = left/right logged separately, 'variant' = own variant, one value per set
  formula: 'epley',
  restDefault: 120,
  keepAwake: true,
  restSound: true,
  restSoundId: 'chime', // see sounds.js
  restSoundLoud: false, // also play when the iPhone is in silent mode
  uniPref: {}, // exId -> last used unilateral switch
  restPref: {}, // exId -> rest seconds
};

export const state = {
  workouts: [], // finished, newest first
  routines: [],
  custom: [], // custom exercises
  body: [], // [{id, t, kg, src}]
  pins: {}, // exId -> {text, updated}: pinned note per exercise, shown in every workout
  settings: { ...DEFAULT_SETTINGS },
  active: null, // running workout
  timer: null, // {endAt, total}
  version: 0,
};

let db = null;
const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export function bump() {
  state.version++;
  listeners.forEach((fn) => fn());
}

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const reqP = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

function tx(store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const getAll = (store) => tx(store, 'readonly', (s) => reqP(s.getAll())).then((p) => p);
const kvGet = (key) => new Promise((res, rej) => {
  const r = db.transaction('kv').objectStore('kv').get(key);
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const kvSet = (key, val) => tx('kv', 'readwrite', (s) => (val === undefined ? s.delete(key) : s.put(val, key)));

const sortWorkouts = () => state.workouts.sort((a, b) => b.start - a.start);
const sortBody = () => state.body.sort((a, b) => a.t - b.t);

export async function init() {
  db = await open();
  const [w, r, c, b] = await Promise.all(STORES.map(getAll));
  state.workouts = w;
  state.routines = r.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  state.custom = c;
  state.body = b;
  sortWorkouts();
  sortBody();
  state.settings = { ...DEFAULT_SETTINGS, ...((await kvGet('settings')) || {}) };
  state.active = (await kvGet('active')) || null;
  state.timer = (await kvGet('timer')) || null;
  state.pins = (await kvGet('pins')) || {};
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {}
  bump();
}

function upsert(arr, item) {
  const i = arr.findIndex((x) => x.id === item.id);
  if (i >= 0) arr[i] = item;
  else arr.push(item);
}

export async function putWorkouts(list) {
  list.forEach((w) => upsert(state.workouts, w));
  sortWorkouts();
  await tx('workouts', 'readwrite', (s) => list.forEach((w) => s.put(w)));
  bump();
}
export const putWorkout = (w) => putWorkouts([w]);
export async function deleteWorkout(id) {
  state.workouts = state.workouts.filter((w) => w.id !== id);
  await tx('workouts', 'readwrite', (s) => s.delete(id));
  bump();
}

export async function putRoutine(r) {
  upsert(state.routines, r);
  await tx('routines', 'readwrite', (s) => s.put(r));
  bump();
}
export async function deleteRoutine(id) {
  state.routines = state.routines.filter((r) => r.id !== id);
  await tx('routines', 'readwrite', (s) => s.delete(id));
  bump();
}

export async function putCustom(list) {
  list.forEach((e) => upsert(state.custom, e));
  await tx('exercises', 'readwrite', (s) => list.forEach((e) => s.put(e)));
  bump();
}
export async function deleteCustom(id) {
  state.custom = state.custom.filter((e) => e.id !== id);
  await tx('exercises', 'readwrite', (s) => s.delete(id));
  bump();
}

export async function putBody(list) {
  list.forEach((b) => upsert(state.body, b));
  sortBody();
  await tx('body', 'readwrite', (s) => list.forEach((b) => s.put(b)));
  bump();
}
export async function deleteBody(ids) {
  const set = new Set(ids);
  state.body = state.body.filter((b) => !set.has(b.id));
  await tx('body', 'readwrite', (s) => ids.forEach((id) => s.delete(id)));
  bump();
}

export async function setSetting(key, value) {
  state.settings[key] = value;
  await kvSet('settings', state.settings);
  bump();
}
export const saveSettings = () => kvSet('settings', state.settings);

// The running workout is written often (every input), so writes are debounced and flushed on hide.
let activeTimer = null;
export function saveActiveSoon() {
  clearTimeout(activeTimer);
  activeTimer = setTimeout(flushActive, 250);
}
export function flushActive() {
  clearTimeout(activeTimer);
  activeTimer = null;
  return kvSet('active', state.active ? JSON.parse(JSON.stringify(state.active)) : undefined);
}
export async function setActive(w) {
  state.active = w;
  await flushActive();
  bump();
}

export const saveTimer = () => kvSet('timer', state.timer || undefined);

// Pinned note per exercise. Empty text removes it.
export async function setPin(exId, text) {
  const t = String(text || '').trim();
  if (t) state.pins[exId] = { text: t, updated: Date.now() };
  else delete state.pins[exId];
  await kvSet('pins', state.pins);
  bump();
}

export function exportData() {
  return {
    app: 'pgress',
    version: 1,
    exported: new Date().toISOString(),
    workouts: state.workouts,
    routines: state.routines,
    custom: state.custom,
    body: state.body,
    settings: state.settings,
    pins: state.pins,
  };
}

export async function importData(data) {
  await putCustom(data.custom);
  await putWorkouts(data.workouts);
  for (const r of data.routines) await putRoutine(r);
  await putBody(data.body);
  if (data.settings) {
    state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
    await saveSettings();
  }
  if (data.pins && typeof data.pins === 'object') {
    for (const [id, p] of Object.entries(data.pins)) {
      if (p?.text && !(state.pins[id]?.updated > p.updated)) state.pins[id] = p;
    }
    await kvSet('pins', state.pins);
  }
  bump();
}

export async function wipe() {
  for (const s of [...STORES, 'kv']) await tx(s, 'readwrite', (st) => st.clear());
  Object.assign(state, {
    workouts: [], routines: [], custom: [], body: [], pins: {}, settings: { ...DEFAULT_SETTINGS }, active: null, timer: null,
  });
  bump();
}
