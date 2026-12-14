// Navigation helpers shared by all views (kept separate to avoid import cycles with app.js).
let refresher = null;
export const setRefresher = (fn) => (refresher = fn);
export const go = (path) => {
  location.hash = '#' + path;
};
export const refresh = () => refresher?.();
