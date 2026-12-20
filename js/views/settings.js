// Settings tab (#/more): settings, Hevy import, backup, app info.
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, seg, select, toggle, toast, confirmDialog, sheet } from '../ui.js';
import { SOUNDS, soundById, playSound } from '../sounds.js';
import { fmtNum, fmtClock } from '../util.js';
import { allExercises } from '../data.js';
import { importHevyCSV, validateBackup } from '../importers.js';
import { refresh, go } from '../nav.js';

export const APP_VERSION = '0.5.0';

const row = (label, control, sub) =>
  h('div', { class: 'set-item' }, h('div', { class: 'grow' }, h('span', null, label), sub && h('small', null, sub)), control);

export function renderSettings(root) {
  const st = state.settings;
  const save = (k) => (v) => store.setSetting(k, v);

  root.append(pageHead('Settings'),
    h('div', { class: 'section-head' }, h('h2', null, 'Workout')),
    h('div', { class: 'card list' },
      h('div', { class: 'set-item col' },
        h('span', null, 'Unilateral exercises'),
        h('small', null, st.uniMode === 'split'
          ? 'Left and right are logged separately for each set. The 1RM chart shows both sides.'
          : 'One value per set. Unilateral counts as its own variant with its own history and PRs.'),
        seg([['split', 'Left/right separately'], ['variant', 'Own variant']], st.uniMode, async (v) => { await store.setSetting('uniMode', v); refresh(); }, 'full')),
      h('div', { class: 'set-item col' },
        h('span', null, '1RM formula'),
        h('small', null, st.formula === 'epley' ? 'Epley: weight × (1 + reps / 30)' : 'Brzycki: weight × 36 / (37 − reps)'),
        seg([['epley', 'Epley'], ['brzycki', 'Brzycki']], st.formula, async (v) => { await store.setSetting('formula', v); refresh(); }, 'full')),
      row('Default rest time', select([0, 45, 60, 90, 120, 150, 180, 240, 300].map((s) => [s, s ? `${fmtClock(s)} min` : 'Off']), st.restDefault, (v) => store.setSetting('restDefault', +v), 'small'),
        'Can be changed per exercise during a workout'),
      row('Sound when rest ends', toggle(st.restSound, save('restSound'), 'Sound when rest ends'), 'Only while the app is open'),
      actionRow('play', 'Rest sound', soundById(st.restSoundId).name, pickSound),
      row('Sound in silent mode', toggle(st.restSoundLoud, save('restSoundLoud'), 'Sound in silent mode'), 'Plays even if the iPhone is muted; may pause your music'),
      row('Keep screen on', toggle(st.keepAwake, save('keepAwake'), 'Keep screen on'), 'While a workout is in progress'),
    ),

    h('div', { class: 'section-head' }, h('h2', null, 'Data')),
    h('div', { class: 'card list' },
      actionRow('dumbbell', 'Import from Hevy', 'CSV from Hevy: Profile → Settings → Export & Import Data', hevyImport),
      actionRow('share', 'Export backup', 'Save all data as a JSON file (e.g. to Files/iCloud)', exportBackup),
      actionRow('down', 'Restore backup', 'Read a JSON file; existing entries are kept', importBackup),
      actionRow('list', 'Custom exercises', `${state.custom.length} created`, () => go('/exercises')),
    ),
    h('p', { class: 'hint' }, 'All data is stored only on this iPhone. Export a backup now and then. If you delete the app from the Home Screen, the data is gone.'),

    h('div', { class: 'section-head' }, h('h2', null, 'App')),
    h('div', { class: 'card list' },
      row('Version', h('span', { class: 'muted' }, APP_VERSION)),
      row('Stored', h('span', { class: 'muted' }, `${state.workouts.length} workouts · ${state.body.length} weigh-ins`)),
      actionRow('clock', 'Check for updates', 'Loads the latest version when online', checkUpdate),
      actionRow('trash', 'Delete all data', 'Workouts, routines, weigh-ins, settings', wipeAll, true),
    ),
  );
  storageInfo(root);
}

