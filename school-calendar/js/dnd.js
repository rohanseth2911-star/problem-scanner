// dnd.js — pointer-event interactions for the calendar grid.
//
//   * Day/Week time grid: click empty slot → quick create; drag → create range;
//     drag event → move (also across days); drag bottom edge → resize.
//   * Month cells / all-day row: drag a chip to another day.
//   * Tasks panel: drag a task's handle onto the time grid → time block.
//
// Mouse drags start after a 5px move. Touch drags start after a ~350ms
// long-press so normal swipes still scroll the grid; once a drag is active we
// cancel `touchmove` so the browser does not scroll underneath the finger.

import {
  addDays, parseDateKey, diffDays, atMinutes, minutesOfDay, startOfDay, MS_MIN,
} from './recurrence.js';
import { HOUR_H } from './views.js';
import { fmtTimeRange } from './ui.js';

const SNAP = 15;
const DRAG_PX = 5;
const LONG_PRESS_MS = 350;
const TOUCH_SLOP = 10;

const snap = (min, mode = 'round') => Math[mode](min / SNAP) * SNAP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function initDnd(root, opts) {
  let s = null; // active gesture state
  let raf = 0;

  // --- geometry -------------------------------------------------------------
  const columns = () => [...root.querySelectorAll('.tg-col')];
  const scroller = () => root.querySelector('.tg-scroll');

  /** Column + minutes-after-midnight under a viewport point (clamped to the grid). */
  function pointAt(x, y, fixedCol = null) {
    const cols = fixedCol ? [fixedCol] : columns();
    if (!cols.length) return null;
    let col = cols[0];
    for (const c of cols) {
      const r = c.getBoundingClientRect();
      if (x >= r.left) col = c;
    }
    const r = col.getBoundingClientRect();
    const minutes = clamp(((y - r.top) / HOUR_H) * 60, 0, 1440);
    return { col, date: parseDateKey(col.dataset.date), minutes };
  }

  function makeGhost(col, cls, color) {
    const g = document.createElement('div');
    g.className = `evt evt--ghost ${cls || ''}`;
    if (color) g.style.cssText = `--c:${color}`;
    g.innerHTML = '<div class="evt-inner"><div class="evt-title"></div><div class="evt-time"></div></div>';
    col.appendChild(g);
    return g;
  }

  function placeGhost(g, col, startMin, endMin, title, start, end) {
    if (g.parentElement !== col) col.appendChild(g);
    g.style.top = `${(startMin / 60) * HOUR_H}px`;
    g.style.height = `${Math.max(((endMin - startMin) / 60) * HOUR_H - 2, 14)}px`;
    g.style.left = '1px';
    g.style.width = 'calc(100% - 6px)';
    g.querySelector('.evt-title').textContent = title;
    g.querySelector('.evt-time').textContent = fmtTimeRange(start, end);
  }

  // --- auto-scroll while dragging near the top/bottom edge -------------------
  function autoScroll() {
    if (!s || !s.active) return;
    const sc = scroller();
    if (sc && s.lastY != null && ['move', 'create', 'resize', 'task'].includes(s.mode)) {
      const r = sc.getBoundingClientRect();
      const head = sc.querySelector('.tg-header');
      const top = r.top + (head ? head.offsetHeight : 0);
      let dy = 0;
      if (s.lastY < top + 40) dy = -Math.ceil((top + 40 - s.lastY) / 4);
      else if (s.lastY > r.bottom - 40) dy = Math.ceil((s.lastY - (r.bottom - 40)) / 4);
      if (dy) { sc.scrollTop += clamp(dy, -18, 18); update(); }
    }
    raf = requestAnimationFrame(autoScroll);
  }

  // --- gesture lifecycle -----------------------------------------------------
  function begin(e, state) {
    s = { ...state, id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, lastY: e.clientY, touch: e.pointerType !== 'mouse', active: false };
    if (s.touch && s.mode !== 'cellclick') {
      s.timer = setTimeout(() => { if (s && !s.active) { activate(); if (navigator.vibrate) navigator.vibrate(8); } }, s.mode === 'task' ? 0 : LONG_PRESS_MS);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (s) return;
    const t = e.target;
    if (t.closest('button, a, input, select, textarea, label')) return;
    const evtEl = t.closest('.evt:not(.evt--ghost)');
    const chip = t.closest('.chip[data-key]');
    const col = t.closest('.tg-col');
    const cell = t.closest('[data-cell-date], [data-allday-date]');
    if (evtEl) {
      const occ = opts.getOcc(evtEl.dataset.key);
      if (!occ) return;
      const mode = t.closest('[data-resize]') ? 'resize' : 'move';
      begin(e, { mode, el: evtEl, occ, col: evtEl.closest('.tg-col') });
    } else if (chip) {
      const occ = opts.getOcc(chip.dataset.key);
      if (!occ) return;
      begin(e, { mode: 'chip', el: chip, occ, srcDate: chip.dataset.chipDate });
    } else if (col) {
      begin(e, { mode: 'create', col });
    } else if (cell) {
      begin(e, { mode: 'cellclick', el: cell });
    } else return;
    if (e.pointerType === 'mouse') {
      e.preventDefault(); // no text selection while dragging…
      // …but preventDefault also stops focus from moving, so release any text field
      // that still has focus (otherwise keyboard shortcuts stay disabled).
      const a = document.activeElement;
      if (a && a !== document.body && !root.contains(a)) a.blur();
    }
  }

  function activate() {
    s.active = true;
    document.body.classList.add('is-dragging');
    const p = pointAt(s.x0, s.y0, s.mode === 'create' || s.mode === 'resize' ? s.col : null);
    if (s.mode === 'move') {
      // Remember where inside the event the pointer grabbed it.
      s.grabMs = atMinutes(p.date, p.minutes).getTime() - s.occ.start.getTime();
      s.dur = s.occ.end - s.occ.start;
      root.querySelectorAll(`.evt[data-key="${CSS.escape(s.occ.key)}"]`).forEach((x) => x.classList.add('is-drag-source'));
      s.ghost = makeGhost(p.col, s.occ.type === 'focus' ? 'evt--focus' : '', s.occ.color);
    } else if (s.mode === 'create') {
      s.downMin = p.minutes;
      s.ghost = makeGhost(s.col, 'evt--new');
    } else if (s.mode === 'resize') {
      s.el.classList.add('is-resizing');
    } else if (s.mode === 'chip' || s.mode === 'task') {
      const g = document.createElement('div');
      g.className = 'drag-float';
      g.textContent = s.mode === 'task' ? s.task.title : s.occ.title;
      g.style.setProperty('--c', s.mode === 'task' ? s.color : s.occ.color);
      document.body.appendChild(g);
      s.float = g;
      if (s.el) s.el.classList.add('is-drag-source');
      if (s.mode === 'task') document.body.classList.add('is-task-dragging');
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(autoScroll);
    update();
  }

  function onMove(e) {
    if (!s || e.pointerId !== s.id) return;
    s.lastX = e.clientX;
    s.lastY = e.clientY;
    const dist = Math.hypot(e.clientX - s.x0, e.clientY - s.y0);
    if (!s.active) {
      if (s.touch) {
        if (dist > TOUCH_SLOP) cleanup(); // the user is scrolling, not dragging
        return;
      }
      if (dist > DRAG_PX && s.mode !== 'cellclick') activate();
      return;
    }
    update();
  }

  /** Recompute the preview from the last pointer position. */
  function update() {
    if (!s || !s.active) return;
    const x = s.lastX;
    const y = s.lastY;
    if (s.mode === 'move') {
      const p = pointAt(x, y);
      if (!p) return;
      const raw = new Date(atMinutes(p.date, p.minutes).getTime() - s.grabMs);
      const start = atMinutes(startOfDay(raw), snap(minutesOfDay(raw)));
      const end = new Date(start.getTime() + s.dur);
      s.newStart = start;
      s.newEnd = end;
      const col = root.querySelector(`.tg-col[data-date="${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}"]`) || p.col;
      const sm = minutesOfDay(start);
      const em = Math.min(1440, sm + s.dur / MS_MIN);
      placeGhost(s.ghost, col, sm, em, s.occ.title, start, end);
    } else if (s.mode === 'create') {
      const p = pointAt(x, y, s.col);
      const a = Math.min(s.downMin, p.minutes);
      const b = Math.max(s.downMin, p.minutes);
      const sm = clamp(snap(a, 'floor'), 0, 1440 - SNAP);
      const em = clamp(Math.max(snap(b, 'ceil'), sm + SNAP), SNAP, 1440);
      s.newStart = atMinutes(p.date, sm);
      s.newEnd = atMinutes(p.date, em);
      placeGhost(s.ghost, s.col, sm, em, '(No title)', s.newStart, s.newEnd);
    } else if (s.mode === 'resize') {
      const p = pointAt(x, y, s.col);
      const colStart = p.date;
      let end = atMinutes(colStart, snap(p.minutes));
      const min = new Date(s.occ.start.getTime() + SNAP * MS_MIN);
      if (end < min) end = min;
      s.newEnd = end;
      const segTop = parseFloat(s.el.style.top) || 0;
      const endPx = (diffDays(colStart, end) * 1440 + minutesOfDay(end)) / 60 * HOUR_H;
      s.el.style.height = `${Math.max(endPx - segTop - 2, 14)}px`;
      const tEl = s.el.querySelector('.evt-time');
      if (tEl) tEl.textContent = fmtTimeRange(s.occ.start, end);
    } else if (s.mode === 'chip') {
      s.float.style.transform = `translate(${x + 10}px, ${y + 8}px)`;
      s.float.hidden = true;
      const target = document.elementFromPoint(x, y);
      s.float.hidden = false;
      const cell = target && target.closest('[data-drop-date]');
      root.querySelectorAll('.is-drop-target').forEach((c) => c.classList.remove('is-drop-target'));
      if (cell) cell.classList.add('is-drop-target');
      s.dropDate = cell ? cell.dataset.dropDate : null;
    } else if (s.mode === 'task') {
      s.float.style.transform = `translate(${x + 10}px, ${y + 8}px)`;
      s.float.hidden = true;
      const target = document.elementFromPoint(x, y);
      s.float.hidden = false;
      const col = target && target.closest('.tg-col');
      if (col && root.contains(col)) {
        const p = pointAt(x, y, col);
        const sm = clamp(snap(p.minutes - 15, 'round'), 0, 1440 - 60);
        s.newStart = atMinutes(p.date, sm);
        s.newEnd = atMinutes(p.date, sm + 60);
        if (!s.ghost) s.ghost = makeGhost(col, 'evt--task evt--new', s.color);
        placeGhost(s.ghost, col, sm, sm + 60, s.task.title, s.newStart, s.newEnd);
        s.ghost.hidden = false;
      } else {
        s.newStart = null;
        if (s.ghost) s.ghost.hidden = true;
      }
    }
  }

  /**
   * After a tap opens a popover/sheet, the browser still fires a synthetic
   * `click` at the same point, which would land on the new popover (e.g. on a
   * button inside a bottom sheet). Swallow that one click.
   */
  function swallowNextClick() {
    const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); window.removeEventListener('click', stop, true); };
    window.addEventListener('click', stop, true);
    setTimeout(() => window.removeEventListener('click', stop, true), 450);
  }

  function onUp(e) {
    if (!s || e.pointerId !== s.id) return;
    const st = s;
    if (!st.active) {
      cleanup();
      swallowNextClick();
      // A tap/click rather than a drag.
      if (st.mode === 'move' || st.mode === 'resize' || st.mode === 'chip') opts.onClickOcc(st.occ, st.el);
      else if (st.mode === 'create') {
        const p = pointAt(e.clientX, e.clientY, st.col);
        // Clicks snap to the half hour and create a one-hour slot, as in Google Calendar.
        const sm = clamp(snap(p.minutes, 'floor') - (snap(p.minutes, 'floor') % 30), 0, 1440 - 60);
        const start = atMinutes(p.date, sm);
        const end = atMinutes(p.date, sm + 60);
        const ghost = makeGhost(st.col, 'evt--new');
        placeGhost(ghost, st.col, sm, sm + 60, '(No title)', start, end);
        opts.onSlotClick(start, end, ghost);
      } else if (st.mode === 'cellclick') {
        opts.onCellClick(parseDateKey(st.el.dataset.cellDate || st.el.dataset.alldayDate), { x: e.clientX, y: e.clientY });
      }
      return;
    }
    finish(st);
  }

  function finish(st) {
    if (st.mode === 'move' && st.newStart && st.newStart.getTime() !== st.occ.start.getTime()) {
      cleanup(false);
      opts.onMove(st.occ, st.newStart, st.newEnd);
    } else if (st.mode === 'resize' && st.newEnd && st.newEnd.getTime() !== st.occ.end.getTime()) {
      cleanup(false);
      opts.onResize(st.occ, st.occ.start, st.newEnd);
    } else if (st.mode === 'create' && st.newStart) {
      cleanup(false);
      opts.onCreateRange(st.newStart, st.newEnd, st.ghost);
      return;
    } else if (st.mode === 'chip' && st.dropDate && st.dropDate !== st.srcDate) {
      const delta = diffDays(parseDateKey(st.srcDate), parseDateKey(st.dropDate));
      cleanup();
      opts.onMove(st.occ, addDays(st.occ.start, delta), addDays(st.occ.end, delta));
    } else if (st.mode === 'task') {
      cleanup();
      if (st.newStart) opts.onTaskDrop(st.task, st.newStart, st.newEnd);
      else opts.onTaskDropMiss();
    } else {
      cleanup();
    }
  }

  function onCancel(e) {
    if (!s || e.pointerId !== s.id) return;
    cleanup();
  }

  /** Remove listeners and previews. `restore=false` keeps the preview until re-render. */
  function cleanup(restore = true) {
    if (!s) return;
    clearTimeout(s.timer);
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.body.classList.remove('is-dragging', 'is-task-dragging');
    if (s.float) s.float.remove();
    if (restore || s.mode === 'task') {
      if (s.ghost) s.ghost.remove();
      root.querySelectorAll('.is-drag-source').forEach((x) => x.classList.remove('is-drag-source'));
      if (s.mode === 'resize' && s.active) opts.refresh();
    }
    root.querySelectorAll('.is-drop-target').forEach((c) => c.classList.remove('is-drop-target'));
    if (s.el) s.el.classList.remove('is-drag-source', 'is-resizing');
    s = null;
  }

  root.addEventListener('pointerdown', onDown);
  // Stop the page from scrolling under an active touch drag (must be non-passive).
  document.addEventListener('touchmove', (e) => { if (s && s.active) e.preventDefault(); }, { passive: false });
  // Long-press on Android would otherwise open the context menu.
  root.addEventListener('contextmenu', (e) => { if (s) e.preventDefault(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && s && s.active) { e.stopPropagation(); cleanup(); } }, true);

  return {
    /** Start dragging a task from the tasks panel. */
    startTaskDrag(e, task, color) {
      if (s) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      begin(e, { mode: 'task', task, color });
    },
    isDragging: () => !!(s && s.active),
  };
}

