// Training analysis: estimated 1RM, PRs, comparison to the previous session, strength index.
// Pure functions (no DOM). `ctx` = { settings, bwAt(ts) -> kg|null, getEx(id) -> exercise }.
import { fmtNum, fmtClock, weekStart, median, DAY } from './util.js';

export const REPS_TYPES = new Set(['weight', 'bodyweight', 'assisted']);
const METRICS = ['e1rm', 'w', 'vol', 'reps', 'dur', 'dist'];

export function e1rm(w, r, formula = 'epley') {
  if (!(w > 0) || !(r > 0)) return 0;
  if (r === 1) return w;
  if (formula === 'brzycki') return (w * 36) / (37 - Math.min(r, 30));
  return w * (1 + r / 30);
}

export const isWork = (set) => set.type !== 'w';
export const isDone = (set) => set.done !== false;
export const entryKey = (entry) => entry.exId + (entry.uni ? '|u' : '');

// Left/right logged separately?
export function isSplit(entry, ex, settings) {
  return !!entry.uni && settings.uniMode === 'split' && REPS_TYPES.has(ex.type);
}
export const sidesFor = (entry, ex, settings) => (isSplit(entry, ex, settings) ? ['L', 'R'] : ['all']);

// Works for sets logged in either unilateral mode.
export function repsOf(set, side) {
  if (side === 'L') return set.rL ?? set.r ?? null;
  if (side === 'R') return set.rR ?? set.r ?? null;
  if (set.r != null) return set.r;
  const v = [set.rL, set.rR].filter((x) => x != null);
  return v.length ? Math.min(...v) : null;
}

export function setMetrics(set, ex, side, formula, bw) {
  const m = { e1rm: 0, w: 0, vol: 0, reps: 0, dur: 0, dist: 0 };
  const t = ex.type;
  if (REPS_TYPES.has(t)) {
    const r = repsOf(set, side) || 0;
    const w = set.w || 0;
    m.reps = r;
    if (t === 'weight') {
      m.w = w;
      m.e1rm = e1rm(w, r, formula);
      m.vol = w * r;
    } else if (t === 'bodyweight') {
      m.w = w; // added weight
      m.vol = w * r;
      if (bw) m.e1rm = e1rm(bw + w, r, formula);
    } else if (bw) {
      m.e1rm = e1rm(Math.max(bw - w, 0), r, formula); // assisted: w = assistance
    }
  } else if (t === 'duration') {
    m.dur = set.dur || 0;
  } else {
    m.dist = set.dist || 0;
    m.dur = set.dur || 0;
  }
  return m;
}

export function prTypes(ex) {
  switch (ex.type) {
    case 'weight': return ['e1rm', 'w', 'vol'];
    case 'bodyweight': return ['reps', 'w'];
    case 'assisted': return ['reps'];
    case 'duration': return ['dur'];
    default: return ['dist', 'dur'];
  }
}

export const PR_LABEL = { e1rm: '1RM', w: 'Weight', vol: 'Set volume', reps: 'Reps', dur: 'Duration', dist: 'Distance' };

export function fmtMetric(type, v) {
  if (type === 'reps') return fmtNum(v, 0) + ' reps';
  if (type === 'dur') return fmtClock(v);
  if (type === 'dist') return fmtNum(v, 2) + ' km';
  return fmtNum(v, 1) + ' kg';
}

const emptyBest = () => ({ e1rm: 0, w: 0, vol: 0, reps: 0, dur: 0, dist: 0 });
function maxInto(b, m) {
  for (const k of METRICS) if (m[k] > b[k]) b[k] = m[k];
}

function scoreOf(m, ex) {
  if (ex.type === 'weight') return m.e1rm || m.w;
  if (REPS_TYPES.has(ex.type)) return m.e1rm || m.reps + m.w / 1000;
  if (ex.type === 'duration') return m.dur;
  return m.dist || m.dur;
}

// Map key -> sessions [{wid, start, entry, title}] ascending by date. Only finished workouts.
export function buildIndex(workouts) {
  const idx = new Map();
  const sorted = [...workouts].sort((a, b) => a.start - b.start);
  for (const w of sorted) {
    for (const entry of w.exercises) {
      if (!entry.sets.some((s) => isDone(s) && isWork(s))) continue;
      const k = entryKey(entry);
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push({ wid: w.id, start: w.start, entry, title: w.title });
    }
  }
  return idx;
}

