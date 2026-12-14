// Workout history (#/history) and workout detail (#/history/:id[/done]).
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, empty, actionSheet, confirmDialog, promptDialog, toast } from '../ui.js';
import { uid, fmtNum, fmtDate, fmtTime, fmtWeekday, fmtDurHuman, fmtMonthYear } from '../util.js';
import { exName, getEx, ctx, prs, sessionsFor } from '../data.js';
import { workoutTotals, evaluateEntry, entryKey, isSplit, isWork, compareToPrev } from '../stats.js';
import { setLabels, setText, prText, compareLine } from '../format.js';
import { startWorkout } from './workout.js';
import { go, refresh } from '../nav.js';

let shown = 40;

export function renderHistory(root) {
  root.append(pageHead('History', {
    right: h('button', { class: 'btn small ghost', onclick: () => go('/edit/new') }, icon('plus', 18), 'Log past'),
  }));
  if (!state.workouts.length) {
    root.append(empty('No workouts yet', 'Start your first workout or bring over your history from Hevy (Settings → Import from Hevy).',
      h('button', { class: 'btn secondary', onclick: () => go('/more') }, 'Go to import')));
    return;
  }
  const allPrs = prs();
  const c = ctx();
  let month = null;
  const list = h('div', { class: 'wk-list' });
  for (const w of state.workouts.slice(0, shown)) {
    const m = fmtMonthYear(w.start);
    if (m !== month) {
      month = m;
      list.append(h('div', { class: 'list-label' }, m));
    }
    const t = workoutTotals(w, c);
    const prCount = allPrs.get(w.id)?.count || 0;
    const exLines = w.exercises.slice(0, 4).map((e) => h('div', null, `${e.sets.filter(isWork).length} × ${exName(e.exId)}`));
    list.append(h('button', { class: 'card wk-card', onclick: () => go('/history/' + w.id) },
      h('div', { class: 'wk-card-head' }, h('b', null, w.title), prCount > 0 && h('span', { class: 'badge pr' }, icon('trophy', 14), `${prCount} PR`)),
      h('div', { class: 'muted small' }, `${fmtWeekday(w.start)}, ${fmtDate(w.start)} · ${fmtTime(w.start)}`),
      h('div', { class: 'wk-stats' },
        h('span', null, icon('clock', 15), fmtDurHuman(t.dur)),
        h('span', null, icon('dumbbell', 15), `${fmtNum(t.vol, 0)} kg`),
        h('span', null, `${t.sets} ${t.sets === 1 ? 'set' : 'sets'}`)),
      h('div', { class: 'wk-ex' }, exLines, w.exercises.length > 4 && h('div', { class: 'muted' }, `+ ${w.exercises.length - 4} more`))));
  }
  root.append(list);
  if (state.workouts.length > shown) {
    root.append(h('button', { class: 'btn secondary block', onclick: () => { shown += 60; refresh(); } },
      `Load older (${state.workouts.length - shown} more)`));
  }
}

