// Exercise library (#/exercises) and exercise detail with progress chart and records (#/exercise/:id).
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, empty, seg, actionSheet, confirmDialog, toast } from '../ui.js';
import { fmtNum, fmtKg, fmtClock, fmtDate, fmtDateShort, normalize, DAY } from '../util.js';
import { exName, getEx, ctx, index, keysForExercise, usageCounts, allExercises, bwAt } from '../data.js';
import { exerciseSeries, exerciseRecords, isSplit, SESSION_METRICS } from '../stats.js';
import { setText } from '../format.js';
import { lineChart, COLORS } from '../chart.js';
import { muscleChips, matchesQuery, byName, exSub, openCustomForm, openPicker } from '../picker.js';
import { MUSCLES, EQUIP, TYPES } from '../exercises.js';
import { go, refresh } from '../nav.js';

const view = { q: '', muscle: 'all', mode: null };

export function renderExercises(root) {
  const usage = usageCounts();
  view.mode ||= usage.size ? 'trained' : 'all';
  root.append(pageHead('Übungen', {
    right: h('button', { class: 'btn small ghost', onclick: () => openCustomForm({ onSave: (ex) => go('/exercise/' + encodeURIComponent(ex.id)) }) }, icon('plus', 18), 'Eigene'),
  }));
  const listEl = h('div', { class: 'pick-list page' });
  const search = h('input', { class: 'input search', type: 'search', placeholder: 'Übung suchen', value: view.q, oninput: () => { view.q = search.value; renderList(); } });
  root.append(
    seg([['trained', 'Trainiert'], ['all', 'Alle']], view.mode, (v) => { view.mode = v; renderList(); }, 'full'),
    search,
    muscleChips(view.muscle, (v) => { view.muscle = v; renderList(); }, [['custom', 'Eigene']]),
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
      listEl.append(empty(view.mode === 'trained' && !view.q ? 'Noch nichts trainiert' : 'Nichts gefunden',
        view.mode === 'trained' ? 'Hier erscheinen Übungen, sobald du sie trainiert hast.' : 'Leg sie als eigene Übung an.'));
    }
  }
  renderList();
}

