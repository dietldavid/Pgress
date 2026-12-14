// "Mehr" tab (#/more): settings, Hevy import, backup, app info.
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, seg, select, toggle, toast, confirmDialog, sheet } from '../ui.js';
import { fmtNum, fmtClock } from '../util.js';
import { allExercises } from '../data.js';
import { importHevyCSV, validateBackup } from '../importers.js';
import { refresh, go } from '../nav.js';

export const APP_VERSION = '0.1.0';

const row = (label, control, sub) =>
  h('div', { class: 'set-item' }, h('div', { class: 'grow' }, h('span', null, label), sub && h('small', null, sub)), control);

export function renderSettings(root) {
  const st = state.settings;
  const save = (k) => (v) => store.setSetting(k, v);

  root.append(pageHead('Mehr'),
    h('div', { class: 'section-head' }, h('h2', null, 'Training')),
    h('div', { class: 'card list' },
      h('div', { class: 'set-item col' },
        h('span', null, 'Unilaterale Übungen'),
        h('small', null, st.uniMode === 'split'
          ? 'Links und rechts werden pro Satz getrennt eingetragen. Der 1RM-Graph zeigt beide Seiten.'
          : 'Ein Wert pro Satz. Unilateral zählt als eigene Variante mit eigenem Verlauf und eigenen PRs.'),
        seg([['split', 'Links/Rechts getrennt'], ['variant', 'Eigene Variante']], st.uniMode, async (v) => { await store.setSetting('uniMode', v); refresh(); }, 'full')),
      h('div', { class: 'set-item col' },
        h('span', null, '1RM-Formel'),
        h('small', null, st.formula === 'epley' ? 'Epley: Gewicht × (1 + Wdh. / 30)' : 'Brzycki: Gewicht × 36 / (37 − Wdh.)'),
        seg([['epley', 'Epley'], ['brzycki', 'Brzycki']], st.formula, async (v) => { await store.setSetting('formula', v); refresh(); }, 'full')),
      row('Standard-Pausenzeit', select([0, 45, 60, 90, 120, 150, 180, 240, 300].map((s) => [s, s ? `${fmtClock(s)} min` : 'Aus']), st.restDefault, (v) => store.setSetting('restDefault', +v), 'small'),
        'Pro Übung im Workout änderbar'),
      row('Übungsnamen', select([['de', 'Deutsch'], ['en', 'Englisch (wie Hevy)']], st.nameLang, (v) => store.setSetting('nameLang', v), 'small')),
      row('Ton bei Pausenende', toggle(st.restSound, save('restSound'), 'Ton bei Pausenende'), 'Nur solange die App offen ist'),
      row('Bildschirm anlassen', toggle(st.keepAwake, save('keepAwake'), 'Bildschirm anlassen'), 'Während ein Workout läuft'),
    ),

    h('div', { class: 'section-head' }, h('h2', null, 'Daten')),
    h('div', { class: 'card list' },
      actionRow('dumbbell', 'Verlauf aus Hevy importieren', 'CSV aus Hevy: Profil → Einstellungen → Daten exportieren', hevyImport),
      actionRow('share', 'Backup exportieren', 'Alle Daten als JSON-Datei sichern (z. B. in Dateien/iCloud)', exportBackup),
      actionRow('down', 'Backup wiederherstellen', 'JSON-Datei einlesen; vorhandene Einträge bleiben', importBackup),
      actionRow('list', 'Eigene Übungen', `${state.custom.length} angelegt`, () => go('/exercises')),
    ),
    h('p', { class: 'hint' }, 'Alle Daten liegen nur auf diesem iPhone. Exportier ab und zu ein Backup. Wenn du die App vom Home-Bildschirm löschst, sind die Daten weg.'),

    h('div', { class: 'section-head' }, h('h2', null, 'App')),
    h('div', { class: 'card list' },
      row('Version', h('span', { class: 'muted' }, APP_VERSION)),
      row('Gespeichert', h('span', { class: 'muted' }, `${state.workouts.length} Workouts · ${state.body.length} Messungen`)),
      actionRow('clock', 'Nach Update suchen', 'Lädt die neueste Version, wenn online', checkUpdate),
      actionRow('trash', 'Alle Daten löschen', 'Workouts, Routinen, Messungen, Einstellungen', wipeAll, true),
    ),
  );
  storageInfo(root);
}

