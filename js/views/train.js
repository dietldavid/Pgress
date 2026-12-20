// Training tab: start a workout, week overview, routines (#/train) and the routine editor (#/routine/:id).
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, empty, actionSheet, confirmDialog, toggle, toast } from '../ui.js';
import { uid, fmtNum, fmtClock, weekStart, fmtWeekdayShort, DAY } from '../util.js';
import { exName, getEx, ctx } from '../data.js';
import { workoutTotals } from '../stats.js';
import { openPicker } from '../picker.js';
import { openReorder } from '../reorder.js';
import { startWorkout } from './workout.js';
import { go, refresh } from '../nav.js';

export function renderTrain(root) {
  root.append(pageHead('Workout'));

  if (state.active) {
    root.append(h('button', { class: 'card active-card', onclick: () => go('/workout') },
      h('span', { class: 'pulse-dot' }),
      h('div', { class: 'grow' }, h('b', null, state.active.title), h('div', { class: 'muted' }, 'In progress for ', h('span', { 'data-since': state.active.start }, fmtClock((Date.now() - state.active.start) / 1000)))),
      h('span', { class: 'btn small primary' }, 'Resume')));
  } else {
    root.append(h('button', { class: 'btn primary block big', onclick: () => startWorkout() }, icon('plus', 22), 'Start empty workout'));
  }

  // week strip
  const ws = weekStart(Date.now());
  const thisWeek = state.workouts.filter((w) => w.start >= ws);
  const days = Array.from({ length: 7 }, (_, i) => ws + i * DAY);
  const trained = new Set(thisWeek.map((w) => Math.floor((w.start - ws) / DAY)));
  const todayIdx = Math.floor((Date.now() - ws) / DAY);
  const vol = thisWeek.reduce((s, w) => s + workoutTotals(w, ctx()).vol, 0);
  root.append(h('div', { class: 'card week' },
    h('div', { class: 'week-head' }, h('b', null, 'This week'),
      h('span', { class: 'muted' }, `${thisWeek.length} ${thisWeek.length === 1 ? 'workout' : 'workouts'} · ${fmtNum(vol, 0)} kg`)),
    h('div', { class: 'week-days' }, days.map((d, i) => h('div', { class: 'week-day' + (trained.has(i) ? ' on' : '') + (i === todayIdx ? ' today' : '') },
      h('span', null, fmtWeekdayShort(d).replace('.', '').slice(0, 2)), h('i', { 'aria-label': trained.has(i) ? 'trained' : '' }))))));

  root.append(h('div', { class: 'section-head' }, h('h2', null, 'Routines'),
    h('button', { class: 'btn small ghost', onclick: () => go('/routine/new') }, icon('plus', 18), 'New routine')));

  if (!state.routines.length) {
    root.append(empty('No routines yet', 'Create templates like “Push A” or “Legs” and start them with one tap.',
      h('button', { class: 'btn secondary', onclick: () => go('/routine/new') }, 'Create routine')));
  }
  for (const r of [...state.routines].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const names = r.exercises.map((e) => exName(e.exId));
    root.append(h('div', { class: 'card routine' },
      h('div', { class: 'routine-head' },
        h('button', { class: 'routine-name', onclick: () => go('/routine/' + r.id) }, r.name),
        h('button', { class: 'icon-btn', 'aria-label': 'Options', onclick: () => routineMenu(r) }, icon('more', 22))),
      h('p', { class: 'muted clamp2' }, names.length ? names.join(', ') : 'No exercises'),
      h('button', { class: 'btn primary block', onclick: () => startWorkout({ routine: r }) }, icon('play', 18), 'Start routine')));
  }
}

