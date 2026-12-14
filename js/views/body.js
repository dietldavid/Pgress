// Body tab (#/body): body weight from Apple Health next to strength, weekly comparison and insight.
import { state } from '../store.js';
import * as store from '../store.js';
import { h, icon, pageHead, empty, seg, select, sheet, toast, confirmDialog } from '../ui.js';
import { uid, fmtNum, fmtSigned, fmtDate, fmtDateShort, weekStart, isoWeek, parseNum, pearson, DAY, dayKey } from '../util.js';
import { ctx, index, getEx, exName } from '../data.js';
import { bodyDaily, movingAvg, weeklyBody, strengthData, exerciseSeries } from '../stats.js';
import { setText } from '../format.js';
import { lineChart, syncGroup, COLORS } from '../chart.js';
import { parseHealthText } from '../importers.js';
import { refresh } from '../nav.js';

const view = { range: 90, source: 'index' };

export function renderBody(root) {
  root.append(pageHead('Körper'));
  const c = ctx();
  const daily = bodyDaily(state.body);
  const avg = movingAvg(daily, 7);
  const now = Date.now();

  root.append(h('div', { class: 'btn-row' },
    h('button', { class: 'btn primary', onclick: importHealth }, icon('share', 18), 'Health-Import'),
    h('button', { class: 'btn secondary', onclick: manualEntry }, icon('plus', 18), 'Eintragen')));

  if (!daily.length) {
    root.append(empty('Noch keine Gewichtsdaten',
      'Hol dein Gewicht aus Apple Health mit einem Kurzbefehl (Anleitung unten). Dann siehst du hier Gewicht und Kraft übereinander, Woche für Woche.'));
    root.append(setupGuide(true));
    return;
  }

  // ----- tiles -----
  const lastAvg = avg.at(-1);
  const monthAgo = [...avg].reverse().find((p) => p.t <= lastAvg.t - 28 * DAY);
  const stat = (label, value, small) => h('div', { class: 'stat' }, h('span', null, label), h('b', null, value), small && h('small', null, small));
  root.append(h('div', { class: 'stat-grid three' },
    stat('Letzte Messung', `${fmtNum(daily.at(-1).kg, 1)} kg`, fmtDateShort(daily.at(-1).t)),
    stat('7-Tage-Schnitt', `${fmtNum(lastAvg.kg, 1)} kg`),
    stat('Veränderung 4 Wochen', monthAgo ? fmtSigned(lastAvg.kg - monthAgo.kg, 1, ' kg') : '–')));

  // ----- controls -----
  const first = Math.min(daily[0].t, state.workouts.at(-1)?.start ?? Infinity);
  const from = view.range ? now - view.range * DAY : first - DAY;
  const to = now;
  const sources = [['index', 'Kraftindex (alle Übungen)']];
  const cands = [];
  for (const [key, sess] of index()) {
    const ex = getEx(key.split('|')[0]);
    if (ex.type === 'weight' && sess.length >= 3) cands.push([key, sess.length, ex]);
  }
  cands.sort((a, b) => b[1] - a[1]).forEach(([key, n, ex]) => sources.push([key, `${exName(ex)}${key.endsWith('|u') ? ' (unilateral)' : ''} · ${n}×`]));
  if (!sources.some(([k]) => k === view.source)) view.source = 'index';

  root.append(
    seg([[30, '1M'], [90, '3M'], [180, '6M'], [365, '1J'], [0, 'Alle']], view.range, (v) => { view.range = v; refresh(); }, 'full'),
    h('label', { class: 'field' }, h('span', null, 'Kraft anzeigen als'), select(sources, view.source, (v) => { view.source = v; refresh(); })),
  );

  // ----- charts (shared time axis, synced crosshair) -----
  const group = syncGroup();
  const x0 = Math.max(from, first - 2 * DAY);
  const inRange = (p) => p.t >= from && p.t <= to;
  const bwChart = lineChart([
    { name: 'Messung', color: COLORS[0], line: false, r: 3.5, opacity: 0.45, points: daily.filter(inRange).map((p) => ({ x: p.t, y: p.kg })) },
    { name: '7-Tage-Schnitt', color: COLORS[0], dots: false, points: avg.filter(inRange).map((p) => ({ x: p.t, y: p.kg })) },
  ], { height: 170, yFmt: (v) => `${fmtNum(v, 1)} kg`, xDomain: [x0, to], group, syncTol: 3 * DAY, label: 'Körpergewicht über die Zeit', emptyText: 'Keine Messungen im Zeitraum' });

  const strength = strengthData(index(), c, from, to);
  let kChart, kTitle, kSub;
  if (view.source === 'index') {
    kTitle = 'Kraftindex';
    kSub = 'Wochenschnitt deiner geschätzten 1RMs, jeweils relativ zum Median der Übung im Zeitraum (100 % = normal). Übungen mit Körpergewicht zählen nicht mit.';
    kChart = lineChart([{
      name: 'Kraftindex', color: COLORS[1],
      points: strength.level.map((p) => ({ x: p.week + 3.5 * DAY, y: p.y, label: `${p.n} ${p.n === 1 ? 'Wert' : 'Werte'}` })),
    }], {
      height: 170, yFmt: (v) => `${fmtNum(v, 1)} %`, xDomain: [x0, to], group, syncTol: 4 * DAY, label: 'Kraftindex über die Zeit',
      tipTitle: (x) => `KW ${isoWeek(x)} · ${fmtDateShort(weekStart(x))}`,
      emptyText: 'Zu wenige Trainingsdaten im Zeitraum (je Übung mind. 3 Trainings).',
    });
  } else {
    const ex = getEx(view.source.split('|')[0]);
    const split = view.source.endsWith('|u') && state.settings.uniMode === 'split';
    const series = exerciseSeries(index().get(view.source) || [], ex, c, 'e1rm');
    kTitle = `1RM · ${exName(ex)}`;
    kSub = 'Geschätztes 1RM pro Training. Im Tooltip steht zusätzlich das 1RM relativ zum Körpergewicht.';
    kChart = lineChart(Object.entries(series).map(([side, pts], i) => ({
      name: side === 'all' ? '1RM' : side === 'L' ? 'Links' : 'Rechts',
      color: [COLORS[1], COLORS[0]][i] || COLORS[1],
      points: pts.filter((p) => p.x >= from && p.x <= to).map((p) => {
        const bw = c.bwAt(p.x);
        return { x: p.x, y: p.y, label: `${setText(p.set, ex, split)}${bw ? ` · ${fmtNum(p.y / bw, 2)} × KG` : ''}` };
      }),
    })), { height: 170, yFmt: (v) => `${fmtNum(v, 1)} kg`, xDomain: [x0, to], group, syncTol: 4 * DAY, label: kTitle, emptyText: 'Keine Trainings im Zeitraum' });
  }

  root.append(
    h('div', { class: 'card chart-card' }, h('div', { class: 'chart-head' }, h('b', null, 'Körpergewicht')), bwChart),
    h('div', { class: 'card chart-card' }, h('div', { class: 'chart-head col' }, h('b', null, kTitle), h('span', { class: 'muted small' }, kSub)), kChart),
    h('p', { class: 'hint center' }, 'Tippe oder wische über einen Graphen: der andere zeigt dieselbe Zeit.'),
  );

  // ----- weekly comparison -----
  const wb = weeklyBody(daily);
  const weeks = [];
  for (let k = weekStart(to); k >= weekStart(from); k = weekStart(k - DAY)) {
    const kg = wb.get(k);
    const prev = wb.get(weekStart(k - DAY));
    const dkg = kg != null && prev != null ? kg - prev : null;
    const sc = strength.change.get(k) || null;
    const n = state.workouts.filter((w) => w.start >= k && w.start < k + 7 * DAY).length;
    if (kg == null && !sc && !n) continue;
    weeks.push({ k, kg, dkg, sc, n, flag: dkg != null && dkg <= -0.4 && sc && sc.y <= -1 });
  }
  root.append(insight(weeks));

  if (weeks.length) {
    root.append(...[h('div', { class: 'section-head' }, h('h2', null, 'Wochen im Vergleich')),
      h('p', { class: 'hint' }, 'Kraft = durchschnittliche Veränderung des 1RM gegenüber dem jeweils letzten Training derselben Übung.'),
      h('table', { class: 'table card weeks' },
        h('thead', null, h('tr', null, h('th', null, 'Woche'), h('th', null, 'Ø kg'), h('th', null, 'Δ kg'), h('th', null, 'Kraft'), h('th', null, 'Train.'))),
        h('tbody', null, weeks.slice(0, 26).map((w) => h('tr', { class: w.flag ? 'flag' : '' },
          h('td', null, w.flag && icon('alert', 14), h('b', null, `KW ${isoWeek(w.k)}`), h('small', null, fmtDateShort(w.k))),
          h('td', null, w.kg != null ? fmtNum(w.kg, 1) : '–'),
          h('td', { class: w.dkg == null ? 'muted' : '' }, w.dkg != null ? fmtSigned(w.dkg, 1) : '–'),
          h('td', { class: !w.sc ? 'muted' : w.sc.y > 0.5 ? 'pos' : w.sc.y < -0.5 ? 'neg' : '' }, w.sc ? fmtSigned(w.sc.y, 1, ' %') : '–'),
          h('td', null, String(w.n)))))),
      weeks.some((w) => w.flag) && h('p', { class: 'hint' }, icon('alert', 14), ' Markiert: Gewicht um mindestens 0,4 kg gefallen und gleichzeitig Kraft gesunken.')].filter(Boolean));
  }

  root.append(...[setupGuide(false), measurements()].filter(Boolean));
}