const METRICS = {
  weight: [['e1rm', '1RM'], ['w', 'Gewicht'], ['vol', 'Satzvol.'], ['svol', 'Volumen']],
  bodyweight: [['reps', 'Wdh.'], ['treps', 'Gesamt'], ['w', 'Zusatz-kg'], ['e1rm', '1RM inkl. KG']],
  assisted: [['reps', 'Wdh.'], ['treps', 'Gesamt'], ['e1rm', '1RM inkl. KG']],
  duration: [['dur', 'Längste'], ['sdur', 'Gesamt']],
  cardio: [['dist', 'Distanz'], ['sdur', 'Dauer']],
};
const METRIC_TITLE = {
  e1rm: 'Geschätztes 1RM', w: 'Höchstes Gewicht', vol: 'Bester Satz (kg × Wdh.)', svol: 'Volumen pro Training',
  reps: 'Meiste Wiederholungen', treps: 'Wiederholungen pro Training', dur: 'Längster Satz', sdur: 'Gesamtdauer', dist: 'Distanz',
};
const unitFmt = (metric) => (v) =>
  metric === 'reps' || metric === 'treps' ? `${fmtNum(v, 0)} Wdh.`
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
    const latest = keys.map((k) => ({ k, t: index().get(k).at(-1).start })).sort((a, b) => b.t - a.t)[0];
    ds.variant = latest?.k || id + (ex.uni ? '|u' : '');
  }
  const metrics = METRICS[ex.type] || METRICS.weight;
  if (!ds.metric || !metrics.some(([m]) => m === ds.metric)) ds.metric = metrics[0][0];
  ds.range ??= 365;

  const right = ex.custom && h('button', { class: 'icon-btn', 'aria-label': 'Optionen', onclick: () => customMenu(ex) }, icon('more', 24));
  root.append(pageHead(exName(ex), { back: true, right, sub: [MUSCLES[ex.muscle], EQUIP[ex.equip], TYPES[ex.type]].join(' · ') }));

  if (keys.length > 1) {
    root.append(seg([[id, 'Beidseitig'], [id + '|u', 'Unilateral']], ds.variant, (v) => { ds.variant = v; refresh(); }, 'full'));
  }
  const sessions = index().get(ds.variant) || [];
  if (!sessions.length) {
    root.append(empty('Noch nicht trainiert', 'Sobald du diese Übung in einem Workout abhakst, siehst du hier deinen Verlauf, den 1RM-Graphen und deine Rekorde.'));
    return;
  }
  const isUni = ds.variant.endsWith('|u');
  const split = isSplit({ uni: isUni }, ex, state.settings);

  // ----- chart -----
  const chartBox = h('div', { class: 'card chart-card' });
  function drawChart() {
    const series = exerciseSeries(sessions, ex, c, ds.metric);
    const from = ds.range ? Date.now() - ds.range * DAY : -Infinity;
    const sideName = { all: METRIC_TITLE[ds.metric], L: 'Links', R: 'Rechts' };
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
        last && h('div', { class: 'muted small right' }, 'zuletzt', h('br'), fmtDateShort(last.x))),
      lineChart(list, {
        height: 200,
        yFmt: fmt,
        xDomain: ds.range && list.length ? [Math.max(from, Math.min(...list.flatMap((s) => s.points.map((p) => p.x))) - 3 * DAY), Date.now()] : null,
        label: `${METRIC_TITLE[ds.metric]} über die Zeit`,
        emptyText: ds.metric === 'e1rm' && ex.type !== 'weight' ? 'Braucht Körpergewichtsdaten (Tab „Körper“).' : 'Keine Daten im Zeitraum',
      }),
      seg(metrics, ds.metric, (v) => { ds.metric = v; drawChart(); }, 'small full'),
      seg([[30, '1M'], [90, '3M'], [180, '6M'], [365, '1J'], [0, 'Alle']], ds.range, (v) => { ds.range = v; drawChart(); }, 'small full'));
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
    tiles.push(tile('Bestes 1RM', 'all', 'e1rm', (v) => fmtNum(v, 1) + ' kg'), tile('Höchstes Gewicht', 'all', 'w', (v) => fmtKg(v) + ' kg'),
      tile('Bestes Satzvolumen', 'all', 'vol', (v) => fmtNum(v, 0) + ' kg'));
    const best = Math.max(0, ...Object.values(rec.sides).map((r) => r.e1rm?.value || 0));
    const bw = bwAt(Date.now());
    if (best && bw) tiles.push(h('div', { class: 'stat' }, h('span', null, '1RM ÷ Körpergewicht'), h('b', null, fmtNum(best / bw, 2) + ' ×'), h('small', null, `bei ${fmtNum(bw, 1)} kg`)));
  } else if (ex.type === 'bodyweight' || ex.type === 'assisted') {
    tiles.push(tile('Meiste Wdh.', 'all', 'reps', (v) => fmtNum(v, 0)), ex.type === 'bodyweight' && tile('Max. Zusatzgewicht', 'all', 'w', (v) => fmtKg(v) + ' kg'));
  } else if (ex.type === 'duration') {
    tiles.push(tile('Längster Satz', 'all', 'dur', fmtClock));
  } else {
    tiles.push(tile('Längste Distanz', 'all', 'dist', (v) => fmtNum(v, 2) + ' km'));
  }
  tiles.push(h('div', { class: 'stat' }, h('span', null, 'Trainings'), h('b', null, String(rec.count))));
  root.append(h('div', { class: 'stat-grid' }, tiles.filter(Boolean)));

  if (rec.repMax.size) {
    const rows = [...rec.repMax.entries()].sort((a, b) => a[0] - b[0]).slice(0, 15);
    root.append(h('div', { class: 'section-head' }, h('h2', null, 'Bestwerte je Wiederholungszahl')),
      h('table', { class: 'table card' },
        h('thead', null, h('tr', null, h('th', null, 'Wdh.'), h('th', null, 'Gewicht'), h('th', null, 'Geschätztes 1RM'), h('th', null, 'Datum'))),
        h('tbody', null, rows.map(([r, v]) => h('tr', null,
          h('td', null, String(r)), h('td', null, `${fmtKg(v.w)} kg`),
          h('td', null, `${fmtNum(r === 1 ? v.w : state.settings.formula === 'brzycki' ? (v.w * 36) / (37 - Math.min(r, 30)) : v.w * (1 + r / 30), 1)} kg`),
          h('td', { class: 'muted' }, fmtDateShort(v.date)))))));
  }

  // ----- session list -----
  root.append(h('div', { class: 'section-head' }, h('h2', null, 'Verlauf')));
  const recent = [...sessions].reverse();
  const listEl = h('div', { class: 'sess-list' });
  let n = 0;
  const more = h('button', { class: 'btn secondary block', onclick: () => add(30) }, 'Mehr anzeigen');
  function add(k) {
    for (const sess of recent.slice(n, n + k)) {
      const sets = sess.entry.sets.filter((s) => s.type !== 'w');
      listEl.append(h('button', { class: 'card sess', onclick: () => go('/history/' + sess.wid) },
        h('div', { class: 'sess-head' }, h('b', null, fmtDate(sess.start)), h('span', { class: 'muted small' }, sess.title)),
        h('div', { class: 'sess-sets' }, sets.map((s) => h('span', null, setText(s, ex, split))))));
    }
    n += k;
    if (n >= recent.length) more.remove();
  }
  root.append(listEl, more);
  add(15);
}

async function customMenu(ex) {
  const v = await actionSheet(exName(ex), [
    { label: 'Bearbeiten', value: 'edit', icon: 'edit' },
    { label: 'Mit anderer Übung zusammenführen', value: 'merge', icon: 'list' },
    { label: 'Löschen', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'edit') openCustomForm({ ex, onSave: () => refresh() });
  if (v === 'merge') {
    openPicker({
      multi: false,
      exclude: [ex.id],
      title: 'Zusammenführen mit …',
      onPick: async ([target]) => {
        if (!(await confirmDialog(`Alle Einträge von „${exName(ex)}“ werden auf „${exName(target)}“ übertragen und die eigene Übung gelöscht.`, { ok: 'Zusammenführen' }))) return;
        const changed = state.workouts.filter((w) => w.exercises.some((e) => e.exId === ex.id));
        changed.forEach((w) => w.exercises.forEach((e) => { if (e.exId === ex.id) e.exId = target; }));
        await store.putWorkouts(changed);
        for (const r of state.routines.filter((r) => r.exercises.some((e) => e.exId === ex.id))) {
          r.exercises.forEach((e) => { if (e.exId === ex.id) e.exId = target; });
          await store.putRoutine(r);
        }
        await store.deleteCustom(ex.id);
        toast(`${changed.length} Workouts übertragen`, { kind: 'ok' });
        location.replace('#/exercise/' + encodeURIComponent(target));
      },
    });
  }
  if (v === 'del') {
    const used = state.workouts.some((w) => w.exercises.some((e) => e.exId === ex.id));
    if (!(await confirmDialog(used ? 'Diese Übung kommt in Workouts vor. Dort erscheint sie danach als „Gelöschte Übung“. Trotzdem löschen?' : 'Übung löschen?', { ok: 'Löschen', danger: true }))) return;
    await store.deleteCustom(ex.id);
    go('/exercises');
  }
}
