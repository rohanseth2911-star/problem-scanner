// views.js — pure renderers for Day, Week, Month, Year, Agenda (+ Trash, Search).
// Each renderer writes HTML into `root` and returns { occMap } so the
// interaction layer can map a data-key back to its occurrence.

import {
  addDays, startOfDay, startOfWeek, startOfMonth, sameDay, diffDays, toDateKey, parseDateKey,
  minutesOfDay, atMinutes, parseHM, expandEvent, describeRule, daysInMonth, MS_DAY,
  WEEKDAY_SHORT, MONTH_SHORT, MONTH_LONG,
} from './recurrence.js';
import {
  esc, icon, fmtTime, fmtTimeRange, fmtDateLong, fmtDateShort, relDay, countdown, textOn, highlight,
} from './ui.js';

export const HOUR_H = 48;           // px per hour in Day/Week grids (keep in sync with --hour-h)
const MIN_EVENT_MIN = 20;           // minimum visual duration so short events stay clickable

const isAllDayish = (o) => o.allDay || o.end - o.start >= MS_DAY;

function occLabel(o) {
  const parts = [o.title, o.allDay ? 'all day' : `${fmtTime(o.start)} to ${fmtTime(o.end)}`, fmtDateLong(o.start)];
  if (o.location) parts.push(o.location);
  if (o.isExam) parts.push('exam');
  if (o.type === 'focus') parts.push('focus time');
  if (o.kind === 'task') parts.push('task time block');
  if (o.recurring) parts.push('repeating');
  return parts.join(', ');
}

function badges(o, { compact = false } = {}) {
  let s = '';
  if (o.isExam) s += `<span class="badge badge--exam badge--xs" title="Exam">${icon('flag')}${compact ? '' : 'Exam'}</span>`;
  if (o.kind === 'task') s += `<span class="evt-ic" title="Task">${icon('tasks')}</span>`;
  if (o.type === 'focus') s += `<span class="evt-ic" title="Focus time">${icon('focus')}</span>`;
  if (o.recurring && !compact) s += `<span class="evt-ic evt-ic--muted" title="Repeats">${icon('repeat')}</span>`;
  return s;
}

/**
 * Overlap layout, as in Google Calendar.
 *  1. Sort by start (longer first on ties).
 *  2. Walk the list building "clusters": runs of events connected by overlap.
 *     A cluster closes when the next event starts after every event in it ended.
 *  3. Inside a cluster, greedily place each event in the first column whose
 *     last event has already ended; otherwise open a new column.
 *  4. Every event in the cluster gets width 1/N (N = columns in its cluster),
 *     then expands rightwards across columns that have nothing overlapping it.
 */