// Pair each set with the same-position set of the previous session (warm-ups with warm-ups).
export function alignPrev(entry, prevEntry) {
  if (!prevEntry) return entry.sets.map(() => null);
  const pw = prevEntry.sets.filter((s) => isDone(s) && s.type === 'w');
  const pk = prevEntry.sets.filter((s) => isDone(s) && s.type !== 'w');
  let iw = 0, ik = 0;
  return entry.sets.map((s) => (s.type === 'w' ? pw[iw++] || null : pk[ik++] || null));
}

// Did `cur` beat `prev`? -> { dir: 'up'|'down'|'same'|'mixed', text }
export function compareSet(cur, prev, ex, sides, formula, bw, pbw) {
  let anyUp = false, anyDown = false;
  const texts = [];
  for (const side of sides) {
    const c = setMetrics(cur, ex, side, formula, bw);
    const p = setMetrics(prev, ex, side, formula, pbw);
    let dir = 'same', text = '';
    if (REPS_TYPES.has(ex.type)) {
      const sign = ex.type === 'assisted' ? -1 : 1; // less assistance = more
      const cw = sign * (cur.w || 0), pw = sign * (prev.w || 0);
      const cr = c.reps, pr = p.reps;
      if (cw >= pw && cr >= pr && (cw > pw || cr > pr)) {
        dir = 'up';
        const parts = [];
        if (cw > pw) parts.push(ex.type === 'assisted' ? `−${fmtNum(cw - pw, 2)} kg Hilfe` : `+${fmtNum(cw - pw, 2)} kg`);
        if (cr > pr) parts.push(`+${fmtNum(cr - pr, 0)} ${cr - pr === 1 ? 'rep' : 'reps'}`);
        text = parts.join(', ');
      } else if (cw <= pw && cr <= pr) {
        if (cw < pw || cr < pr) dir = 'down';
      } else if (c.e1rm > 0 && p.e1rm > 0) {
        // more weight but fewer reps (or vice versa): let the estimated 1RM decide
        if (c.e1rm > p.e1rm + 0.05) {
          dir = 'up';
          text = `1RM +${fmtNum(c.e1rm - p.e1rm, 1)} kg`;
        } else if (c.e1rm < p.e1rm - 0.05) dir = 'down';
      }
    } else if (ex.type === 'duration') {
      if (c.dur > p.dur) { dir = 'up'; text = `+${fmtClock(c.dur - p.dur)}`; }
      else if (c.dur < p.dur) dir = 'down';
    } else {
      if (c.dist > p.dist + 1e-9) { dir = 'up'; text = `+${fmtNum(c.dist - p.dist, 2)} km`; }
      else if (c.dist < p.dist - 1e-9) dir = 'down';
      else if (c.dist > 0 && c.dur && p.dur && c.dur < p.dur) { dir = 'up'; text = `${fmtClock(p.dur - c.dur)} faster`; }
    }
    if (dir === 'up') {
      anyUp = true;
      texts.push(sides.length > 1 ? `${side}: ${text}` : text);
    } else if (dir === 'down') anyDown = true;
  }
  if (anyUp && !anyDown) return { dir: 'up', text: texts.join(' · ') };
  if (anyDown && !anyUp) return { dir: 'down', text: '' };
  return { dir: anyUp ? 'mixed' : 'same', text: texts.join(' · ') };
}

// Per set of `entry`: PRs vs. all history (+ earlier sets this workout) and comparison to the last session.
export function evaluateEntry(entry, ex, { sessionsBefore, priorSets = [], ctx, ts }) {
  const { settings, bwAt } = ctx;
  const formula = settings.formula;
  const sides = sidesFor(entry, ex, settings);
  const bw = bwAt ? bwAt(ts) : null;
  const types = prTypes(ex);
  const best = Object.fromEntries(sides.map((s) => [s, emptyBest()]));
  for (const sess of sessionsBefore) {
    const sbw = bwAt ? bwAt(sess.start) : null;
    for (const set of sess.entry.sets) {
      if (!isDone(set) || !isWork(set)) continue;
      for (const side of sides) maxInto(best[side], setMetrics(set, ex, side, formula, sbw));
    }
  }
  for (const set of priorSets) {
    if (!set.done || !isWork(set)) continue;
    for (const side of sides) maxInto(best[side], setMetrics(set, ex, side, formula, bw));
  }
  const hasHistory = sessionsBefore.length > 0;
  const prevSess = sessionsBefore[sessionsBefore.length - 1];
  const prevAligned = alignPrev(entry, prevSess?.entry);
  const pbw = prevSess && bwAt ? bwAt(prevSess.start) : null;
  return entry.sets.map((set, i) => {
    const res = { pr: [], cmp: null, prev: prevAligned[i] };
    if (!set.done || !isWork(set)) return res;
    for (const side of sides) {
      const m = setMetrics(set, ex, side, formula, bw);
      if (hasHistory) {
        for (const t of types) if (m[t] > 0 && m[t] > best[side][t] + 1e-6) res.pr.push({ type: t, side, value: m[t] });
      }
      maxInto(best[side], m);
    }
    if (prevAligned[i]) res.cmp = compareSet(set, prevAligned[i], ex, sides, formula, bw, pbw);
    return res;
  });
}

