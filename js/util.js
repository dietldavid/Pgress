// Small pure helpers (no DOM), usable in the browser and in Node tests.

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');

const nfCache = new Map();
export function fmtNum(v, max = 1, min = 0) {
  if (v == null || !Number.isFinite(v)) return '–';
  const k = max + '|' + min;
  let nf = nfCache.get(k);
  if (!nf) {
    nf = new Intl.NumberFormat('de-AT', { maximumFractionDigits: max, minimumFractionDigits: min });
    nfCache.set(k, nf);
  }
  return nf.format(v);
}

export const fmtKg = (v) => fmtNum(v, 2);

export function fmtSigned(v, max = 1, unit = '') {
  if (v == null || !Number.isFinite(v)) return '–';
  const r = Math.round(v * 10 ** max) / 10 ** max;
  const s = fmtNum(Math.abs(r), max);
  const sign = r > 0 ? '+' : r < 0 ? '−' : '±';
  return sign + s + unit;
}

// "80,5" / "80.5" -> 80.5, "" -> null
export function parseNum(str) {
  if (str == null) return null;
  const s = String(str).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// seconds -> "1:05:03" / "4:07"
export function fmtClock(sec) {
  if (sec == null || !Number.isFinite(sec)) return '–';
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// "1:30" -> 90, "1:02:03" -> 3723, plain "90" -> 90 (or minutes if plainUnit === 'min')
export function parseClock(str, plainUnit = 's') {
  if (str == null) return null;
  const s = String(str).trim().replace(',', '.');
  if (!s) return null;
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some((p) => !Number.isFinite(p))) return null;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return plainUnit === 'min' ? Math.round(n * 60) : n;
}

// seconds -> "1 h 05 min" / "45 min"
export function fmtDurHuman(sec) {
  if (!sec || sec < 0) return '0 min';
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return h ? `${h} h ${pad(m % 60)} min` : `${m} min`;
}

export const dayKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function dayStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Monday 00:00 of the week containing ts
export function weekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function isoWeek(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - week1) / DAY - 3 + ((week1.getDay() + 6) % 7)) / 7);
}

const df = (o) => new Intl.DateTimeFormat('de-AT', o);
const DF = {
  date: df({ day: 'numeric', month: 'short', year: 'numeric' }),
  dateShort: df({ day: 'numeric', month: 'short' }),
  weekday: df({ weekday: 'long' }),
  weekdayShort: df({ weekday: 'short' }),
  time: df({ hour: '2-digit', minute: '2-digit' }),
  monthYear: df({ month: 'long', year: 'numeric' }),
  monthShortYear: df({ month: 'short', year: '2-digit' }),
};
export const fmtDate = (ts) => DF.date.format(ts);
export const fmtDateShort = (ts) => DF.dateShort.format(ts);
export const fmtWeekday = (ts) => DF.weekday.format(ts);
export const fmtWeekdayShort = (ts) => DF.weekdayShort.format(ts);
export const fmtTime = (ts) => DF.time.format(ts);
export const fmtMonthYear = (ts) => DF.monthYear.format(ts);
export const fmtMonthShortYear = (ts) => DF.monthShortYear.format(ts);

// for search: lowercase, strip accents/umlauts, collapse non-alphanumerics
export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const compact = (s) => normalize(s).replace(/ /g, '');

export function median(arr) {
  if (!arr.length) return null;
  const a = [...arr].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);

export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (!sxx || !syy) return null;
  return sxy / Math.sqrt(sxx * syy);
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