// Tapping a sound plays and selects it; the sheet stays open so they can be compared.
function pickSound() {
  const list = h('div', { class: 'action-list' });
  const draw = () => list.replaceChildren(...SOUNDS.map((snd) => {
    const on = snd.id === soundById(state.settings.restSoundId).id;
    return h('button', { class: 'action-item' + (on ? ' active' : ''), 'aria-pressed': String(on), onclick: () => choose(snd.id) },
      icon('play', 20), h('span', null, snd.name), on && icon('check', 18));
  }));
  async function choose(id) {
    const started = playSound(id, { loud: state.settings.restSoundLoud });
    store.setSetting('restSoundId', id);
    draw();
    if (!(await started)) toast('The browser blocked the sound', { kind: 'error', sub: 'Tap it again.' });
  }
  draw();
  sheet({
    title: 'Rest sound',
    body: [list, h('p', { class: 'hint' }, state.settings.restSoundLoud ? 'Nothing to hear? Turn up the volume.' : 'Nothing to hear? Turn up the volume or turn on “Sound in silent mode”.')],
    onClose: refresh,
  });
}

function actionRow(ic, label, sub, onclick, danger = false) {
  return h('button', { class: 'set-item action' + (danger ? ' danger' : ''), onclick },
    icon(ic, 20), h('div', { class: 'grow' }, h('span', null, label), sub && h('small', null, sub)), icon('right', 18));
}

async function storageInfo(root) {
  try {
    const persisted = await navigator.storage?.persisted?.();
    if (persisted === false) root.append(h('p', { class: 'hint' }, 'Note: the browser has not confirmed persistent storage. Open the app from the Home Screen, not in Safari.'));
  } catch {}
}

function pickFile(accept) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', () => {
      resolve(input.files?.[0] || null);
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}

async function hevyImport() {
  const file = await pickFile('.csv,text/csv,text/comma-separated-values,text/plain');
  if (!file) return;
  let res;
  try {
    res = importHevyCSV(await file.text(), allExercises(), state.workouts);
  } catch (e) {
    toast('Import failed', { kind: 'error', sub: e.message, ms: 6000 });
    return;
  }
  const { stats } = res;
  const body = h('div', { class: 'form' },
    h('div', { class: 'stat-grid' },
      h('div', { class: 'stat' }, h('span', null, 'Workouts'), h('b', null, String(stats.workouts))),
      h('div', { class: 'stat' }, h('span', null, 'Sets'), h('b', null, fmtNum(stats.sets, 0))),
      h('div', { class: 'stat' }, h('span', null, 'Skipped'), h('b', null, String(stats.skipped))),
      h('div', { class: 'stat' }, h('span', null, 'New exercises'), h('b', null, String(res.newCustom.length)))),
    stats.skipped > 0 && h('p', { class: 'hint' }, 'Skipped = already present (same start time) or no readable date.'),
    res.newCustom.length > 0 && h('div', null,
      h('p', null, 'These exercises are unknown, so they will be created as custom exercises. You can later merge them into a standard exercise under Exercises → Custom:'),
      h('ul', { class: 'compact-list' }, res.newCustom.map((e) => h('li', null, e.en)))),
    h('button', {
      class: 'btn primary block',
      disabled: !stats.workouts,
      onclick: async () => {
        await store.putCustom(res.newCustom);
        await store.putWorkouts(res.workouts);
        sh.close();
        toast(`${stats.workouts} ${stats.workouts === 1 ? 'workout' : 'workouts'} imported`, { kind: 'ok' });
        go('/history');
      },
    }, stats.workouts ? `Import ${stats.workouts} ${stats.workouts === 1 ? 'workout' : 'workouts'}` : 'Nothing to import'));
  const sh = sheet({ title: 'Import from Hevy', body });
}

async function exportBackup() {
  const data = store.exportData();
  const name = `pgress-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Pgress backup' });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function importBackup() {
  const file = await pickFile('application/json,.json');
  if (!file) return;
  try {
    const data = validateBackup(JSON.parse(await file.text()));
    if (!(await confirmDialog(`Restore ${data.workouts.length} workouts, ${data.routines.length} routines and ${data.body.length} weigh-ins? Entries with the same ID are overwritten.`, { ok: 'Restore' }))) return;
    await store.importData(data);
    toast('Backup restored', { kind: 'ok' });
    refresh();
  } catch (e) {
    toast('Could not read backup', { kind: 'error', sub: e.message });
  }
}

async function checkUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return toast('No update service running', { sub: 'Is the app served over https?' });
  await reg.update();
  if (reg.installing || reg.waiting) toast('Downloading update …', { sub: 'A reload prompt will appear shortly.' });
  else toast('You have the latest version', { kind: 'ok' });
}

async function wipeAll() {
  if (!(await confirmDialog('Really delete ALL data? This cannot be undone. Export a backup first.', { ok: 'Delete everything', danger: true }))) return;
  await store.wipe();
  toast('All data deleted');
  go('/train');
}

