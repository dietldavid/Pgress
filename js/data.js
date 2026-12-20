// App-level queries on top of the store, cached per data version.
import { state } from './store.js';
import { LIBRARY, LIB_MAP } from './exercises.js';
import { buildIndex, computeAllPRs, entryKey, isWork } from './stats.js';
import { DAY } from './util.js';

let cache = { v: -1 };
function c() {
  if (cache.v !== state.version) cache = { v: state.version };
  return cache;
}

function customMap() {
  const k = c();
  return (k.custom ||= new Map(state.custom.map((e) => [e.id, e])));
}

export function getEx(id) {
  return (
    LIB_MAP.get(id) ||
    customMap().get(id) || { id, en: 'Deleted exercise', de: 'Deleted exercise', muscle: 'other', equip: 'other', type: 'weight', uni: false, missing: true }
  );
}

export function exName(exOrId) {
  const ex = typeof exOrId === 'string' ? getEx(exOrId) : exOrId;
  return ex.en;
}

export const allExercises = () => [...LIBRARY, ...state.custom];

export function index() {
  const k = c();
  return (k.index ||= buildIndex(state.workouts));
}

// Body weight at a point in time: last measurement within 45 days before, else first within 14 days after.
function bodySorted() {
  const k = c();
  return (k.body ||= state.body.map((b) => ({ t: b.t, kg: b.kg })).sort((a, b) => a.t - b.t));
}
export function bwAt(ts) {
  const arr = bodySorted();
  if (!arr.length) return null;
  let lo = 0, hi = arr.length - 1, pos = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].t <= ts) { pos = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  if (pos >= 0 && ts - arr[pos].t <= 45 * DAY) return arr[pos].kg;
  if (pos + 1 < arr.length && arr[pos + 1].t - ts <= 14 * DAY) return arr[pos + 1].kg;
  return null;
}

export const ctx = () => ({ settings: state.settings, bwAt, getEx });

export function prs() {
  const k = c();
  return (k.prs ||= computeAllPRs(state.workouts, ctx()));
}

export function sessionsFor(key, beforeTs = Infinity, excludeId = null) {
  return (index().get(key) || []).filter((s) => s.start < beforeTs && s.wid !== excludeId);
}

// Exercise ids by most recent use
export function recentExercises(limit = 12) {
  const k = c();
  if (!k.recent) {
    const seen = new Set();
    for (const w of state.workouts) for (const e of w.exercises) seen.add(e.exId);
    k.recent = [...seen];
  }
  return k.recent.slice(0, limit);
}

export function usageCounts() {
  const k = c();
  if (!k.usage) {
    k.usage = new Map();
    for (const w of state.workouts) {
      for (const e of w.exercises) {
        if (e.sets.some(isWork)) k.usage.set(e.exId, (k.usage.get(e.exId) || 0) + 1);
      }
    }
  }
  return k.usage;
}

// Saved sessions plus the running workout (only its checked-off sets). Not cached: the running workout changes with every set.
export function sessionsWithLive(key) {
  const saved = index().get(key) || [];
  if (!state.active) return saved;
  const live = (buildIndex([state.active]).get(key) || []).map((s) => ({
    ...s, live: true, entry: { ...s.entry, sets: s.entry.sets.filter((x) => x.done) },
  }));
  return live.length ? [...saved, ...live].sort((a, b) => a.start - b.start) : saved;
}

export function keysForExercise(exId) {
  return [exId, exId + '|u'].filter((k) => sessionsWithLive(k).length);
}

export { entryKey };
