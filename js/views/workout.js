// Workout editor: the running workout (#/workout) and editing / back-filling saved workouts (#/edit/:id).
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, toast, actionSheet, confirmDialog, promptDialog, sheet, haptic, toggle, empty } from '../ui.js';
import { uid, fmtNum, parseNum, fmtClock, fmtDurHuman, fmtDateShort, fmtWeekday } from '../util.js';
import { getEx, exName, ctx, sessionsFor } from '../data.js';
import { evaluateEntry, entryKey, isSplit, isWork, workoutTotals, REPS_TYPES, repsOf, sessionStats } from '../stats.js';
import { setLabels, setText, prevText, prText, prShort, inputVal } from '../format.js';
import { openPicker } from '../picker.js';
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
  const part = hr < 11 ? 'Morgen' : hr < 14 ? 'Mittags' : hr < 18 ? 'Nachmittags' : 'Abend';
  return `${part}-Training`;
}

export async function startWorkout({ routine = null, from = null } = {}) {
  if (state.active) {
    if (await confirmDialog('Es läuft bereits ein Workout. Möchtest du es fortsetzen?', { ok: 'Fortsetzen' })) go('/workout');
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
    if (ex.type === 'weight' && set.w == null) return 'Gib das Gewicht ein.';
    if (!okReps) return 'Gib die Wiederholungen ein.';
    return null;
  }
  if (ex.type === 'duration') return set.dur > 0 ? null : 'Gib die Dauer in Sekunden ein.';
  return set.dist > 0 || set.dur > 0 ? null : 'Gib Distanz oder Dauer ein.';
}