export function layoutColumns(items) {
  const sorted = [...items].sort((a, b) => a.s - b.s || (b.e - a.e));
  let cluster = [];
  let clusterEnd = -Infinity;
  const finish = () => {
    if (!cluster.length) return;
    const cols = [];
    for (const it of cluster) {
      let placed = false;
      for (let c = 0; c < cols.length; c++) {
        if (cols[c][cols[c].length - 1].e <= it.s) { cols[c].push(it); it.col = c; placed = true; break; }
      }
      if (!placed) { cols.push([it]); it.col = cols.length - 1; }
    }
    const n = cols.length;
    for (const it of cluster) {
      it.cols = n;
      let span = 1;
      for (let c = it.col + 1; c < n; c++) {
        if (cols[c].some((o) => o.s < it.e && o.e > it.s)) break;
        span++;
      }
      it.span = span;
    }
    cluster = [];
    clusterEnd = -Infinity;
  };
  for (const it of sorted) {
    if (it.s >= clusterEnd) finish();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  finish();
  return sorted;
}

function chipStyle(o) {
  return `--c:${esc(o.color)};--fg:${textOn(o.color)}`;
}

function allDayChip(o, dayKey, ctx) {
  const cls = ['chip', 'chip--allday', o.type === 'focus' ? 'is-focus' : '', ctx.selectedKey === o.key ? 'is-selected' : ''].join(' ');
  const contL = o.start < parseDateKey(dayKey);
  return `<div class="${cls}" data-key="${esc(o.key)}" data-chip-date="${dayKey}" style="${chipStyle(o)}" role="button" tabindex="0" aria-label="${esc(occLabel(o))}">${contL ? '<span class="chip-cont" aria-hidden="true">‹</span>' : ''}${badges(o, { compact: true })}<span class="chip-title">${esc(o.title)}</span></div>`;
}

function dueTaskChip(t, ctx) {
  const color = ctx.store.taskColor(t);
  return `<button type="button" class="chip chip--due ${t.completed ? 'is-done' : ''}" data-action="open-task" data-task-id="${esc(t.id)}" style="--c:${esc(color)}" aria-label="Task due: ${esc(t.title)}${t.completed ? ', completed' : ''}">${icon(t.completed ? 'check' : 'tasks')}<span class="chip-title">${esc(t.title)}</span>${t.isExam ? `<span class="badge badge--exam badge--xs">${icon('flag')}</span>` : ''}</button>`;
}

// ---------------------------------------------------------------------------
// Day / Week
// ---------------------------------------------------------------------------
function renderTimeGrid(root, ctx, days) {
  const { store } = ctx;
  const rs = days[0];
  const re = addDays(days[days.length - 1], 1);
  const occs = store.occurrences(rs, re);
  const due = store.tasksDue(rs, re);
  const occMap = new Map(occs.map((o) => [o.key, o]));
  const allDay = occs.filter(isAllDayish);
  const timed = occs.filter((o) => !isAllDayish(o));
  const today = startOfDay(new Date());
  const now = new Date();

  const heads = days.map((d) => {
    const isToday = sameDay(d, today);
    return `<div class="tg-dayhead ${isToday ? 'is-today' : ''} ${d.getDay() === 0 || d.getDay() === 6 ? 'is-weekend' : ''}">
      <button type="button" class="tg-daybtn" data-action="goto-day" data-date="${toDateKey(d)}" aria-label="${esc(fmtDateLong(d))}" ${isToday ? 'aria-current="date"' : ''}>
        <span class="dow">${WEEKDAY_SHORT[d.getDay()]}</span><span class="dnum">${d.getDate()}</span></button></div>`;
  }).join('');

  const alldayCells = days.map((d) => {
    const key = toDateKey(d);
    const next = addDays(d, 1);
    const items = allDay.filter((o) => o.start < next && o.end > d);
    const tasks = due.filter((t) => t.dueDate === key);
    return `<div class="tg-allday-cell" data-drop-date="${key}" data-allday-date="${key}">${items.map((o) => allDayChip(o, key, ctx)).join('')}${tasks.map((t) => dueTaskChip(t, ctx)).join('')}</div>`;
  }).join('');

  const hours = [...Array(24)].map((_, h) => `<div class="tg-hour"><span>${h === 0 ? '' : esc(fmtTime(atMinutes(today, h * 60)))}</span></div>`).join('');

  const cols = days.map((d) => {
    const key = toDateKey(d);
    const next = addDays(d, 1);
    // Clip each timed occurrence to this day (events may cross midnight).
    const segs = timed.filter((o) => o.start < next && o.end > d).map((o) => {
      const s = o.start < d ? 0 : minutesOfDay(o.start);
      const e = o.end >= next ? 1440 : minutesOfDay(o.end) || 1440;
      return { o, s, e: Math.max(e, s + MIN_EVENT_MIN), realE: e, tail: o.end <= next, head: o.start >= d };
    });
    layoutColumns(segs);
    const blocks = segs.map((g) => {
      const o = g.o;
      const top = (g.s / 60) * HOUR_H;
      const height = Math.max(((g.e - g.s) / 60) * HOUR_H - 2, 14);
      const left = (g.col / g.cols) * 100;
      const width = (g.span / g.cols) * 100;
      const short = g.realE - g.s <= 35;
      const cls = [
        'evt', o.type === 'focus' ? 'evt--focus' : '', o.kind === 'task' ? 'evt--task' : '',
        o.completed ? 'is-done' : '', short ? 'evt--short' : '', ctx.selectedKey === o.key ? 'is-selected' : '',
        o.end < now ? 'is-past' : '',
      ].join(' ');
      return `<div class="${cls}" data-key="${esc(o.key)}" role="button" tabindex="0" aria-label="${esc(occLabel(o))}"
        style="top:${top}px;height:${height}px;left:calc(${left}% + 1px);width:calc(${width}% - ${g.col + g.span < g.cols ? 3 : 6}px);${chipStyle(o)}">
        <div class="evt-inner">
          <div class="evt-title">${badges(o, { compact: short })}<span>${esc(o.title)}</span>${short ? `<span class="evt-time-inline">, ${esc(fmtTime(o.start))}</span>` : ''}</div>
          ${short ? '' : `<div class="evt-time">${esc(fmtTimeRange(o.start, o.end))}</div>`}
          ${!short && o.location ? `<div class="evt-loc">${esc(o.location)}</div>` : ''}
        </div>
        ${g.tail ? '<div class="evt-resize" data-resize aria-hidden="true"></div>' : ''}
      </div>`;
    }).join('');
    const isToday = sameDay(d, today);
    const nowLine = isToday ? `<div class="now-line" style="top:${(minutesOfDay(now) / 60) * HOUR_H}px" aria-hidden="true"></div>` : '';
    return `<div class="tg-col ${isToday ? 'is-today' : ''} ${d.getDay() === 0 || d.getDay() === 6 ? 'is-weekend' : ''}" data-date="${key}" aria-label="${esc(fmtDateLong(d))}">${blocks}${nowLine}</div>`;
  }).join('');

  const hasAllDay = allDay.length || due.length;
  root.innerHTML = `
    <div class="tg ${days.length === 1 ? 'tg--day' : 'tg--week'}" style="--days:${days.length};--hour-h:${HOUR_H}px">
      <div class="tg-scroll" tabindex="-1">
        <div class="tg-header">
          <div class="tg-corner"></div>
          ${heads}
          <div class="tg-allday-label ${hasAllDay ? '' : 'is-empty'}">All day</div>
          ${alldayCells}
        </div>
        <div class="tg-body">
          <div class="tg-gutter" aria-hidden="true">${hours}</div>
          <div class="tg-cols">${cols}</div>
        </div>
      </div>
    </div>`;
  return { occMap };
}

/** Move the red current-time line without a full re-render. */
export function updateNowLine(root) {
  const now = new Date();
  const key = toDateKey(now);
  root.querySelectorAll('.now-line').forEach((l) => {
    if (l.parentElement.dataset.date !== key) l.remove();
    else l.style.top = `${(minutesOfDay(now) / 60) * HOUR_H}px`;
  });
  const col = root.querySelector(`.tg-col[data-date="${key}"]`);
  if (col && !col.querySelector('.now-line')) {
    col.insertAdjacentHTML('beforeend', `<div class="now-line" style="top:${(minutesOfDay(now) / 60) * HOUR_H}px" aria-hidden="true"></div>`);
  }
}

// ---------------------------------------------------------------------------
// Month
// ---------------------------------------------------------------------------
function renderMonth(root, ctx) {
  const { store, date } = ctx;
  const ws = store.settings.weekStart;
  const ms = startOfMonth(date);
  const gridStart = startOfWeek(ms, ws);
  const weeks = Math.ceil((diffDays(gridStart, ms) + daysInMonth(ms.getFullYear(), ms.getMonth())) / 7);
  const gridEnd = addDays(gridStart, weeks * 7);
  const occs = store.occurrences(gridStart, gridEnd);
  const due = store.tasksDue(gridStart, gridEnd);
  const occMap = new Map(occs.map((o) => [o.key, o]));
  const today = startOfDay(new Date());
  const avail = (root.clientHeight || window.innerHeight - 140) - 28;
  const cellH = avail / weeks;
  const maxItems = Math.max(1, Math.min(8, Math.floor((cellH - 30) / 21)));

  const dows = [...Array(7)].map((_, i) => `<div class="month-dow">${WEEKDAY_SHORT[(i + ws) % 7]}</div>`).join('');
  let cells = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(gridStart, i);
    const key = toDateKey(d);
    const next = addDays(d, 1);
    const items = occs.filter((o) => o.start < next && o.end > d).sort((a, b) => {
      const A = isAllDayish(a) ? 0 : 1;
      const B = isAllDayish(b) ? 0 : 1;
      return A - B || a.start - b.start || (b.end - b.start) - (a.end - a.start);
    });
    const tasks = due.filter((t) => t.dueDate === key);
    const total = items.length + tasks.length;
    const limit = total > maxItems ? maxItems - 1 : maxItems;
    let html = '';
    let shown = 0;
    for (const o of items) {
      if (shown >= limit) break;
      shown++;
      if (isAllDayish(o)) html += allDayChip(o, key, ctx);
      else {
        html += `<div class="chip chip--timed ${o.type === 'focus' ? 'is-focus' : ''} ${o.kind === 'task' ? 'is-task' : ''} ${ctx.selectedKey === o.key ? 'is-selected' : ''}" data-key="${esc(o.key)}" data-chip-date="${key}" style="${chipStyle(o)}" role="button" tabindex="0" aria-label="${esc(occLabel(o))}">
          <i class="chip-dot" aria-hidden="true"></i><span class="chip-time">${esc(fmtTime(o.start))}</span>${badges(o, { compact: true })}<span class="chip-title">${esc(o.title)}</span></div>`;
      }
    }
    for (const t of tasks) {
      if (shown >= limit) break;
      shown++;
      html += dueTaskChip(t, ctx);
    }
    const more = total - shown;
    const isToday = sameDay(d, today);
    cells += `<div class="mcell ${d.getMonth() !== ms.getMonth() ? 'is-other' : ''} ${isToday ? 'is-today' : ''} ${d.getDay() === 0 || d.getDay() === 6 ? 'is-weekend' : ''}" data-drop-date="${key}" data-cell-date="${key}">
      <button type="button" class="mcell-num" data-action="goto-day" data-date="${key}" aria-label="${esc(fmtDateLong(d))}${total ? `, ${total} item${total === 1 ? '' : 's'}` : ''}" ${isToday ? 'aria-current="date"' : ''}>${d.getDate() === 1 ? MONTH_SHORT[d.getMonth()] + ' ' : ''}${d.getDate()}</button>
      <div class="mcell-items">${html}</div>
      ${more > 0 ? `<button type="button" class="mcell-more" data-action="goto-day" data-date="${key}">+${more} more</button>` : ''}
    </div>`;
  }
  root.innerHTML = `<div class="month" style="--weeks:${weeks}"><div class="month-dows">${dows}</div><div class="month-grid">${cells}</div></div>`;
  return { occMap };
}

