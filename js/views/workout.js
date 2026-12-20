// Workout editor: the running workout (#/workout) and editing / back-filling saved workouts (#/edit/:id).
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, toast, actionSheet, confirmDialog, promptDialog, sheet, haptic, toggle, empty } from '../ui.js';
import { uid, fmtNum, parseNum, fmtClock, fmtDurHuman, fmtDateShort, fmtWeekday } from '../util.js';
import { getEx, exName, ctx, sessionsFor } from '../data.js';
import { evaluateEntry, entryKey, isSplit, isWork, workoutTotals, REPS_TYPES, repsOf, sessionStats, fmtMetric } from '../stats.js';
import { setLabels, setText, prevText, prText, prShort, inputVal } from '../format.js';
import { openPicker } from '../picker.js';
import { openNotepad, pinOf, lastNotes } from '../notes.js';
import { openReorder } from '../reorder.js';
import { startRest, skipRest } from '../timer.js';
import { go } from '../nav.js';

export const newSet = (type = 'n') => ({ uid: uid(), type, w: null, r: null, rL: null, rR: null, dur: null, dist: null, done: false });

export function newEntry(exId, { uni, warmups = 0, sets = 1, rest = null, target = '' } = {}) {
  const ex = getEx(exId);
  const u = uni ?? state.settings.uniPref[exId] ?? ex.uni;
  const list = [];
  for (let i = 0; i < warmups; i++) list.push(newSet('w'));
  for (let i = 0; i < sets; i++) list.push(newSet('n'));
  return { uid: uid(), exId, uni: !!u, rest, note: '', target, sets: list };
}

export function defaultTitle(ts) {
  const hr = new Date(ts).getHours();
  const part = hr < 11 ? 'Morning' : hr < 14 ? 'Midday' : hr < 18 ? 'Afternoon' : 'Evening';
  return `${part} Workout`;
}

export async function startWorkout({ routine = null, from = null } = {}) {
  if (state.active) {
    if (await confirmDialog('A workout is already in progress. Do you want to resume it?', { ok: 'Resume' })) go('/workout');
    return;
  }
  const start = Date.now();
  let exercises = [];
  if (routine) {
    exercises = routine.exercises.map((re) =>
      newEntry(re.exId, { uni: re.uni, warmups: re.warmups || 0, sets: re.sets ?? 3, rest: re.rest ?? null, target: re.reps || '' }));
  } else if (from) {
    exercises = from.exercises.map((e) => {
      const ne = newEntry(e.exId, { uni: e.uni, rest: e.rest, sets: 0 });
      ne.sets = e.sets.map((s) => newSet(s.type));
      return ne;
    });
  }
  await store.setActive({
    id: uid(),
    title: routine?.name || from?.title || defaultTitle(start),
    start,
    end: null,
    note: '',
    routineId: routine?.id || from?.routineId || null,
    exercises,
  });
  go('/workout');
}

const hasValue = (s) => [s.w, s.r, s.rL, s.rR, s.dur, s.dist].some((v) => v != null);

export function validateSet(set, ex, split) {
  if (REPS_TYPES.has(ex.type)) {
    const okReps = split ? (set.rL || 0) > 0 || (set.rR || 0) > 0 : (repsOf(set, 'all') || 0) > 0;
    if (ex.type === 'weight' && set.w == null) return 'Enter the weight.';
    if (!okReps) return 'Enter the reps.';
    return null;
  }
  if (ex.type === 'duration') return set.dur > 0 ? null : 'Enter the duration in seconds.';
  return set.dist > 0 || set.dur > 0 ? null : 'Enter distance or duration.';
}

// Saved workouts keep only completed sets; empty exercises are dropped.
function cleanWorkout(w, { autoDone = false } = {}) {
  const c = JSON.parse(JSON.stringify(w));
  c.exercises = c.exercises
    .map((e) => {
      const ex = getEx(e.exId);
      const split = isSplit(e, ex, state.settings);
      const keep = (s) => s.done || (autoDone && hasValue(s) && !validateSet(s, ex, split));
      // notes of sets that are not saved move to the session note, so no note gets lost
      const orphaned = e.sets.filter((s) => !keep(s) && s.note?.trim()).map((s) => s.note.trim());
      e.sets = e.sets.filter(keep);
      e.note = [e.note?.trim(), ...orphaned].filter(Boolean).join('\n');
      delete e.noteOpen;
      e.sets.forEach((s) => {
        s.done = true;
        delete s.noteOpen;
        if (s.note?.trim()) s.note = s.note.trim();
        else delete s.note;
      });
      return e;
    })
    .filter((e) => e.sets.length);
  delete c.isNew;
  return c;
}

