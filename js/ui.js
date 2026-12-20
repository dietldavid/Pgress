// DOM helpers and shared UI pieces: element builder, icons, toasts, sheets, dialogs, controls.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  setAttrs(el, attrs);
  appendKids(el, children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  appendKids(el, children);
  return el;
}

function setAttrs(el, attrs) {
  if (!attrs) return;
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function appendKids(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

const ICONS = {
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".6"/><circle cx="4.5" cy="12" r=".6"/><circle cx="4.5" cy="18" r=".6"/>',
  pulse: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  sliders: '<path d="M4 6h9M19 6h1M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="16" cy="6" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="18" r="2.2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  more: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 1.5M9.5 3h5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.6 3.6M16 6h2.5a2.5 2.5 0 0 1-2.6 3.6M12 13v4M8.5 20h7M10 17h4v3h-4z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  play: '<path d="M8 5.5l10.5 6.5L8 18.5z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 10a5 5 0 0 1 8 0M12 10.5l1.5-2"/>',
  uni: '<path d="M8 4v16M16 4v16" opacity=".35"/><path d="M8 4v16"/>',
  note: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5M9 12.5h7M9 16.5h4.5"/>',
  grip: '<path d="M4 9h16M4 15h16"/>',
  pin: '<path d="M9 3.5h6l-1 5.5 3.5 3.5h-11L10 9z"/><path d="M12 12.5V21"/>',
};

export function icon(name, size = 22) {
  return h('span', {
    class: 'icon',
    'aria-hidden': 'true',
    html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`,
  });
}

// ---------- toasts ----------
let toastRoot;
export function toast(title, { sub = '', kind = 'info', ms = 2800, iconName, onClick } = {}) {
  toastRoot ||= document.getElementById('toasts');
  const ic = iconName || { pr: 'trophy', up: 'up', error: 'alert', ok: 'check' }[kind] || 'info';
  const el = h('div', { class: `toast ${kind}`, role: 'status' }, icon(ic, 20), h('div', { class: 'toast-text' }, h('b', null, title), sub && h('span', null, sub)));
  toastRoot.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const remove = () => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 300);
  };
  el.addEventListener('click', () => {
    onClick?.();
    remove();
  });
  setTimeout(remove, ms);
  while (toastRoot.children.length > 3) toastRoot.firstChild.remove();
}

// ---------- sheets & dialogs ----------
const openSheets = [];
export function sheet({ title, body, full = false, onClose, actions, footer } = {}) {
  const backdrop = h('div', { class: 'sheet-backdrop' });
  const closeBtn = h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => close() }, icon('x', 20));
  const head = title != null ? h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-title' }, title), actions, closeBtn) : null;
  const content = h('div', { class: 'sheet-body' }, body);
  const panel = h('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'sheet-grip' }), head, content, footer);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    const i = openSheets.indexOf(api);
    if (i >= 0) openSheets.splice(i, 1);
    backdrop.classList.remove('open');
    panel.classList.remove('open');
    if (!openSheets.length) document.documentElement.classList.remove('sheet-open');
    setTimeout(() => { backdrop.remove(); panel.remove(); }, 280);
    onClose?.();
  }
  backdrop.addEventListener('click', close);
  document.body.append(backdrop, panel);
  document.documentElement.classList.add('sheet-open');
  requestAnimationFrame(() => {
    backdrop.classList.add('open');
    panel.classList.add('open');
  });
  const api = { close, panel, content };
  openSheets.push(api);
  return api;
}
export const closeAllSheets = () => [...openSheets].forEach((sh) => sh.close());

export function actionSheet(title, items) {
  return new Promise((resolve) => {
    let result = null;
    const list = h('div', { class: 'action-list' },
      items.filter(Boolean).map((it) =>
        h('button', {
          class: 'action-item' + (it.danger ? ' danger' : '') + (it.active ? ' active' : ''),
          onclick: () => { result = it.value; sh.close(); },
        }, it.icon && icon(it.icon, 20), h('span', null, it.label), it.active && icon('check', 18))
      ),
      h('button', { class: 'action-item cancel', onclick: () => sh.close() }, 'Cancel'),
    );
    const sh = sheet({ title, body: list, onClose: () => resolve(result) });
  });
}

export function confirmDialog(message, { ok = 'OK', danger = false, title = '' } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const body = h('div', { class: 'dialog' },
      h('p', null, message),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn secondary', onclick: () => sh.close() }, 'Cancel'),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { result = true; sh.close(); } }, ok),
      ),
    );
    const sh = sheet({ title, body, onClose: () => resolve(result) });
  });
}

export function promptDialog({ title, value = '', placeholder = '', inputmode, type = 'text', ok = 'Save' }) {
  return new Promise((resolve) => {
    let result = null;
    const input = h('input', { class: 'input', value, placeholder, inputmode, type });
    const submit = () => { result = input.value; sh.close(); };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    const body = h('div', { class: 'dialog' }, input,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn secondary', onclick: () => sh.close() }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: submit }, ok),
      ),
    );
    const sh = sheet({ title, body, onClose: () => resolve(result) });
    setTimeout(() => input.focus(), 50);
  });
}

// ---------- controls ----------
export function seg(options, current, onChange, cls = '') {
  const el = h('div', { class: 'seg ' + cls, role: 'tablist' });
  for (const [value, label] of options) {
    el.append(h('button', {
      class: value === current ? 'on' : '',
      role: 'tab',
      'aria-selected': value === current ? 'true' : 'false',
      onclick: () => {
        el.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-selected', 'false'); });
        const b = el.querySelector(`[data-v="${CSS.escape(String(value))}"]`);
        b?.classList.add('on');
        b?.setAttribute('aria-selected', 'true');
        onChange(value);
      },
      'data-v': String(value),
    }, label));
  }
  return el;
}

export function toggle(checked, onChange, label = '') {
  const input = h('input', { type: 'checkbox', checked, role: 'switch', 'aria-label': label, onchange: () => onChange(input.checked) });
  return h('label', { class: 'switch' }, input, h('span', { class: 'switch-track' }));
}

export function select(options, current, onChange, cls = '') {
  const el = h('select', { class: 'select ' + cls, onchange: () => onChange(el.value) },
    options.map(([v, label]) => h('option', { value: v, selected: String(v) === String(current) }, label)));
  return el;
}

export function pageHead(title, { back = false, right = null, sub = null } = {}) {
  return h('div', { class: 'page-head' + (back ? ' with-back' : '') },
    back && h('button', { class: 'back-btn', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/train')) }, icon('back', 22), 'Back'),
    h('div', { class: 'page-title-wrap' }, h('h1', { class: back ? 'page-title small' : 'page-title' }, title), sub && h('div', { class: 'page-sub' }, sub)),
    h('div', { class: 'page-actions' }, right),
  );
}

export const empty = (title, text, action) => h('div', { class: 'empty' }, h('b', null, title), text && h('p', null, text), action);

// iOS 18+ Safari gives a haptic tick when a native switch toggles; elsewhere this does nothing.
let hapticLabel;
export function haptic() {
  try {
    if (navigator.vibrate) { navigator.vibrate(12); return; }
    if (!hapticLabel) {
      const input = h('input', { type: 'checkbox', switch: true, id: 'haptic-switch', style: { display: 'none' } });
      hapticLabel = h('label', { for: 'haptic-switch', style: { display: 'none' } });
      document.body.append(input, hapticLabel);
    }
    hapticLabel.click();
  } catch {}
}

// Rest sound. Uses an <audio> element: Web Audio can go permanently silent in iOS home-screen apps
// after they were in the background (WebKit bug 291892). The clips are generated here instead of being
// loaded, because Safari needs range requests for audio files and the service worker cache has none.
function wavUrl(seconds, sample) {
  const rate = 22050;
  const n = Math.round(seconds * rate);
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at, str) => [...str].forEach((c, k) => v.setUint8(at + k, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, n * 2, true);
  for (let k = 0; k < n; k++) v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, sample(k / rate))) * 32767, true);
  return URL.createObjectURL(new Blob([v], { type: 'audio/wav' }));
}

const TONES = [[0, 880, 0.14], [0.18, 880, 0.14], [0.36, 1318, 0.34]]; // start, Hz, length
const restTone = (t) => {
  let y = 0;
  for (const [at, hz, len] of TONES) {
    const u = t - at;
    if (u < 0 || u > len) continue;
    const env = Math.min(1, u / 0.008) * (1 - u / len);
    y += env * (0.75 * Math.sin(2 * Math.PI * hz * u) + 0.2 * Math.sin(6 * Math.PI * hz * u));
  }
  return y;
};

// 'transient' mixes with music but is muted by the iPhone's silent switch; 'playback' ignores the switch but may pause music.
const audioSession = (type) => {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {}
};

let player = null;
let unlocked = false;

// iOS only lets an <audio> element play from a timer if it has played once during a real tap.
// So the first tap plays a silent clip on the same element. Called on every tap until that worked.
export function unlockAudio() {
  if (unlocked) return;
  try {
    if (!player) {
      player = new Audio();
      player.silent = wavUrl(0.05, () => 0);
      player.tone = wavUrl(0.75, restTone);
    }
    if (!player.paused) return;
    audioSession('transient');
    player.src = player.silent;
    player.play().then(() => { unlocked = true; }, () => {});
  } catch {}
}

// Resolves to true if the browser really started the sound.
export async function beep({ loud = false } = {}) {
  try {
    if (!player) unlockAudio();
    audioSession(loud ? 'playback' : 'transient');
    player.src = player.tone;
    await player.play();
    unlocked = true;
    if (loud) player.onended = () => { player.onended = null; audioSession('transient'); };
    return true;
  } catch (e) {
    console.warn('Rest sound', e);
    unlocked = false;
    return false;
  }
}