function insight(weeks) {
  const pairs = weeks.filter((w) => w.dkg != null && w.sc);
  const box = h('div', { class: 'card insight' }, h('div', { class: 'insight-head' }, icon('info', 18), h('b', null, 'Auswertung')));
  if (pairs.length < 5) {
    box.append(h('p', null, `Für eine Auswertung braucht es mindestens 5 Wochen, in denen es Gewichtsmessungen und Training gibt (aktuell ${pairs.length}). Wähle einen längeren Zeitraum oder sammle noch etwas Daten.`));
    return box;
  }
  const r = pearson(pairs.map((w) => w.dkg), pairs.map((w) => w.sc.y));
  const loss = pairs.filter((w) => w.dkg <= -0.4);
  const lossWeak = loss.filter((w) => w.sc.y < -1);
  const gain = pairs.filter((w) => w.dkg >= 0.2);
  const avgOf = (arr) => (arr.length ? arr.reduce((s, w) => s + w.sc.y, 0) / arr.length : null);
  const rTxt = r == null ? '' : ` (r = ${fmtNum(r, 2)}, ${pairs.length} Wochen)`;
  let main;
  if (r == null) main = 'Zu wenig Schwankung in den Daten für eine Aussage.';
  else if (r >= 0.3) main = `Dein Gewicht und deine Kraft hängen sichtbar zusammen${rTxt}: In Wochen, in denen du abnimmst, wirst du eher schwächer. Achte in solchen Wochen besonders auf Kalorien und Protein.`;
  else if (r <= -0.3) main = `Umgekehrter Zusammenhang${rTxt}: In Wochen mit Gewichtsverlust warst du eher stärker. Das kann Zufall sein oder an Wasser/Verdauung liegen.`;
  else main = `Kein klarer Zusammenhang${rTxt}: Deine Kraft schwankt im Moment kaum mit dem Gewicht.`;
  box.append(h('p', null, main));
  const facts = [];
  if (loss.length) facts.push(`${loss.length} ${loss.length === 1 ? 'Woche' : 'Wochen'} mit ≥ 0,4 kg Gewichtsverlust, davon ${lossWeak.length} mit Kraftverlust (Ø ${fmtSigned(avgOf(loss), 1, ' %')} Kraft).`);
  if (gain.length) facts.push(`${gain.length} ${gain.length === 1 ? 'Woche' : 'Wochen'} mit Zunahme: Ø ${fmtSigned(avgOf(gain), 1, ' %')} Kraft.`);
  if (facts.length) box.append(h('ul', null, facts.map((f) => h('li', null, f))));
  box.append(h('p', { class: 'hint' }, 'Hinweis: Das ist eine Korrelation, kein Beweis. Schlaf, Stress und Trainingsplan spielen auch mit.'));
  return box;
}

