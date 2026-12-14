// Text for sets, PRs and comparisons, shared by workout editor, history and exercise views.
import { fmtNum, fmtKg, fmtClock, fmtSigned, fmtDateShort } from './util.js';
import { PR_LABEL, fmtMetric, repsOf } from './stats.js';

// Set labels like Hevy: numbers for normal sets, W/D/F for warm-up, drop and failure sets.
export function setLabels(sets) {
  let n = 0;
  return sets.map((s) => (s.type === 'w' ? 'W' : s.type === 'd' ? 'D' : s.type === 'f' ? 'F' : String(++n)));
}

const reps = (v) => (v == null ? '–' : fmtNum(v, 0));

// Long form for history lists
export function setText(set, ex, split) {
  const w = set.w || 0;
  switch (ex.type) {
    case 'weight':
      return split ? `${fmtKg(w)} kg × ${reps(set.rL ?? set.r)} L / ${reps(set.rR ?? set.r)} R` : `${fmtKg(w)} kg × ${reps(repsOf(set, 'all'))}`;
    case 'bodyweight':
    case 'assisted': {
      const pre = w > 0 ? `${ex.type === 'assisted' ? '−' : '+'}${fmtKg(w)} kg × ` : '';
      return split ? `${pre}${reps(set.rL ?? set.r)} L / ${reps(set.rR ?? set.r)} R` : `${pre}${reps(repsOf(set, 'all'))} Wdh.`;
    }
    case 'duration':
      return fmtClock(set.dur);
    default:
      return [set.dist ? `${fmtNum(set.dist, 2)} km` : '', set.dur ? fmtClock(set.dur) : ''].filter(Boolean).join(' · ') || '–';
  }
}

// Compact form for the narrow "Vorher" column
export function prevText(set, ex, split) {
  if (!set) return '–';
  const w = set.w || 0;
  const r = split ? `${reps(set.rL ?? set.r)}/${reps(set.rR ?? set.r)}` : reps(repsOf(set, 'all'));
  switch (ex.type) {
    case 'weight':
      return `${fmtKg(w)} × ${r}`;
    case 'bodyweight':
      return w > 0 ? `+${fmtKg(w)} × ${r}` : `${r} Wdh.`;
    case 'assisted':
      return w > 0 ? `−${fmtKg(w)} × ${r}` : `${r} Wdh.`;
    case 'duration':
      return fmtClock(set.dur);
    default:
      return set.dist ? `${fmtNum(set.dist, 2)} km` : fmtClock(set.dur);
  }
}

export function prText(prs) {
  const split = prs.some((p) => p.side !== 'all');
  return prs.map((p) => `${PR_LABEL[p.type]}${split ? ` (${p.side})` : ''} ${fmtMetric(p.type, p.value)}`).join(' · ');
}

// Badge form: first record with value, the rest by name ("1RM 117,2 kg · Gewicht · Satzvolumen")
export function prShort(prs) {
  const split = prs.some((p) => p.side !== 'all');
  const [first, ...rest] = prs;
  const side = (p) => (split ? ` (${p.side})` : '');
  return [`${PR_LABEL[first.type]}${side(first)} ${fmtMetric(first.type, first.value)}`, ...rest.map((p) => PR_LABEL[p.type] + side(p))].join(' · ');
}

// "vs. 12. Dez.: 1RM +2,5 kg · Volumen +6 %"
export function compareLine(c, ex) {
  if (!c) return null;
  const parts = [];
  const pct = ([a, b]) => (b > 0 ? fmtSigned(((a - b) / b) * 100, 0, ' %') : null);
  if (ex.type === 'weight') {
    if (c.e1rm[0] && c.e1rm[1]) parts.push(`1RM ${fmtSigned(c.e1rm[0] - c.e1rm[1], 1, ' kg')}`);
    const v = pct(c.vol);
    if (v) parts.push(`Volumen ${v}`);
  } else if (ex.type === 'bodyweight' || ex.type === 'assisted') {
    parts.push(`Max. Wdh. ${fmtSigned(c.reps[0] - c.reps[1], 0)}`);
    parts.push(`Gesamt ${fmtSigned(c.treps[0] - c.treps[1], 0)} Wdh.`);
  } else if (ex.type === 'duration') {
    parts.push(`Längste ${c.dur[0] >= c.dur[1] ? '+' : '−'}${fmtClock(Math.abs(c.dur[0] - c.dur[1]))}`);
  } else {
    parts.push(`Distanz ${fmtSigned(c.dist[0] - c.dist[1], 2, ' km')}`);
  }
  const main = ex.type === 'weight' ? c.e1rm : ex.type === 'duration' ? c.dur : ex.type === 'cardio' ? c.dist : c.reps;
  const dir = main[0] > main[1] + 1e-9 ? 'up' : main[0] < main[1] - 1e-9 ? 'down' : 'same';
  return { text: `vs. ${fmtDateShort(c.prevStart)}: ${parts.join(' · ')}`, dir };
}

// Text for input fields: 102.5 -> "102,5" (no thousands separator, so it parses back)
export const inputVal = (v) => (v == null ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','));
