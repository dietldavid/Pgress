// Exercise library (#/exercises) and exercise detail with progress chart and records (#/exercise/:id).
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, empty, seg, actionSheet, confirmDialog, toast } from '../ui.js';
import { fmtNum, fmtKg, fmtClock, fmtDate, fmtDateShort, normalize, DAY } from '../util.js';
import { exName, getEx, ctx, keysForExercise, usageCounts, allExercises, bwAt, sessionsWithLive } from '../data.js';
import { exerciseSeries, exerciseRecords, isSplit, SESSION_METRICS } from '../stats.js';
import { setText } from '../format.js';
import { lineChart, COLORS } from '../chart.js';
import { muscleChips, matchesQuery, byName, exSub, openCustomForm, openPicker } from '../picker.js';
import { MUSCLES, EQUIP, TYPES } from '../exercises.js';
import { notepadCard } from '../notes.js';
import { go, refresh } from '../nav.js';

const view = { q: '', muscle: 'all', mode: null };

export function renderExercises(root) {
  const usage = usageCounts();
  view.mode ||= usage.size ? 'trained' : 'all';
  root.append(pageHead('Exercises', {
    right: h('button', { class: 'btn small ghost', onclick: () => openCustomForm({ onSave: (ex) => go('/exercise/' + encodeURIComponent(ex.id)) }) }, icon('plus', 18), 'Custom'),
  }));
  const listEl = h('div', { class: 'pick-list page' });
  const search = h('input', { class: 'input search', type: 'search', placeholder: 'Search exercises', value: view.q, oninput: () => { view.q = search.value; renderList(); } });
  root.append(
    seg([['trained', 'Trained'], ['all', 'All']], view.mode, (v) => { view.mode = v; renderList(); }, 'full'),
    search,
    muscleChips(view.muscle, (v) => { view.muscle = v; renderList(); }, [['custom', 'Custom']]),
    listEl,
  );

  function renderList() {
    const toks = normalize(view.q).split(' ').filter(Boolean);
    let items = allExercises().filter((e) =>
      (view.muscle === 'all' || (view.muscle === 'custom' ? e.custom : e.muscle === view.muscle)) && matchesQuery(e, toks));
    if (view.mode === 'trained') {
      items = items.filter((e) => usage.has(e.id)).sort((a, b) => usage.get(b.id) - usage.get(a.id) || byName(a, b));
    } else items.sort(byName);
    listEl.replaceChildren(...items.map((ex) => h('button', { class: 'pick-row', onclick: () => go('/exercise/' + encodeURIComponent(ex.id)) },
      h('div', { class: 'pick-main' }, h('b', null, exName(ex)), h('span', null, exSub(ex))),
      usage.get(ex.id) ? h('span', { class: 'count' }, `${usage.get(ex.id)}×`) : null,
      icon('right', 18))));
    if (!items.length) {
      listEl.append(empty(view.mode === 'trained' && !view.q ? 'Nothing trained yet' : 'Nothing found',
        view.mode === 'trained' ? 'Exercises show up here once you have trained them.' : 'Create it as a custom exercise.'));
    }
  }
  renderList();
}

const METRICS = {
  weight: [['e1rm', '1RM'], ['w', 'Weight'], ['vol', 'Set vol.'], ['svol', 'Volume']],
  bodyweight: [['reps', 'Reps'], ['treps', 'Total'], ['w', 'Added kg'], ['e1rm', '1RM incl. BW']],
  assisted: [['reps', 'Reps'], ['treps', 'Total'], ['e1rm', '1RM incl. BW']],
  duration: [['dur', 'Longest'], ['sdur', 'Total']],
  cardio: [['dist', 'Distance'], ['sdur', 'Duration']],
};
const METRIC_TITLE = {
  e1rm: 'Estimated 1RM', w: 'Heaviest weight', vol: 'Best set (kg × reps)', svol: 'Volume per session',
  reps: 'Most reps', treps: 'Reps per session', dur: 'Longest set', sdur: 'Total duration', dist: 'Distance',
};
const unitFmt = (metric) => (v) =>
  metric === 'reps' || metric === 'treps' ? `${fmtNum(v, 0)} reps`
    : metric === 'dur' || metric === 'sdur' ? fmtClock(v)
    : metric === 'dist' ? `${fmtNum(v, 2)} km`
    : `${fmtNum(v, 1)} kg`;

const detailState = new Map(); // exId -> {variant, metric, range}