export function renderWorkoutDetail(root, id, done) {
  const w = state.workouts.find((x) => x.id === id);
  if (!w) {
    root.append(pageHead('Workout', { back: true }), empty('Not found', 'This workout no longer exists.'));
    return;
  }
  const c = ctx();
  const t = workoutTotals(w, c);
  const blocks = [];
  const allPrList = [];
  const ups = [];

  w.exercises.forEach((entry, idx) => {
    const ex = getEx(entry.exId);
    const key = entryKey(entry);
    const split = isSplit(entry, ex, state.settings);
    const sessions = sessionsFor(key, w.start, w.id);
    const prior = w.exercises.slice(0, idx).filter((e) => entryKey(e) === key).flatMap((e) => e.sets);
    const evals = evaluateEntry(entry, ex, { sessionsBefore: sessions, priorSets: prior.map((s) => ({ ...s, done: true })), ctx: c, ts: w.start });
    const cmp = compareLine(compareToPrev(entry, ex, sessions, c, w.start), ex);
    const labels = setLabels(entry.sets);
    evals.forEach((ev) => ev.pr.length && allPrList.push({ ex, pr: ev.pr }));
    if (cmp?.dir === 'up') ups.push({ ex, text: cmp.text });

    blocks.push(h('section', { class: 'card ex-card' },
      h('div', { class: 'ex-head' },
        h('button', { class: 'ex-name', onclick: () => go('/exercise/' + encodeURIComponent(entry.exId)) }, exName(ex)),
        entry.uni && h('span', { class: 'chip ghost' }, 'Unilateral')),
      cmp && h('div', { class: 'cmp ' + cmp.dir }, cmp.dir === 'up' && icon('up', 15), cmp.text),
      entry.note && h('div', { class: 'ex-last-note' }, icon('note', 14), h('span', null, entry.note)),
      h('div', { class: 'set-list' }, entry.sets.map((set, i) => [h('div', { class: 'set-line' },
        h('span', { class: `set-label t-${set.type}` }, labels[i]),
        h('span', { class: 'grow' }, setText(set, ex, split)),
        evals[i].pr.length > 0 && h('span', { class: 'badge pr', title: prText(evals[i].pr) }, icon('trophy', 13), 'PR'),
        evals[i].cmp?.dir === 'up' && h('span', { class: 'badge up', title: evals[i].cmp.text }, icon('up', 13))),
        set.note && h('div', { class: 'set-line-note' }, icon('note', 13), h('span', null, set.note))]))));
  });

  const more = h('button', { class: 'icon-btn', 'aria-label': 'Options', onclick: () => menu(w) }, icon('more', 24));
  root.append(pageHead(w.title, { back: !done, right: more, sub: `${fmtWeekday(w.start)}, ${fmtDate(w.start)} · ${fmtTime(w.start)}` }));

  if (done) {
    root.append(h('div', { class: 'card celebrate' },
      h('b', null, allPrList.length ? `Great job! ${allPrList.length} new ${allPrList.length === 1 ? 'PR' : 'PRs'}` : ups.length ? 'More than last time' : 'Workout saved'),
      allPrList.length > 0 && h('ul', { class: 'pr-list' }, allPrList.map(({ ex, pr }) => h('li', null, icon('trophy', 15), h('span', null, h('b', null, exName(ex)), ' · ', prText(pr))))),
      ups.length > 0 && h('ul', { class: 'pr-list up' }, ups.map(({ ex, text }) => h('li', null, icon('up', 15), h('span', null, h('b', null, exName(ex)), ' · ', text)))),
      h('button', { class: 'btn secondary block', onclick: () => go('/train') }, 'Done')));
  }

  const stat = (label, value) => h('div', { class: 'stat' }, h('span', null, label), h('b', null, value));
  root.append(h('div', { class: 'stat-grid' },
    stat('Duration', fmtDurHuman(t.dur)),
    stat('Volume', `${fmtNum(t.vol, 0)} kg`),
    stat('Sets', String(t.sets)),
    stat('PRs', String(prs().get(w.id)?.count || 0))));
  if (w.note) root.append(h('p', { class: 'card note-card' }, w.note));
  root.append(...blocks);
}

async function menu(w) {
  const v = await actionSheet(w.title, [
    { label: 'Edit', value: 'edit', icon: 'edit' },
    { label: 'Repeat workout', value: 'again', icon: 'play' },
    { label: 'Save as routine', value: 'routine', icon: 'list' },
    { label: 'Delete', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'edit') go('/edit/' + w.id);
  if (v === 'again') startWorkout({ from: w });
  if (v === 'routine') {
    const name = await promptDialog({ title: 'Routine name', value: w.title });
    if (name == null) return;
    await store.putRoutine({
      id: uid(),
      name: name.trim() || w.title,
      order: state.routines.length,
      exercises: w.exercises.map((e) => ({
        exId: e.exId, uni: !!e.uni, warmups: e.sets.filter((s) => s.type === 'w').length, sets: e.sets.filter(isWork).length, reps: '', rest: e.rest ?? null,
      })),
    });
    toast('Routine saved', { kind: 'ok' });
  }
  if (v === 'del' && (await confirmDialog('Delete this workout permanently?', { ok: 'Delete', danger: true }))) {
    await store.deleteWorkout(w.id);
    go('/history');
  }
}
