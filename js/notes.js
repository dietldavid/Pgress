// Exercise notepad: one pinned note per exercise plus every note written for it in past sessions.
import { state } from './store.js';
import * as store from './store.js';
import { h, icon, sheet } from './ui.js';
import { exName, getEx } from './data.js';
import { fmtDate, fmtDateShort, fmtWeekdayShort } from './util.js';
import { isSplit } from './stats.js';
import { setLabels, setText } from './format.js';
import { go } from './nav.js';

export const pinOf = (exId) => state.pins[exId]?.text || '';

function notesOfEntry(e, ex) {
  const split = isSplit(e, ex, state.settings);
  const labels = setLabels(e.sets);
  const sets = e.sets
    .map((s, i) => (s.note?.trim() ? { set: s, label: labels[i], type: s.type, text: s.note.trim(), value: s.done ? setText(s, ex, split) : '' } : null))
    .filter(Boolean);
  const note = e.note?.trim() || '';
  return note || sets.length ? { note, sets } : null;
}

// Sessions of this exercise that contain notes, newest first. The running workout comes first.
export function noteHistory(exId) {
  const ex = getEx(exId);
  const list = [...(state.active ? [{ ...state.active, live: true }] : []), ...state.workouts];
  const out = [];
  for (const w of list) {
    for (const e of w.exercises) {
      if (e.exId !== exId) continue;
      const n = notesOfEntry(e, ex);
      if (n) out.push({ wid: w.id, start: w.start, title: w.title, live: !!w.live, ...n });
    }
  }
  return out;
}

// Notes from the most recent saved session of this exercise that has any.
export function lastNotes(exId, beforeTs, excludeId) {
  const ex = getEx(exId);
  for (const w of state.workouts) {
    if (w.start >= beforeTs || w.id === excludeId) continue;
    const found = w.exercises.filter((e) => e.exId === exId).map((e) => notesOfEntry(e, ex)).filter(Boolean);
    if (found.length) {
      return { wid: w.id, start: w.start, note: found.map((n) => n.note).filter(Boolean).join('\n'), sets: found.flatMap((n) => n.sets) };
    }
  }
  return null;
}

// Small block for one session's notes, shared by the notepad sheet and the exercise page.
function historyItem(item, onOpen) {
  const head = h('div', { class: 'np-item-head' },
    h('b', null, item.live ? 'Today' : `${fmtWeekdayShort(item.start)}, ${fmtDate(item.start)}`),
    h('span', null, item.live ? 'in progress' : item.title));
  const body = [
    item.note && h('p', { class: 'np-note' }, item.note),
    item.sets.length > 0 && h('ul', { class: 'np-sets' }, item.sets.map((s) => h('li', null,
      h('span', { class: `set-label small t-${s.type}` }, s.label),
      h('span', { class: 'np-set-text' }, s.value && h('small', null, s.value), s.text)))),
  ];
  return item.live
    ? h('div', { class: 'np-item' }, head, ...body)
    : h('button', { class: 'np-item', onclick: () => onOpen(item) }, head, ...body);
}

// Full notepad as a sheet: editable pinned note on top, note history below.
export function openNotepad(exId, { onClose } = {}) {
  const area = h('textarea', {
    class: 'input pin-area', rows: 3,
    placeholder: 'Seat height, grip, cues … shown at the top of this exercise in every workout.',
  }, pinOf(exId));
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (area.value.trim() !== pinOf(exId)) return store.setPin(exId, area.value);
  };
  const autoGrow = () => {
    area.style.height = 'auto';
    area.style.height = Math.min(area.scrollHeight + 2, 240) + 'px';
  };
  area.addEventListener('input', () => {
    autoGrow();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  });

  const items = noteHistory(exId);
  const listEl = h('div', { class: 'np-list' });
  const open = (item) => {
    sh.close();
    go('/history/' + item.wid);
  };
  let shown = 0;
  const moreBtn = h('button', { class: 'btn secondary block', onclick: () => addItems(40) }, 'Show older notes');
  function addItems(k) {
    listEl.append(...items.slice(shown, shown + k).map((it) => historyItem(it, open)));
    shown += k;
    if (shown >= items.length) moreBtn.remove();
  }

  const sh = sheet({
    title: h('div', { class: 'np-title' }, h('span', null, 'Notepad'), h('small', null, exName(exId))),
    full: true,
    body: [
      h('div', { class: 'np-section' }, h('div', { class: 'np-label' }, icon('pin', 16), 'Pinned'), area),
      h('div', { class: 'np-section' },
        h('div', { class: 'np-label' }, icon('note', 16), 'From your sessions', items.length > 0 && h('span', { class: 'np-count' }, String(items.length))),
        items.length
          ? listEl
          : h('p', { class: 'hint' }, 'No notes yet. During a workout, use the note field on the exercise, or “Set note” below a finished set.'),
        items.length > 25 && moreBtn),
    ],
    onClose: async () => {
      await save();
      onClose?.();
    },
  });
  addItems(25);
  requestAnimationFrame(autoGrow);
}

// Compact card for the exercise page: pinned note plus how many session notes exist.
export function notepadCard(exId, onChange) {
  const pin = pinOf(exId);
  const items = noteHistory(exId);
  const latest = items.find((it) => !it.live);
  return h('button', { class: 'card np-card', onclick: () => openNotepad(exId, { onClose: onChange }) },
    h('div', { class: 'np-card-head' }, icon('note', 18), h('b', null, 'Notepad'), icon('right', 18)),
    pin
      ? h('p', { class: 'np-card-pin' }, icon('pin', 15), h('span', null, pin))
      : h('p', { class: 'muted small' }, 'Pin a note: seat height, grip, cues …'),
    items.length > 0 && h('small', { class: 'muted' },
      `${items.length} ${items.length === 1 ? 'session' : 'sessions'} with notes${latest ? ` · latest ${fmtDateShort(latest.start)}` : ''}`));
}
