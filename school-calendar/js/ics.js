// ics.js — iCalendar (RFC 5545) export and import, hand-written.

import {
  parseLocal, toDateKey, parseDateKey, addDays, pad, WEEKDAY_CODES, isOccurrenceDate,
} from './recurrence.js';
import { uid } from './store.js';

const PRODID = '-//SchoolCal//School Calendar Planner 1.0//EN';
const UID_DOMAIN = '@schoolcal.app';

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Escape a TEXT value: backslash, semicolon, comma and newlines (RFC 5545 §3.3.11). */
export function escapeText(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

export function unescapeText(s) {
  return String(s ?? '').replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
}

/**
 * Fold a content line to at most 75 *octets* per physical line (RFC 5545
 * §3.1). Continuation lines start with a single space, which counts toward the
 * 75. We measure UTF-8 bytes and never split inside a multi-byte character
 * (iterating by code point guarantees that).
 */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75; // first line: 75 octets; following lines: 74 + leading space
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      out.push(cur);
      cur = '';
      curBytes = 0;
      limit = 74;
    }
    cur += ch;
    curBytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const fmtDate = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const fmtLocalDateTime = (d) => `${fmtDate(d)}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const fmtUTC = (d) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

function rruleString(r) {
  const parts = [`FREQ=${r.freq.toUpperCase()}`];
  if (r.interval && r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.freq === 'weekly' && r.byWeekday && r.byWeekday.length) parts.push(`BYDAY=${r.byWeekday.join(',')}`);
  if (r.until) {
    // UNTIL must match DTSTART's value type. For floating DATE-TIME starts we
    // use the end of the until-day in floating local time.
    parts.push(`UNTIL=${r.until.replace(/-/g, '')}T235959`);
  } else if (r.count) {
    parts.push(`COUNT=${r.count}`);
  }
  return parts.join(';');
}

function rruleStringAllDay(r) {
  return rruleString({ ...r, until: null }) + (r.until ? `;UNTIL=${r.until.replace(/-/g, '')}` : '');
}

function dtProps(name, date, allDay) {
  return allDay ? `${name};VALUE=DATE:${fmtDate(date)}` : `${name}:${fmtLocalDateTime(date)}`;
}

function alarmLines(reminders, title) {
  const lines = [];
  for (const m of reminders || []) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`,
      `TRIGGER:-PT${Math.max(0, m)}M`, 'END:VALARM');
  }
  return lines;
}

/**
 * Build a VCALENDAR from events. Times are written as *floating local time*
 * (no TZID), which RFC 5545 permits and which needs no VTIMEZONE block;
 * X-WR-TIMEZONE tells Google Calendar which zone to interpret them in.
 */