async function routineMenu(r) {
  const v = await actionSheet(r.name, [
    { label: 'Edit', value: 'edit', icon: 'edit' },
    { label: 'Duplicate', value: 'dup', icon: 'plus' },
    { label: 'Delete', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'edit') go('/routine/' + r.id);
  if (v === 'dup') {
    await store.putRoutine({ ...JSON.parse(JSON.stringify(r)), id: uid(), name: r.name + ' (copy)', order: state.routines.length });
    refresh();
  }
  if (v === 'del' && (await confirmDialog(`Delete routine “${r.name}”? Your workouts are kept.`, { ok: 'Delete', danger: true }))) {
    await store.deleteRoutine(r.id);
    refresh();
  }
}

const routineDrafts = new Map();

export function renderRoutineEditor(root, id) {
  let draft = routineDrafts.get(id);
  if (!draft) {
    const existing = state.routines.find((r) => r.id === id);
    draft = existing ? JSON.parse(JSON.stringify(existing)) : { id: uid(), name: '', exercises: [], order: state.routines.length };
    routineDrafts.set(id, draft);
  }
  const isNew = !state.routines.some((r) => r.id === draft.id);
  const list = h('div', { class: 'ex-list' });

  const stepper = (value, min, onChange) => {
    const out = h('b', null, String(value));
    let v = value;
    const set = (nv) => {
      v = Math.max(min, Math.min(20, nv));
      out.textContent = String(v);
      onChange(v);
    };
    return h('div', { class: 'stepper' },
      h('button', { 'aria-label': 'less', onclick: () => set(v - 1) }, '−'), out,
      h('button', { 'aria-label': 'more', onclick: () => set(v + 1) }, '+'));
  };

  function renderList() {
    list.replaceChildren(...draft.exercises.map((e, i) => {
      const ex = getEx(e.exId);
      return h('section', { class: 'card ex-card' },
        h('div', { class: 'ex-head' },
          h('b', { class: 'ex-name static' }, exName(ex)),
          draft.exercises.length > 1 && h('button', {
            class: 'icon-btn', 'aria-label': 'Reorder exercises',
            onclick: () => openReorder(draft.exercises, { label: (x) => exName(x.exId), current: e, onChange: renderList }),
          }, icon('grip', 22)),
          h('button', { class: 'icon-btn', 'aria-label': 'Options', onclick: () => itemMenu(i) }, icon('more', 22))),
        h('div', { class: 'routine-grid' },
          h('label', null, 'Warm-up sets'), stepper(e.warmups || 0, 0, (v) => (e.warmups = v)),
          h('label', null, 'Working sets'), stepper(e.sets ?? 3, 1, (v) => (e.sets = v)),
          h('label', null, 'Target reps'), h('input', { class: 'input small', value: e.reps || '', placeholder: 'e.g. 8–12', oninput: (ev) => (e.reps = ev.target.value.trim()) }),
          ex.type !== 'cardio' && h('label', null, 'Unilateral'),
          ex.type !== 'cardio' && toggle(!!e.uni, (v) => (e.uni = v), 'Unilateral')));
    }));
    if (!draft.exercises.length) list.append(empty('No exercises yet', 'Add the exercises for this routine.'));
  }

  async function itemMenu(i) {
    const n = draft.exercises.length;
    const v = await actionSheet(exName(draft.exercises[i].exId), [
      i > 0 && { label: 'Move up', value: 'up', icon: 'up' },
      i < n - 1 && { label: 'Move down', value: 'down', icon: 'down' },
      { label: 'Replace', value: 'replace', icon: 'list' },
      { label: 'Remove', value: 'del', icon: 'trash', danger: true },
    ]);
    if (v === 'up' || v === 'down') {
      const j = v === 'up' ? i - 1 : i + 1;
      [draft.exercises[i], draft.exercises[j]] = [draft.exercises[j], draft.exercises[i]];
    }
    if (v === 'del') draft.exercises.splice(i, 1);
    if (v === 'replace') {
      openPicker({ multi: false, title: 'Replace exercise', onPick: ([id]) => { draft.exercises[i].exId = id; renderList(); } });
    }
    renderList();
  }

  async function save() {
    draft.name = nameIn.value.trim() || `Routine ${state.routines.length + 1}`;
    draft.updated = Date.now();
    await store.putRoutine(JSON.parse(JSON.stringify(draft)));
    routineDrafts.delete(id);
    toast('Routine saved', { kind: 'ok' });
    if (history.length > 1) history.back();
    else go('/train');
  }

  const nameIn = h('input', { class: 'input big', value: draft.name, placeholder: 'Name, e.g. Push A', oninput: () => (draft.name = nameIn.value) });
  root.append(
    h('div', { class: 'sticky-head wk-head' },
      h('button', { class: 'btn small ghost', onclick: () => { routineDrafts.delete(id); history.length > 1 ? history.back() : go('/train'); } }, 'Cancel'),
      h('div', { class: 'wk-head-mid' }, h('b', null, isNew ? 'New routine' : 'Edit routine')),
      h('button', { class: 'btn small primary', onclick: save }, 'Save')),
    nameIn,
    list,
    h('div', { class: 'wk-bottom' },
      h('button', {
        class: 'btn secondary block',
        onclick: () => openPicker({
          multi: true,
          onPick: (ids) => {
            draft.exercises.push(...ids.map((exId) => ({ exId, uni: state.settings.uniPref[exId] ?? getEx(exId).uni, warmups: 0, sets: 3, reps: '', rest: null })));
            renderList();
          },
        }),
      }, icon('plus', 20), 'Add exercise')),
  );
  renderList();
}