// ---------------------------------------------------------------------------
// Year
// ---------------------------------------------------------------------------
function renderYear(root, ctx) {
  const { store, date } = ctx;
  const ws = store.settings.weekStart;
  const y = date.getFullYear();
  const ys = new Date(y, 0, 1);
  const ye = new Date(y + 1, 0, 1);
  const counts = new Map();
  const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
  for (const o of store.occurrences(ys, ye)) {
    let d = startOfDay(o.start < ys ? ys : o.start);
    let guard = 0;
    do { bump(toDateKey(d)); d = addDays(d, 1); } while (d < o.end && d < ye && guard++ < 400);
  }
  for (const t of store.tasksDue(ys, ye)) if (!t.completed) bump(t.dueDate);
  const today = startOfDay(new Date());
  let months = '';
  for (let m = 0; m < 12; m++) {
    const first = new Date(y, m, 1);
    const start = startOfWeek(first, ws);
    let cells = '';
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i);
      if (d.getMonth() !== m) { cells += '<span class="yday is-blank" aria-hidden="true"></span>'; continue; }
      const key = toDateKey(d);
      const n = counts.get(key) || 0;
      const lvl = n === 0 ? 0 : n < 2 ? 1 : n < 4 ? 2 : 3;
      cells += `<button type="button" class="yday lvl-${lvl} ${sameDay(d, today) ? 'is-today' : ''}" data-action="goto-day" data-date="${key}" aria-label="${esc(fmtDateLong(d))}${n ? `, ${n} item${n === 1 ? '' : 's'}` : ''}">${d.getDate()}</button>`;
    }
    months += `<section class="ymonth"><button type="button" class="ymonth-title" data-action="goto-month" data-date="${toDateKey(first)}">${MONTH_LONG[m]}</button>
      <div class="ydows" aria-hidden="true">${[...Array(7)].map((_, i) => `<span>${WEEKDAY_SHORT[(i + ws) % 7][0]}</span>`).join('')}</div>
      <div class="ygrid">${cells}</div></section>`;
  }
  root.innerHTML = `<div class="year"><div class="year-grid">${months}</div>
    <p class="year-legend"><span>Fewer</span><i class="yday lvl-0"></i><i class="yday lvl-1"></i><i class="yday lvl-2"></i><i class="yday lvl-3"></i><span>More</span></p></div>`;
  return { occMap: new Map() };
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------
function agendaRow(o, ctx) {
  const cls = ctx.store.cls(o.classId);
  const sub = [o.location, cls && cls.name !== o.title ? cls.name : '', cls && cls.teacher].filter(Boolean).join(' · ');
  return `<li class="ag-item ${ctx.selectedKey === o.key ? 'is-selected' : ''} ${o.type === 'focus' ? 'is-focus' : ''}" data-key="${esc(o.key)}" data-action="open-occ" role="button" tabindex="0" aria-label="${esc(occLabel(o))}">
    <span class="ag-time">${o.allDay || isAllDayish(o) ? 'All day' : esc(fmtTimeRange(o.start, o.end))}</span>
    <span class="ag-dot" style="--c:${esc(o.color)}" aria-hidden="true"></span>
    <span class="ag-main"><span class="ag-title">${esc(o.title)} ${badges(o)}${o.isExam ? `<span class="countdown">${esc(countdown(o.start))}</span>` : ''}</span>
    ${sub ? `<span class="ag-sub">${esc(sub)}</span>` : ''}</span></li>`;
}

