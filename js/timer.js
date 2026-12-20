// Rest timer. Stores the end time (not a countdown) so it survives the app being suspended or reloaded.
import { state, saveTimer } from './store.js';
import { haptic, toast } from './ui.js';
import { playSound } from './sounds.js';

const subs = new Set();
export const onTimer = (fn) => subs.add(fn);
const emit = () => subs.forEach((fn) => fn());
let iv = null;

export const remaining = () => (state.timer ? Math.max(0, (state.timer.endAt - Date.now()) / 1000) : 0);

export function startRest(sec) {
  if (!sec) return;
  state.timer = { endAt: Date.now() + sec * 1000, total: sec };
  saveTimer();
  ensureTick();
  emit();
}

export function addRest(delta) {
  if (!state.timer) return;
  state.timer.endAt += delta * 1000;
  state.timer.total = Math.max(1, state.timer.total + delta);
  if (remaining() <= 0) return finish(false);
  saveTimer();
  emit();
}

export function skipRest() {
  if (!state.timer) return;
  state.timer = null;
  saveTimer();
  emit();
}

function finish(notify) {
  const late = state.timer ? Date.now() - state.timer.endAt : 0;
  state.timer = null;
  saveTimer();
  emit();
  if (!notify) return;
  if (late < 4000) {
    if (state.settings.restSound) playSound(state.settings.restSoundId, { loud: state.settings.restSoundLoud });
    haptic();
  }
  toast('Rest over', { sub: 'On to the next set.', kind: 'ok', iconName: 'timer' });
}

function tick() {
  if (!state.timer) {
    clearInterval(iv);
    iv = null;
    return;
  }
  if (Date.now() >= state.timer.endAt) finish(true);
  else emit();
}

export function ensureTick() {
  if (state.timer && !iv) iv = setInterval(tick, 250);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') tick();
});
