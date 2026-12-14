// Exercise picker (search, muscle and equipment filters, multi-select) and the custom exercise form.
import { state } from './store.js';
import * as store from './store.js';
import { h, icon, sheet, select, toggle, toast } from './ui.js';
import { MUSCLES, EQUIP, TYPES, slug } from './exercises.js';
import { allExercises, exName, getEx, recentExercises, usageCounts } from './data.js';
import { normalize, uid } from './util.js';

export function matchesQuery(ex, toks) {
  if (!toks.length) return true;
  const hay = normalize(`${ex.de} ${ex.en} ${MUSCLES[ex.muscle] || ''} ${EQUIP[ex.equip] || ''}`);
  return toks.every((t) => hay.includes(t));
}

export const byName = (a, b) => exName(a).localeCompare(exName(b), 'en');

export function exSub(ex) {
  return [MUSCLES[ex.muscle], EQUIP[ex.equip], ex.custom && 'Custom'].filter(Boolean).join(' · ');
}

export function muscleChips(current, onChange, extra = []) {
  const row = h('div', { class: 'chip-row' });
  const items = [['all', 'All'], ...extra, ...Object.entries(MUSCLES).filter(([k]) => k !== 'other')];
  for (const [k, label] of items) {
    row.append(h('button', {
      class: 'chip' + (k === current ? ' on' : ''),
      onclick: (e) => {
        row.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
        e.currentTarget.classList.add('on');
        onChange(k);
      },
    }, label));
  }
  return row;
}

export function openPicker({ multi = true, onPick, title = 'Add exercise', exclude = [] }) {
  const selected = [];
  let q = '', muscle = 'all', equip = 'all';
  const usage = usageCounts();

  const search = h('input', { class: 'input search', type: 'search', placeholder: 'Search, e.g. “bench” or “curl”', autocomplete: 'off', oninput: () => { q = search.value; renderList(); } });
  const chips = muscleChips(muscle, (v) => { muscle = v; renderList(); }, [['recent', 'Recent'], ['custom', 'Custom']]);
  const equipSel = select([['all', 'All equipment'], ...Object.entries(EQUIP)], equip, (v) => { equip = v; renderList(); }, 'small');
  const listEl = h('div', { class: 'pick-list' });
  const addBtn = h('button', { class: 'btn primary block', disabled: true, onclick: () => finish() }, 'Add');

  const row = (ex) => {
    const i = selected.indexOf(ex.id);
    const n = usage.get(ex.id);
    return h('button', {
      class: 'pick-row' + (i >= 0 ? ' sel' : ''),
      onclick: () => {
        if (!multi) {
          selected.push(ex.id);
          return finish();
        }
        const j = selected.indexOf(ex.id);
        if (j >= 0) selected.splice(j, 1);
        else selected.push(ex.id);
        renderList();
      },
    },
    h('div', { class: 'pick-main' }, h('b', null, exName(ex)), h('span', null, exSub(ex), n ? ` · ${n}×` : '')),
    multi && h('span', { class: 'pick-check' }, i >= 0 ? String(i + 1) : ''));
  };

  function renderList() {
    const toks = normalize(q).split(' ').filter(Boolean);
    let items;
    if (muscle === 'recent') items = recentExercises(40).map(getEx).filter((e) => !e.missing);
    else if (muscle === 'custom') items = [...state.custom].sort(byName);
    else items = allExercises().filter((e) => muscle === 'all' || e.muscle === muscle).sort(byName);
    items = items.filter((e) => !exclude.includes(e.id) && (equip === 'all' || e.equip === equip) && matchesQuery(e, toks));
    const kids = [];
    if (!toks.length && muscle === 'all' && equip === 'all') {
      const rec = recentExercises(6).map(getEx).filter((e) => !e.missing && !exclude.includes(e.id));
      if (rec.length) kids.push(h('div', { class: 'list-label' }, 'Recently used'), ...rec.map(row), h('div', { class: 'list-label' }, 'All exercises'));
    }
    kids.push(...items.map(row));
    if (!items.length) {
      kids.push(h('div', { class: 'empty small' }, h('b', null, 'Nothing found'), h('p', null, 'Create it as a custom exercise.'),
        h('button', { class: 'btn secondary', onclick: () => createCustom(q) }, icon('plus', 18), `Create “${q || 'New exercise'}”`)));
    }
    listEl.replaceChildren(...kids);
    addBtn.disabled = !selected.length;
    addBtn.textContent = selected.length ? `Add ${selected.length} ${selected.length === 1 ? 'exercise' : 'exercises'}` : 'Add';
  }

  function createCustom(name = '') {
    openCustomForm({
      name,
      onSave: (ex) => {
        if (!multi) {
          selected.push(ex.id);
          return finish();
        }
        selected.push(ex.id);
        q = '';
        search.value = '';
        renderList();
      },
    });
  }

  function finish() {
    const ids = [...selected];
    sh.close();
    if (ids.length) onPick(ids);
  }

  const sh = sheet({
    title,
    full: true,
    actions: h('button', { class: 'btn small ghost', onclick: () => createCustom(q) }, icon('plus', 18), 'Custom'),
    body: [h('div', { class: 'pick-top' }, search, h('div', { class: 'pick-filters' }, chips, equipSel)), listEl],
    footer: multi ? h('div', { class: 'sheet-footer' }, addBtn) : null,
  });
  renderList();
}

export function openCustomForm({ ex = null, name = '', onSave } = {}) {
  const d = ex ? { ...ex } : { name, muscle: 'chest', equip: 'dumbbell', type: 'weight', uni: false };
  const nameIn = h('input', { class: 'input', value: ex ? ex.en : name, placeholder: 'Exercise name' });
  const body = h('div', { class: 'form' },
    h('label', { class: 'field' }, h('span', null, 'Name'), nameIn),
    h('label', { class: 'field' }, h('span', null, 'Muscle group'), select(Object.entries(MUSCLES), d.muscle, (v) => (d.muscle = v))),
    h('label', { class: 'field' }, h('span', null, 'Equipment'), select(Object.entries(EQUIP), d.equip, (v) => (d.equip = v))),
    h('label', { class: 'field' }, h('span', null, 'Tracking'), select(Object.entries(TYPES), d.type, (v) => (d.type = v))),
    h('div', { class: 'field row' }, h('span', null, 'Unilateral by default'), toggle(d.uni, (v) => (d.uni = v), 'Unilateral')),
    h('button', {
      class: 'btn primary block',
      onclick: async () => {
        const n = nameIn.value.trim();
        if (!n) return toast('Please enter a name.', { kind: 'error' });
        const out = {
          id: ex ? ex.id : `c-${slug(n) || 'exercise'}-${uid().slice(-4)}`,
          en: n,
          de: n,
          muscle: d.muscle,
          equip: d.equip,
          type: d.type,
          uni: !!d.uni,
          custom: true,
          created: ex?.created || Date.now(),
        };
        await store.putCustom([out]);
        sh.close();
        onSave?.(out);
      },
    }, ex ? 'Save' : 'Create exercise'),
  );
  const sh = sheet({ title: ex ? 'Edit exercise' : 'Custom exercise', body });
  if (!ex) setTimeout(() => nameIn.focus(), 60);
}