// One chronological pass over all workouts: Map wid -> { count, bySet: Map setUid -> [pr] }
export function computeAllPRs(workouts, ctx) {
  const { settings, bwAt, getEx } = ctx;
  const res = new Map();
  const bests = new Map();
  const seen = new Set();
  const sorted = [...workouts].sort((a, b) => a.start - b.start);
  for (const w of sorted) {
    const bw = bwAt ? bwAt(w.start) : null;
    const bySet = new Map();
    const newKeys = [];
    for (const entry of w.exercises) {
      const ex = getEx(entry.exId);
      const key = entryKey(entry);
      const sides = sidesFor(entry, ex, settings);
      const types = prTypes(ex);
      if (!bests.has(key)) bests.set(key, {});
      const kb = bests.get(key);
      for (const s of sides) kb[s] ||= emptyBest();
      for (const set of entry.sets) {
        if (!isDone(set) || !isWork(set)) continue;
        const hits = [];
        for (const side of sides) {
          const m = setMetrics(set, ex, side, settings.formula, bw);
          if (seen.has(key)) {
            for (const t of types) if (m[t] > 0 && m[t] > kb[side][t] + 1e-6) hits.push({ type: t, side, value: m[t] });
          }
          maxInto(kb[side], m);
        }
        if (hits.length) bySet.set(set.uid, hits);
        newKeys.push(key);
      }
    }
    newKeys.forEach((k) => seen.add(k));
    res.set(w.id, { count: bySet.size, bySet });
  }
  return res;
}

export function sessionStats(entry, ex, ctx, ts) {
  const { settings, bwAt } = ctx;
  const sides = sidesFor(entry, ex, settings);
  const bw = bwAt ? bwAt(ts) : null;
  const out = { sides: {}, vol: 0, reps: 0, sets: 0, dur: 0, dist: 0 };
  for (const s of sides) out.sides[s] = { ...emptyBest(), bestSet: null, score: -1 };
  for (const set of entry.sets) {
    if (!isDone(set) || !isWork(set)) continue;
    out.sets++;
    for (const side of sides) {
      const m = setMetrics(set, ex, side, settings.formula, bw);
      const b = out.sides[side];
      maxInto(b, m);
      const sc = scoreOf(m, ex);
      if (sc > b.score) {
        b.score = sc;
        b.bestSet = set;
      }
      out.vol += m.vol;
      out.reps += m.reps;
    }
    out.dur += set.dur || 0;
    out.dist += set.dist || 0;
  }
  return out;
}

export function workoutTotals(w, ctx) {
  let vol = 0, sets = 0;
  for (const entry of w.exercises) {
    const st = sessionStats(entry, ctx.getEx(entry.exId), ctx, w.start);
    vol += st.vol;
    sets += st.sets;
  }
  return { vol, sets, dur: w.end && w.start ? (w.end - w.start) / 1000 : 0 };
}

const peak = (st, k) => Math.max(0, ...Object.values(st.sides).map((s) => s[k]));

// Session vs. previous session of the same exercise
export function compareToPrev(entry, ex, sessionsBefore, ctx, ts) {
  const prev = sessionsBefore[sessionsBefore.length - 1];
  if (!prev) return null;
  const a = sessionStats(entry, ex, ctx, ts);
  const b = sessionStats(prev.entry, ex, ctx, prev.start);
  return {
    prevStart: prev.start,
    e1rm: [peak(a, 'e1rm'), peak(b, 'e1rm')],
    w: [peak(a, 'w'), peak(b, 'w')],
    reps: [peak(a, 'reps'), peak(b, 'reps')],
    vol: [a.vol, b.vol],
    treps: [a.reps, b.reps],
    dur: [peak(a, 'dur'), peak(b, 'dur')],
    dist: [peak(a, 'dist'), peak(b, 'dist')],
  };
}

export const SESSION_METRICS = new Set(['svol', 'treps', 'sdur']);

