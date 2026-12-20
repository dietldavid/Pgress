// Rest-timer sounds. They are synthesized here instead of being loaded, because Safari needs range requests
// for audio files and the service worker cache has none.
const RATE = 22050;
const TAU = 2 * Math.PI;

// One struck note. partials: [frequency ratio, level, decay factor]; decay = seconds until the note is at 37 %.
function strike(t, freq, at, decay, partials, attack = 0.006) {
  const u = t - at;
  if (u < 0) return 0;
  let y = 0;
  for (const [ratio, level, d] of partials) y += level * Math.sin(TAU * freq * ratio * u) * Math.exp(-u / (decay * d));
  return y * (u < attack ? 0.5 - 0.5 * Math.cos((Math.PI * u) / attack) : 1);
}

const SOFT = [[1, 1, 1], [2, 0.22, 0.5], [3, 0.06, 0.3]];
const WOOD = [[1, 1, 1], [4, 0.2, 0.2], [9.2, 0.04, 0.08]];
const BELL = [[0.5, 0.25, 1.2], [1, 1, 1], [2, 0.4, 0.6], [3, 0.16, 0.4], [4.2, 0.07, 0.25]];
const BOWL = [[1, 1, 1], [1.005, 0.6, 1], [2.71, 0.35, 0.5], [5.1, 0.08, 0.25]]; // two close tones give the slow shimmer
const STRING = [[1, 1, 1], [2, 0.4, 0.6], [3, 0.18, 0.4], [4, 0.08, 0.3]];

const drop = (t, freq, at) => {
  const u = t - at;
  if (u < 0) return 0;
  return Math.sin(TAU * (freq * u + freq * 1.6 * u * u)) * Math.exp(-u / 0.07) * Math.min(1, u / 0.006);
};

export const SOUNDS = [
  { id: 'chime', name: 'Chime', sec: 1.8, at: (t) => strike(t, 784, 0, 0.35, SOFT) + strike(t, 1046.5, 0.14, 0.35, SOFT) + strike(t, 1318.5, 0.28, 0.45, SOFT) },
  { id: 'marimba', name: 'Marimba', sec: 1.1, at: (t) => strike(t, 523.3, 0, 0.18, WOOD) + strike(t, 784, 0.14, 0.18, WOOD) + strike(t, 1046.5, 0.28, 0.2, WOOD) },
  { id: 'harp', name: 'Harp', sec: 1.8, at: (t) => [523.3, 659.3, 784, 1046.5].reduce((y, f, i) => y + strike(t, f, i * 0.09, 0.4, STRING), 0) },
  { id: 'bell', name: 'Soft bell', sec: 2.2, at: (t) => strike(t, 880, 0, 0.55, BELL) },
  { id: 'bowl', name: 'Singing bowl', sec: 3, at: (t) => strike(t, 528, 0, 0.9, BOWL, 0.03) },
  { id: 'drops', name: 'Water drops', sec: 0.9, at: (t) => drop(t, 620, 0) + drop(t, 830, 0.17) + drop(t, 740, 0.34) },
];
export const soundById = (id) => SOUNDS.find((s) => s.id === id) || SOUNDS[0];

// Samples of one sound, same peak level for all, faded out at the end so nothing clicks.
export function render({ sec, at }) {
  const n = Math.round(sec * RATE);
  const out = new Float32Array(n);
  let peak = 1e-9;
  for (let k = 0; k < n; k++) {
    out[k] = at(k / RATE) * Math.min(1, (n - k) / (0.15 * RATE));
    peak = Math.max(peak, Math.abs(out[k]));
  }
  return out.map((y) => (y / peak) * 0.85);
}

export function wav(samples) {
  const n = samples.length;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (pos, str) => [...str].forEach((c, k) => v.setUint8(pos + k, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, n * 2, true);
  for (let k = 0; k < n; k++) v.setInt16(44 + k * 2, samples[k] * 32767, true);
  return v.buffer;
}

const urls = new Map();
function url(id, samples) {
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(new Blob([wav(samples())], { type: 'audio/wav' })));
  return urls.get(id);
}

// 'transient' mixes with music but is muted by the iPhone's silent switch; 'playback' ignores the switch but may pause music.
const audioSession = (type) => {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {}
};

// An <audio> element, because Web Audio can go permanently silent in iOS home-screen apps after they
// were in the background (WebKit bug 291892).
let player = null;
let unlocked = false;

// iOS only lets an <audio> element play from a timer if it has played once during a real tap.
// So the first tap plays a silent clip on the same element. Called on every tap until that worked.
export function unlockAudio() {
  if (unlocked) return;
  try {
    player ||= new Audio();
    if (!player.paused) return;
    audioSession('transient');
    player.src = url('silence', () => new Float32Array(RATE * 0.05));
    player.play().then(() => { unlocked = true; }, () => {});
  } catch {}
}

// Resolves to true if the browser really started the sound.
export async function playSound(id, { loud = false } = {}) {
  try {
    player ||= new Audio();
    const sound = soundById(id);
    audioSession(loud ? 'playback' : 'transient');
    player.onended = loud ? () => audioSession('transient') : null;
    player.src = url(sound.id, () => render(sound));
    await player.play();
    unlocked = true;
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return true; // another sound was started right after this one
    console.warn('Rest sound', e);
    unlocked = false;
    return false;
  }
}
