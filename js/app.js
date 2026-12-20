// Entry point: router, tab bar, dock (running workout + rest timer), wake lock, service worker.
import * as store from './store.js';
import { state } from './store.js';
import { h, icon, closeAllSheets, toast } from './ui.js';
import { unlockAudio } from './sounds.js';
import { fmtClock } from './util.js';
import * as timer from './timer.js';
import { go, setRefresher } from './nav.js';
import { renderTrain, renderRoutineEditor } from './views/train.js';
import { renderActiveWorkout, renderEditWorkout } from './views/workout.js';
import { renderHistory, renderWorkoutDetail } from './views/history.js';
import { renderExercises, renderExerciseDetail } from './views/exercises.js';
import { renderBody } from './views/body.js';
import { renderSettings } from './views/settings.js';

const ROUTES = [
  [/^\/train$/, renderTrain],
  [/^\/routine\/([^/]+)$/, renderRoutineEditor],
  [/^\/workout$/, renderActiveWorkout],
  [/^\/edit\/([^/]+)$/, renderEditWorkout],
  [/^\/history$/, renderHistory],
  [/^\/history\/([^/]+)(\/done)?$/, renderWorkoutDetail],
  [/^\/exercises$/, renderExercises],
  [/^\/exercise\/([^/]+)$/, renderExerciseDetail],
  [/^\/body$/, renderBody],
  [/^\/more$/, renderSettings],
];
const TABS = [
  ['train', 'Workout', 'dumbbell'],
  ['history', 'History', 'clock'],
  ['exercises', 'Exercises', 'list'],
  ['body', 'Body', 'pulse'],
  ['more', 'Settings', 'sliders'],
];
const TAB_OF = { train: 'train', routine: 'train', workout: 'train', history: 'history', edit: 'history', exercises: 'exercises', exercise: 'exercises', body: 'body', more: 'more' };

const appEl = document.getElementById('app');
const tabbar = document.getElementById('tabbar');
const dock = document.getElementById('dock');

let cleanup = null;
let current = null;
const scrollPos = new Map();

function render(keep = false) {
  const path = location.hash.slice(1) || '/train';
  const y = window.scrollY;
  if (current && !keep) scrollPos.set(current, y);
  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
  }
  cleanup = null;
  if (!keep) closeAllSheets();
  appEl.replaceChildren();
  current = path;
  const route = ROUTES.find(([re]) => re.test(path));
  if (!route) return go('/train');
  const m = path.match(route[0]);
  const seg = path.split('/')[1];
  document.body.dataset.route = seg;
  try {
    cleanup = route[1](appEl, ...m.slice(1)) || null;
  } catch (e) {
    console.error(e);
    appEl.append(h('div', { class: 'card error' }, h('b', null, 'Something went wrong.'), h('pre', null, String(e?.stack || e))));
  }
  tabbar.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.tab === TAB_OF[seg]));
  updateDock();
  updateWakeLock();
  const target = keep ? y : scrollPos.get(path) || 0;
  requestAnimationFrame(() => window.scrollTo(0, target));
}
setRefresher(() => render(true));

// ----- dock: running-workout banner + rest timer -----
let restEls = null;
function updateDock() {
  const route = document.body.dataset.route;
  const kids = [];
  if (state.active && route !== 'workout') {
    kids.push(h('button', { class: 'dock-workout', onclick: () => go('/workout') },
      h('span', { class: 'pulse-dot' }),
      h('div', { class: 'grow' }, h('b', null, state.active.title || 'Workout'),
        h('span', null, 'in progress · ', h('span', { 'data-since': state.active.start }, fmtClock((Date.now() - state.active.start) / 1000)))),
      h('span', { class: 'dock-cta' }, 'Resume', icon('right', 16))));
  }
  restEls = null;
  if (state.timer && (state.active || route === 'workout')) {
    const bar = h('div', { class: 'rest-progress' });
    const time = h('b', null, fmtClock(timer.remaining()));
    restEls = { bar, time };
    kids.push(h('div', { class: 'rest-bar' }, bar,
      h('button', { class: 'rest-btn', onclick: () => timer.addRest(-15) }, '−15'),
      h('div', { class: 'rest-time' }, h('span', null, 'Rest'), time),
      h('button', { class: 'rest-btn', onclick: () => timer.addRest(15) }, '+15'),
      h('button', { class: 'rest-btn skip', onclick: () => timer.skipRest() }, 'Skip')));
    updateRest();
  }
  dock.replaceChildren(...kids);
  dock.hidden = !kids.length;
  document.documentElement.style.setProperty('--dock-h', (kids.length ? dock.offsetHeight : 0) + 'px');
}
function updateRest() {
  if (!restEls || !state.timer) return;
  const rem = timer.remaining();
  restEls.time.textContent = fmtClock(Math.ceil(rem));
  restEls.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, rem / state.timer.total))})`;
}
timer.onTimer(() => {
  if (!!state.timer !== !!restEls) updateDock();
  else updateRest();
});

// elapsed-time labels
setInterval(() => {
  const now = Date.now();
  document.querySelectorAll('[data-since]').forEach((el) => {
    el.textContent = fmtClock((now - Number(el.dataset.since)) / 1000);
  });
}, 1000);

// ----- keep screen on during a workout -----
let wakeLock = null;
async function updateWakeLock() {
  const want = !!state.active && state.settings.keepAwake && document.visibilityState === 'visible';
  try {
    if (want && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {}
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flushActive();
  updateWakeLock();
});
window.addEventListener('pagehide', () => store.flushActive());

// ----- service worker (offline + updates) -----
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    toast('New version installed', { sub: 'Tap to reload', ms: 15000, iconName: 'info', onClick: () => location.reload() });
  });
}

async function main() {
  tabbar.replaceChildren(...TABS.map(([id, label, ic]) => h('a', { href: '#/' + id, 'data-tab': id }, icon(ic, 24), h('span', null, label))));
  try {
    await store.init();
  } catch (e) {
    appEl.append(h('div', { class: 'card error' }, h('b', null, 'Could not open storage.'), h('p', null, String(e))));
    return;
  }
  store.onChange(() => { updateDock(); updateWakeLock(); });
  timer.ensureTick();
  for (const ev of ['pointerup', 'click']) document.addEventListener(ev, () => { unlockAudio(); }, { capture: true, passive: true });
  window.addEventListener('hashchange', () => render());
  render();
  registerSW();
}

main();
