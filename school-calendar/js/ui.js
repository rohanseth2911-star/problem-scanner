// ui.js — modals, popovers, toasts, editors, sidebar, tasks panel, shortcuts.

import { store } from './store.js';
import {
  parseLocal, toLocalISO, toDateKey, parseDateKey, addDays, addMonths, startOfDay, startOfWeek,
  startOfMonth, sameDay, diffDays, atMinutes, minutesOfDay, parseHM, hm, describeRule,
  WEEKDAY_CODES, WEEKDAY_SHORT, WEEKDAY_LONG, MONTH_SHORT, MONTH_LONG,
} from './recurrence.js';
import { parseQuickAdd } from './nlp.js';
import { exportICS, importICS, downloadFile } from './ics.js';
import { enableReminders } from './notifications.js';

// ---------------------------------------------------------------------------
// App API injected by app.js (avoids circular imports).
// ---------------------------------------------------------------------------
let api = {
  navigate: () => {}, getState: () => ({}), select: () => {}, refresh: () => {}, flash: () => {},
};
export function setApi(a) { api = { ...api, ...a }; }

// ---------------------------------------------------------------------------
// Icons (hand-drawn 24×24 stroke paths)
// ---------------------------------------------------------------------------
const P = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  tasks: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7.5 12l3 3 6-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  drag: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  more: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  focus: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Escape text and wrap case-insensitive matches of q in <mark>. */
export function highlight(text, q) {
  const s = String(text ?? '');
  if (!q) return esc(s);
  const lower = s.toLowerCase();
  const n = q.toLowerCase();
  let out = '';
  let i = 0;
  for (;;) {
    const j = lower.indexOf(n, i);
    if (j < 0 || !n) { out += esc(s.slice(i)); break; }
    out += esc(s.slice(i, j)) + '<mark>' + esc(s.slice(j, j + n.length)) + '</mark>';
    i = j + n.length;
  }
  return out;
}

const clock24 = () => !!store.settings.clock24;

export function fmtTime(d, { compact = true } = {}) {
  if (clock24()) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const h = d.getHours() % 12 || 12;
  const m = d.getMinutes();
  const mer = d.getHours() < 12 ? 'am' : 'pm';
  return `${h}${m || !compact ? ':' + String(m).padStart(2, '0') : ''}${mer}`;
}

/** "10 – 10:50am", "11am – 1pm", "22:00 – 23:30". */
export function fmtTimeRange(s, e) {
  if (clock24()) return `${fmtTime(s)} – ${fmtTime(e)}`;
  const sameMer = (s.getHours() < 12) === (e.getHours() < 12) && sameDay(s, e);
  const a = fmtTime(s);
  return `${sameMer ? a.replace(/am|pm/, '') : a} – ${fmtTime(e)}`;
}

export const fmtDateShort = (d) => `${WEEKDAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
export const fmtDateLong = (d) => `${WEEKDAY_LONG[d.getDay()]}, ${MONTH_LONG[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

export function relDay(d, today = startOfDay(new Date())) {
  const n = diffDays(today, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return fmtDateShort(d) + (d.getFullYear() !== today.getFullYear() ? `, ${d.getFullYear()}` : '');
}

/** Describe when an occurrence happens. */
export function fmtWhen(occ) {
  if (occ.allDay) {
    const last = addDays(occ.end, -1);
    return sameDay(occ.start, last) || last < occ.start
      ? `${fmtDateLong(occ.start)} · All day`
      : `${fmtDateShort(occ.start)} – ${fmtDateShort(last)} · All day`;
  }
  if (sameDay(occ.start, occ.end) || (minutesOfDay(occ.end) === 0 && diffDays(occ.start, occ.end) === 1)) {
    return `${fmtDateLong(occ.start)} · ${fmtTimeRange(occ.start, occ.end)}`;
  }
  return `${fmtDateShort(occ.start)} ${fmtTime(occ.start)} – ${fmtDateShort(occ.end)} ${fmtTime(occ.end)}`;
}

export function countdown(date, now = new Date()) {
  const days = diffDays(startOfDay(now), date);
  if (days < 0) return 'past';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

/** Pick black or white text for a background colour (WCAG relative luminance). */
export function textOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111111' : '#ffffff';
}

const REMINDER_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
export function fmtReminder(m) {
  if (m === 0) return 'At start time';
  if (m < 60) return `${m} min before`;
  if (m < 1440) return `${m / 60} hour${m === 60 ? '' : 's'} before`;
  if (m < 10080) return `${m / 1440} day${m === 1440 ? '' : 's'} before`;
  return `${m / 10080} week${m === 10080 ? '' : 's'} before`;
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
export function toast(message, { action, onAction, type = 'info', timeout = 6000 } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast-msg">${esc(message)}</span>${action ? `<button type="button" class="toast-action">${esc(action)}</button>` : ''}<button type="button" class="icon-btn toast-close" aria-label="Dismiss">${icon('close')}</button>`;
  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 200);
  };
  el.querySelector('.toast-close').addEventListener('click', remove);
  if (action) {
    el.querySelector('.toast-action').addEventListener('click', () => { remove(); onAction && onAction(); });
  }
  host.appendChild(el);
  while (host.children.length > 4) host.firstElementChild.remove();
  let timer = setTimeout(remove, timeout);
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', () => { timer = setTimeout(remove, 2500); });
  return el;
}

export function undoToast(message, res) {
  if (!res) return;
  toast(message, { action: 'Undo', onAction: () => { store.restore(res.snap); toast('Undone'); } });
}

// ---------------------------------------------------------------------------
// Modals (native <dialog> + explicit focus trap)
// ---------------------------------------------------------------------------
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let modalSeq = 0;

export function openModal({ title, body = '', footer = '', className = '', onClose } = {}) {
  closePopover();
  const prevFocus = document.activeElement;
  const id = `modal-title-${++modalSeq}`;
  const dlg = document.createElement('dialog');
  dlg.className = `modal ${className}`;
  dlg.setAttribute('aria-labelledby', id);
  dlg.innerHTML = `<div class="modal-inner">
      <header class="modal-head"><h2 id="${id}">${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="modal-body"></div>
      <footer class="modal-foot"></footer>
    </div>`;
  const bodyEl = dlg.querySelector('.modal-body');
  const footEl = dlg.querySelector('.modal-foot');
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
  if (typeof footer === 'string') footEl.innerHTML = footer; else footEl.appendChild(footer);
  if (!footEl.childNodes.length) footEl.remove();
  document.body.appendChild(dlg);
  let result;
  const close = (val) => { result = val; if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
    onClose && onClose(result);
  });
  dlg.querySelector('[data-close]').addEventListener('click', () => close());
  // Backdrop click: the dialog element itself is only the target outside .modal-inner.
  let downOnBackdrop = false;
  dlg.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && downOnBackdrop) close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = [...dlg.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  dlg.showModal();
  const auto = dlg.querySelector('[autofocus]') || bodyEl.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea, button') || dlg.querySelector('[data-close]');
  if (auto) auto.focus();
  return { el: dlg, body: bodyEl, close };
}

export function confirmDialog(message, { title = 'Are you sure?', ok = 'OK', danger = false } = {}) {
  return new Promise((resolve) => {
    const m = openModal({
      title,
      className: 'modal--sm',
      body: `<p>${esc(message)}</p>`,
      footer: `<button type="button" class="btn" data-v="0">Cancel</button><button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-v="1" autofocus>${esc(ok)}</button>`,
      onClose: (v) => resolve(!!v),
    });
    m.el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => m.close(b.dataset.v === '1')));
    m.el.querySelector('[data-v="1"]').focus();
  });
}

/** Radio choice dialog. Resolves to the chosen value or null. */
export function choiceDialog(title, options, { ok = 'OK', message = '' } = {}) {
  return new Promise((resolve) => {
    const name = `choice-${++modalSeq}`;
    const m = openModal({
      title,
      className: 'modal--sm',
      body: `${message ? `<p>${esc(message)}</p>` : ''}<div class="radio-list" role="radiogroup">${options.map((o, i) =>
        `<label class="radio"><input type="radio" name="${name}" value="${esc(o.value)}" ${i === 0 ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>`,
      footer: `<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn btn--primary" data-ok>${esc(ok)}</button>`,
      onClose: (v) => resolve(v ?? null),
    });
    m.el.querySelector('[data-cancel]').addEventListener('click', () => m.close(null));
    m.el.querySelector('[data-ok]').addEventListener('click', () => m.close(m.el.querySelector('input:checked').value));
    m.el.querySelector('input:checked').focus();
  });
}

export function promptDialog(title, value = '', { label = 'Name', ok = 'Save' } = {}) {
  return new Promise((resolve) => {
    const m = openModal({
      title,
      className: 'modal--sm',
      body: `<form class="form" id="prompt-form"><label class="field"><span>${esc(label)}</span><input name="v" value="${esc(value)}" required maxlength="80" autofocus></label></form>`,
      footer: `<button type="button" class="btn" data-cancel>Cancel</button><button type="submit" form="prompt-form" class="btn btn--primary">${esc(ok)}</button>`,
      onClose: (v) => resolve(v ?? null),
    });
    const input = m.el.querySelector('input');
    input.select();
    m.el.querySelector('[data-cancel]').addEventListener('click', () => m.close(null));
    m.el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (v) m.close(v); });
  });
}

const RECUR_CHOICES = [
  { value: 'single', label: 'This event' },
  { value: 'following', label: 'This and following events' },
  { value: 'all', label: 'All events' },
];

// ---------------------------------------------------------------------------
// Popovers
// ---------------------------------------------------------------------------
let currentPop = null;