// Chart data for one exercise variant: { side: [{x, y, sess}] }
export function exerciseSeries(sessions, ex, ctx, metric) {
  const out = {};
  for (const sess of sessions) {
    const st = sessionStats(sess.entry, ex, ctx, sess.start);
    if (SESSION_METRICS.has(metric)) {
      const y = metric === 'svol' ? st.vol : metric === 'treps' ? st.reps : st.dur;
      if (y > 0) (out.all ||= []).push({ x: sess.start, y, sess, st });
      continue;
    }
    for (const [side, b] of Object.entries(st.sides)) {
      const y = b[metric];
      if (y > 0) (out[side] ||= []).push({ x: sess.start, y, sess, st, set: b.bestSet });
    }
  }
  return out;
}

// All-time records for an exercise variant + rep-max table (heaviest weight per rep count)
export function exerciseRecords(sessions, ex, ctx) {
  const rec = {};
  const repMax = new Map();
  for (const sess of sessions) {
    const st = sessionStats(sess.entry, ex, ctx, sess.start);
    for (const [side, b] of Object.entries(st.sides)) {
      const r = (rec[side] ||= {});
      for (const k of METRICS) {
        if (b[k] > 0 && (!r[k] || b[k] > r[k].value)) r[k] = { value: b[k], date: sess.start };
      }
    }
    if (ex.type === 'weight') {
      for (const set of sess.entry.sets) {
        if (!isDone(set) || !isWork(set)) continue;
        const reps = repsOf(set, 'all');
        if (!(reps > 0) || !(set.w > 0)) continue;
        const cur = repMax.get(reps);
        if (!cur || set.w > cur.w) repMax.set(reps, { w: set.w, date: sess.start });
      }
    }
  }
  return { sides: rec, repMax, count: sessions.length };
}

// ---------- body weight ----------

// Daily averages, ascending: [{t: dayStart+12h, kg}]
export function bodyDaily(body) {
  const byDay = new Map();
  for (const b of body) {
    const d = new Date(b.t);
    d.setHours(12, 0, 0, 0);
    const k = d.getTime();
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(b.kg);
  }
  return [...byDay.entries()]
    .map(([t, arr]) => ({ t, kg: arr.reduce((s, v) => s + v, 0) / arr.length }))
    .sort((a, b) => a.t - b.t);
}

// Trailing average over `days` calendar days, evaluated at every measured day
export function movingAvg(daily, days = 7) {
  const out = [];
  let lo = 0, sum = 0;
  for (let i = 0; i < daily.length; i++) {
    sum += daily[i].kg;
    while (daily[i].t - daily[lo].t >= days * DAY) sum -= daily[lo++].kg;
    out.push({ t: daily[i].t, kg: sum / (i - lo + 1) });
  }
  return out;
}

export function weeklyBody(daily) {
  const m = new Map();
  for (const d of daily) {
    const k = weekStart(d.t);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(d.kg);
  }
  const out = new Map();
  for (const [k, arr] of m) out.set(k, arr.reduce((s, v) => s + v, 0) / arr.length);
  return out;
}

// Strength across all weight-based exercises (body-weight exercises are left out: their 1RM
// includes body weight and would correlate with it by construction).
//  level:  weekly mean of (session 1RM / that exercise's median 1RM in the range) in %
//  change: weekly mean of the 1RM change vs. the previous session of the same exercise in %
export function strengthData(index, ctx, from, to) {
  const level = new Map();
  const change = new Map();
  const push = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
  for (const [key, sessions] of index) {
    const ex = ctx.getEx(key.split('|')[0]);
    if (ex.type !== 'weight') continue;
    const pts = [];
    for (const s of sessions) {
      const st = sessionStats(s.entry, ex, ctx, s.start);
      const vals = Object.values(st.sides).map((b) => b.e1rm).filter((v) => v > 0);
      if (vals.length) pts.push({ t: s.start, v: vals.reduce((a, b) => a + b, 0) / vals.length });
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (b.t < from || b.t > to || b.t - a.t > 42 * DAY) continue;
      const pct = Math.max(-20, Math.min(20, (b.v / a.v - 1) * 100));
      push(change, weekStart(b.t), pct);
    }
    const inRange = pts.filter((p) => p.t >= from && p.t <= to);
    if (inRange.length >= 3) {
      const ref = median(inRange.map((p) => p.v));
      for (const p of inRange) push(level, weekStart(p.t), (p.v / ref) * 100);
    }
  }
  const avg = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
  return {
    level: [...level.entries()].map(([k, arr]) => ({ week: k, y: avg(arr), n: arr.length })).sort((a, b) => a.week - b.week),
    change: new Map([...change.entries()].map(([k, arr]) => [k, { y: avg(arr), n: arr.length }])),
  };
}