function agendaTaskRow(t, ctx) {
  const cls = ctx.store.cls(t.classId);
  const due = parseDateKey(t.dueDate);
  return `<li class="ag-item ag-task ${t.completed ? 'is-done' : ''}">
    <span class="ag-time">${t.dueTime ? 'Due ' + esc(fmtTime(atMinutes(due, parseHM(t.dueTime)))) : 'Due'}</span>
    <label class="task-check task-check--sm"><input type="checkbox" data-action="toggle-task" data-task-id="${esc(t.id)}" ${t.completed ? 'checked' : ''} aria-label="Complete ${esc(t.title)}"><span class="checkmark">${icon('check')}</span></label>
    <button type="button" class="ag-main ag-main--btn" data-action="open-task" data-task-id="${esc(t.id)}"><span class="ag-title"><span class="task-title-text">${esc(t.title)}</span> ${t.isExam ? `<span class="badge badge--exam badge--xs">${icon('flag')}Exam</span><span class="countdown">${esc(countdown(due))}</span>` : ''}</span>
    ${cls ? `<span class="ag-sub"><span class="class-chip" style="--c:${esc(cls.color)}"><i></i>${esc(cls.name)}</span> · ${t.priority} priority</span>` : `<span class="ag-sub">${t.priority} priority</span>`}</button></li>`;
}