export function closePopover() {
  if (!currentPop) return false;
  const p = currentPop;
  currentPop = null;
  p.el.remove();
  document.removeEventListener('pointerdown', p.outside, true);
  p.onClose && p.onClose();
  if (p.returnFocus && document.contains(p.returnFocus)) p.returnFocus.focus({ preventScroll: true });
  return true;
}

/** Show `html` in a floating panel next to `anchor` (Element or {x,y}). */
export function openPopover(anchor, html, { className = '', onClose, label = 'Details' } = {}) {
  closePopover();
  const el = document.createElement('div');
  el.className = `popover ${className}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', label);
  el.tabIndex = -1;
  el.innerHTML = html;
  document.body.appendChild(el);
  const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw < 600) {
    el.classList.add('popover--sheet');
  } else {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    let left;
    let top;
    if (rect.right + 8 + w <= vw - 8) { left = rect.right + 8; top = rect.top; }
    else if (rect.left - 8 - w >= 8) { left = rect.left - w - 8; top = rect.top; }
    else {
      left = clamp(rect.left + rect.width / 2 - w / 2, 8, vw - w - 8);
      top = rect.bottom + 8;
      if (top + h > vh - 8) top = rect.top - h - 8;
    }
    top = clamp(top, 8, Math.max(8, vh - h - 8));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }
  const outside = (e) => { if (!el.contains(e.target) && !e.target.closest('dialog')) closePopover(); };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closePopover(); }
    if (e.key === 'Tab') {
      const items = [...el.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
    }
  });
  currentPop = { el, outside, onClose, returnFocus: anchor instanceof Element ? anchor : document.activeElement };
  return el;
}

// ---------------------------------------------------------------------------
// Event details popover
// ---------------------------------------------------------------------------
export function showOccurrenceDetails(occ, anchor) {
  api.select(occ.key);
  if (occ.kind === 'task') return showTaskBlockDetails(occ, anchor);
  const ev = store.event(occ.eventId);
  if (!ev) return;
  const cal = store.calendar(ev.calendarId);
  const cls = store.cls(ev.classId);
  const badges = [
    occ.isExam ? `<span class="badge badge--exam">${icon('flag')} Exam · ${countdown(occ.start)}</span>` : '',
    occ.type === 'focus' ? `<span class="badge badge--focus">${icon('focus')} Focus time</span>` : '',
  ].join('');
  const rows = [
    occ.recurring ? `<div class="pd-row">${icon('repeat')}<span>${esc(describeRule(ev.recurrence, ev.start))}</span></div>` : '',
    occ.location ? `<div class="pd-row">${icon('pin')}<span>${esc(occ.location)}</span></div>` : '',
    cls ? `<div class="pd-row">${icon('book')}<span>${esc(cls.name)}${cls.teacher ? ' · ' + esc(cls.teacher) : ''}${cls.room ? ' · Room ' + esc(cls.room) : ''}</span></div>` : '',
    occ.description ? `<div class="pd-row">${icon('text')}<span class="pd-desc">${esc(occ.description)}</span></div>` : '',
    (occ.reminders || []).length ? `<div class="pd-row">${icon('bell')}<span>${occ.reminders.map(fmtReminder).map(esc).join(', ')}</span></div>` : '',
    `<div class="pd-row">${icon('cal')}<span>${esc(cal ? cal.name : '')}</span></div>`,
  ].join('');
  const el = openPopover(anchor, `
    <div class="pop-toolbar">
      <button type="button" class="icon-btn" data-act="edit" aria-label="Edit event" title="Edit">${icon('edit')}</button>
      <button type="button" class="icon-btn" data-act="dup" aria-label="Duplicate event" title="Duplicate">${icon('copy')}</button>
      <button type="button" class="icon-btn" data-act="del" aria-label="Delete event" title="Delete">${icon('trash')}</button>
      <button type="button" class="icon-btn" data-act="close" aria-label="Close" title="Close">${icon('close')}</button>
    </div>
    <div class="pd-main">
      <span class="pd-swatch ${occ.type === 'focus' ? 'is-focus' : ''}" style="--c:${esc(occ.color)}"></span>
      <div><h3 class="pd-title">${esc(occ.title)}</h3><p class="pd-when">${esc(fmtWhen(occ))}</p>${badges ? `<div class="pd-badges">${badges}</div>` : ''}</div>
    </div>
    <div class="pd-rows">${rows}</div>`, { className: 'popover--details', label: `Event: ${occ.title}` });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'close') closePopover();
    if (act === 'edit') { closePopover(); openEventEditor({ occ }); }
    if (act === 'dup') { closePopover(); duplicateOccurrence(occ); }
    if (act === 'del') { closePopover(); deleteOccurrenceFlow(occ); }
  });
  el.querySelector('[data-act="edit"]').focus();
}

function showTaskBlockDetails(occ, anchor) {
  const t = store.task(occ.taskId);
  if (!t) return;
  const cls = store.cls(t.classId);
  const el = openPopover(anchor, `
    <div class="pop-toolbar">
      <button type="button" class="icon-btn" data-act="edit" aria-label="Edit task" title="Edit task">${icon('edit')}</button>
      <button type="button" class="icon-btn" data-act="unschedule" aria-label="Remove time block" title="Remove time block">${icon('trash')}</button>
      <button type="button" class="icon-btn" data-act="close" aria-label="Close" title="Close">${icon('close')}</button>
    </div>
    <div class="pd-main">
      <span class="pd-swatch is-task" style="--c:${esc(occ.color)}"></span>
      <div><h3 class="pd-title ${t.completed ? 'is-done' : ''}">${esc(t.title)}</h3><p class="pd-when">${esc(fmtWhen(occ))}</p>
      <div class="pd-badges"><span class="badge">${icon('tasks')} Task time block</span>${t.isExam ? `<span class="badge badge--exam">${icon('flag')} Exam</span>` : ''}</div></div>
    </div>
    <div class="pd-rows">
      ${t.dueDate ? `<div class="pd-row">${icon('clock')}<span>Due ${esc(relDay(parseDateKey(t.dueDate)))}${t.dueTime ? ' ' + esc(fmtTime(atMinutes(parseDateKey(t.dueDate), parseHM(t.dueTime)))) : ''}</span></div>` : ''}
      ${cls ? `<div class="pd-row">${icon('book')}<span>${esc(cls.name)}</span></div>` : ''}
      ${t.notes ? `<div class="pd-row">${icon('text')}<span class="pd-desc">${esc(t.notes)}</span></div>` : ''}
    </div>
    <div class="pd-foot"><button type="button" class="btn btn--sm" data-act="toggle">${t.completed ? 'Mark not done' : 'Mark complete'}</button></div>`,
  { className: 'popover--details', label: `Task: ${t.title}` });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    closePopover();
    if (act === 'edit') openTaskEditor(t);
    if (act === 'unschedule') undoToast('Time block removed', store.updateTask(t.id, { scheduledBlock: null }));
    if (act === 'toggle') store.toggleTask(t.id);
  });
  el.querySelector('[data-act="edit"]').focus();
}

// ---------------------------------------------------------------------------
// Shared flows: move / resize / delete / duplicate (with recurring prompt)
// ---------------------------------------------------------------------------
export async function changeOccurrenceFlow(occ, patch, verb = 'updated') {
  let mode = 'all';
  if (occ.recurring) {
    mode = await choiceDialog(`Change recurring event`, RECUR_CHOICES);
    if (!mode) { api.refresh(); return null; }
  }
  const res = store.updateOccurrence(occ, patch, mode);
  undoToast(occ.kind === 'task' ? `Time block ${verb}` : `Event ${verb}`, res);
  return res;
}

export async function deleteOccurrenceFlow(occ) {
  if (occ.kind === 'task') {
    undoToast('Time block removed', store.deleteOccurrence(occ));
    return;
  }
  let mode = 'all';
  if (occ.recurring) {
    mode = await choiceDialog('Delete recurring event', RECUR_CHOICES, { ok: 'Delete' });
    if (!mode) return;
  }
  const res = store.deleteOccurrence(occ, mode);
  api.select(null);
  undoToast(mode === 'single' ? 'Occurrence deleted' : mode === 'following' ? 'Following events deleted' : 'Event moved to trash', res);
}

function duplicateOccurrence(occ) {
  const ev = store.event(occ.eventId);
  if (!ev) return;
  openEventEditor({
    draft: {
      title: occ.title, calendarId: ev.calendarId, classId: ev.classId, start: occ.start, end: occ.end,
      allDay: occ.allDay, location: occ.location, description: occ.description, type: occ.type,
      isExam: occ.isExam, reminders: [...(occ.reminders || [])], recurrence: ev.recurrence ? JSON.parse(JSON.stringify(ev.recurrence)) : null,
    },
    heading: 'Duplicate event',
  });
}

// ---------------------------------------------------------------------------
// Quick create popover (click/drag on an empty slot)
// ---------------------------------------------------------------------------
export function openQuickCreate({ start, end, allDay = false, anchor }) {
  const cals = store.data.calendars;
  const defCal = cals.find((c) => c.id === 'cal-personal') || cals[0];
  const when = allDay ? `${fmtDateLong(start)} · All day` : `${fmtDateShort(start)} · ${fmtTimeRange(start, end)}`;
  const el = openPopover(anchor, `
    <form class="qc">
      <div class="pop-toolbar"><button type="button" class="icon-btn" data-act="close" aria-label="Close">${icon('close')}</button></div>
      <input class="qc-title" name="title" placeholder="Add title" aria-label="Title" autocomplete="off" required>
      <div class="seg qc-type" role="radiogroup" aria-label="Type">
        <label><input type="radio" name="type" value="event" checked><span>Event</span></label>
        <label><input type="radio" name="type" value="focus"><span>Focus time</span></label>
        <label><input type="radio" name="type" value="task"><span>Task</span></label>
      </div>
      <p class="qc-when">${icon('clock')}<span>${esc(when)}</span></p>
      <label class="qc-cal">${icon('cal')}<select name="calendarId" aria-label="Calendar">${cals.map((c) => `<option value="${esc(c.id)}" ${c.id === defCal.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <div class="qc-actions"><button type="button" class="btn btn--ghost" data-act="more">More options</button><button type="submit" class="btn btn--primary">Save</button></div>
    </form>`, { className: 'popover--qc', label: 'Create event', onClose: () => api.refresh() });
  const form = el.querySelector('form');
  const titleInput = form.querySelector('.qc-title');
  titleInput.focus();
  const values = () => ({
    title: titleInput.value.trim(),
    type: form.type.value,
    calendarId: form.calendarId.value,
  });
  el.querySelector('[data-act="close"]').addEventListener('click', () => closePopover());
  el.querySelector('[data-act="more"]').addEventListener('click', () => {
    const v = values();
    closePopover();
    if (v.type === 'task') openTaskEditor(null, { title: v.title, dueDate: toDateKey(start), dueTime: allDay ? null : hm(minutesOfDay(start)), scheduledBlock: allDay ? null : { start: toLocalISO(start), end: toLocalISO(end) } });
    else openEventEditor({ draft: { title: v.title, type: v.type, calendarId: v.calendarId, start, end, allDay } });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = values();
    if (!v.title) { titleInput.focus(); return; }
    closePopover();
    if (v.type === 'task') {
      store.addTask({ title: v.title, dueDate: toDateKey(start), dueTime: null, scheduledBlock: allDay ? null : { start: toLocalISO(start), end: toLocalISO(end) } });
      toast('Task created');
    } else {
      const { event } = store.addEvent({
        title: v.title, type: v.type, calendarId: v.calendarId, start: toLocalISO(start), end: toLocalISO(end), allDay,
        isExam: /\b(exam|midterm|quiz|test)\b/i.test(v.title), reminders: defaultReminders(),
      });
      api.select(`${event.id}|`);
      toast('Event created');
    }
  });
}

function defaultReminders() {
  const m = store.settings.defaultReminder;
  return m || m === 0 ? (m > 0 ? [m] : []) : [];
}

// ---------------------------------------------------------------------------
// Event editor
// ---------------------------------------------------------------------------
function dateInputVal(d) { return toDateKey(d); }
function timeInputVal(d) { return hm(minutesOfDay(d)); }

/**
 * Open the full editor.
 *   { occ }   — edit an existing occurrence
 *   { draft } — prefilled new event (from quick-add / quick-create / duplicate)
 */
export function openEventEditor({ occ = null, draft = null, heading } = {}) {
  const ev = occ && occ.kind === 'event' ? store.event(occ.eventId) : null;
  const now = new Date();
  const baseStart = atMinutes(startOfDay(api.getState().date || now), Math.min(23 * 60, Math.ceil(minutesOfDay(now) / 30) * 30));
  const src = ev ? {
    title: occ.title, calendarId: ev.calendarId, classId: ev.classId, start: occ.start, end: occ.end, allDay: occ.allDay,
    location: occ.location, description: occ.description, type: occ.type, isExam: occ.isExam,
    reminders: [...(occ.reminders || [])], recurrence: ev.recurrence ? JSON.parse(JSON.stringify(ev.recurrence)) : null,
  } : {
    title: '', calendarId: 'cal-personal', classId: null, start: baseStart, end: addDays(baseStart, 0), allDay: false,
    location: '', description: '', type: 'event', isExam: false, reminders: defaultReminders(), recurrence: null, ...draft,
  };
  if (!ev && (!draft || !draft.end)) src.end = new Date(src.start.getTime() + 3600000);
  if (!store.calendar(src.calendarId)) src.calendarId = store.data.calendars[0].id;
  const startD = src.start;
  const endD = src.allDay ? addDays(src.end, -1) : src.end;
  const rec = src.recurrence || { freq: '', interval: 1, byWeekday: [], until: null, count: null };
  const recDays = rec.byWeekday && rec.byWeekday.length ? rec.byWeekday : [WEEKDAY_CODES[startD.getDay()]];
  const weekStart = store.settings.weekStart;
  const dayOrder = [...Array(7)].map((_, i) => (i + weekStart) % 7);
  const endsMode = rec.until ? 'until' : rec.count ? 'count' : 'never';

  const body = `
  <form class="form editor" id="event-form" novalidate>
    <label class="field field--title"><span class="sr-only">Title</span>
      <input name="title" value="${esc(src.title)}" placeholder="Add title" required maxlength="200" autofocus autocomplete="off"></label>
    <div class="row row--wrap">
      <div class="seg" role="radiogroup" aria-label="Event type">
        <label><input type="radio" name="type" value="event" ${src.type !== 'focus' ? 'checked' : ''}><span>Event</span></label>
        <label><input type="radio" name="type" value="focus" ${src.type === 'focus' ? 'checked' : ''}><span>${icon('focus')} Focus time</span></label>
      </div>
      <label class="check"><input type="checkbox" name="isExam" ${src.isExam ? 'checked' : ''}><span>${icon('flag')} Exam</span></label>
    </div>
    <div class="row row--wrap">
      <label class="field"><span>Start date</span><input type="date" name="startDate" value="${dateInputVal(startD)}" required></label>
      <label class="field time-only"><span>Start time</span><input type="time" name="startTime" value="${timeInputVal(startD)}" step="300"></label>
      <label class="field time-only"><span>End time</span><input type="time" name="endTime" value="${timeInputVal(src.end)}" step="300"></label>
      <label class="field"><span>End date</span><input type="date" name="endDate" value="${dateInputVal(src.allDay ? endD : src.end)}" required></label>
    </div>
    <label class="check"><input type="checkbox" name="allDay" ${src.allDay ? 'checked' : ''}><span>All day</span></label>
    <fieldset class="fieldset">
      <legend>${icon('repeat')} Repeat</legend>
      <div class="row row--wrap">
        <label class="field"><span class="sr-only">Repeat frequency</span>
          <select name="freq">
            <option value="" ${!rec.freq ? 'selected' : ''}>Does not repeat</option>
            <option value="daily" ${rec.freq === 'daily' ? 'selected' : ''}>Daily</option>
            <option value="weekly" ${rec.freq === 'weekly' ? 'selected' : ''}>Weekly</option>
            <option value="monthly" ${rec.freq === 'monthly' ? 'selected' : ''}>Monthly</option>
            <option value="yearly" ${rec.freq === 'yearly' ? 'selected' : ''}>Yearly</option>
          </select></label>
        <label class="field field--inline rec-opt"><span>Every</span><input type="number" name="interval" min="1" max="99" value="${rec.interval || 1}"><span class="rec-unit"></span></label>
      </div>
      <div class="weekday-picker rec-opt rec-weekly" role="group" aria-label="Repeat on">
        ${dayOrder.map((i) => `<label class="daychip"><input type="checkbox" name="byWeekday" value="${WEEKDAY_CODES[i]}" ${recDays.includes(WEEKDAY_CODES[i]) ? 'checked' : ''}><span title="${WEEKDAY_LONG[i]}">${WEEKDAY_SHORT[i].slice(0, 2)}</span></label>`).join('')}
      </div>
      <div class="ends rec-opt" role="radiogroup" aria-label="Ends">
        <span class="ends-label">Ends</span>
        <label class="radio"><input type="radio" name="ends" value="never" ${endsMode === 'never' ? 'checked' : ''}><span>Never</span></label>
        <label class="radio"><input type="radio" name="ends" value="until" ${endsMode === 'until' ? 'checked' : ''}><span>On</span><input type="date" name="until" value="${esc(rec.until || toDateKey(addMonths(startD, 4)))}" aria-label="End date"></label>
        <label class="radio"><input type="radio" name="ends" value="count" ${endsMode === 'count' ? 'checked' : ''}><span>After</span><input type="number" name="count" min="1" max="999" value="${rec.count || 10}" aria-label="Number of occurrences"><span>times</span></label>
      </div>
    </fieldset>
    <div class="row row--wrap">
      <label class="field"><span>Calendar</span><select name="calendarId">${store.data.calendars.map((c) => `<option value="${esc(c.id)}" ${c.id === src.calendarId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Class</span><select name="classId"><option value="">None</option>${store.data.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === src.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span>${icon('pin')} Location</span><input name="location" value="${esc(src.location)}" maxlength="200" autocomplete="off"></label>
    <label class="field"><span>${icon('text')} Description</span><textarea name="description" rows="3" maxlength="4000">${esc(src.description)}</textarea></label>
    <fieldset class="fieldset">
      <legend>${icon('bell')} Reminders</legend>
      <div class="reminder-list"></div>
      <div class="row">
        <select name="addReminder" aria-label="Add reminder"><option value="">Add reminder…</option>${REMINDER_OPTIONS.map((m) => `<option value="${m}">${fmtReminder(m)}</option>`).join('')}</select>
      </div>
      <p class="hint">${icon('info')} Reminders only fire while this page is open in a browser tab.
        ${store.settings.remindersEnabled ? '' : '<button type="button" class="link-btn" data-act="enable-rem">Enable desktop notifications</button>'}</p>
    </fieldset>
    <p class="form-error" role="alert" hidden></p>
  </form>`;
  const footer = `${ev ? `<button type="button" class="btn btn--danger-ghost" data-act="delete">${icon('trash')} Delete</button>` : ''}<span class="spacer"></span>
    <button type="button" class="btn" data-act="cancel">Cancel</button><button type="submit" form="event-form" class="btn btn--primary">Save</button>`;
  const m = openModal({ title: heading || (ev ? 'Edit event' : 'New event'), body, footer, className: 'modal--editor' });
  const f = m.el.querySelector('form');
  let reminders = [...src.reminders];

  const renderReminders = () => {
    f.querySelector('.reminder-list').innerHTML = reminders.length
      ? reminders.sort((a, b) => a - b).map((r, i) => `<span class="pill">${esc(fmtReminder(r))}<button type="button" class="pill-x" data-rm="${i}" aria-label="Remove reminder ${esc(fmtReminder(r))}">${icon('close')}</button></span>`).join('')
      : '<span class="muted">No reminders</span>';
  };
  const syncUI = () => {
    const allDay = f.allDay.checked;
    f.querySelectorAll('.time-only').forEach((x) => { x.hidden = allDay; });
    const freq = f.freq.value;
    f.querySelectorAll('.rec-opt').forEach((x) => { x.hidden = !freq; });
    f.querySelector('.rec-weekly').hidden = freq !== 'weekly';
    const n = +f.interval.value || 1;
    f.querySelector('.rec-unit').textContent = freq ? { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[freq] + (n > 1 ? 's' : '') : '';
  };
  renderReminders();
  syncUI();
  f.addEventListener('change', (e) => {
    if (e.target.name === 'addReminder' && e.target.value !== '') {
      const v = +e.target.value;
      if (!reminders.includes(v)) reminders.push(v);
      e.target.value = '';
      renderReminders();
    }
    if (e.target.name === 'startDate' && !f.allDay.checked) f.endDate.value = f.startDate.value;
    if (e.target.name === 'startDate' && f.allDay.checked && f.endDate.value < f.startDate.value) f.endDate.value = f.startDate.value;
    if (e.target.name === 'startTime' && !f.allDay.checked) {
      // Keep duration when the start time moves, like Google Calendar.
      const dur = (parseHM(f.endTime.value) ?? 0) - (parseHM(e.target.dataset.prev || timeInputVal(src.start)) ?? 0);
      const s = parseHM(f.startTime.value);
      if (s != null && dur > 0) f.endTime.value = hm(Math.min(1439, s + dur));
      e.target.dataset.prev = f.startTime.value;
    }
    syncUI();
  });
  f.interval.addEventListener('input', syncUI);
  f.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { reminders.splice(+rm.dataset.rm, 1); renderReminders(); }
    const en = e.target.closest('[data-act="enable-rem"]');
    if (en) { await enableReminders(store, toast); if (store.settings.remindersEnabled) en.remove(); }
  });
  m.el.querySelector('[data-act="cancel"]').addEventListener('click', () => m.close());
  const delBtn = m.el.querySelector('[data-act="delete"]');
  if (delBtn) delBtn.addEventListener('click', () => { m.close(); deleteOccurrenceFlow(occ); });

  const err = (msg) => { const p = f.querySelector('.form-error'); p.textContent = msg; p.hidden = !msg; };

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = f.title.value.trim();
    if (!title) { err('Please add a title.'); f.title.focus(); return; }
    const allDay = f.allDay.checked;
    const sd = parseDateKey(f.startDate.value);
    const ed = parseDateKey(f.endDate.value);
    if (!sd || !ed) { err('Please enter valid dates.'); return; }
    let start;
    let end;
    if (allDay) {
      if (ed < sd) { err('The end date is before the start date.'); return; }
      start = sd;
      end = addDays(ed, 1);
    } else {
      const sm = parseHM(f.startTime.value);
      const em = parseHM(f.endTime.value);
      if (sm == null || em == null) { err('Please enter valid times.'); return; }
      start = atMinutes(sd, sm);
      end = atMinutes(ed, em);
      if (end <= start) { err('The event must end after it starts.'); return; }
    }
    let recurrence = null;
    if (f.freq.value) {
      const days = [...f.querySelectorAll('input[name="byWeekday"]:checked')].map((x) => x.value);
      recurrence = {
        freq: f.freq.value,
        interval: Math.max(1, +f.interval.value || 1),
        byWeekday: f.freq.value === 'weekly' ? (days.length ? days : [WEEKDAY_CODES[start.getDay()]]) : [],
        until: f.ends.value === 'until' ? f.until.value || null : null,
        count: f.ends.value === 'count' ? Math.max(1, +f.count.value || 1) : null,
      };
      if (recurrence.until && recurrence.until < f.startDate.value) { err('The repeat end date is before the start date.'); return; }
    }
    const fields = {
      title,
      type: f.type.value,
      isExam: f.isExam.checked,
      calendarId: f.calendarId.value,
      classId: f.classId.value || null,
      location: f.location.value.trim(),
      description: f.description.value.trim(),
      reminders: [...reminders],
      allDay,
    };
    if (!ev) {
      const { event } = store.addEvent({ ...fields, start: toLocalISO(start), end: toLocalISO(end), recurrence });
      m.close();
      api.navigate(start);
      api.select(`${event.id}|${recurrence ? toDateKey(start) : ''}`);
      toast(heading ? 'Event duplicated' : 'Event created');
      return;
    }
    const patch = { ...fields };
    if (patch.calendarId === ev.calendarId) delete patch.calendarId;
    if (patch.classId === ev.classId) delete patch.classId;
    if (start.getTime() !== occ.start.getTime() || end.getTime() !== occ.end.getTime()) { patch.start = start; patch.end = end; }
    const recChanged = JSON.stringify(recurrence) !== JSON.stringify(ev.recurrence);
    if (recChanged) patch.recurrence = recurrence;
    let mode = 'all';
    if (ev.recurrence) {
      const opts = recChanged ? RECUR_CHOICES.slice(1) : RECUR_CHOICES;
      mode = await choiceDialog('Edit recurring event', opts, { ok: 'Save' });
      if (!mode) return;
    }
    m.close();
    undoToast('Event updated', store.updateOccurrence(occ, patch, mode));
  });
}

// ---------------------------------------------------------------------------
// Quick-add bar preview
// ---------------------------------------------------------------------------
export function describeDraft(r) {
  if (!r.title) return { html: '<span class="muted">Type something like “Bio exam next Tuesday 9am”</span>', ok: false };
  const parts = [];
  if (r.kind === 'task') {
    parts.push(`<span class="qa-kind">${icon('tasks')} Task</span>`);
    parts.push(`<strong>${esc(r.title)}</strong>`);
    parts.push(r.dueDate ? `due ${esc(relDay(parseDateKey(r.dueDate)))}${r.dueTime ? ' ' + esc(fmtTime(atMinutes(parseDateKey(r.dueDate), parseHM(r.dueTime)))) : ''}` : '<span class="muted">no due date</span>');
  } else {
    parts.push(`<span class="qa-kind">${icon('cal')} Event</span>`);
    parts.push(`<strong>${esc(r.title)}</strong>`);
    if (r.start) {
      parts.push(esc(r.allDay ? `${relDay(r.start)} · all day` : `${relDay(r.start)} · ${fmtTimeRange(r.start, r.end)}`));
    }
    if (r.recurrence) parts.push(`${icon('repeat')} ${esc(describeRule(r.recurrence, r.start ? toLocalISO(r.start) : null))}`);
  }
  if (r.isExam) parts.push(`<span class="badge badge--exam">${icon('flag')} Exam</span>`);
  if (r.confidence === 'low') parts.push('<span class="muted">· not sure about the date — Enter opens the full editor</span>');
  return { html: parts.join(' '), ok: true };
}

export function commitQuickAdd(text) {
  const s = store.settings;
  const r = parseQuickAdd(text, { weekStart: s.weekStart });
  if (!r.title) return false;
  const calId = r.isExam ? 'cal-homework' : 'cal-personal';
  if (r.kind === 'task') {
    store.addTask({ title: r.title, dueDate: r.dueDate, dueTime: r.dueTime, isExam: r.isExam, priority: r.isExam ? 'high' : 'medium' });
    toast(`Task added${r.dueDate ? ' · due ' + relDay(parseDateKey(r.dueDate)) : ''}`);
    api.showTasks && api.showTasks();
    return true;
  }
  if (r.confidence === 'low' || !r.start) {
    openEventEditor({ draft: { title: r.title, isExam: r.isExam, calendarId: store.calendar(calId) ? calId : undefined } });
    return true;
  }
  const { event } = store.addEvent({
    title: r.title, calendarId: store.calendar(calId) ? calId : store.data.calendars[0].id,
    start: toLocalISO(r.start), end: toLocalISO(r.end), allDay: r.allDay, recurrence: r.recurrence,
    isExam: r.isExam, reminders: defaultReminders(),
  });
  api.navigate(r.start);
  api.select(`${event.id}|${r.recurrence ? toDateKey(r.start) : ''}`);
  toast(`Added “${r.title}” · ${relDay(r.start)}`);
  return true;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------
export function openTaskEditor(task = null, draft = {}) {
  const t = task || { title: '', classId: null, dueDate: null, dueTime: null, priority: 'medium', notes: '', isExam: false, scheduledBlock: null, ...draft };
  const blk = t.scheduledBlock ? { s: parseLocal(t.scheduledBlock.start), e: parseLocal(t.scheduledBlock.end) } : null;
  const body = `
  <form class="form" id="task-form" novalidate>
    <label class="field field--title"><span class="sr-only">Title</span><input name="title" value="${esc(t.title)}" placeholder="Task title" required maxlength="200" autofocus autocomplete="off"></label>
    <div class="row row--wrap">
      <label class="field"><span>Class</span><select name="classId"><option value="">None</option>${store.data.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === t.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Priority</span><select name="priority">${['low', 'medium', 'high'].map((p) => `<option value="${p}" ${p === t.priority ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}</select></label>
    </div>
    <div class="row row--wrap">
      <label class="field"><span>Due date</span><input type="date" name="dueDate" value="${esc(t.dueDate || '')}"></label>
      <label class="field"><span>Due time (optional)</span><input type="time" name="dueTime" value="${esc(t.dueTime || '')}"></label>
    </div>
    <label class="check"><input type="checkbox" name="isExam" ${t.isExam ? 'checked' : ''}><span>${icon('flag')} This is an exam / test</span></label>
    <label class="field"><span>Notes</span><textarea name="notes" rows="3" maxlength="4000">${esc(t.notes)}</textarea></label>
    <fieldset class="fieldset"><legend>${icon('clock')} Time block on the calendar</legend>
      <div class="row row--wrap">
        <label class="field"><span>Date</span><input type="date" name="blockDate" value="${blk ? toDateKey(blk.s) : ''}"></label>
        <label class="field"><span>From</span><input type="time" name="blockStart" value="${blk ? timeInputVal(blk.s) : ''}" step="300"></label>
        <label class="field"><span>To</span><input type="time" name="blockEnd" value="${blk ? timeInputVal(blk.e) : ''}" step="300"></label>
      </div>
      <p class="hint">Tip: drag a task from the Tasks panel onto the Day or Week grid to time-block it.</p>
    </fieldset>
    <p class="form-error" role="alert" hidden></p>
  </form>`;
  const footer = `${task ? `<button type="button" class="btn btn--danger-ghost" data-act="delete">${icon('trash')} Delete</button>` : ''}<span class="spacer"></span>
    <button type="button" class="btn" data-act="cancel">Cancel</button><button type="submit" form="task-form" class="btn btn--primary">Save</button>`;
  const m = openModal({ title: task ? 'Edit task' : 'New task', body, footer });
  const f = m.el.querySelector('form');
  m.el.querySelector('[data-act="cancel"]').addEventListener('click', () => m.close());
  const del = m.el.querySelector('[data-act="delete"]');
  if (del) del.addEventListener('click', () => { m.close(); undoToast('Task moved to trash', store.deleteTask(task.id)); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const p = f.querySelector('.form-error');
    const title = f.title.value.trim();
    if (!title) { p.textContent = 'Please add a title.'; p.hidden = false; return; }
    let scheduledBlock = null;
    if (f.blockDate.value || f.blockStart.value || f.blockEnd.value) {
      const d = parseDateKey(f.blockDate.value);
      const s = parseHM(f.blockStart.value);
      const en = parseHM(f.blockEnd.value);
      if (!d || s == null || en == null || en <= s) { p.textContent = 'The time block needs a date and an end time after its start (or leave all three empty).'; p.hidden = false; return; }
      scheduledBlock = { start: toLocalISO(atMinutes(d, s)), end: toLocalISO(atMinutes(d, en)) };
    }
    const fields = {
      title, classId: f.classId.value || null, priority: f.priority.value, dueDate: f.dueDate.value || null,
      dueTime: f.dueDate.value && f.dueTime.value ? f.dueTime.value : null, isExam: f.isExam.checked,
      notes: f.notes.value.trim(), scheduledBlock,
    };
    m.close();
    if (task) undoToast('Task updated', store.updateTask(task.id, fields));
    else { store.addTask(fields); toast('Task created'); }
  });
}

export function openScheduleTask(task) {
  const now = new Date();
  const day = task.dueDate && parseDateKey(task.dueDate) >= startOfDay(now) ? parseDateKey(task.dueDate) : startOfDay(now);
  const startMin = sameDay(day, now) ? Math.min(22 * 60, Math.ceil((minutesOfDay(now) + 1) / 60) * 60) : 16 * 60;
  const m = openModal({
    title: 'Schedule task',
    className: 'modal--sm',
    body: `<form class="form" id="sched-form">
      <p class="muted">Block time on your calendar for <strong>${esc(task.title)}</strong>.</p>
      <div class="row row--wrap">
        <label class="field"><span>Date</span><input type="date" name="date" value="${toDateKey(day)}" required autofocus></label>
        <label class="field"><span>Start</span><input type="time" name="start" value="${hm(startMin)}" step="300" required></label>
        <label class="field"><span>Duration</span><select name="dur">${[30, 45, 60, 90, 120, 180].map((d) => `<option value="${d}" ${d === 60 ? 'selected' : ''}>${d < 60 ? d + ' min' : d / 60 + ' h'}</option>`).join('')}</select></label>
      </div></form>`,
    footer: '<button type="button" class="btn" data-act="cancel">Cancel</button><button type="submit" form="sched-form" class="btn btn--primary">Schedule</button>',
  });
  const f = m.el.querySelector('form');
  m.el.querySelector('[data-act="cancel"]').addEventListener('click', () => m.close());
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = parseDateKey(f.date.value);
    const s = parseHM(f.start.value);
    if (!d || s == null) return;
    const start = atMinutes(d, s);
    const end = new Date(start.getTime() + (+f.dur.value) * 60000);
    m.close();
    undoToast('Task scheduled', store.updateTask(task.id, { scheduledBlock: { start: toLocalISO(start), end: toLocalISO(end) } }));
    const v = api.getState().view;
    api.navigate(start, v === 'day' || v === 'week' ? v : 'week');
  });
}

const PRIO_RANK = { high: 0, medium: 1, low: 2 };
const collapsedGroups = new Set(['done']);

/** Render the right-hand Tasks panel. Event handlers are delegated (bound once). */
export function renderTasksPanel(el) {
  const sort = store.settings.taskSort;
  const todayKey = toDateKey(new Date());
  const tasks = [...store.data.tasks];
  const dueKey = (t) => (t.dueDate ? t.dueDate + (t.dueTime || '99:99') : '9999');
  tasks.sort((a, b) => (sort === 'priority'
    ? PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || dueKey(a).localeCompare(dueKey(b))
    : dueKey(a).localeCompare(dueKey(b)) || PRIO_RANK[a.priority] - PRIO_RANK[b.priority]));
  const groups = { overdue: [], today: [], upcoming: [], nodate: [], done: [] };
  for (const t of tasks) {
    if (t.completed) groups.done.push(t);
    else if (!t.dueDate) groups.nodate.push(t);
    else if (t.dueDate < todayKey) groups.overdue.push(t);
    else if (t.dueDate === todayKey) groups.today.push(t);
    else groups.upcoming.push(t);
  }
  const item = (t) => {
    const cls = store.cls(t.classId);
    const due = t.dueDate ? parseDateKey(t.dueDate) : null;
    const dueText = due ? `${relDay(due)}${t.dueTime ? ' ' + fmtTime(atMinutes(due, parseHM(t.dueTime))) : ''}` : '';
    const blk = t.scheduledBlock ? parseLocal(t.scheduledBlock.start) : null;
    return `<li class="task prio-${t.priority} ${t.completed ? 'is-done' : ''}" data-task-id="${esc(t.id)}">
      <span class="task-drag" data-drag-task title="Drag onto the calendar to time-block" aria-hidden="true">${icon('drag')}</span>
      <label class="task-check"><input type="checkbox" ${t.completed ? 'checked' : ''} aria-label="${t.completed ? 'Mark not done' : 'Mark complete'}: ${esc(t.title)}"><span class="checkmark">${icon('check')}</span></label>
      <div class="task-main">
        <button type="button" class="task-title" data-act="edit-task"><span class="task-title-text">${esc(t.title)}</span>${t.isExam ? ` <span class="badge badge--exam badge--xs">${icon('flag')} Exam</span>` : ''}</button>
        <div class="task-meta">
          ${cls ? `<span class="class-chip" style="--c:${esc(cls.color)}"><i></i>${esc(cls.name)}</span>` : ''}
          ${dueText ? `<span class="task-due ${t.dueDate < todayKey && !t.completed ? 'is-overdue' : ''}">${icon('clock')}${esc(dueText)}</span>` : ''}
          <span class="prio prio--${t.priority}" title="Priority">${icon('flag')}${t.priority[0].toUpperCase() + t.priority.slice(1)}</span>
          ${blk ? `<span class="task-block">${icon('cal')}${esc(relDay(blk))} ${esc(fmtTime(blk))}</span>` : ''}
        </div>
      </div>
      <div class="task-actions">
        <button type="button" class="icon-btn icon-btn--sm" data-act="schedule-task" aria-label="Schedule ${esc(t.title)}" title="Schedule (time-block)">${icon('cal')}</button>
        <button type="button" class="icon-btn icon-btn--sm" data-act="delete-task" aria-label="Delete ${esc(t.title)}" title="Delete">${icon('trash')}</button>
      </div>
    </li>`;
  };
  const section = (key, label, list) => list.length ? `
    <details class="task-group task-group--${key}" data-group="${key}" ${collapsedGroups.has(key) ? '' : 'open'}>
      <summary><span>${label}</span><span class="count">${list.length}</span></summary>
      <ul class="task-list">${list.map(item).join('')}</ul>
    </details>` : '';
  const listHtml = section('overdue', 'Overdue', groups.overdue) + section('today', 'Today', groups.today)
    + section('upcoming', 'Upcoming', groups.upcoming) + section('nodate', 'No date', groups.nodate)
    + section('done', 'Completed', groups.done);
  el.querySelector('.task-groups').innerHTML = listHtml || `<div class="empty-small">${icon('tasks', 'empty-ic')}<p>No tasks yet.</p><p class="muted">Add one above — try “Lab report due Friday”.</p></div>`;
  el.querySelector('select[name="taskSort"]').value = sort;
}

export function initTasksPanel(el, { onStartDrag }) {
  el.innerHTML = `
    <div class="panel-head">
      <h2 id="tasks-heading">Tasks</h2>
      <label class="sort"><span class="sr-only">Sort tasks by</span>
        <select name="taskSort"><option value="due">By due date</option><option value="priority">By priority</option></select></label>
      <button type="button" class="icon-btn" data-act="close-tasks" aria-label="Close tasks panel">${icon('close')}</button>
    </div>
    <form class="task-add" autocomplete="off">
      <input name="t" placeholder="Add a task — “Essay due Dec 20”" aria-label="New task (natural language due dates work)">
      <button type="submit" class="icon-btn icon-btn--primary" aria-label="Add task">${icon('plus')}</button>
    </form>
    <div class="task-groups"></div>`;
  el.querySelector('select[name="taskSort"]').addEventListener('change', (e) => store.updateSettings({ taskSort: e.target.value }));
  el.querySelector('.task-add').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = e.target.t;
    const text = input.value.trim();
    if (!text) return;
    const r = parseQuickAdd(text, { weekStart: store.settings.weekStart });
    const dueDate = r.dueDate || (r.start ? toDateKey(r.start) : null);
    const dueTime = r.dueTime || (r.start && !r.allDay ? hm(minutesOfDay(r.start)) : null);
    store.addTask({ title: r.title || text, dueDate, dueTime, isExam: r.isExam, priority: r.isExam ? 'high' : 'medium' });
    input.value = '';
    toast(`Task added${dueDate ? ' · due ' + relDay(parseDateKey(dueDate)) : ''}`);
  });
  // <details> "toggle" does not bubble, so listen in the capture phase.
  el.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.dataset && d.dataset.group) { if (d.open) collapsedGroups.delete(d.dataset.group); else collapsedGroups.add(d.dataset.group); }
  }, true);
  el.addEventListener('change', (e) => {
    if (!e.target.matches('.task-check input')) return;
    const li = e.target.closest('[data-task-id]');
    const id = li.dataset.taskId;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (e.target.checked) {
      li.classList.add('is-completing');
      setTimeout(() => { store.toggleTask(id); }, reduce ? 0 : 420);
    } else store.toggleTask(id);
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const li = b.closest('[data-task-id]');
    const t = li && store.task(li.dataset.taskId);
    if (b.dataset.act === 'edit-task' && t) openTaskEditor(t);
    if (b.dataset.act === 'schedule-task' && t) openScheduleTask(t);
    if (b.dataset.act === 'delete-task' && t) undoToast('Task moved to trash', store.deleteTask(t.id));
    if (b.dataset.act === 'close-tasks') api.toggleTasks && api.toggleTasks(false);
  });
  el.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-drag-task]');
    if (!h) return;
    const li = h.closest('[data-task-id]');
    const t = store.task(li.dataset.taskId);
    if (t) onStartDrag(e, t);
  });
}