export function renderExerciseDetail(root, rawId) {
  const id = decodeURIComponent(rawId);
  const ex = getEx(id);
  const c = ctx();
  const keys = keysForExercise(id);
  const ds = detailState.get(id) || {};
  detailState.set(id, ds);
  if (!ds.variant || !keys.includes(ds.variant)) {
    const latest = keys.map((k) => ({ k, t: sessionsWithLive(k).at(-1).start })).sort((a, b) => b.t - a.t)[0];
    ds.variant = latest?.k || id + (ex.uni ? '|u' : '');
  }
  const metrics = METRICS[ex.type] || METRICS.weight;
  if (!ds.metric || !metrics.some(([m]) => m === ds.metric)) ds.metric = metrics[0][0];
  ds.range ??= 365;

  const right = ex.custom && h('button', { class: 'icon-btn', 'aria-label': 'Options', onclick: () => customMenu(ex) }, icon('more', 24));
  root.append(pageHead(exName(ex), { back: true, right, sub: [MUSCLES[ex.muscle], EQUIP[ex.equip], TYPES[ex.type]].join(' · ') }));
  root.append(notepadCard(id, () => refresh()));

  if (keys.length > 1) {
    root.append(seg([[id, 'Bilateral'], [id + '|u', 'Unilateral']], ds.variant, (v) => { ds.variant = v; refresh(); }, 'full'));
  }
  const sessions = sessionsWithLive(ds.variant);
  if (!sessions.length) {
    root.append(empty('Not trained yet', 'Once you check off this exercise in a workout, you’ll see your history, the 1RM chart and your records here.'));
    return;
  }
  const isUni = ds.variant.endsWith('|u');
  const split = isSplit({ uni: isUni }, ex, state.settings);

  // ----- chart -----
  const chartBox = h('div', { class: 'card chart-card' });
  function drawChart() {
    const series = exerciseSeries(sessions, ex, c, ds.metric);
    const from = ds.range ? Date.now() - ds.range * DAY : -Infinity;
    const sideName = { all: METRIC_TITLE[ds.metric], L: 'Left', R: 'Right' };
    const colors = { all: COLORS[0], L: COLORS[0], R: COLORS[1] };
    const list = Object.entries(series).map(([side, pts]) => ({
      name: sideName[side],
      color: colors[side],
      points: pts.filter((p) => p.x >= from).map((p) => ({ x: p.x, y: p.y, label: p.set && !SESSION_METRICS.has(ds.metric) ? setText(p.set, ex, split) : '' })),
    })).filter((s) => s.points.length);
    const fmt = unitFmt(ds.metric);
    const last = list[0]?.points.at(-1);
    chartBox.replaceChildren(
      h('div', { class: 'chart-head' },
        h('div', null, h('div', { class: 'muted small' }, METRIC_TITLE[ds.metric]),
          h('div', { class: 'hero-sm' }, list.length > 1 ? list.map((s) => `${s.name[0]} ${fmt(s.points.at(-1).y)}`).join(' · ') : last ? fmt(last.y) : '–')),
        last && h('div', { class: 'muted small right' }, sessions.at(-1).live && last.x === sessions.at(-1).start ? h('span', { class: 'live-tag' }, 'in progress') : 'latest', h('br'), fmtDateShort(last.x))),
      lineChart(list, {
        height: 200,
        yFmt: fmt,
        xDomain: ds.range && list.length ? [Math.max(from, Math.min(...list.flatMap((s) => s.points.map((p) => p.x))) - 3 * DAY), Date.now()] : null,
        label: `${METRIC_TITLE[ds.metric]} over time`,
        emptyText: ds.metric === 'e1rm' && ex.type !== 'weight' ? 'Needs body weight data (Body tab).' : 'No data in this period',
      }),
      seg(metrics, ds.metric, (v) => { ds.metric = v; drawChart(); }, 'small full'),
      seg([[30, '1M'], [90, '3M'], [180, '6M'], [365, '1Y'], [0, 'All']], ds.range, (v) => { ds.range = v; drawChart(); }, 'small full'));
  }
  drawChart();
  root.append(chartBox);

  // ----- records -----
  const rec = exerciseRecords(sessions, ex, c);
  const tile = (label, side, key, fmt) => {
    const vals = Object.entries(rec.sides).filter(([, r]) => r[key]);
    if (!vals.length) return null;
    const same = vals.every(([, r]) => Math.abs(r[key].value - vals[0][1][key].value) < 1e-6);
    const text = vals.length > 1 && !same ? vals.map(([s, r]) => `${s} ${fmt(r[key].value)}`).join(' · ') : fmt(vals[0][1][key].value);
    const date = vals.length > 1 && !same ? '' : fmtDate(vals[0][1][key].date);
    return h('div', { class: 'stat' }, h('span', null, label), h('b', null, text), date && h('small', null, date));
  };
  const tiles = [];
  if (ex.type === 'weight') {
    tiles.push(tile('Best 1RM', 'all', 'e1rm', (v) => fmtNum(v, 1) + ' kg'), tile('Heaviest weight', 'all', 'w', (v) => fmtKg(v) + ' kg'),
      tile('Best set volume', 'all', 'vol', (v) => fmtNum(v, 0) + ' kg'));
    const best = Math.max(0, ...Object.values(rec.sides).map((r) => r.e1rm?.value || 0));
    const bw = bwAt(Date.now());
    if (best && bw) tiles.push(h('div', { class: 'stat' }, h('span', null, '1RM ÷ body weight'), h('b', null, fmtNum(best / bw, 2) + ' ×'), h('small', null, `at ${fmtNum(bw, 1)} kg`)));
  } else if (ex.type === 'bodyweight' || ex.type === 'assisted') {
    tiles.push(tile('Most reps', 'all', 'reps', (v) => fmtNum(v, 0)), ex.type === 'bodyweight' && tile('Max added weight', 'all', 'w', (v) => fmtKg(v) + ' kg'));
  } else if (ex.type === 'duration') {
    tiles.push(tile('Longest set', 'all', 'dur', fmtClock));
  } else {
    tiles.push(tile('Longest distance', 'all', 'dist', (v) => fmtNum(v, 2) + ' km'));
  }
  tiles.push(h('div', { class: 'stat' }, h('span', null, 'Sessions'), h('b', null, String(rec.count))));
  root.append(h('div', { class: 'stat-grid' }, tiles.filter(Boolean)));

  if (rec.repMax.size) {
    const rows = [...rec.repMax.entries()].sort((a, b) => a[0] - b[0]).slice(0, 15);
    root.append(h('div', { class: 'section-head' }, h('h2', null, 'Best weight per rep count')),
      h('table', { class: 'table card' },
        h('thead', null, h('tr', null, h('th', null, 'Reps'), h('th', null, 'Weight'), h('th', null, 'Est. 1RM'), h('th', null, 'Date'))),
        h('tbody', null, rows.map(([r, v]) => h('tr', null,
          h('td', null, String(r)), h('td', null, `${fmtKg(v.w)} kg`),
          h('td', null, `${fmtNum(r === 1 ? v.w : state.settings.formula === 'brzycki' ? (v.w * 36) / (37 - Math.min(r, 30)) : v.w * (1 + r / 30), 1)} kg`),
          h('td', { class: 'muted' }, fmtDateShort(v.date)))))));
  }

  // ----- session list -----
  root.append(h('div', { class: 'section-head' }, h('h2', null, 'History')));
  const recent = [...sessions].reverse();
  const listEl = h('div', { class: 'sess-list' });
  let n = 0;
  const more = h('button', { class: 'btn secondary block', onclick: () => add(30) }, 'Show more');
  function add(k) {
    for (const sess of recent.slice(n, n + k)) {
      const sets = sess.entry.sets.filter((s) => s.type !== 'w');
      listEl.append(h('button', { class: 'card sess', onclick: () => go(sess.live ? '/workout' : '/history/' + sess.wid) },
        h('div', { class: 'sess-head' }, h('b', null, fmtDate(sess.start)), sess.live ? h('span', { class: 'small live-tag' }, 'in progress') : h('span', { class: 'muted small' }, sess.title)),
        h('div', { class: 'sess-sets' }, sets.map((s) => h('span', null, setText(s, ex, split)))),
        sess.entry.note && h('div', { class: 'ex-last-note' }, icon('note', 13), h('span', null, sess.entry.note)),
        sess.entry.sets.filter((s) => s.note).map((s) => h('div', { class: 'ex-last-note' }, icon('note', 13), h('span', null, `${setText(s, ex, split)}: ${s.note}`)))));
    }
    n += k;
    if (n >= recent.length) more.remove();
  }
  root.append(listEl, more);
  add(15);
}