function renderAgenda(root, ctx) {
  const { store } = ctx;
  const start = startOfDay(ctx.date);
  const days = ctx.agendaDays || 30;
  const end = addDays(start, days);
  const occs = store.occurrences(start, end);
  const due = store.tasksDue(start, end);
  const occMap = new Map(occs.map((o) => [o.key, o]));
  const today = startOfDay(new Date());

  // Upcoming exams strip (next 90 days from today), with countdowns.
  const exStart = today;
  const exEnd = addDays(today, 90);
  const exams = [
    ...store.occurrences(exStart, exEnd).filter((o) => o.isExam).map((o) => ({ title: o.title, date: o.start, color: o.color, key: o.key })),
    ...store.tasksDue(exStart, exEnd).filter((t) => t.isExam && !t.completed).map((t) => ({ title: t.title, date: parseDateKey(t.dueDate), color: store.taskColor(t), taskId: t.id })),
  ].sort((a, b) => a.date - b.date).slice(0, 6);
  for (const e of store.occurrences(exStart, exEnd)) if (e.isExam) occMap.set(e.key, e);

  let list = '';
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const key = toDateKey(d);
    const next = addDays(d, 1);
    const items = occs.filter((o) => o.start < next && o.end > d);
    const tasks = due.filter((t) => t.dueDate === key);
    if (!items.length && !tasks.length) continue;
    const isToday = sameDay(d, today);
    list += `<section class="ag-day ${isToday ? 'is-today' : ''}">
      <h3 class="ag-date"><button type="button" data-action="goto-day" data-date="${key}"><span class="ag-dnum">${d.getDate()}</span><span class="ag-dmeta"><span>${MONTH_SHORT[d.getMonth()]}, ${WEEKDAY_SHORT[d.getDay()]}</span>${isToday ? '<span class="ag-today">Today</span>' : diffDays(today, d) === 1 ? '<span class="ag-today">Tomorrow</span>' : ''}</span></button></h3>
      <ul class="ag-items">${items.map((o) => agendaRow(o, ctx)).join('')}${tasks.map((t) => agendaTaskRow(t, ctx)).join('')}</ul></section>`;
  }
  root.innerHTML = `<div class="agenda">
    ${exams.length ? `<section class="exam-strip" aria-label="Upcoming exams"><h2>${icon('flag')} Upcoming exams</h2><ul>${exams.map((e) => `
      <li><button type="button" class="exam-card" style="--c:${esc(e.color)}" ${e.key ? `data-action="open-occ" data-key="${esc(e.key)}"` : `data-action="open-task" data-task-id="${esc(e.taskId)}"`}>
        <span class="exam-count">${esc(countdown(e.date))}</span><span class="exam-title">${esc(e.title)}</span><span class="exam-date">${esc(fmtDateShort(e.date))}</span></button></li>`).join('')}</ul></section>` : ''}
    ${list || `<div class="empty-state">${icon('cal', 'empty-ic')}<h2>Nothing scheduled</h2><p>No events or tasks in the next ${days} days.</p><button type="button" class="btn btn--primary" data-action="create">${icon('plus')} Create event</button></div>`}
    <div class="ag-more"><button type="button" class="btn" data-action="agenda-more">Show ${days >= 360 ? 'more' : 'the next 30 days'}</button></div>
  </div>`;
  return { occMap };
}