// ---------------------------------------------------------------------------
// Class manager
// ---------------------------------------------------------------------------
const CLASS_COLORS = ['#4F7DF3', '#13A3A3', '#D9603B', '#8E6BDF', '#2BAE66', '#E8505B', '#C2861A', '#D6458F', '#5B6B7F'];

export function openClassManager(editId = null) {
  const m = openModal({ title: 'Classes', className: 'modal--wide modal--classes', body: '<div class="classes-layout"><div class="classes-list"></div><div class="classes-form"></div></div>' });
  const listEl = m.el.querySelector('.classes-list');
  const formEl = m.el.querySelector('.classes-form');
  let current = editId;

  const renderList = () => {
    const cs = store.data.classes;
    listEl.innerHTML = `
      <button type="button" class="btn btn--primary btn--block" data-act="new">${icon('plus')} Add class</button>
      <ul class="class-rows">${cs.map((c) => `<li><button type="button" class="class-row ${c.id === current ? 'is-active' : ''}" data-id="${esc(c.id)}">
        <span class="dot" style="--c:${esc(c.color)}"></span><span class="class-row-text"><strong>${esc(c.name)}</strong>
        <small>${esc(c.daysOfWeek.map((d) => WEEKDAY_SHORT[WEEKDAY_CODES.indexOf(d)]).join(' '))} · ${esc(fmtTime(atMinutes(new Date(), parseHM(c.startTime))))}${c.room ? ' · ' + esc(c.room) : ''}</small></span></button></li>`).join('')}</ul>
      ${cs.length ? '' : '<p class="muted empty-note">No classes yet. Add your first class to fill your week automatically.</p>'}`;
  };

  const renderForm = () => {
    const c = store.cls(current) || null;
    const ws = startOfWeek(new Date(), store.settings.weekStart);
    const v = c || {
      name: '', teacher: '', room: '', color: CLASS_COLORS[store.data.classes.length % CLASS_COLORS.length],
      daysOfWeek: [], startTime: '09:00', endTime: '09:50', termStart: toDateKey(ws), termEnd: toDateKey(addDays(ws, 7 * 20 - 1)), calendarId: 'cal-classes',
    };
    const dayOrder = [...Array(7)].map((_, i) => (i + store.settings.weekStart) % 7);
    formEl.innerHTML = `
      <form class="form" id="class-form" novalidate>
        <h3 class="form-title">${c ? 'Edit class' : 'New class'}</h3>
        <label class="field"><span>Class name</span><input name="name" value="${esc(v.name)}" required maxlength="80" placeholder="e.g. Chemistry" autocomplete="off"></label>
        <div class="row row--wrap">
          <label class="field"><span>Teacher</span><input name="teacher" value="${esc(v.teacher)}" maxlength="80" placeholder="e.g. Mr. Lee" autocomplete="off"></label>
          <label class="field"><span>Room</span><input name="room" value="${esc(v.room)}" maxlength="40" placeholder="e.g. 204" autocomplete="off"></label>
        </div>
        <div class="field"><span id="days-label">Days</span>
          <div class="weekday-picker" role="group" aria-labelledby="days-label">
            ${dayOrder.map((i) => `<label class="daychip"><input type="checkbox" name="days" value="${WEEKDAY_CODES[i]}" ${v.daysOfWeek.includes(WEEKDAY_CODES[i]) ? 'checked' : ''}><span title="${WEEKDAY_LONG[i]}">${WEEKDAY_SHORT[i].slice(0, 2)}</span></label>`).join('')}
          </div></div>
        <div class="row row--wrap">
          <label class="field"><span>Starts</span><input type="time" name="startTime" value="${esc(v.startTime)}" step="300" required></label>
          <label class="field"><span>Ends</span><input type="time" name="endTime" value="${esc(v.endTime)}" step="300" required></label>
        </div>
        <div class="row row--wrap">
          <label class="field"><span>Term start</span><input type="date" name="termStart" value="${esc(v.termStart)}" required></label>
          <label class="field"><span>Term end</span><input type="date" name="termEnd" value="${esc(v.termEnd)}" required></label>
        </div>
        <div class="row row--wrap">
          <label class="field"><span>Color</span><span class="color-row">${CLASS_COLORS.map((col) => `<label class="swatch-radio"><input type="radio" name="color" value="${col}" ${col.toLowerCase() === v.color.toLowerCase() ? 'checked' : ''}><span style="--c:${col}" title="${col}"></span><span class="sr-only">${col}</span></label>`).join('')}
            <input type="color" name="customColor" value="${esc(v.color)}" aria-label="Custom color"></span></label>
          <label class="field"><span>Calendar</span><select name="calendarId">${store.data.calendars.map((cal) => `<option value="${esc(cal.id)}" ${cal.id === v.calendarId ? 'selected' : ''}>${esc(cal.name)}</option>`).join('')}</select></label>
        </div>
        ${c ? '<p class="hint">Changing days, times or term dates updates this class from today onward; past classes stay as they were.</p>' : ''}
        <p class="form-error" role="alert" hidden></p>
        <div class="form-actions">
          ${c ? `<button type="button" class="btn btn--danger-ghost" data-act="delete">${icon('trash')} Delete class</button>` : ''}
          <span class="spacer"></span>
          <button type="submit" class="btn btn--primary">${c ? 'Save changes' : 'Add class'}</button>
        </div>
      </form>`;
    const f = formEl.querySelector('form');
    const custom = f.customColor;
    f.addEventListener('change', (e) => {
      if (e.target.name === 'color') custom.value = e.target.value;
      if (e.target.name === 'customColor') f.querySelectorAll('input[name="color"]').forEach((r) => { r.checked = false; });
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = f.querySelector('.form-error');
      const fail = (msg) => { err.textContent = msg; err.hidden = false; };
      const days = [...f.querySelectorAll('input[name="days"]:checked')].map((x) => x.value);
      const name = f.name.value.trim();
      if (!name) return fail('Please enter a class name.');
      if (!days.length) return fail('Pick at least one day.');
      if ((parseHM(f.endTime.value) ?? 0) <= (parseHM(f.startTime.value) ?? 0)) return fail('The class must end after it starts.');
      if (!f.termStart.value || !f.termEnd.value || f.termEnd.value < f.termStart.value) return fail('The term must end after it starts.');
      const checked = f.querySelector('input[name="color"]:checked');
      const data = {
        id: c ? c.id : undefined, name, teacher: f.teacher.value.trim(), room: f.room.value.trim(),
        color: checked ? checked.value : custom.value, daysOfWeek: days, startTime: f.startTime.value, endTime: f.endTime.value,
        termStart: f.termStart.value, termEnd: f.termEnd.value, calendarId: f.calendarId.value,
      };
      const res = store.saveClass(data);
      if (!c) {
        const added = store.data.classes[store.data.classes.length - 1];
        current = added.id;
        undoToast(`Added ${name}`, res);
      } else {
        undoToast(`Updated ${name}`, res);
      }
      renderList();
      renderForm();
    });
    const del = f.querySelector('[data-act="delete"]');
    if (del) {
      del.addEventListener('click', async () => {
        const ok = await confirmDialog(`Delete “${c.name}” and all of its class sessions? You can restore it from Trash.`, { title: 'Delete class', ok: 'Delete', danger: true });
        if (!ok) return;
        undoToast(`${c.name} moved to trash`, store.deleteClass(c.id));
        current = null;
        renderList();
        renderForm();
      });
    }
  };

  listEl.addEventListener('click', (e) => {
    const row = e.target.closest('.class-row');
    if (row) { current = row.dataset.id; renderList(); renderForm(); formEl.querySelector('input[name="name"]').focus(); }
    if (e.target.closest('[data-act="new"]')) { current = null; renderList(); renderForm(); formEl.querySelector('input[name="name"]').focus(); }
  });
  renderList();
  renderForm();
  formEl.querySelector('input[name="name"]').focus();
}