export function exportICS(events, calendars, { name = 'School Calendar' } = {}) {
  const calName = (id) => (calendars.find((c) => c.id === id) || {}).name || '';
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { /* ignore */ }
  const stamp = fmtUTC(new Date());
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  if (tz) L.push(`X-WR-TIMEZONE:${tz}`);

  for (const ev of events) {
    const s = parseLocal(ev.start);
    let e = parseLocal(ev.end) || s;
    if (ev.allDay && e <= s) e = addDays(s, 1);
    const uidStr = ev.id + UID_DOMAIN;
    const common = (title, loc, desc, type, isExam) => {
      const out = [`SUMMARY:${escapeText(title)}`];
      if (loc) out.push(`LOCATION:${escapeText(loc)}`);
      if (desc) out.push(`DESCRIPTION:${escapeText(desc)}`);
      const cat = calName(ev.calendarId);
      if (cat) out.push(`CATEGORIES:${escapeText(cat)}`);
      if (type === 'focus') out.push('X-SCHOOLCAL-TYPE:focus');
      if (isExam) out.push('X-SCHOOLCAL-EXAM:TRUE');
      return out;
    };

    L.push('BEGIN:VEVENT', `UID:${uidStr}`, `DTSTAMP:${stamp}`,
      dtProps('DTSTART', s, ev.allDay), dtProps('DTEND', e, ev.allDay));
    if (ev.recurrence) {
      L.push(`RRULE:${ev.allDay ? rruleStringAllDay(ev.recurrence) : rruleString(ev.recurrence)}`);
      // EXDATE values must have the same type as DTSTART (date vs date-time).
      const ex = [...ev.exceptions].sort().map((k) => {
        const day = parseDateKey(k);
        return ev.allDay ? fmtDate(day) : fmtLocalDateTime(new Date(day.getFullYear(), day.getMonth(), day.getDate(), s.getHours(), s.getMinutes()));
      });
      if (ex.length) L.push(ev.allDay ? `EXDATE;VALUE=DATE:${ex.join(',')}` : `EXDATE:${ex.join(',')}`);
    }
    L.push(...common(ev.title, ev.location, ev.description, ev.type, ev.isExam));
    if (ev.createdAt) L.push(`CREATED:${fmtUTC(new Date(ev.createdAt))}`);
    if (ev.updatedAt) L.push(`LAST-MODIFIED:${fmtUTC(new Date(ev.updatedAt))}`);
    L.push(...alarmLines(ev.reminders, ev.title));
    L.push('END:VEVENT');

    // Per-occurrence edits become separate VEVENTs with RECURRENCE-ID.
    if (ev.recurrence) {
      for (const [key, ov] of Object.entries(ev.overrides || {})) {
        if (ev.exceptions.includes(key)) continue;
        const day = parseDateKey(key);
        const origStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), s.getHours(), s.getMinutes());
        const os = ov.start ? parseLocal(ov.start) : origStart;
        const oe = ov.end ? parseLocal(ov.end) : new Date(os.getTime() + (e - s));
        const allDay = ov.allDay !== undefined ? ov.allDay : ev.allDay;
        L.push('BEGIN:VEVENT', `UID:${uidStr}`, `DTSTAMP:${stamp}`,
          ev.allDay ? `RECURRENCE-ID;VALUE=DATE:${fmtDate(day)}` : `RECURRENCE-ID:${fmtLocalDateTime(origStart)}`,
          dtProps('DTSTART', os, allDay), dtProps('DTEND', oe, allDay),
          ...common(ov.title ?? ev.title, ov.location ?? ev.location, ov.description ?? ev.description, ov.type || ev.type, ov.isExam ?? ev.isExam),
          ...alarmLines(ov.reminders || ev.reminders, ov.title ?? ev.title),
          'END:VEVENT');
      }
    }
  }
  L.push('END:VCALENDAR');
  return L.map(foldLine).join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/** Unfold (CRLF/LF + space or tab) and split into logical content lines. */
function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter((l) => l.trim());
}

/** Parse "NAME;P1=V1;P2="a:b":VALUE" respecting quoted parameter values. */
function parseLine(line) {
  let i = 0;
  let inQuote = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ':' && !inQuote) break;
  }
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const segs = [];
  let cur = '';
  inQuote = false;
  for (const c of head) {
    if (c === '"') { inQuote = !inQuote; continue; }
    if (c === ';' && !inQuote) { segs.push(cur); cur = ''; continue; }
    cur += c;
  }
  segs.push(cur);
  const name = segs.shift().toUpperCase();
  const params = {};
  for (const s of segs) {
    const eq = s.indexOf('=');
    if (eq > 0) params[s.slice(0, eq).toUpperCase()] = s.slice(eq + 1);
  }
  return { name, params, value };
}

/** Offset (ms) of IANA zone `tz` at UTC instant `utcMs`, via Intl. */
function tzOffset(utcMs, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = {};
  for (const { type, value } of dtf.formatToParts(new Date(utcMs))) p[type] = value;
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUTC - utcMs;
}

/** Wall-clock time in zone `tz` → JS Date (local to this browser). */
function zonedToDate(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo, d, h, mi, s);
  let utc = guess - tzOffset(guess, tz);
  utc = guess - tzOffset(utc, tz); // second pass fixes DST edges
  return new Date(utc);
}

/** Parse a DATE or DATE-TIME property → { date: Date, allDay: bool }. */
function parseDT(value, params) {
  const v = value.trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2] - 1, +m[3]];
  if (!m[4] || params.VALUE === 'DATE') return { date: new Date(y, mo, d), allDay: true };
  const [h, mi, s] = [+m[4], +m[5], +(m[6] || 0)];
  if (m[7]) return { date: new Date(Date.UTC(y, mo, d, h, mi, s)), allDay: false };
  if (params.TZID) {
    const tz = params.TZID.replace(/^\/+/, '');
    try {
      return { date: zonedToDate(y, mo, d, h, mi, s, tz), allDay: false };
    } catch (_) { /* unknown zone (e.g. Windows names) → treat as floating */ }
  }
  return { date: new Date(y, mo, d, h, mi, s), allDay: false };
}