function actionRow(ic, label, sub, onclick, danger = false) {
  return h('button', { class: 'set-item action' + (danger ? ' danger' : ''), onclick },
    icon(ic, 20), h('div', { class: 'grow' }, h('span', null, label), sub && h('small', null, sub)), icon('right', 18));
}

async function storageInfo(root) {
  try {
    const persisted = await navigator.storage?.persisted?.();
    if (persisted === false) root.append(h('p', { class: 'hint' }, 'Hinweis: Der Browser hat dauerhaften Speicher nicht bestätigt. Öffne die App vom Home-Bildschirm aus, nicht in Safari.'));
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
    toast('Import fehlgeschlagen', { kind: 'error', sub: e.message, ms: 6000 });
    return;
  }
  const { stats } = res;
  const body = h('div', { class: 'form' },
    h('div', { class: 'stat-grid' },
      h('div', { class: 'stat' }, h('span', null, 'Workouts'), h('b', null, String(stats.workouts))),
      h('div', { class: 'stat' }, h('span', null, 'Sätze'), h('b', null, fmtNum(stats.sets, 0))),
      h('div', { class: 'stat' }, h('span', null, 'Übersprungen'), h('b', null, String(stats.skipped))),
      h('div', { class: 'stat' }, h('span', null, 'Neue Übungen'), h('b', null, String(res.newCustom.length)))),
    stats.skipped > 0 && h('p', { class: 'hint' }, 'Übersprungen = schon vorhanden (gleiche Startzeit) oder ohne lesbares Datum.'),
    res.newCustom.length > 0 && h('div', null,
      h('p', null, 'Diese Übungen kenne ich nicht und lege sie als eigene Übungen an. Du kannst sie später unter Übungen → Eigene mit einer Standardübung zusammenführen:'),
      h('ul', { class: 'compact-list' }, res.newCustom.map((e) => h('li', null, e.en)))),
    h('button', {
      class: 'btn primary block',
      disabled: !stats.workouts,
      onclick: async () => {
        await store.putCustom(res.newCustom);
        await store.putWorkouts(res.workouts);
        sh.close();
        toast(`${stats.workouts} Workouts importiert`, { kind: 'ok' });
        go('/history');
      },
    }, stats.workouts ? `${stats.workouts} Workouts importieren` : 'Nichts zu importieren'));
  const sh = sheet({ title: 'Hevy-Import', body });
}

async function exportBackup() {
  const data = store.exportData();
  const name = `kraftlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Kraftlog-Backup' });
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
    if (!(await confirmDialog(`${data.workouts.length} Workouts, ${data.routines.length} Routinen und ${data.body.length} Messungen einlesen? Einträge mit gleicher ID werden überschrieben.`, { ok: 'Einlesen' }))) return;
    await store.importData(data);
    toast('Backup eingelesen', { kind: 'ok' });
    refresh();
  } catch (e) {
    toast('Backup konnte nicht gelesen werden', { kind: 'error', sub: e.message });
  }
}

async function checkUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return toast('Kein Update-Dienst aktiv', { sub: 'Läuft die App über https?' });
  await reg.update();
  if (reg.installing || reg.waiting) toast('Update wird geladen …', { sub: 'Gleich erscheint ein Hinweis zum Neuladen.' });
  else toast('Du hast die neueste Version', { kind: 'ok' });
}

async function wipeAll() {
  if (!(await confirmDialog('Wirklich ALLE Daten löschen? Das lässt sich nicht rückgängig machen. Exportier vorher ein Backup.', { ok: 'Alles löschen', danger: true }))) return;
  await store.wipe();
  toast('Alle Daten gelöscht');
  go('/train');
}