// ---------------------------------------------------------------------------
// Settings, data (import/export), shortcuts
// ---------------------------------------------------------------------------
export function openSettings() {
  const s = store.settings;
  const notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
  const m = openModal({
    title: 'Settings',
    body: `<form class="form settings-form">
      <label class="field"><span>Theme</span><select name="theme">
        <option value="" ${!s.theme ? 'selected' : ''}>Match system</option>
        <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option>
        <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option></select></label>
      <label class="field"><span>Default view</span><select name="defaultView">
        ${['day', 'week', 'month', 'year', 'agenda'].map((v) => `<option value="${v}" ${s.defaultView === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select></label>
      <label class="field"><span>Week starts on</span><select name="weekStart">
        <option value="0" ${s.weekStart === 0 ? 'selected' : ''}>Sunday</option><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>Monday</option></select></label>
      <label class="field"><span>Clock</span><select name="clock24">
        <option value="0" ${!s.clock24 ? 'selected' : ''}>12-hour (1:30pm)</option><option value="1" ${s.clock24 ? 'selected' : ''}>24-hour (13:30)</option></select></label>
      <label class="field"><span>Default reminder for new events</span><select name="defaultReminder">
        <option value="-1" ${!s.defaultReminder && s.defaultReminder !== 0 ? 'selected' : ''}>None</option>
        ${REMINDER_OPTIONS.map((r) => `<option value="${r}" ${s.defaultReminder === r ? 'selected' : ''}>${fmtReminder(r)}</option>`).join('')}</select></label>
      <fieldset class="fieldset"><legend>${icon('bell')} Reminders</legend>
        <label class="check"><input type="checkbox" name="remindersEnabled" ${s.remindersEnabled ? 'checked' : ''}><span>Desktop notifications</span></label>
        <p class="hint">${icon('info')} Reminders only fire while this page is open in a browser tab. An in-app alert is always shown as a fallback.
          ${notifState === 'denied' ? '<br><strong>Notifications are blocked for this site in your browser settings.</strong>' : ''}
          ${notifState === 'unsupported' ? '<br>This browser does not support notifications.' : ''}</p>
      </fieldset>
    </form>`,
  });
  m.el.querySelector('form').addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'theme') { store.updateSettings({ theme: t.value || null }); api.applyTheme && api.applyTheme(); }
    if (t.name === 'defaultView') store.updateSettings({ defaultView: t.value });
    if (t.name === 'weekStart') store.updateSettings({ weekStart: +t.value });
    if (t.name === 'clock24') store.updateSettings({ clock24: t.value === '1' });
    if (t.name === 'defaultReminder') store.updateSettings({ defaultReminder: +t.value < 0 ? null : +t.value });
    if (t.name === 'remindersEnabled') {
      if (t.checked) { await enableReminders(store, toast); t.checked = store.settings.remindersEnabled; }
      else store.updateSettings({ remindersEnabled: false });
    }
  });
}

function pickFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files[0] || null));
    input.click();
  });
}

function readText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

export function openDataDialog() {
  const m = openModal({
    title: 'Import & export',
    body: `<div class="data-grid">
      <section class="data-card"><h3>${icon('download')} Full backup (.json)</h3>
        <p class="muted">Everything: calendars, classes, events, tasks, trash and settings.</p>
        <div class="row row--wrap"><button type="button" class="btn" data-act="export-json">${icon('download')} Export backup</button>
        <button type="button" class="btn" data-act="import-json">${icon('upload')} Restore backup…</button></div></section>
      <section class="data-card"><h3>${icon('cal')} Calendar file (.ics)</h3>
        <p class="muted">Works with Google Calendar, Apple Calendar and Outlook. Tasks are not included.</p>
        <div class="row row--wrap"><button type="button" class="btn" data-act="export-ics">${icon('download')} Export .ics</button>
        <button type="button" class="btn" data-act="import-ics">${icon('upload')} Import .ics…</button></div></section>
      <section class="data-card"><h3>${icon('sparkle')} Sample data</h3>
        <p class="muted">Adds four example classes, tasks, an exam and club meetings around this week.</p>
        <button type="button" class="btn" data-act="sample">Load sample data</button></section>
      <section class="data-card data-card--danger"><h3>${icon('trash')} Erase everything</h3>
        <p class="muted">Removes all calendars, classes, events and tasks from this browser. Export a backup first.</p>
        <button type="button" class="btn btn--danger-ghost" data-act="reset">Erase all data…</button></section>
    </div>`,
    className: 'modal--wide',
  });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const stamp = toDateKey(new Date());
    try {
      if (act === 'export-json') {
        downloadFile(`schoolcal-backup-${stamp}.json`, JSON.stringify(store.exportJSON(), null, 2), 'application/json');
        toast('Backup downloaded');
      }
      if (act === 'export-ics') {
        if (!store.data.events.length) { toast('There are no events to export yet.'); return; }
        downloadFile(`schoolcal-${stamp}.ics`, exportICS(store.data.events, store.data.calendars), 'text/calendar;charset=utf-8');
        toast(`Exported ${store.data.events.length} event${store.data.events.length === 1 ? '' : 's'}`);
      }
      if (act === 'import-json') {
        const file = await pickFile('.json,application/json');
        if (!file) return;
        let obj;
        try { obj = JSON.parse(await readText(file)); } catch (_) { toast('That file is not valid JSON.', { type: 'error' }); return; }
        const data = obj && obj.data ? obj.data : obj;
        if (!data || !Array.isArray(data.events) || !Array.isArray(data.calendars)) { toast('That file is not a SchoolCal backup.', { type: 'error' }); return; }
        const mode = await choiceDialog('Restore backup', [
          { value: 'merge', label: 'Merge with my current data (newer edits win)' },
          { value: 'replace', label: 'Replace all my current data' },
        ], { ok: 'Restore', message: `${data.events.length} events, ${(data.classes || []).length} classes, ${(data.tasks || []).length} tasks found.` });
        if (!mode) return;
        undoToast(mode === 'replace' ? 'Backup restored (replaced)' : 'Backup merged', store.importJSON(obj, mode));
        api.applyTheme && api.applyTheme();
        m.close();
      }
      if (act === 'import-ics') {
        const file = await pickFile('.ics,text/calendar');
        if (!file) return;
        const { events, newCalendars, warnings } = importICS(await readText(file), store.data.calendars);
        if (!events.length) { toast('No events were found in that file.'); return; }
        const res = store.importEvents(events, newCalendars);
        undoToast(`Imported ${res.added} new and ${res.updated} updated event${res.added + res.updated === 1 ? '' : 's'}`, res);
        for (const w of warnings) toast(w, { timeout: 9000 });
        m.close();
      }
      if (act === 'sample') {
        undoToast('Sample data loaded', store.loadSample());
        m.close();
        api.navigate(new Date(), 'week');
      }
      if (act === 'reset') {
        const ok = await confirmDialog('This permanently erases all your calendars, classes, events, tasks and trash in this browser.', { title: 'Erase all data?', ok: 'Erase everything', danger: true });
        if (!ok) return;
        undoToast('All data erased', store.resetAll());
        m.close();
      }
    } catch (err) {
      toast(err && err.message ? err.message : 'Something went wrong.', { type: 'error' });
    }
  });
}

export function openShortcuts() {
  const rows = [
    ['C', 'Create event'], ['T', 'Go to today'], ['D', 'Day view'], ['W', 'Week view'], ['M', 'Month view'],
    ['Y', 'Year view'], ['A', 'Agenda view'], ['N / J', 'Next period'], ['P / K', 'Previous period'],
    ['/', 'Search'], ['Delete / Backspace', 'Delete selected event'], ['Esc', 'Close dialog or popover'], ['?', 'Show this help'],
  ];
  openModal({
    title: 'Keyboard shortcuts',
    className: 'modal--sm',
    body: `<table class="kbd-table"><tbody>${rows.map(([k, d]) => `<tr><td>${k.split(' / ').map((x) => `<kbd>${esc(x)}</kbd>`).join(' or ')}</td><td>${esc(d)}</td></tr>`).join('')}</tbody></table>
      <p class="hint">Shortcuts are ignored while you are typing in a text field.</p>`,
  });
}

// ---------------------------------------------------------------------------
// Left sidebar: mini calendar, classes, calendars
// ---------------------------------------------------------------------------
let miniMonth = null;
export function setMiniMonth(d) { miniMonth = startOfMonth(d); }

export function renderSidebar(el, state) {
  if (!miniMonth) miniMonth = startOfMonth(state.date);
  const ws = store.settings.weekStart;
  const gridStart = startOfWeek(miniMonth, ws);
  const gridEnd = addDays(gridStart, 42);
  const busy = new Set();
  for (const o of store.occurrences(gridStart, gridEnd)) {
    for (let d = startOfDay(o.start); d < o.end || sameDay(d, o.start); d = addDays(d, 1)) {
      busy.add(toDateKey(d));
      if (d >= gridEnd) break;
    }
  }
  for (const t of store.tasksDue(gridStart, gridEnd)) if (!t.completed) busy.add(t.dueDate);
  const today = startOfDay(new Date());
  const selStart = state.rangeStart;
  const selEnd = state.rangeEnd;
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    const key = toDateKey(d);
    const cls = [
      'mini-day',
      d.getMonth() !== miniMonth.getMonth() ? 'is-other' : '',
      sameDay(d, today) ? 'is-today' : '',
      selStart && d >= selStart && d < selEnd && ['day', 'week'].includes(state.view) ? 'is-in-range' : '',
      sameDay(d, state.date) ? 'is-selected' : '',
      busy.has(key) ? 'has-items' : '',
    ].join(' ');
    cells += `<button type="button" class="${cls}" data-mini-date="${key}" aria-label="${esc(fmtDateLong(d))}${busy.has(key) ? ', has events' : ''}" ${sameDay(d, today) ? 'aria-current="date"' : ''}>${d.getDate()}</button>`;
  }
  const dows = [...Array(7)].map((_, i) => `<span aria-hidden="true">${WEEKDAY_SHORT[(i + ws) % 7][0]}</span>`).join('');
  const cals = store.data.calendars;
  const classes = store.data.classes;
  const trashN = store.data.trash.length;
  el.innerHTML = `
    <button type="button" class="btn btn--create" data-act="create">${icon('plus')}<span>Create</span></button>
    <section class="mini" aria-label="Mini calendar">
      <div class="mini-head">
        <span class="mini-title">${MONTH_LONG[miniMonth.getMonth()]} ${miniMonth.getFullYear()}</span>
        <button type="button" class="icon-btn icon-btn--sm" data-act="mini-prev" aria-label="Previous month">${icon('left')}</button>
        <button type="button" class="icon-btn icon-btn--sm" data-act="mini-next" aria-label="Next month">${icon('right')}</button>
      </div>
      <div class="mini-dows">${dows}</div>
      <div class="mini-grid">${cells}</div>
    </section>
    <section class="side-sec" aria-labelledby="side-classes">
      <div class="side-head"><h3 id="side-classes">My classes</h3>
        <button type="button" class="icon-btn icon-btn--sm" data-act="classes" aria-label="Manage classes" title="Manage classes">${icon('edit')}</button></div>
      ${classes.length ? `<ul class="side-list">${classes.map((c) => `<li><button type="button" class="side-class" data-class-id="${esc(c.id)}"><span class="dot" style="--c:${esc(c.color)}"></span><span class="side-class-name">${esc(c.name)}</span>${c.room ? `<small>${esc(c.room)}</small>` : ''}</button></li>`).join('')}</ul>`
    : `<button type="button" class="btn btn--ghost btn--block btn--dashed" data-act="classes">${icon('plus')} Add your first class</button>`}
    </section>
    <section class="side-sec" aria-labelledby="side-cals">
      <div class="side-head"><h3 id="side-cals">My calendars</h3>
        <button type="button" class="icon-btn icon-btn--sm" data-act="new-cal" aria-label="New calendar" title="New calendar">${icon('plus')}</button></div>
      <ul class="side-list cal-list">${cals.map((c) => `
        <li class="cal-item" data-cal-id="${esc(c.id)}">
          <label class="cal-check" style="--c:${esc(c.color)}"><input type="checkbox" ${c.visible ? 'checked' : ''} data-act="cal-vis"><span class="box">${icon('check')}</span><span class="cal-name">${esc(c.name)}</span></label>
          <span class="cal-tools">
            <label class="icon-btn icon-btn--sm color-pick" title="Change color"><input type="color" value="${esc(c.color)}" data-act="cal-color" aria-label="Color for ${esc(c.name)}"><span class="color-dot" style="--c:${esc(c.color)}"></span></label>
            <button type="button" class="icon-btn icon-btn--sm" data-act="cal-rename" aria-label="Rename ${esc(c.name)}" title="Rename">${icon('edit')}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-act="cal-delete" aria-label="Delete ${esc(c.name)}" title="Delete">${icon('trash')}</button>
          </span>
        </li>`).join('')}</ul>
      <button type="button" class="btn btn--ghost btn--block btn--sm" data-act="new-cal">${icon('plus')} New calendar</button>
    </section>
    <section class="side-sec side-links">
      <button type="button" class="side-link" data-act="trash">${icon('trash')}<span>Trash</span>${trashN ? `<span class="count">${trashN}</span>` : ''}</button>
      <button type="button" class="side-link" data-act="data">${icon('download')}<span>Import & export</span></button>
      <button type="button" class="side-link" data-act="shortcuts">${icon('keyboard')}<span>Keyboard shortcuts</span></button>
      <button type="button" class="side-link side-link--narrow" data-act="settings">${icon('gear')}<span>Settings</span></button>
      <button type="button" class="side-link side-link--narrow" data-act="theme">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}<span>${document.documentElement.dataset.theme === 'dark' ? 'Light theme' : 'Dark theme'}</span></button>
    </section>
    <p class="side-note">${icon('bell')} Reminders only fire while this page is open.</p>`;
}

export function initSidebar(el, { onCreate, getState }) {
  el.addEventListener('click', async (e) => {
    const mini = e.target.closest('[data-mini-date]');
    if (mini) {
      const d = parseDateKey(mini.dataset.miniDate);
      miniMonth = startOfMonth(d);
      const v = getState().view;
      api.navigate(d, ['trash', 'search'].includes(v) ? store.settings.defaultView : undefined);
      api.closeDrawers && api.closeDrawers();
      return;
    }
    const cls = e.target.closest('[data-class-id]');
    if (cls) { openClassManager(cls.dataset.classId); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const item = b.closest('[data-cal-id]');
    const cal = item && store.calendar(item.dataset.calId);
    if (act === 'create') { onCreate(); api.closeDrawers && api.closeDrawers(); }
    if (act === 'mini-prev' || act === 'mini-next') {
      miniMonth = addMonths(miniMonth, act === 'mini-prev' ? -1 : 1);
      renderSidebar(el, getState());
      el.querySelector(`[data-act="${act}"]`).focus();
    }
    if (act === 'classes') openClassManager();
    if (act === 'trash') { api.navigate(undefined, 'trash'); api.closeDrawers && api.closeDrawers(); }
    if (act === 'data') openDataDialog();
    if (act === 'shortcuts') openShortcuts();
    if (act === 'settings') openSettings();
    if (act === 'theme') { api.toggleTheme && api.toggleTheme(); el.querySelector('[data-act="theme"]')?.focus(); }
    if (act === 'new-cal') {
      const name = await promptDialog('New calendar', '', { ok: 'Create' });
      if (name) { store.addCalendar(name, CLASS_COLORS[store.data.calendars.length % CLASS_COLORS.length]); toast(`Created “${name}”`); }
    }
    if (act === 'cal-rename' && cal) {
      const name = await promptDialog('Rename calendar', cal.name);
      if (name) store.updateCalendar(cal.id, { name });
    }
    if (act === 'cal-delete' && cal) {
      if (store.data.calendars.length <= 1) { toast('You need at least one calendar.'); return; }
      const ok = await confirmDialog(`Delete “${cal.name}” and all of its events? You can restore it from Trash.`, { title: 'Delete calendar', ok: 'Delete', danger: true });
      if (ok) undoToast(`“${cal.name}” moved to trash`, store.deleteCalendar(cal.id));
    }
  });
  el.addEventListener('change', (e) => {
    const item = e.target.closest('[data-cal-id]');
    if (!item) return;
    if (e.target.dataset.act === 'cal-vis') store.updateCalendar(item.dataset.calId, { visible: e.target.checked });
    if (e.target.dataset.act === 'cal-color') store.updateCalendar(item.dataset.calId, { color: e.target.value });
  });
  // Live colour preview while the picker is open, without saving every tick.
  el.addEventListener('input', (e) => {
    if (e.target.dataset.act === 'cal-color') {
      const dot = e.target.parentElement.querySelector('.color-dot');
      if (dot) dot.style.setProperty('--c', e.target.value);
    }
  });
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------
export function isTyping(el) {
  if (!el) return false;
  const tag = el.tagName;
  return el.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT'
    || (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range'].includes(el.type));
}

export function bindShortcuts(map) {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (closePopover()) { e.preventDefault(); return; }
      if (map.Escape) map.Escape(e);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTyping(e.target)) return;
    if (document.querySelector('dialog[open]')) return;
    const fn = map[e.key] || map[e.key.toLowerCase()];
    if (fn) { e.preventDefault(); fn(e); }
  });
}