/** ISO 8601 duration ("PT1H30M", "-P1D", "P1W") → minutes. */
function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const mins = (+(m[2] || 0)) * 10080 + (+(m[3] || 0)) * 1440 + (+(m[4] || 0)) * 60 + (+(m[5] || 0)) + Math.round((+(m[6] || 0)) / 60);
  return m[1] === '-' ? -mins : mins;
}

function parseRRule(v, dtstart) {
  const o = {};
  for (const part of v.split(';')) {
    const [k, val] = part.split('=');
    if (k && val !== undefined) o[k.toUpperCase()] = val;
  }
  const freq = (o.FREQ || '').toLowerCase();
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) return { rule: null, lossy: true };
  let lossy = false;
  const r = { freq, interval: Math.max(1, parseInt(o.INTERVAL, 10) || 1), byWeekday: [], until: null, count: null };
  if (o.BYDAY) {
    const codes = o.BYDAY.split(',').map((x) => x.trim().toUpperCase());
    if (freq === 'weekly') r.byWeekday = codes.map((c) => c.slice(-2)).filter((c) => WEEKDAY_CODES.includes(c));
    else lossy = true; // e.g. monthly "2nd Tuesday" → approximated as same date each month
  }
  if ((o.BYMONTHDAY && dtstart && +o.BYMONTHDAY !== dtstart.getDate()) || o.BYSETPOS || (o.BYMONTH && freq !== 'yearly')) lossy = true;
  if (o.UNTIL) {
    const u = parseDT(o.UNTIL, {});
    if (u) r.until = toDateKey(u.date);
  }
  if (o.COUNT) r.count = parseInt(o.COUNT, 10) || null;
  if (freq === 'weekly' && !r.byWeekday.length && dtstart) r.byWeekday = [WEEKDAY_CODES[dtstart.getDay()]];
  return { rule: r, lossy };
}

/**
 * Parse an .ics string into app events.
 * Returns { events, newCalendars, warnings }.
 *  - CATEGORIES (or X-WR-CALNAME) is matched against existing calendar names.
 *  - RECURRENCE-ID components become overrides on their master event; if
 *    STATUS:CANCELLED they become exceptions.
 */