const editDrafts = new Map();

export function renderActiveWorkout(root) {
  if (!state.active) {
    go('/train');
    return;
  }
  return mountEditor(root, state.active, { mode: 'active' });
}

export function renderEditWorkout(root, id) {
  let draft = editDrafts.get(id);
  if (!draft) {
    if (id === 'new') {
      const end = Date.now();
      draft = { id: uid(), title: defaultTitle(end - 3600e3), start: end - 3600e3, end, note: '', exercises: [], isNew: true };
    } else {
      const w = state.workouts.find((x) => x.id === id);
      if (!w) {
        go('/history');
        return;
      }
      draft = JSON.parse(JSON.stringify(w));
    }
    editDrafts.set(id, draft);
  }
  return mountEditor(root, draft, { mode: 'edit', key: id });
}

function growNote(area) {
  area.style.height = 'auto';
  area.style.height = area.scrollHeight + 2 + 'px';
}

const toLocalInput = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function mountEditor(root, draft, opts) {
  const active = opts.mode === 'active';
  const cards = new Map();
  const refreshers = new Map(); // entry.uid -> updates badges and progress in place, so inputs keep the focus
  const summary = h('div', { class: 'wk-summary' });

  function persist() {
    if (active) store.saveActiveSoon();
    updateSummary();
  }

  function updateSummary() {
    const t = workoutTotals({ ...draft, exercises: draft.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })) }, ctx());
    summary.replaceChildren(
      h('span', null, h('b', null, fmtNum(t.vol, 0)), ' kg volume'),
      h('span', null, h('b', null, t.sets), t.sets === 1 ? ' set done' : ' sets done'),
    );
  }

  // ----- header -----
  const titleBtn = h('button', { class: 'wk-title', onclick: rename }, draft.title);
  async function rename() {
    const v = await promptDialog({ title: 'Rename workout', value: draft.title });
    if (v && v.trim()) {
      draft.title = v.trim();
      titleBtn.textContent = draft.title;
      persist();
    }
  }
  const head = active
    ? h('div', { class: 'sticky-head wk-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Minimize', onclick: () => go('/train') }, icon('down', 26)),
        h('div', { class: 'wk-head-mid' }, titleBtn, h('span', { class: 'wk-elapsed', 'data-since': draft.start }, fmtClock((Date.now() - draft.start) / 1000))),
        h('button', { class: 'btn small success', onclick: finish }, 'Finish'))
    : h('div', { class: 'sticky-head wk-head' },
        h('button', { class: 'btn small ghost', onclick: cancelEdit }, 'Cancel'),
        h('div', { class: 'wk-head-mid' }, h('b', null, draft.isNew ? 'Log past workout' : 'Edit workout')),
        h('button', { class: 'btn small primary', onclick: saveEdit }, 'Save'));

  const metaEdit = !active && h('div', { class: 'card form' },
    h('label', { class: 'field' }, h('span', null, 'Title'),
      h('input', { class: 'input', value: draft.title, oninput: (e) => (draft.title = e.target.value) })),
    h('div', { class: 'field-row' },
      h('label', { class: 'field' }, h('span', null, 'Start'),
        h('input', {
          class: 'input', type: 'datetime-local', value: toLocalInput(draft.start),
          onchange: (e) => {
            const t = new Date(e.target.value).getTime();
            if (Number.isNaN(t)) return;
            const dur = draft.end - draft.start;
            draft.start = t;
            draft.end = t + dur;
            renderList();
          },
        })),
      h('label', { class: 'field narrow' }, h('span', null, 'Duration (min)'),
        h('input', {
          class: 'input', type: 'number', inputmode: 'numeric', value: Math.round((draft.end - draft.start) / 60000),
          onchange: (e) => {
            const m = parseNum(e.target.value);
            if (m > 0) draft.end = draft.start + m * 60000;
          },
        }))),
    h('label', { class: 'field' }, h('span', null, 'Note'),
      h('textarea', { class: 'input', rows: 2, oninput: (e) => (draft.note = e.target.value) }, draft.note || '')),
    h('p', { class: 'hint' }, 'Sets with values are marked as done automatically when you save.'),
  );

  // ----- exercise cards -----
  const list = h('div', { class: 'ex-list' });

  function renderList() {
    cards.clear();
    refreshers.clear();
    list.replaceChildren(...draft.exercises.map(buildCard));
    if (!draft.exercises.length) list.append(empty('No exercises yet', 'Add your first exercise below.'));
    updateSummary();
  }
  function rerenderCard(entry) {
    const old = cards.get(entry.uid);
    if (!old) return renderList();
    old.replaceWith(buildCard(entry));
  }
  function rerenderKey(key) {
    draft.exercises.filter((e) => entryKey(e) === key).forEach(rerenderCard);
    updateSummary();
  }

  // Values of a checked-off set changed. Later sets and cards with the same exercise depend on it too.
  function refreshResults(entry) {
    const key = entryKey(entry);
    draft.exercises.filter((e) => entryKey(e) === key).forEach((e) => refreshers.get(e.uid)?.());
  }

  function evaluate(entry) {
    const ex = getEx(entry.exId);
    const key = entryKey(entry);
    const sessions = sessionsFor(key, draft.start, draft.id);
    const idx = draft.exercises.indexOf(entry);
    const priorSets = draft.exercises.slice(0, idx).filter((e) => entryKey(e) === key).flatMap((e) => e.sets);
    return { sessions, evals: evaluateEntry(entry, ex, { sessionsBefore: sessions, priorSets, ctx: ctx(), ts: draft.start }) };
  }

  // Today's best against the best of the previous session. Filled as soon as one set is checked off.
  function drawProgress(entry, box, sessions) {
    const ex = getEx(entry.exId);
    const prev = sessions.at(-1);
    const now = sessionStats({ ...entry, sets: entry.sets.filter((s) => s.done) }, ex, ctx(), draft.start);
    box.hidden = !prev || !now.sets;
    if (box.hidden) return;
    const then = sessionStats(prev.entry, ex, ctx(), prev.start);
    const sides = Object.keys(now.sides);
    const metric = ['e1rm', 'reps', 'dist', 'dur'].find((k) => sides.some((s) => now.sides[s][k] > 0 && then.sides[s][k] > 0));
    box.hidden = !metric;
    if (box.hidden) return;
    const diff = sides.map((s) => now.sides[s][metric] - then.sides[s][metric]);
    const up = diff.some((d) => d > 0.05) && diff.every((d) => d > -0.05);
    const text = (st) => sides.map((s) => (s === 'all' ? '' : s + ' ') + fmtMetric(metric, st.sides[s][metric])).join(' · ');
    box.className = 'ex-progress' + (up ? ' up' : '');
    box.replaceChildren(
      icon(up ? 'up' : 'pulse', 18),
      h('span', { class: 'grow' },
        h('b', null, `${{ e1rm: '1RM today', reps: 'Most reps today', dist: 'Distance today', dur: 'Longest today' }[metric]}: ${text(now)}`),
        h('small', null, `Last time: ${text(then)}`)),
      h('span', { class: 'ex-progress-link' }, 'Graph'), icon('right', 16));
  }

  function buildCard(entry) {
    const ex = getEx(entry.exId);
    const st = state.settings;
    const split = isSplit(entry, ex, st);
    const { sessions, evals } = evaluate(entry);
    const prevSess = sessions[sessions.length - 1];
    const rest = entry.rest ?? st.restPref[entry.exId] ?? st.restDefault;
    const labels = setLabels(entry.sets);
    const grid = split ? 'g-split' : ex.type === 'duration' ? 'g-dur' : ex.type === 'cardio' ? 'g-cardio' : 'g-reps';

    let lastInfo;
    if (prevSess) {
      const ps = sessionStats(prevSess.entry, ex, ctx(), prevSess.start);
      const best = Object.values(ps.sides)[0]?.bestSet;
      lastInfo = `Last time (${fmtDateShort(prevSess.start)}): ${ps.sets} ${ps.sets === 1 ? 'set' : 'sets'}${best ? ', best ' + setText(best, ex, split) : ''}`;
    } else {
      lastInfo = 'New for you: PRs and comparisons start from your next session.';
    }

    const progress = h('button', { class: 'ex-progress', onclick: () => go('/exercise/' + encodeURIComponent(entry.exId)) });
    drawProgress(entry, progress, sessions);

    const kgHead = ex.type === 'bodyweight' ? '+KG' : ex.type === 'assisted' ? '−KG' : 'KG';
    const headRow = h('div', { class: `set-row head ${grid}` },
      h('span', null, 'Set'), h('span', null, 'Previous'),
      ...(ex.type === 'duration' ? [h('span', null, 'Sec')]
        : ex.type === 'cardio' ? [h('span', null, 'km'), h('span', null, 'Min')]
        : split ? [h('span', null, kgHead), h('span', null, 'L'), h('span', null, 'R')]
        : [h('span', null, kgHead), h('span', null, 'Reps')]),
      h('span', { class: 'center' }, icon('check', 16)));

    const lastDone = active ? entry.sets.findLastIndex((s) => s.done) : -1;
    const badgeDrawers = [];
    const rows = entry.sets.map((set, i) => {
      const ev = evals[i];
      let hint = ev.prev;
      if (!hint) for (let j = i - 1; j >= 0 && !hint; j--) if (hasValue(entry.sets[j])) hint = entry.sets[j];
      return buildRow(entry, ex, set, labels[i], ev, hint, grid, split, i === lastDone, badgeDrawers);
    });

    // Last notes; set notes that already appear next to their matching set are not repeated.
    const last = lastNotes(entry.exId, draft.start, draft.id);
    const inline = new Set(evals.map((ev) => ev.prev));
    const lastSets = last ? last.sets.filter((s) => !inline.has(s.set)) : [];
    const lastBox = last && (last.note || lastSets.length > 0) && h('button', { class: 'last-note', onclick: () => notepad(entry) },
      h('span', { class: 'last-note-head' }, icon('note', 14), `${last.wid === prevSess?.wid ? 'Note from last time' : 'Last note'} · ${fmtDateShort(last.start)}`),
      last.note && h('span', { class: 'last-note-text' }, last.note),
      ...lastSets.map((s) => h('span', { class: 'last-note-text' }, h('b', null, `Set ${s.label}: `), s.text)));

    const noteArea = h('textarea', {
      class: 'input note', rows: 1, placeholder: 'Add a note …', 'aria-label': 'Note for this session',
      oninput: () => { entry.note = noteArea.value; growNote(noteArea); persist(); },
    }, entry.note || '');
    requestAnimationFrame(() => growNote(noteArea));

    const card = h('section', { class: 'card ex-card' },
      h('div', { class: 'ex-head' },
        h('button', { class: 'ex-name', onclick: () => go('/exercise/' + encodeURIComponent(entry.exId)) }, exName(ex)),
        draft.exercises.length > 1 && h('button', { class: 'icon-btn', 'aria-label': 'Reorder exercises', onclick: () => reorder(entry) }, icon('grip', 22)),
        h('button', { class: 'icon-btn', 'aria-label': 'Options', onclick: () => exMenu(entry) }, icon('more', 22))),
      h('div', { class: 'ex-meta' },
        ex.type !== 'cardio' && h('div', { class: 'uni-toggle' }, h('span', null, split ? 'Unilateral (L/R)' : 'Unilateral'), toggle(entry.uni, (v) => toggleUni(entry, v), 'Unilateral')),
        active && h('button', { class: 'chip', onclick: () => pickRest(entry) }, icon('timer', 16), rest ? fmtClock(rest) : 'Off'),
        h('button', { class: 'chip icon-only', 'aria-label': 'Notepad', onclick: () => notepad(entry) }, icon('note', 17)),
        entry.target && h('span', { class: 'chip ghost' }, `Target ${entry.target} reps`)),
      pinOf(entry.exId) && h('button', { class: 'pin-note', onclick: () => notepad(entry) }, icon('pin', 16), h('span', null, pinOf(entry.exId))),
      h('div', { class: 'ex-last' }, lastInfo),
      active && progress,
      lastBox,
      noteArea,
      headRow,
      ...rows,
      h('button', { class: 'add-set', onclick: () => addSet(entry) }, icon('plus', 18), 'Add set'));
    cards.set(entry.uid, card);
    refreshers.set(entry.uid, () => {
      const now = evaluate(entry).evals;
      badgeDrawers.forEach((draw, i) => draw(now[i]));
      drawProgress(entry, progress, sessions);
    });
    return card;
  }

  function buildRow(entry, ex, set, label, ev, hint, grid, split, quickNote, badgeDrawers) {
    const ph = (v) => (v == null ? '' : inputVal(v));
    const numInput = (field, placeholder, aria, mode = 'decimal') => {
      const inp = h('input', {
        class: 'num', inputmode: mode, enterkeyhint: 'next', autocomplete: 'off',
        value: inputVal(set[field]), placeholder, 'aria-label': aria,
        oninput: () => {
          set[field] = parseNum(inp.value);
          persist();
          if (set.done) refreshResults(entry);
        },
      });
      return inp;
    };
    let inputs;
    if (ex.type === 'duration') {
      inputs = [numInput('dur', ph(hint?.dur), 'Duration in seconds', 'numeric')];
    } else if (ex.type === 'cardio') {
      const minIn = h('input', {
        class: 'num', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Duration in minutes',
        value: set.dur != null ? inputVal(set.dur / 60) : '', placeholder: hint?.dur ? inputVal(hint.dur / 60) : '',
        oninput: () => {
          const m = parseNum(minIn.value);
          set.dur = m == null ? null : Math.round(m * 60);
          persist();
          if (set.done) refreshResults(entry);
        },
      });
      inputs = [numInput('dist', ph(hint?.dist), 'Distance in km'), minIn];
    } else {
      const wPh = ex.type === 'weight' ? ph(hint?.w) : hint?.w ? ph(hint.w) : '0';
      inputs = [numInput('w', wPh, ex.type === 'assisted' ? 'Assistance in kg' : 'Weight in kg')];
      if (split) {
        inputs.push(numInput('rL', ph(hint ? hint.rL ?? hint.r : null), 'Reps left', 'numeric'));
        inputs.push(numInput('rR', ph(hint ? hint.rR ?? hint.r : null), 'Reps right', 'numeric'));
      } else {
        inputs.push(numInput('r', ph(hint ? repsOf(hint, 'all') : null), 'Reps', 'numeric'));
      }
    }
    const row = h('div', { class: `set-row ${grid}${set.done ? ' done' : ''}` },
      h('button', { class: `set-label t-${set.type}`, 'aria-label': 'Change set type', onclick: () => setMenu(entry, set) }, label),
      h('button', {
        class: 'prev', disabled: !ev.prev, 'aria-label': 'Copy values from last time',
        onclick: () => copyPrev(entry, set, ev.prev),
      }, prevText(ev.prev, ex, split)),
      ...inputs,
      h('button', { class: 'check', 'aria-label': set.done ? 'Mark set as not done' : 'Mark set as done', onclick: () => toggleDone(entry, set, hint) }, icon('check', 20)),
    );
    const badgeBox = h('div', { class: 'set-badges' });
    const drawBadges = (res) => {
      const badges = [];
      if (res.pr.length) badges.push(h('span', { class: 'badge pr' }, icon('trophy', 14), 'PR · ' + prShort(res.pr)));
      if (res.cmp?.dir === 'up') badges.push(h('span', { class: 'badge up' }, icon('up', 14), `${res.cmp.text} vs. last time`));
      if (quickNote && !set.note && !set.noteOpen) {
        badges.push(h('button', { class: 'add-note', onclick: () => editSetNote(entry, set) }, icon('note', 14), 'Set note'));
      }
      badgeBox.replaceChildren(...badges);
      badgeBox.hidden = !badges.length;
    };
    drawBadges(ev);
    badgeDrawers.push(drawBadges);
    row.append(badgeBox);
    const prevNote = ev.prev?.note?.trim();
    if (prevNote || set.note || set.noteOpen) {
      const notes = h('div', { class: 'set-notes' });
      if (prevNote) notes.append(h('div', { class: 'set-note-prev' }, icon('clock', 13), h('span', null, h('b', null, 'Last time: '), prevNote)));
      if (set.note || set.noteOpen) {
        const inp = h('input', {
          class: 'set-note-input', value: set.note || '', placeholder: 'Note for this set', enterkeyhint: 'done', autocomplete: 'off',
          'data-note': set.uid,
          oninput: () => { set.note = inp.value; persist(); },
          onkeydown: (e) => e.key === 'Enter' && inp.blur(),
          onblur: () => {
            if (inp.value.trim()) return;
            delete set.note;
            delete set.noteOpen;
            persist();
            rerenderCard(entry);
          },
        });
        notes.append(h('label', { class: 'set-note' }, icon('note', 14), inp));
      }
      row.append(notes);
    }
    return row;
  }

  function notepad(entry) {
    openNotepad(entry.exId, { onClose: () => draft.exercises.filter((e) => e.exId === entry.exId).forEach(rerenderCard) });
  }

  function editSetNote(entry, set) {
    set.noteOpen = true;
    rerenderCard(entry);
    const inp = cards.get(entry.uid)?.querySelector(`[data-note="${set.uid}"]`);
    inp?.focus();
  }

  function copyPrev(entry, set, prev) {
    if (!prev) return;
    for (const k of ['w', 'r', 'rL', 'rR', 'dur', 'dist']) set[k] = prev[k] ?? null;
    const ex = getEx(entry.exId);
    if (isSplit(entry, ex, state.settings) && set.r != null) {
      set.rL ??= set.r;
      set.rR ??= set.r;
      set.r = null;
    }
    persist();
    rerenderCard(entry);
  }

  function toggleDone(entry, set, hint) {
    const ex = getEx(entry.exId);
    const key = entryKey(entry);
    if (set.done) {
      set.done = false;
      persist();
      rerenderKey(key);
      return;
    }
    const split = isSplit(entry, ex, state.settings);
    if (hint) {
      if (REPS_TYPES.has(ex.type)) {
        if (set.w == null && hint.w != null) set.w = hint.w;
        if (split) {
          if (set.rL == null) set.rL = hint.rL ?? hint.r ?? null;
          if (set.rR == null) set.rR = hint.rR ?? hint.r ?? null;
        } else if (set.r == null) set.r = repsOf(hint, 'all');
      } else {
        if (set.dur == null) set.dur = hint.dur ?? null;
        if (ex.type === 'cardio' && set.dist == null) set.dist = hint.dist ?? null;
      }
    }
    const err = validateSet(set, ex, split);
    if (err) {
      toast(err, { kind: 'error' });
      rerenderCard(entry);
      return;
    }
    set.done = true;
    haptic();
    persist();
    rerenderKey(key);
    const ev = evaluate(entry).evals[entry.sets.indexOf(set)];
    if (ev?.pr.length) toast('New PR!', { sub: `${exName(ex)} · ${prText(ev.pr)}`, kind: 'pr', ms: 4000 });
    else if (ev?.cmp?.dir === 'up') toast('More than last time', { sub: `${exName(ex)} · ${ev.cmp.text}`, kind: 'up', ms: 3000 });
    if (active) {
      const rest = entry.rest ?? state.settings.restPref[entry.exId] ?? state.settings.restDefault;
      if (rest > 0) startRest(rest);
    }
  }

  function addSet(entry) {
    const last = entry.sets[entry.sets.length - 1];
    entry.sets.push(newSet(last && last.type !== 'w' ? last.type : 'n'));
    persist();
    rerenderCard(entry);
  }

  async function setMenu(entry, set) {
    const v = await actionSheet('Set', [
      { label: set.note || set.noteOpen ? 'Edit note' : 'Add note', value: 'note', icon: 'note' },
      { label: 'Normal set', value: 'n', active: set.type === 'n' },
      { label: 'Warm-up set (W)', value: 'w', active: set.type === 'w' },
      { label: 'Drop set (D)', value: 'd', active: set.type === 'd' },
      { label: 'Failure set (F)', value: 'f', active: set.type === 'f' },
      { label: 'Delete set', value: 'del', danger: true, icon: 'trash' },
    ]);
    if (!v) return;
    if (v === 'note') return editSetNote(entry, set);
    if (v === 'del') entry.sets.splice(entry.sets.indexOf(set), 1);
    else set.type = v;
    persist();
    rerenderKey(entryKey(entry));
  }

  function toggleUni(entry, on) {
    const ex = getEx(entry.exId);
    const oldKey = entryKey(entry);
    entry.uni = on;
    state.settings.uniPref[entry.exId] = on;
    store.saveSettings();
    if (state.settings.uniMode === 'split' && REPS_TYPES.has(ex.type)) {
      for (const s of entry.sets) {
        if (on && s.r != null && s.rL == null && s.rR == null) {
          s.rL = s.r;
          s.rR = s.r;
          s.r = null;
        } else if (!on && s.r == null && (s.rL != null || s.rR != null)) {
          s.r = repsOf(s, 'all');
          s.rL = s.rR = null;
        }
      }
    }
    persist();
    rerenderKey(oldKey);
    rerenderKey(entryKey(entry));
  }

  async function pickRest(entry) {
    const cur = entry.rest ?? state.settings.restPref[entry.exId] ?? state.settings.restDefault;
    const v = await actionSheet('Rest time for this exercise', [0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map((sec) => ({
      label: sec ? `${fmtClock(sec)} min` : 'No rest timer', value: String(sec), active: sec === cur,
    })));
    if (v == null) return;
    entry.rest = +v;
    state.settings.restPref[entry.exId] = +v;
    store.saveSettings();
    persist();
    rerenderCard(entry);
  }

  function reorder(entry) {
    openReorder(draft.exercises, {
      label: (e) => exName(e.exId),
      current: entry,
      onChange: () => { persist(); renderList(); },
      onClose: () => cards.get(entry.uid)?.scrollIntoView({ block: 'nearest' }),
    });
  }

  async function exMenu(entry) {
    const i = draft.exercises.indexOf(entry);
    const n = draft.exercises.length;
    const v = await actionSheet(exName(entry.exId), [
      { label: 'Notepad', value: 'pad', icon: 'note' },
      active && { label: 'Rest time', value: 'rest', icon: 'timer' },
      { label: 'Replace exercise', value: 'replace', icon: 'list' },
      i > 0 && { label: 'Move up', value: 'up', icon: 'up' },
      i < n - 1 && { label: 'Move down', value: 'down', icon: 'down' },
      { label: 'History & records', value: 'detail', icon: 'pulse' },
      { label: 'Remove exercise', value: 'remove', danger: true, icon: 'trash' },
    ]);
    if (!v) return;
    if (v === 'pad') return notepad(entry);
    if (v === 'rest') return pickRest(entry);
    if (v === 'detail') return go('/exercise/' + encodeURIComponent(entry.exId));
    if (v === 'replace') {
      return openPicker({
        multi: false, title: 'Replace exercise',
        onPick: ([id]) => {
          entry.exId = id;
          entry.uni = state.settings.uniPref[id] ?? getEx(id).uni;
          entry.rest = null;
          persist();
          renderList();
        },
      });
    }
    if (v === 'up' || v === 'down') {
      const j = v === 'up' ? i - 1 : i + 1;
      [draft.exercises[i], draft.exercises[j]] = [draft.exercises[j], draft.exercises[i]];
      persist();
      renderList();
      return;
    }
    if (v === 'remove') {
      if (entry.sets.some((s) => s.done) && !(await confirmDialog(`Remove ${exName(entry.exId)} and all its sets?`, { ok: 'Remove', danger: true }))) return;
      draft.exercises.splice(i, 1);
      persist();
      renderList();
    }
  }

  function entryFor(exId) {
    const uni = state.settings.uniPref[exId] ?? getEx(exId).uni;
    const sess = sessionsFor(exId + (uni ? '|u' : ''), draft.start, draft.id).at(-1);
    if (sess) {
      const e = newEntry(exId, { uni, sets: 0, rest: sess.entry.rest ?? null });
      e.sets = sess.entry.sets.map((s) => newSet(s.type));
      if (!e.sets.length) e.sets.push(newSet());
      return e;
    }
    return newEntry(exId, { uni, sets: 3 });
  }

  function addExercises() {
    openPicker({
      multi: true,
      onPick: (ids) => {
        const added = ids.map(entryFor);
        draft.exercises.push(...added);
        persist();
        renderList();
        requestAnimationFrame(() => cards.get(added[0].uid)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
    });
  }

  // ----- finishing -----
  async function finish() {
    const pending = draft.exercises.flatMap((e) => e.sets.filter((s) => !s.done && hasValue(s)).map((s) => [e, s]));
    if (pending.length) {
      const v = await actionSheet(`${pending.length} ${pending.length === 1 ? 'set is' : 'sets are'} not checked off`, [
        { label: 'Mark as done', value: 'mark', icon: 'check' },
        { label: 'Discard', value: 'drop', icon: 'trash', danger: true },
      ]);
      if (!v) return;
      if (v === 'mark') {
        for (const [e, s] of pending) {
          const ex = getEx(e.exId);
          if (!validateSet(s, ex, isSplit(e, ex, state.settings))) s.done = true;
        }
        persist();
      }
    }
    const doneSets = draft.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (!doneSets) {
      if (await confirmDialog('You haven’t checked off any sets yet. Discard workout?', { ok: 'Discard', danger: true })) discard(true);
      return;
    }
    openFinishSheet();
  }

  function openFinishSheet() {
    const end = Date.now();
    const clean = cleanWorkout({ ...draft, end });
    const t = workoutTotals(clean, ctx());
    let prCount = 0;
    for (const e of clean.exercises) {
      const key = entryKey(e);
      const idx = clean.exercises.indexOf(e);
      const prior = clean.exercises.slice(0, idx).filter((x) => entryKey(x) === key).flatMap((x) => x.sets);
      prCount += evaluateEntry(e, getEx(e.exId), { sessionsBefore: sessionsFor(key, clean.start, clean.id), priorSets: prior, ctx: ctx(), ts: clean.start })
        .filter((r) => r.pr.length).length;
    }
    const titleIn = h('input', { class: 'input', value: draft.title });
    const noteIn = h('textarea', { class: 'input', rows: 3, placeholder: 'How did it go? (optional)' }, draft.note || '');
    const stat = (label, value) => h('div', { class: 'stat' }, h('span', null, label), h('b', null, value));
    const body = h('div', { class: 'form' },
      h('div', { class: 'stat-grid' },
        stat('Duration', fmtDurHuman((end - draft.start) / 1000)),
        stat('Volume', fmtNum(t.vol, 0) + ' kg'),
        stat('Sets', String(t.sets)),
        stat('PRs', String(prCount))),
      h('label', { class: 'field' }, h('span', null, 'Title'), titleIn),
      h('label', { class: 'field' }, h('span', null, 'Note'), noteIn),
      h('button', {
        class: 'btn success block big',
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          clean.title = titleIn.value.trim() || draft.title;
          clean.note = noteIn.value.trim();
          clean.end = end;
          await store.putWorkout(clean);
          await store.setActive(null);
          skipRest();
          sh.close();
          go('/history/' + clean.id + '/done');
          setTimeout(() => maybeUpdateRoutine(clean), 450);
        },
      }, 'Save workout'),
    );
    const sh = sheet({ title: 'Finish workout', body });
  }

  async function maybeUpdateRoutine(w) {
    const r = state.routines.find((x) => x.id === w.routineId);
    if (!r) return;
    const shape = (list) => list.map((e) => `${e.exId}|${!!e.uni}|${e.warmups}|${e.sets}`).join(';');
    const fromW = w.exercises.map((e) => {
      const old = r.exercises.find((x) => x.exId === e.exId);
      return {
        exId: e.exId,
        uni: !!e.uni,
        warmups: e.sets.filter((s) => s.type === 'w').length,
        sets: e.sets.filter(isWork).length,
        reps: old?.reps || '',
        rest: e.rest ?? old?.rest ?? null,
      };
    });
    if (shape(fromW) === shape(r.exercises.map((e) => ({ ...e, uni: !!e.uni, warmups: e.warmups || 0, sets: e.sets ?? 3 })))) return;
    if (await confirmDialog(`You changed exercises or set counts. Update routine “${r.name}” to match?`, { ok: 'Update', title: 'Update routine?' })) {
      await store.putRoutine({ ...r, exercises: fromW, updated: Date.now() });
      toast('Routine updated', { kind: 'ok' });
    }
  }

  async function discard(skipConfirm) {
    if (!skipConfirm && !(await confirmDialog('Discard workout? Everything you entered in this workout will be lost.', { ok: 'Discard', danger: true }))) return;
    await store.setActive(null);
    skipRest();
    go('/train');
  }

  async function saveEdit() {
    const clean = cleanWorkout(draft, { autoDone: true });
    if (!clean.exercises.length) {
      toast('Enter at least one set with values.', { kind: 'error' });
      return;
    }
    clean.title = clean.title.trim() || defaultTitle(clean.start);
    await store.putWorkout(clean);
    editDrafts.delete(opts.key);
    toast('Saved', { kind: 'ok' });
    if (draft.isNew) location.replace('#/history/' + clean.id);
    else history.back();
  }

  function cancelEdit() {
    editDrafts.delete(opts.key);
    if (history.length > 1) history.back();
    else go('/history');
  }

  async function deleteSaved() {
    if (!(await confirmDialog('Delete this workout permanently?', { ok: 'Delete', danger: true }))) return;
    await store.deleteWorkout(draft.id);
    editDrafts.delete(opts.key);
    go('/history');
  }

  root.append(...[
    head,
    active && h('div', { class: 'wk-date muted' }, `${fmtWeekday(draft.start)}, ${fmtDateShort(draft.start)}`),
    metaEdit,
    summary,
    list,
    h('div', { class: 'wk-bottom' },
      h('button', { class: 'btn secondary block', onclick: addExercises }, icon('plus', 20), 'Add exercise'),
      active
        ? h('button', { class: 'btn ghost danger-text block', onclick: () => discard(false) }, 'Discard workout')
        : !draft.isNew && h('button', { class: 'btn ghost danger-text block', onclick: deleteSaved }, 'Delete workout')),
  ].filter(Boolean));
  renderList();

  return () => {
    if (active) store.flushActive();
  };
}