function setupGuide(open) {
  const step = (title, text) => h('li', null, h('b', null, title), text && h('span', null, ' ', text));
  return h('details', { class: 'card guide', open },
    h('summary', null, icon('info', 18), 'Kurzbefehl für Apple Health einrichten'),
    h('p', null, 'Web-Apps dürfen Apple Health nicht direkt lesen. Ein Kurzbefehl kopiert deine Gewichtsdaten in die Zwischenablage, Kraftlog liest sie ein. Einmal einrichten, danach zwei Taps.'),
    h('ol', null,
      step('Kurzbefehle-App öffnen → „+“', 'und den Kurzbefehl z. B. „Gewicht → Kraftlog“ nennen.'),
      step('Aktion „Health-Samples suchen“', 'hinzufügen: Typ = Gewicht, Filter „Startdatum ist in den letzten 2 Jahren“, sortieren nach Startdatum, Limit aus.'),
      step('Aktion „Wiederholen mit jedem“', 'darunter einfügen (für die Health-Samples).'),
      step('In die Wiederholung: Aktion „Text“', 'mit dem Inhalt „Wiederholungsobjekt“ → Startdatum, dann ein Semikolon „;“, dann „Wiederholungsobjekt“ → Wert. Ein Datumsformat ist egal, Kraftlog erkennt ISO und deutsches Format.'),
      step('Nach „Ende der Wiederholung“: „Text kombinieren“', 'mit „Wiederholungsergebnisse“, Trennzeichen „Neue Zeile“.'),
      step('Aktion „In Zwischenablage kopieren“', 'ans Ende.'),
      step('Ausführen', '(beim ersten Mal Health-Zugriff erlauben), dann hier „Health-Import“ tippen und „Einsetzen“ bestätigen.')),
    h('p', { class: 'hint' }, 'Doppelte Messungen werden beim Import ignoriert. Du kannst den Kurzbefehl also jedes Mal komplett laufen lassen.'));
}