export function importICS(text, calendars, { defaultCalendarId = 'cal-personal' } = {}) {
  const lines = unfold(text);
  if (!lines.length || !/^BEGIN:VCALENDAR/i.test(lines[0].trim())) {
    throw new Error('This does not look like an iCalendar (.ics) file.');
  }
  const warnings = new Set();
  const comps = [];
  const stack = [];
  let calName = '';
  for (const raw of lines) {
    const { name, params, value } = parseLine(raw);
    if (name === 'BEGIN') {
      const comp = { type: value.toUpperCase(), props: [], children: [] };
      if (stack.length) stack[stack.length - 1].children.push(comp);
      stack.push(comp);
      continue;
    }
    if (name === 'END') {
      const comp = stack.pop();
      if (comp && comp.type === 'VEVENT') comps.push(comp);
      continue;
    }
    const top = stack[stack.length - 1];
    if (!top) continue;
    if (top.type === 'VCALENDAR' && name === 'X-WR-CALNAME') calName = unescapeText(value);
    top.props.push({ name, params, value });
  }

  const byName = new Map(calendars.map((c) => [c.name.toLowerCase(), c.id]));
  const newCalendars = [];
  const palette = ['#2BAE66', '#E8505B', '#4F7DF3', '#9B6BDF', '#E9A23B', '#13A3A3'];
  const calendarFor = (cat) => {
    const nm = (cat || '').trim();
    if (!nm) return null;
    const hit = byName.get(nm.toLowerCase());
    if (hit) return hit;
    const id = uid('c');
    newCalendars.push({ id, name: nm, color: palette[newCalendars.length % palette.length], visible: true });
    byName.set(nm.toLowerCase(), id);
    return id;
  };
  const fallbackCal = calName && calendars.length ? (byName.get(calName.toLowerCase()) || defaultCalendarId) : defaultCalendarId;

  const masters = new Map();
  const instances = [];
  for (const comp of comps) {
    const get = (n) => comp.props.find((p) => p.name === n);
    const all = (n) => comp.props.filter((p) => p.name === n);
    const dtsP = get('DTSTART');
    if (!dtsP) continue;
    const dts = parseDT(dtsP.value, dtsP.params);
    if (!dts) continue;
    let end = null;
    const dteP = get('DTEND');
    const durP = get('DURATION');
    if (dteP) end = (parseDT(dteP.value, dteP.params) || {}).date || null;
    else if (durP) {
      const mins = parseDuration(durP.value);
      if (mins != null) end = new Date(dts.date.getTime() + mins * 60000);
    }
    if (!end) end = dts.allDay ? addDays(dts.date, 1) : new Date(dts.date.getTime() + 3600000);
    if (dts.allDay && end <= dts.date) end = addDays(dts.date, 1);

    const uidRaw = (get('UID') || {}).value || uid('ics');
    const id = uidRaw.endsWith(UID_DOMAIN) ? uidRaw.slice(0, -UID_DOMAIN.length) : 'ics-' + uidRaw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
    const catP = get('CATEGORIES');
    const firstCat = catP ? unescapeText(catP.value).split(',')[0] : '';
    const reminders = [];
    for (const al of comp.children.filter((c) => c.type === 'VALARM')) {
      const trig = al.props.find((p) => p.name === 'TRIGGER');
      if (trig && trig.params.VALUE !== 'DATE-TIME') {
        const mins = parseDuration(trig.value);
        if (mins != null && mins <= 0) reminders.push(-mins);
      }
    }
    const fmt = (d) => `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const ev = {
      id,
      title: unescapeText((get('SUMMARY') || {}).value || '(No title)'),
      calendarId: calendarFor(firstCat) || fallbackCal,
      start: fmt(dts.date),
      end: fmt(end),
      allDay: dts.allDay,
      location: unescapeText((get('LOCATION') || {}).value || ''),
      description: unescapeText((get('DESCRIPTION') || {}).value || ''),
      type: ((get('X-SCHOOLCAL-TYPE') || {}).value || '').toLowerCase() === 'focus' ? 'focus' : 'event',
      isExam: ((get('X-SCHOOLCAL-EXAM') || {}).value || '').toUpperCase() === 'TRUE',
      recurrence: null,
      exceptions: [],
      overrides: {},
      reminders: [...new Set(reminders)],
    };
    const recId = get('RECURRENCE-ID');
    if (recId) {
      const rd = parseDT(recId.value, recId.params);
      if (rd) {
        instances.push({ masterId: id, key: toDateKey(rd.date), ev, cancelled: ((get('STATUS') || {}).value || '').toUpperCase() === 'CANCELLED' });
      }
      continue;
    }
    const rr = get('RRULE');
    if (rr) {
      const { rule, lossy } = parseRRule(rr.value, dts.date);
      ev.recurrence = rule;
      if (lossy) warnings.add('Some complex repeat rules (like "2nd Tuesday of the month") were simplified.');
      for (const exP of all('EXDATE')) {
        for (const v of exP.value.split(',')) {
          const x = parseDT(v, exP.params);
          if (x) ev.exceptions.push(toDateKey(x.date));
        }
      }
    }
    if (get('RDATE')) warnings.add('Extra dates (RDATE) are not supported and were skipped.');
    masters.set(id, ev);
  }

  // Attach modified/cancelled instances to their master series.
  for (const inst of instances) {
    const master = masters.get(inst.masterId);
    if (!master || !master.recurrence) {
      if (!inst.cancelled) {
        inst.ev.id = `${inst.masterId}-${inst.key}`;
        masters.set(inst.ev.id, inst.ev);
      }
      continue;
    }
    if (inst.cancelled) {
      if (!master.exceptions.includes(inst.key)) master.exceptions.push(inst.key);
      continue;
    }
    if (!isOccurrenceDate(master, inst.key)) {
      inst.ev.id = `${inst.masterId}-${inst.key}`;
      masters.set(inst.ev.id, inst.ev);
      continue;
    }
    const ov = { start: inst.ev.start, end: inst.ev.end };
    if (inst.ev.title !== master.title) ov.title = inst.ev.title;
    if (inst.ev.location !== master.location) ov.location = inst.ev.location;
    if (inst.ev.description !== master.description) ov.description = inst.ev.description;
    if (inst.ev.allDay !== master.allDay) ov.allDay = inst.ev.allDay;
    master.overrides[inst.key] = ov;
  }

  return { events: [...masters.values()], newCalendars, warnings: [...warnings] };
}

export function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