// ---------------------------------------------------------------------------
// Trash
// ---------------------------------------------------------------------------
function renderTrash(root, ctx) {
  const items = [...ctx.store.data.trash].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  const kinds = { event: ['cal', 'Event'], task: ['tasks', 'Task'], class: ['book', 'Class'], calendar: ['cal', 'Calendar'] };
  const name = (x) => x.item.title || x.item.name || '(untitled)';
  const detail = (x) => {
    if (x.kind === 'class') return `${(x.related && x.related.events || []).length} class series`;
    if (x.kind === 'calendar') return `${(x.related && x.related.events || []).length} events`;
    if (x.kind === 'event') return x.item.recurrence ? describeRule(x.item.recurrence, x.item.start) : fmtDateShort(new Date(x.item.start.slice(0, 10) + 'T00:00'));
    return x.item.dueDate ? `Due ${x.item.dueDate}` : '';
  };
  root.innerHTML = `<div class="list-view trash">
    <header class="list-head"><div><h2>${icon('trash')} Trash</h2><p class="muted">Deleted items are removed forever after 30 days.</p></div>
      ${items.length ? `<button type="button" class="btn btn--danger-ghost" data-action="empty-trash">Empty trash</button>` : ''}</header>
    ${items.length ? `<ul class="trash-list">${items.map((x) => {
      const left = Math.max(0, 30 - Math.floor((Date.now() - new Date(x.deletedAt).getTime()) / MS_DAY));
      const [ic, label] = kinds[x.kind] || ['info', x.kind];
      return `<li class="trash-item"><span class="trash-ic">${icon(ic)}</span>
        <div class="trash-main"><strong>${esc(name(x))}</strong><small>${label}${detail(x) ? ' · ' + esc(detail(x)) : ''} · deleted ${esc(relDay(startOfDay(new Date(x.deletedAt))))} · ${left} day${left === 1 ? '' : 's'} left</small></div>
        <div class="trash-actions"><button type="button" class="btn btn--sm" data-action="restore" data-id="${esc(x.id)}">${icon('restore')} Restore</button>
        <button type="button" class="btn btn--sm btn--danger-ghost" data-action="purge" data-id="${esc(x.id)}">Delete forever</button></div></li>`;
    }).join('')}</ul>` : `<div class="empty-state">${icon('trash', 'empty-ic')}<h2>Trash is empty</h2><p>Deleted events, tasks, classes and calendars appear here.</p></div>`}
  </div>`;
  return { occMap: new Map() };
}