// Saved workouts keep only completed sets; empty exercises are dropped.
function cleanWorkout(w, { autoDone = false } = {}) {
  const c = JSON.parse(JSON.stringify(w));
  c.exercises = c.exercises
    .map((e) => {
      const ex = getEx(e.exId);
      const split = isSplit(e, ex, state.settings);
      e.sets = e.sets.filter((s) => s.done || (autoDone && hasValue(s) && !validateSet(s, ex, split)));
      e.sets.forEach((s) => (s.done = true));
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

const toLocalInput = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function mountEditor(root, draft, opts) {
  const active = opts.mode === 'active';
  const cards = new Map();
  const summary = h('div', { class: 'wk-summary' });

  function persist() {
    if (active) store.saveActiveSoon();
    updateSummary();
  }

  function updateSummary() {
    const t = workoutTotals({ ...draft, exercises: draft.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })) }, ctx());
    summary.replaceChildren(
      h('span', null, h('b', null, fmtNum(t.vol, 0)), ' kg Volumen'),
      h('span', null, h('b', null, t.sets), t.sets === 1 ? ' Satz erledigt' : ' Sätze erledigt'),
    );
  }

  // ----- header -----
  const titleBtn = h('button', { class: 'wk-title', onclick: rename }, draft.title);
  async function rename() {
    const v = await promptDialog({ title: 'Workout umbenennen', value: draft.title });
    if (v && v.trim()) {
      draft.title = v.trim();
      titleBtn.textContent = draft.title;
      persist();
    }
  }
  const head = active
    ? h('div', { class: 'sticky-head wk-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Minimieren', onclick: () => go('/train') }, icon('down', 26)),
        h('div', { class: 'wk-head-mid' }, titleBtn, h('span', { class: 'wk-elapsed', 'data-since': draft.start }, fmtClock((Date.now() - draft.start) / 1000))),
        h('button', { class: 'btn small success', onclick: finish }, 'Beenden'))
    : h('div', { class: 'sticky-head wk-head' },
        h('button', { class: 'btn small ghost', onclick: cancelEdit }, 'Abbrechen'),
        h('div', { class: 'wk-head-mid' }, h('b', null, draft.isNew ? 'Workout nachtragen' : 'Workout bearbeiten')),
        h('button', { class: 'btn small primary', onclick: saveEdit }, 'Speichern'));

  const metaEdit = !active && h('div', { class: 'card form' },
    h('label', { class: 'field' }, h('span', null, 'Titel'),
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
      h('label', { class: 'field narrow' }, h('span', null, 'Dauer (min)'),
        h('input', {
          class: 'input', type: 'number', inputmode: 'numeric', value: Math.round((draft.end - draft.start) / 60000),
          onchange: (e) => {
            const m = parseNum(e.target.value);
            if (m > 0) draft.end = draft.start + m * 60000;
          },
        }))),
    h('label', { class: 'field' }, h('span', null, 'Notiz'),
      h('textarea', { class: 'input', rows: 2, oninput: (e) => (draft.note = e.target.value) }, draft.note || '')),
    h('p', { class: 'hint' }, 'Sätze mit Werten werden beim Speichern automatisch als erledigt übernommen.'),
  );

  // ----- exercise cards -----
  const list = h('div', { class: 'ex-list' });

  function renderList() {
    cards.clear();
    list.replaceChildren(...draft.exercises.map(buildCard));
    if (!draft.exercises.length) list.append(empty('Noch keine Übungen', 'Füge unten deine erste Übung hinzu.'));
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

  function evaluate(entry) {
    const ex = getEx(entry.exId);
    const key = entryKey(entry);
    const sessions = sessionsFor(key, draft.start, draft.id);
    const idx = draft.exercises.indexOf(entry);
    const priorSets = draft.exercises.slice(0, idx).filter((e) => entryKey(e) === key).flatMap((e) => e.sets);
    return { sessions, evals: evaluateEntry(entry, ex, { sessionsBefore: sessions, priorSets, ctx: ctx(), ts: draft.start }) };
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
      lastInfo = `Letztes Mal (${fmtDateShort(prevSess.start)}): ${ps.sets} ${ps.sets === 1 ? 'Satz' : 'Sätze'}${best ? ', bester ' + setText(best, ex, split) : ''}`;
    } else {
      lastInfo = 'Neu für dich: PRs und Vergleiche gibt es ab der nächsten Session.';
    }

    const kgHead = ex.type === 'bodyweight' ? '+KG' : ex.type === 'assisted' ? '−KG' : 'KG';
    const headRow = h('div', { class: `set-row head ${grid}` },
      h('span', null, 'Satz'), h('span', null, 'Vorher'),
      ...(ex.type === 'duration' ? [h('span', null, 'Sek.')]
        : ex.type === 'cardio' ? [h('span', null, 'km'), h('span', null, 'Min.')]
        : split ? [h('span', null, kgHead), h('span', null, 'L'), h('span', null, 'R')]
        : [h('span', null, kgHead), h('span', null, 'Wdh.')]),
      h('span', { class: 'center' }, icon('check', 16)));

    const rows = entry.sets.map((set, i) => {
      const ev = evals[i];
      let hint = ev.prev;
      if (!hint) for (let j = i - 1; j >= 0 && !hint; j--) if (hasValue(entry.sets[j])) hint = entry.sets[j];
      return buildRow(entry, ex, set, labels[i], ev, hint, grid, split);
    });

    const card = h('section', { class: 'card ex-card' },
      h('div', { class: 'ex-head' },
        h('button', { class: 'ex-name', onclick: () => go('/exercise/' + encodeURIComponent(entry.exId)) }, exName(ex)),
        h('button', { class: 'icon-btn', 'aria-label': 'Optionen', onclick: () => exMenu(entry) }, icon('more', 22))),
      h('div', { class: 'ex-meta' },
        ex.type !== 'cardio' && h('div', { class: 'uni-toggle' }, h('span', null, split ? 'Unilateral (L/R)' : 'Unilateral'), toggle(entry.uni, (v) => toggleUni(entry, v), 'Unilateral')),
        active && h('button', { class: 'chip', onclick: () => pickRest(entry) }, icon('timer', 16), rest ? fmtClock(rest) : 'Aus'),
        entry.target && h('span', { class: 'chip ghost' }, `Ziel ${entry.target} Wdh.`)),
      h('div', { class: 'ex-last' }, lastInfo),
      (entry.note || entry.noteOpen) && h('textarea', {
        class: 'input note', rows: 1, placeholder: 'Notiz zur Übung',
        oninput: (e) => { entry.note = e.target.value; persist(); },
      }, entry.note || ''),
      headRow,
      ...rows,
      h('button', { class: 'add-set', onclick: () => addSet(entry) }, icon('plus', 18), 'Satz hinzufügen'));
    cards.set(entry.uid, card);
    return card;
  }

  function buildRow(entry, ex, set, label, ev, hint, grid, split) {
    const ph = (v) => (v == null ? '' : inputVal(v));
    const numInput = (field, placeholder, aria, mode = 'decimal') => {
      const inp = h('input', {
        class: 'num', inputmode: mode, enterkeyhint: 'next', autocomplete: 'off',
        value: inputVal(set[field]), placeholder, 'aria-label': aria,
        oninput: () => {
          set[field] = parseNum(inp.value);
          persist();
        },
      });
      return inp;
    };
    let inputs;
    if (ex.type === 'duration') {
      inputs = [numInput('dur', ph(hint?.dur), 'Dauer in Sekunden', 'numeric')];
    } else if (ex.type === 'cardio') {
      const minIn = h('input', {
        class: 'num', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Dauer in Minuten',
        value: set.dur != null ? inputVal(set.dur / 60) : '', placeholder: hint?.dur ? inputVal(hint.dur / 60) : '',
        oninput: () => {
          const m = parseNum(minIn.value);
          set.dur = m == null ? null : Math.round(m * 60);
          persist();
        },
      });
      inputs = [numInput('dist', ph(hint?.dist), 'Distanz in km'), minIn];
    } else {
      const wPh = ex.type === 'weight' ? ph(hint?.w) : hint?.w ? ph(hint.w) : '0';
      inputs = [numInput('w', wPh, ex.type === 'assisted' ? 'Unterstützung in kg' : 'Gewicht in kg')];
      if (split) {
        inputs.push(numInput('rL', ph(hint ? hint.rL ?? hint.r : null), 'Wiederholungen links', 'numeric'));
        inputs.push(numInput('rR', ph(hint ? hint.rR ?? hint.r : null), 'Wiederholungen rechts', 'numeric'));
      } else {
        inputs.push(numInput('r', ph(hint ? repsOf(hint, 'all') : null), 'Wiederholungen', 'numeric'));
      }
    }
    const row = h('div', { class: `set-row ${grid}${set.done ? ' done' : ''}` },
      h('button', { class: `set-label t-${set.type}`, 'aria-label': 'Satzart ändern', onclick: () => setMenu(entry, set) }, label),
      h('button', {
        class: 'prev', disabled: !ev.prev, 'aria-label': 'Werte vom letzten Mal übernehmen',
        onclick: () => copyPrev(entry, set, ev.prev),
      }, prevText(ev.prev, ex, split)),
      ...inputs,
      h('button', { class: 'check', 'aria-label': set.done ? 'Satz offen' : 'Satz abhaken', onclick: () => toggleDone(entry, set, hint) }, icon('check', 20)),
    );
    const badges = [];
    if (ev.pr.length) badges.push(h('span', { class: 'badge pr' }, icon('trophy', 14), 'PR · ' + prShort(ev.pr)));
    if (ev.cmp?.dir === 'up') badges.push(h('span', { class: 'badge up' }, icon('up', 14), `${ev.cmp.text} vs. letztes Mal`));
    if (badges.length) row.append(h('div', { class: 'set-badges' }, badges));
    return row;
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
    if (ev?.pr.length) toast('Neuer PR!', { sub: `${exName(ex)} · ${prText(ev.pr)}`, kind: 'pr', ms: 4000 });
    else if (ev?.cmp?.dir === 'up') toast('Mehr als letztes Mal', { sub: `${exName(ex)} · ${ev.cmp.text}`, kind: 'up', ms: 3000 });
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
    const v = await actionSheet('Satz', [
      { label: 'Normaler Satz', value: 'n', active: set.type === 'n' },
      { label: 'Aufwärmsatz (W)', value: 'w', active: set.type === 'w' },
      { label: 'Drop-Satz (D)', value: 'd', active: set.type === 'd' },
      { label: 'Bis zum Versagen (F)', value: 'f', active: set.type === 'f' },
      { label: 'Satz löschen', value: 'del', danger: true, icon: 'trash' },
    ]);
    if (!v) return;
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
    const v = await actionSheet('Pausenzeit für diese Übung', [0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map((sec) => ({
      label: sec ? `${fmtClock(sec)} min` : 'Kein Pausentimer', value: String(sec), active: sec === cur,
    })));
    if (v == null) return;
    entry.rest = +v;
    state.settings.restPref[entry.exId] = +v;
    store.saveSettings();
    persist();
    rerenderCard(entry);
  }

  async function exMenu(entry) {
    const i = draft.exercises.indexOf(entry);
    const n = draft.exercises.length;
    const v = await actionSheet(exName(entry.exId), [
      { label: entry.noteOpen || entry.note ? 'Notiz bearbeiten' : 'Notiz hinzufügen', value: 'note', icon: 'edit' },
      active && { label: 'Pausenzeit', value: 'rest', icon: 'timer' },
      { label: 'Übung ersetzen', value: 'replace', icon: 'list' },
      i > 0 && { label: 'Nach oben', value: 'up', icon: 'up' },
      i < n - 1 && { label: 'Nach unten', value: 'down', icon: 'down' },
      { label: 'Verlauf & Rekorde', value: 'detail', icon: 'pulse' },
      { label: 'Übung entfernen', value: 'remove', danger: true, icon: 'trash' },
    ]);
    if (!v) return;
    if (v === 'note') {
      entry.noteOpen = true;
      rerenderCard(entry);
      cards.get(entry.uid)?.querySelector('textarea')?.focus();
      return;
    }
    if (v === 'rest') return pickRest(entry);
    if (v === 'detail') return go('/exercise/' + encodeURIComponent(entry.exId));
    if (v === 'replace') {
      return openPicker({
        multi: false, title: 'Übung ersetzen',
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
      if (entry.sets.some((s) => s.done) && !(await confirmDialog(`${exName(entry.exId)} mit allen Sätzen entfernen?`, { ok: 'Entfernen', danger: true }))) return;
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
      const v = await actionSheet(`${pending.length} ${pending.length === 1 ? 'Satz ist' : 'Sätze sind'} nicht abgehakt`, [
        { label: 'Als erledigt übernehmen', value: 'mark', icon: 'check' },
        { label: 'Verwerfen', value: 'drop', icon: 'trash', danger: true },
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
      if (await confirmDialog('Du hast noch keinen Satz abgehakt. Workout verwerfen?', { ok: 'Verwerfen', danger: true })) discard(true);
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
    const noteIn = h('textarea', { class: 'input', rows: 3, placeholder: 'Wie lief es? (optional)' }, draft.note || '');
    const stat = (label, value) => h('div', { class: 'stat' }, h('span', null, label), h('b', null, value));
    const body = h('div', { class: 'form' },
      h('div', { class: 'stat-grid' },
        stat('Dauer', fmtDurHuman((end - draft.start) / 1000)),
        stat('Volumen', fmtNum(t.vol, 0) + ' kg'),
        stat('Sätze', String(t.sets)),
        stat('PRs', String(prCount))),
      h('label', { class: 'field' }, h('span', null, 'Titel'), titleIn),
      h('label', { class: 'field' }, h('span', null, 'Notiz'), noteIn),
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
      }, 'Workout speichern'),
    );
    const sh = sheet({ title: 'Workout beenden', body });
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
    if (await confirmDialog(`Du hast Übungen oder Satzanzahl geändert. Routine „${r.name}“ entsprechend aktualisieren?`, { ok: 'Aktualisieren', title: 'Routine anpassen?' })) {
      await store.putRoutine({ ...r, exercises: fromW, updated: Date.now() });
      toast('Routine aktualisiert', { kind: 'ok' });
    }
  }

  async function discard(skipConfirm) {
    if (!skipConfirm && !(await confirmDialog('Workout verwerfen? Alle Eingaben dieses Workouts gehen verloren.', { ok: 'Verwerfen', danger: true }))) return;
    await store.setActive(null);
    skipRest();
    go('/train');
  }

  async function saveEdit() {
    const clean = cleanWorkout(draft, { autoDone: true });
    if (!clean.exercises.length) {
      toast('Trag mindestens einen Satz mit Werten ein.', { kind: 'error' });
      return;
    }
    clean.title = clean.title.trim() || defaultTitle(clean.start);
    await store.putWorkout(clean);
    editDrafts.delete(opts.key);
    toast('Gespeichert', { kind: 'ok' });
    if (draft.isNew) location.replace('#/history/' + clean.id);
    else history.back();
  }

  function cancelEdit() {
    editDrafts.delete(opts.key);
    if (history.length > 1) history.back();
    else go('/history');
  }

  async function deleteSaved() {
    if (!(await confirmDialog('Dieses Workout endgültig löschen?', { ok: 'Löschen', danger: true }))) return;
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
      h('button', { class: 'btn secondary block', onclick: addExercises }, icon('plus', 20), 'Übung hinzufügen'),
      active
        ? h('button', { class: 'btn ghost danger-text block', onclick: () => discard(false) }, 'Workout verwerfen')
        : !draft.isNew && h('button', { class: 'btn ghost danger-text block', onclick: deleteSaved }, 'Workout löschen')),
  ].filter(Boolean));
  renderList();

  return () => {
    if (active) store.flushActive();
  };
}