function measurements() {
  const recent = [...state.body].reverse().slice(0, 10);
  if (!recent.length) return null;
  return h('details', { class: 'card guide' },
    h('summary', null, icon('scale', 18), `Messungen (${state.body.length})`),
    h('div', { class: 'meas-list' }, recent.map((b) => h('div', { class: 'meas' },
      h('span', null, fmtDate(b.t)), h('b', null, `${fmtNum(b.kg, 1)} kg`), h('span', { class: 'muted small' }, b.src === 'health' ? 'Health' : 'manuell'),
      h('button', {
        class: 'icon-btn', 'aria-label': 'Messung löschen',
        onclick: async () => { await store.deleteBody([b.id]); refresh(); },
      }, icon('x', 16))))),
    h('button', {
      class: 'btn ghost danger-text block',
      onclick: async () => {
        if (await confirmDialog(`Alle ${state.body.length} Gewichtsmessungen löschen?`, { ok: 'Löschen', danger: true })) {
          await store.deleteBody(state.body.map((b) => b.id));
          refresh();
        }
      },
    }, 'Alle Messungen löschen'));
}

async function saveParsed(rows, src) {
  const have = new Set(state.body.map((b) => Math.round(b.t / 60000) + '|' + b.kg));
  const fresh = rows.filter((r) => !have.has(Math.round(r.t / 60000) + '|' + r.kg)).map((r) => ({ id: uid(), t: r.t, kg: r.kg, src }));
  if (fresh.length) await store.putBody(fresh);
  toast(fresh.length ? `${fresh.length} ${fresh.length === 1 ? 'Messung' : 'Messungen'} importiert` : 'Nichts Neues',
    { kind: 'ok', sub: rows.length - fresh.length ? `${rows.length - fresh.length} waren schon vorhanden` : '' });
  refresh();
}

async function importHealth() {
  let text = '';
  try {
    text = (await navigator.clipboard.readText()) || '';
  } catch {}
  const rows = parseHealthText(text);
  if (rows.length) return saveParsed(rows, 'health');
  const area = h('textarea', { class: 'input mono', rows: 8, placeholder: '2026-12-14T07:30:00+01:00;80,4\n2026-12-13T07:41:00+01:00;80,9' });
  const body = h('div', { class: 'form' },
    h('p', null, text ? 'In der Zwischenablage stehen keine erkennbaren Gewichtsdaten.' : 'Die Zwischenablage konnte nicht gelesen werden.',
      ' Führe zuerst den Health-Kurzbefehl aus, oder füge den Text hier ein (lange auf das Feld tippen → Einsetzen).'),
    area,
    h('button', {
      class: 'btn primary block',
      onclick: () => {
        const r = parseHealthText(area.value);
        if (!r.length) return toast('Keine Messungen erkannt', { kind: 'error', sub: 'Eine Zeile pro Messung, mit Datum und Gewicht.' });
        sh.close();
        saveParsed(r, 'health');
      },
    }, 'Importieren'));
  const sh = sheet({ title: 'Gewicht importieren', body });
}

function manualEntry() {
  const kgIn = h('input', { class: 'input big', inputmode: 'decimal', placeholder: 'z. B. 80,4', value: state.body.at(-1) ? String(state.body.at(-1).kg).replace('.', ',') : '' });
  const dateIn = h('input', { class: 'input', type: 'date', value: dayKey(Date.now()) });
  const body = h('div', { class: 'form' },
    h('label', { class: 'field' }, h('span', null, 'Gewicht (kg)'), kgIn),
    h('label', { class: 'field' }, h('span', null, 'Datum'), dateIn),
    h('button', {
      class: 'btn primary block',
      onclick: async () => {
        const kg = parseNum(kgIn.value);
        if (!(kg > 20 && kg < 400)) return toast('Bitte ein gültiges Gewicht eingeben.', { kind: 'error' });
        const [y, m, d] = dateIn.value.split('-').map(Number);
        const t = y ? new Date(y, m - 1, d, new Date().getHours(), new Date().getMinutes()).getTime() : Date.now();
        await store.putBody([{ id: uid(), t, kg, src: 'manual' }]);
        sh.close();
        refresh();
      },
    }, 'Speichern'));
  const sh = sheet({ title: 'Gewicht eintragen', body });
  setTimeout(() => kgIn.focus(), 60);
}
