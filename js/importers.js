// Parsers for the Hevy CSV export, Apple-Health text (via iOS Shortcut) and JSON backups. No DOM.
import { uid, compact } from './util.js';
import { buildNameIndex, matchExercise, slug } from './exercises.js';

export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const nl = text.indexOf('\n');
  const first = nl >= 0 ? text.slice(0, nl) : text;
  const delim = first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

const MONTHS = {
  jan: 0, jae: 0, jän: 0, feb: 1, mar: 2, mär: 2, mrz: 2, apr: 3, may: 4, mai: 4, jun: 5, jul: 6,
  aug: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, dez: 11,
};
const month = (s) => MONTHS[String(s).toLowerCase().slice(0, 3)];

// Accepts "26 Mar 2024, 07:39", "2024-03-26 07:39:00", "2024-03-26T07:39:00+01:00",
// "26.03.2024, 07:39", "26. März 2024 um 07:39", "Mar 26, 2024 7:39 AM". Returns ms or null.
export function parseFlexibleDate(s) {
  if (!s) return null;
  s = String(s).trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/))) {
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) && s.includes('T')) {
      const t = Date.parse(s);
      if (!Number.isNaN(t)) return t;
    }
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
  }
  if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\D+(\d{1,2}):(\d{2}))?/))) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return new Date(y, +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
  }
  if ((m = s.match(/^(\d{1,2})\.?\s+([A-Za-zÄÖÜäöü]+)\.?\s+(\d{4})(?:\D+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i))) {
    const mo = month(m[2]);
    if (mo != null) {
      let hh = +(m[4] || 0);
      if (m[6]) hh = (hh % 12) + (m[6].toLowerCase() === 'pm' ? 12 : 0);
      return new Date(+m[3], mo, +m[1], hh, +(m[5] || 0)).getTime();
    }
  }
  if ((m = s.match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})(?:\D+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i))) {
    const mo = month(m[1]);
    if (mo != null) {
      let hh = +(m[4] || 0);
      if (m[6]) hh = (hh % 12) + (m[6].toLowerCase() === 'pm' ? 12 : 0);
      return new Date(+m[3], mo, +m[2], hh, +(m[5] || 0)).getTime();
    }
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

const COLS = {
  title: ['title', 'workout name', 'workout_name'],
  start: ['start_time', 'start time', 'date'],
  end: ['end_time', 'end time'],
  description: ['description', 'workout notes', 'workout_notes'],
  exercise: ['exercise_title', 'exercise name', 'exercise_name', 'exercise'],
  superset: ['superset_id'],
  exNotes: ['exercise_notes', 'notes'],
  setIndex: ['set_index', 'set order', 'set_order'],
  setType: ['set_type'],
  kg: ['weight_kg', 'weight (kg)', 'weight'],
  lbs: ['weight_lbs', 'weight (lbs)'],
  reps: ['reps'],
  km: ['distance_km', 'distance (km)', 'distance'],
  miles: ['distance_miles', 'distance_mi'],
  sec: ['duration_seconds', 'seconds'],
  rpe: ['rpe'],
};

const num = (v) => {
  if (v == null) return null;
  const s = String(v).trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

const SET_TYPES = { warmup: 'w', 'warm up': 'w', dropset: 'd', 'drop set': 'd', failure: 'f' };

/**
 * Hevy CSV -> workouts. `exercises` = library + custom, `existing` = saved workouts (for duplicates).
 * Returns { workouts, newCustom, stats: { workouts, sets, skipped, unmatched: [names] } }.
 */
export function importHevyCSV(text, exercises, existing) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error('Die Datei enthält keine Daten.');
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const col = {};
  for (const [k, names] of Object.entries(COLS)) col[k] = header.findIndex((h) => names.includes(h));
  if (col.exercise < 0 || col.start < 0) {
    throw new Error(`Unbekanntes Format. Erwartet wird der Workout-Export aus Hevy. Gefundene Spalten: ${header.join(', ')}`);
  }
  const get = (r, k) => (col[k] >= 0 ? r[col[k]] : undefined);

  const idx = buildNameIndex(exercises);
  const custom = new Map(); // compact(name) -> exercise
  const unmatched = new Set();
  const existingStarts = new Set(existing.map((w) => Math.round(w.start / 60000)));

  const groups = new Map();
  for (const r of rows.slice(1)) {
    const startStr = get(r, 'start');
    const title = (get(r, 'title') || 'Workout').trim();
    const k = title + '|' + startStr;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }

  const resolve = (name, rowsOfEx) => {
    const hit = matchExercise(name, idx);
    if (hit) return hit;
    const ck = compact(name);
    if (!custom.has(ck)) {
      unmatched.add(name);
      const hasW = rowsOfEx.some((r) => (num(get(r, 'kg')) || num(get(r, 'lbs')) || 0) > 0);
      const hasR = rowsOfEx.some((r) => (num(get(r, 'reps')) || 0) > 0);
      const hasD = rowsOfEx.some((r) => (num(get(r, 'km')) || num(get(r, 'miles')) || 0) > 0);
      const hasT = rowsOfEx.some((r) => (num(get(r, 'sec')) || 0) > 0);
      const type = hasW ? 'weight' : hasR ? 'bodyweight' : hasD ? 'cardio' : hasT ? 'duration' : 'weight';
      custom.set(ck, {
        id: 'c-' + slug(name) + '-' + uid().slice(-4),
        en: name,
        de: name,
        muscle: 'other',
        equip: 'other',
        type,
        uni: false,
        custom: true,
        source: 'hevy',
      });
    }
    return { id: custom.get(ck).id, uni: null };
  };

  const workouts = [];
  let skipped = 0, setCount = 0;
  for (const grp of groups.values()) {
    const first = grp[0];
    const start = parseFlexibleDate(get(first, 'start'));
    if (start == null) { skipped++; continue; }
    if (existingStarts.has(Math.round(start / 60000))) { skipped++; continue; }
    const end = parseFlexibleDate(get(first, 'end'));
    // consecutive rows of the same exercise form one entry
    const runs = [];
    for (const r of grp) {
      const name = (get(r, 'exercise') || '').trim();
      if (!name) continue;
      const last = runs[runs.length - 1];
      if (last && last.name === name) last.rows.push(r);
      else runs.push({ name, rows: [r] });
    }
    const exercisesOut = runs.map((run) => {
      const hit = resolve(run.name, run.rows);
      const sets = run.rows
        .map((r, i) => ({ r, i, si: num(get(r, 'setIndex')) }))
        .sort((a, b) => (a.si ?? a.i) - (b.si ?? b.i))
        .map(({ r }) => {
          let w = num(get(r, 'kg'));
          const lbs = num(get(r, 'lbs'));
          if (w == null && lbs != null) w = Math.round(lbs * 0.45359237 * 100) / 100;
          let dist = num(get(r, 'km'));
          const mi = num(get(r, 'miles'));
          if (dist == null && mi != null) dist = Math.round(mi * 1.609344 * 1000) / 1000;
          const tRaw = String(get(r, 'setType') || '').trim().toLowerCase();
          setCount++;
          return {
            uid: uid(),
            type: SET_TYPES[tRaw] || 'n',
            w,
            r: num(get(r, 'reps')),
            dur: num(get(r, 'sec')),
            dist,
            rpe: num(get(r, 'rpe')),
            done: true,
          };
        });
      const note = (get(run.rows[0], 'exNotes') || '').trim();
      return { uid: uid(), exId: hit.id, uni: !!hit.uni, rest: null, note: note || '', sets };
    });
    if (!exercisesOut.length) { skipped++; continue; }
    workouts.push({
      id: uid(),
      title: (get(first, 'title') || 'Workout').trim(),
      start,
      end: end && end > start ? end : start + 60 * 60000,
      note: (get(first, 'description') || '').trim(),
      exercises: exercisesOut,
      source: 'hevy',
    });
    existingStarts.add(Math.round(start / 60000));
  }
  return {
    workouts,
    newCustom: [...custom.values()],
    stats: { workouts: workouts.length, sets: setCount, skipped, unmatched: [...unmatched] },
  };
}

// Lines like "2026-12-14T08:12:00+01:00;80,4" or "14.12.2026, 08:12  80.4 kg" -> [{t, kg}]
export function parseHealthText(text) {
  const out = [];
  const seen = new Set();
  const dateRes = [
    /\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?/,
    /\d{1,2}\.\d{1,2}\.\d{2,4}(?:,?\s*(?:um\s*)?\d{1,2}:\d{2})?/,
    /\d{1,2}\.?\s+[A-Za-zÄÖÜäöü]{3,}\.?\s+\d{4}(?:,?\s*(?:um\s*)?\d{1,2}:\d{2})?/,
    /[A-Za-z]{3,}\.?\s+\d{1,2},?\s+\d{4}(?:,?\s*(?:at\s*)?\d{1,2}:\d{2}\s*(?:AM|PM)?)?/i,
  ];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let t = null, rest = line;
    for (const re of dateRes) {
      const m = line.match(re);
      if (m) {
        t = parseFlexibleDate(m[0]);
        if (t != null) {
          rest = line.replace(m[0], ' ');
          break;
        }
      }
    }
    if (t == null) continue;
    const isLb = /\blbs?\b/i.test(rest);
    const nums = (rest.match(/\d+(?:[.,]\d+)?/g) || []).map((s) => Number(s.replace(',', '.')));
    let kg = nums.find((n) => (isLb ? n >= 55 && n <= 770 : n >= 25 && n <= 350));
    if (kg == null) continue;
    if (isLb) kg = kg * 0.45359237;
    kg = Math.round(kg * 100) / 100;
    const k = t + '|' + kg;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ t, kg });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function validateBackup(obj) {
  if (!obj || obj.app !== 'kraftlog' || !Array.isArray(obj.workouts)) {
    throw new Error('Das ist keine Kraftlog-Sicherung.');
  }
  return {
    workouts: obj.workouts || [],
    routines: obj.routines || [],
    custom: obj.custom || [],
    body: obj.body || [],
    settings: obj.settings || null,
  };
}