async function customMenu(ex) {
  const v = await actionSheet(exName(ex), [
    { label: 'Edit', value: 'edit', icon: 'edit' },
    { label: 'Merge into another exercise', value: 'merge', icon: 'list' },
    { label: 'Delete', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'edit') openCustomForm({ ex, onSave: () => refresh() });
  if (v === 'merge') {
    openPicker({
      multi: false,
      exclude: [ex.id],
      title: 'Merge into …',
      onPick: async ([target]) => {
        if (!(await confirmDialog(`All entries of “${exName(ex)}” will be moved to “${exName(target)}” and the custom exercise will be deleted.`, { ok: 'Merge' }))) return;
        const changed = state.workouts.filter((w) => w.exercises.some((e) => e.exId === ex.id));
        changed.forEach((w) => w.exercises.forEach((e) => { if (e.exId === ex.id) e.exId = target; }));
        await store.putWorkouts(changed);
        for (const r of state.routines.filter((r) => r.exercises.some((e) => e.exId === ex.id))) {
          r.exercises.forEach((e) => { if (e.exId === ex.id) e.exId = target; });
          await store.putRoutine(r);
        }
        const pin = state.pins[ex.id]?.text;
        if (pin) await store.setPin(target, [state.pins[target]?.text, pin].filter(Boolean).join('\n'));
        if (pin) await store.setPin(ex.id, '');
        await store.deleteCustom(ex.id);
        toast(`${changed.length} ${changed.length === 1 ? 'workout' : 'workouts'} moved`, { kind: 'ok' });
        location.replace('#/exercise/' + encodeURIComponent(target));
      },
    });
  }
  if (v === 'del') {
    const used = state.workouts.some((w) => w.exercises.some((e) => e.exId === ex.id));
    if (!(await confirmDialog(used ? 'This exercise appears in workouts. There it will show up as “Deleted exercise”. Delete anyway?' : 'Delete exercise?', { ok: 'Delete', danger: true }))) return;
    await store.deleteCustom(ex.id);
    go('/exercises');
  }
}