// ---------------------------------------------------------------------------
// Search results
// ---------------------------------------------------------------------------
function renderSearch(root, ctx) {
  const { store } = ctx;
  const q = ctx.query.trim();
  const res = store.search(q);
  const today = startOfDay(new Date());
  const occMap = new Map();
  // Show each matching event at its next occurrence (or most recent past one).
  const rows = [];
  for (const ev of res.events) {
    let occ = expandEvent(ev, today, addDays(today, 730))[0];
    if (!occ) {
      const past = expandEvent(ev, addDays(today, -730), today);
      occ = past[past.length - 1];
    }
    if (!occ) continue;
    const ov = occ.override || {};
    const cal = store.calendar(ev.calendarId);
    const cls = store.cls(ev.classId);
    const key = `${ev.id}|${occ.origDate || ''}`;
    rows.push({ ev, occ, key, title: ov.title ?? ev.title, cal, cls, location: ov.location ?? ev.location, description: ov.description ?? ev.description });
  }
  rows.sort((a, b) => a.occ.start - b.occ.start);
  const groups = new Map();
  for (const r of rows) {
    const k = toDateKey(r.occ.start);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const snippet = (text) => {
    if (!text) return '';
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return '';
    const s = Math.max(0, i - 30);
    return (s ? '…' : '') + highlight(text.slice(s, i + q.length + 50), q) + (i + q.length + 50 < text.length ? '…' : '');
  };
  const evHtml = [...groups.entries()].map(([k, list]) => {
    const d = parseDateKey(k);
    return `<section class="ag-day"><h3 class="ag-date"><button type="button" data-action="goto-day" data-date="${k}"><span class="ag-dnum">${d.getDate()}</span><span class="ag-dmeta"><span>${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}, ${WEEKDAY_SHORT[d.getDay()]}</span></span></button></h3>
      <ul class="ag-items">${list.map((r) => {
        const color = store.colorFor(r.ev);
        const sub = [r.location && highlight(r.location, q), r.cls && highlight([r.cls.name !== r.title && r.cls.name, r.cls.teacher, r.cls.room && 'Room ' + r.cls.room].filter(Boolean).join(' · '), q), r.cal && highlight(r.cal.name, q)].filter(Boolean).join(' · ');
        const sn = snippet(r.description);
        return `<li class="ag-item" data-action="search-goto" data-date="${k}" data-key="${esc(r.key)}" role="button" tabindex="0">
          <span class="ag-time">${r.ev.allDay ? 'All day' : esc(fmtTimeRange(r.occ.start, r.occ.end))}</span>
          <span class="ag-dot" style="--c:${esc(color)}" aria-hidden="true"></span>
          <span class="ag-main"><span class="ag-title">${highlight(r.title, q)}${r.ev.recurrence ? ` <span class="evt-ic evt-ic--muted" title="Repeats">${icon('repeat')}</span>` : ''}</span>
          ${sub ? `<span class="ag-sub">${sub}</span>` : ''}${sn ? `<span class="ag-sub ag-snippet">${sn}</span>` : ''}</span></li>`;
      }).join('')}</ul></section>`;
  }).join('');
  const clsHtml = res.classes.map((c) => `<li class="ag-item" data-action="open-class" data-class-id="${esc(c.id)}" role="button" tabindex="0">
      <span class="ag-time">Class</span><span class="ag-dot" style="--c:${esc(c.color)}" aria-hidden="true"></span>
      <span class="ag-main"><span class="ag-title">${highlight(c.name, q)}</span><span class="ag-sub">${[c.teacher && highlight(c.teacher, q), c.room && 'Room ' + highlight(c.room, q)].filter(Boolean).join(' · ')}</span></span></li>`).join('');
  const taskHtml = res.tasks.map((t) => {
    const cls = store.cls(t.classId);
    return `<li class="ag-item ${t.completed ? 'is-done' : ''}" data-action="open-task" data-task-id="${esc(t.id)}" role="button" tabindex="0">
      <span class="ag-time">${t.dueDate ? esc(relDay(parseDateKey(t.dueDate))) : 'No date'}</span><span class="ag-dot" style="--c:${esc(store.taskColor(t))}" aria-hidden="true"></span>
      <span class="ag-main"><span class="ag-title">${icon('tasks')} <span class="task-title-text">${highlight(t.title, q)}</span></span><span class="ag-sub">${cls ? highlight(cls.name, q) + ' · ' : ''}${t.priority} priority${t.notes ? ' · ' + snippet(t.notes) : ''}</span></span></li>`;
  }).join('');
  const total = rows.length + res.classes.length + res.tasks.length;
  root.innerHTML = `<div class="list-view search-view agenda">
    <header class="list-head"><div><h2>${icon('search')} Results for “${esc(q)}”</h2><p class="muted">${total} match${total === 1 ? '' : 'es'} in events, classes and tasks</p></div>
      <button type="button" class="btn" data-action="clear-search">Clear search</button></header>
    ${evHtml ? `<h3 class="search-sec">Events</h3>${evHtml}` : ''}
    ${clsHtml ? `<h3 class="search-sec">Classes</h3><ul class="ag-items ag-items--flat">${clsHtml}</ul>` : ''}
    ${taskHtml ? `<h3 class="search-sec">Tasks</h3><ul class="ag-items ag-items--flat">${taskHtml}</ul>` : ''}
    ${total ? '' : `<div class="empty-state">${icon('search', 'empty-ic')}<h2>No matches</h2><p>Try a class name, teacher, room or location.</p></div>`}
  </div>`;
  return { occMap };
}

// ---------------------------------------------------------------------------

export function viewRange(view, date, weekStart) {
  if (view === 'day') return [startOfDay(date), addDays(startOfDay(date), 1)];
  if (view === 'week') { const s = startOfWeek(date, weekStart); return [s, addDays(s, 7)]; }
  if (view === 'month') { const s = startOfMonth(date); return [s, new Date(s.getFullYear(), s.getMonth() + 1, 1)]; }
  if (view === 'year') return [new Date(date.getFullYear(), 0, 1), new Date(date.getFullYear() + 1, 0, 1)];
  return [startOfDay(date), addDays(startOfDay(date), 30)];
}

export function periodLabel(view, date, weekStart, short = false) {
  if (view === 'day') return short ? fmtDateShort(date) : fmtDateLong(date);
  if (view === 'week') {
    const s = startOfWeek(date, weekStart);
    const e = addDays(s, 6);
    const M = short ? MONTH_SHORT : MONTH_LONG;
    if (s.getMonth() === e.getMonth()) return `${M[s.getMonth()]} ${s.getDate()} – ${e.getDate()}${short ? '' : `, ${e.getFullYear()}`}`;
    if (short) return `${MONTH_SHORT[s.getMonth()]} ${s.getDate()} – ${MONTH_SHORT[e.getMonth()]} ${e.getDate()}`;
    if (s.getFullYear() === e.getFullYear()) return `${MONTH_SHORT[s.getMonth()]} ${s.getDate()} – ${MONTH_SHORT[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
    return `${MONTH_SHORT[s.getMonth()]} ${s.getDate()}, ${s.getFullYear()} – ${MONTH_SHORT[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
  }
  if (view === 'month') return `${(short ? MONTH_SHORT : MONTH_LONG)[date.getMonth()]} ${date.getFullYear()}`;
  if (view === 'year') return String(date.getFullYear());
  if (view === 'agenda') return short ? `From ${MONTH_SHORT[date.getMonth()]} ${date.getDate()}` : `From ${fmtDateShort(date)}, ${date.getFullYear()}`;
  if (view === 'trash') return 'Trash';
  if (view === 'search') return 'Search';
  return '';
}

export function renderView(root, ctx) {
  switch (ctx.view) {
    case 'day': return renderTimeGrid(root, ctx, [startOfDay(ctx.date)]);
    case 'week': {
      const s = startOfWeek(ctx.date, ctx.store.settings.weekStart);
      return renderTimeGrid(root, ctx, [...Array(7)].map((_, i) => addDays(s, i)));
    }
    case 'month': return renderMonth(root, ctx);
    case 'year': return renderYear(root, ctx);
    case 'agenda': return renderAgenda(root, ctx);
    case 'trash': return renderTrash(root, ctx);
    case 'search': return renderSearch(root, ctx);
    default: return renderTimeGrid(root, ctx, [startOfDay(ctx.date)]);
  }
}

export function onboardingHTML() {
  return `<section class="onboarding" aria-labelledby="onb-title">
    <div class="onb-art" aria-hidden="true">${icon('book')}</div>
    <div class="onb-text"><h2 id="onb-title">Welcome! Let’s set up your week.</h2>
      <p>Add your first class and it will fill in every week of the term automatically. Or explore with sample data first.</p></div>
    <div class="onb-actions">
      <button type="button" class="btn btn--primary" data-action="onb-class">${icon('plus')} Add your first class</button>
      <button type="button" class="btn" data-action="onb-sample">${icon('sparkle')} Load sample data</button>
      <button type="button" class="btn btn--ghost" data-action="onb-dismiss">Start empty</button>
    </div></section>`;
}

