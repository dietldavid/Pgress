// Sheet with a compact list that is sorted by dragging the handle. Used by the workout and the routine editor.
import { h, icon, sheet, haptic } from './ui.js';

// items: array that gets reordered in place. label(item) -> text. current: item to highlight.
export function openReorder(items, { label, current = null, onChange, onClose } = {}) {
  const list = h('div', { class: 'reorder-list' });
  const rowOf = new Map();

  function move(from, to) {
    if (from === to) return;
    items.splice(to, 0, ...items.splice(from, 1));
    haptic();
    draw();
    onChange?.();
  }

  function draw() {
    rowOf.clear();
    list.replaceChildren(...items.map((item, i) => {
      const grip = h('button', {
        class: 'reorder-grip', 'aria-label': `Move ${label(item)}. Use the arrow keys or drag.`,
        onkeydown: (e) => {
          const to = i + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
          if (to === i || to < 0 || to >= items.length) return;
          e.preventDefault();
          move(i, to);
          rowOf.get(item).querySelector('button').focus();
        },
        onpointerdown: (e) => startDrag(e, grip, i),
      }, icon('grip', 22));
      const row = h('div', { class: 'reorder-row' + (item === current ? ' current' : '') },
        h('span', { class: 'reorder-num' }, String(i + 1)), h('span', { class: 'reorder-name' }, label(item)), grip);
      rowOf.set(item, row);
      return row;
    }));
  }

  let dragging = false;
  function startDrag(e, grip, from) {
    if (dragging || e.button) return;
    e.preventDefault();
    dragging = true;
    const rows = [...list.children];
    const row = rows[from];
    const size = row.offsetHeight;
    const scroller = sh.content;
    const startY = e.clientY;
    const startScroll = scroller.scrollTop;
    let y = startY;
    let to = from;
    let raf = 0;
    grip.setPointerCapture(e.pointerId);
    row.classList.add('drag');
    list.classList.add('dragging');

    const place = () => {
      const raw = y - startY + scroller.scrollTop - startScroll;
      const dy = Math.max(-from * size, Math.min((rows.length - 1 - from) * size, raw));
      row.style.transform = `translateY(${dy}px)`;
      const next = from + Math.round(dy / size);
      if (next === to) return;
      to = next;
      rows.forEach((r, i) => {
        if (i === from) return;
        const shift = i > from && i <= to ? -size : i < from && i >= to ? size : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    // long lists scroll while the finger is near the top or bottom edge
    const autoScroll = () => {
      const box = scroller.getBoundingClientRect();
      const speed = y < box.top + 40 ? -7 : y > box.bottom - 40 ? 7 : 0;
      if (speed) {
        scroller.scrollTop += speed;
        place();
      }
      raf = requestAnimationFrame(autoScroll);
    };
    const onMove = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      place();
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      list.classList.remove('dragging');
      dragging = false;
      if (ev.type === 'pointerup' && to !== from) move(from, to);
      else draw();
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    raf = requestAnimationFrame(autoScroll);
  }

  draw();
  const sh = sheet({
    title: 'Reorder exercises',
    body: list,
    footer: h('div', { class: 'sheet-footer' }, h('button', { class: 'btn primary block', onclick: () => sh.close() }, 'Done')),
    onClose,
  });
}
