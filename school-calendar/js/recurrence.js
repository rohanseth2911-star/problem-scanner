// recurrence.js — date helpers + recurrence expansion.
//
// Conventions used throughout the app:
//   * A "date key" is a local calendar date string "YYYY-MM-DD".
//   * Event start/end are stored as *floating local time* strings
//     "YYYY-MM-DDTHH:mm" (no timezone suffix). They are always parsed with the
//     Date(y, m, d, h, min) constructor so they mean "wall-clock time here".
//   * All-day events store midnight starts and an *exclusive* end
//     (a one-day event on Dec 20 is 2026-12-20T00:00 → 2026-12-21T00:00),
//     which matches iCalendar DTEND;VALUE=DATE semantics.

export const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const MS_MIN = 60000;
export const MS_DAY = 86400000;

export const pad = (n) => String(n).padStart(2, '0');

export function toDateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key) {
  if (!key) return null;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(key);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3]);
}

export function toLocalISO(d) {
  return `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm[:ss]" as local wall-clock time. */
export function parseLocal(s) {
  if (s instanceof Date) return new Date(s.getTime());
  if (!s || typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s.trim());
  if (!m) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);

/** Add calendar days, preserving the local wall-clock time across DST. */
export function addDays(d, n) {
  const r = new Date(d.getTime());
  r.setDate(r.getDate() + n);
  return r;
}

export const addMinutes = (d, n) => new Date(d.getTime() + n * MS_MIN);

export function daysInMonth(y, m) {
  return new Date(y, m + 1, 0).getDate();
}

/** Add months, clamping the day (Jan 31 + 1 month → Feb 28/29). */
export function addMonths(d, n) {
  const y = d.getFullYear();
  const m = d.getMonth() + n;
  const target = new Date(y, m, 1, d.getHours(), d.getMinutes());
  target.setDate(Math.min(d.getDate(), daysInMonth(target.getFullYear(), target.getMonth())));
  return target;
}

export function startOfWeek(d, weekStart = 0) {
  const s = startOfDay(d);
  return addDays(s, -((s.getDay() - weekStart + 7) % 7));
}

/** Whole calendar days from a to b (b - a), immune to DST hour shifts. */
export function diffDays(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / MS_DAY);
}

export const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const minutesOfDay = (d) => d.getHours() * 60 + d.getMinutes();

/** Date at `min` minutes past local midnight of `day` (1440 rolls to next day). */
export function atMinutes(day, min) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(min / 60), Math.round(min % 60));
}

/** "10:30" → 630 */
export function parseHM(s) {
  const m = /^(\d{1,2}):(\d{2})/.exec(s || '');
  return m ? +m[1] * 60 + +m[2] : null;
}

/** 630 → "10:30" */
export const hm = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

export function weekdayIndex(code) {
  return WEEKDAY_CODES.indexOf(code);
}

/**
 * Shift weekday codes by n days (used when a whole weekly series is dragged
 * from Wednesday to Thursday: MO,WE → TU,TH).
 */
export function shiftWeekdays(codes, n) {
  const k = ((n % 7) + 7) % 7;
  return codes.map((c) => WEEKDAY_CODES[(weekdayIndex(c) + k) % 7]);
}

const MAX_ITERATIONS = 20000;

/**
 * Generator yielding every *original* start Date of a series, in ascending
 * order, honouring interval / byWeekday / until / count. Exceptions are NOT
 * removed here (per RFC 5545, EXDATEs still count toward COUNT).
 *
 * How each frequency is expanded:
 *   daily   — start + k·interval days.
 *   weekly  — weeks are anchored on the Monday of DTSTART's week (RFC default
 *             WKST=MO). For every interval-th week we emit each selected
 *             weekday in Monday→Sunday order, skipping any that fall before
 *             DTSTART. Without byWeekday the DTSTART weekday is used.
 *   monthly — same day-of-month every interval months. Months that lack the
 *             day (e.g. the 31st in April) are skipped, as RFC 5545 requires.
 *   yearly  — same month/day every interval years (Feb 29 only in leap years).
 */
export function* seriesStarts(ev) {
  const start = parseLocal(ev.start);
  if (!start) return;
  const r = ev.recurrence;
  if (!r || !r.freq) {
    yield start;
    return;
  }
  const interval = Math.max(1, parseInt(r.interval, 10) || 1);
  const until = r.until ? atMinutes(parseDateKey(r.until), 1440) : null; // inclusive whole day
  const count = r.count > 0 ? r.count : Infinity;
  const h = start.getHours();
  const mi = start.getMinutes();
  let emitted = 0;
  let guard = 0;

  // Returns false when the series is finished.
  const ok = (d) => {
    if (until && d >= until) return false;
    if (emitted >= count) return false;
    return true;
  };

  if (r.freq === 'daily') {
    for (let k = 0; guard++ < MAX_ITERATIONS * 5; k++) {
      const d = addDays(start, k * interval);
      if (!ok(d)) return;
      emitted++;
      yield d;
    }
  } else if (r.freq === 'weekly') {
    const codes = r.byWeekday && r.byWeekday.length ? r.byWeekday : [WEEKDAY_CODES[start.getDay()]];
    // Offsets from Monday, sorted, so each week is emitted in order.
    const offsets = [...new Set(codes.map((c) => (weekdayIndex(c) + 6) % 7))].filter((o) => o >= 0).sort((a, b) => a - b);
    const monday = addDays(startOfDay(start), -((start.getDay() + 6) % 7));
    for (let w = 0; guard++ < MAX_ITERATIONS; w += interval) {
      for (const off of offsets) {
        const day = addDays(monday, w * 7 + off);
        const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, mi);
        if (d < start) continue;
        if (!ok(d)) return;
        emitted++;
        yield d;
      }
    }
  } else if (r.freq === 'monthly') {
    const dom = start.getDate();
    for (let k = 0; guard++ < MAX_ITERATIONS; k += interval) {
      const y = start.getFullYear();
      const m = start.getMonth() + k;
      const probe = new Date(y, m, 1);
      if (dom > daysInMonth(probe.getFullYear(), probe.getMonth())) continue; // skip short months
      const d = new Date(probe.getFullYear(), probe.getMonth(), dom, h, mi);
      if (!ok(d)) return;
      emitted++;
      yield d;
    }
  } else if (r.freq === 'yearly') {
    const mo = start.getMonth();
    const dom = start.getDate();
    for (let k = 0; guard++ < MAX_ITERATIONS; k += interval) {
      const y = start.getFullYear() + k;
      if (dom > daysInMonth(y, mo)) continue;
      const d = new Date(y, mo, dom, h, mi);
      if (!ok(d)) return;
      emitted++;
      yield d;
    }
  } else {
    yield start;
  }
}

/**
 * Expand one stored event into the occurrences that overlap [rangeStart, rangeEnd).
 * Returns raw occurrences: { origDate, origStart, start, end, override }.
 *
 *  - `exceptions` (date keys) remove an occurrence entirely.
 *  - `overrides[dateKey]` replaces fields of a single occurrence. Because an
 *    override can move an occurrence to a different day, overrides are checked
 *    in a separate pass: an occurrence whose original date lies outside the
 *    range may still be moved *into* the range.
 */
export function expandEvent(ev, rangeStart, rangeEnd) {
  const out = [];
  const s0 = parseLocal(ev.start);
  const e0 = parseLocal(ev.end);
  if (!s0) return out;
  const dur = Math.max(0, (e0 ? e0.getTime() : s0.getTime()) - s0.getTime());
  const exceptions = new Set(ev.exceptions || []);
  const overrides = ev.overrides || {};
  const isRecurring = !!(ev.recurrence && ev.recurrence.freq);

  if (!isRecurring) {
    const end = new Date(s0.getTime() + dur);
    if (s0 < rangeEnd && (end > rangeStart || (dur === 0 && s0 >= rangeStart))) {
      out.push({ origDate: null, origStart: s0, start: s0, end, override: null });
    }
    return out;
  }

  for (const d of seriesStarts(ev)) {
    if (d >= rangeEnd) break;
    const key = toDateKey(d);
    if (exceptions.has(key) || overrides[key]) continue;
    const end = new Date(d.getTime() + dur);
    if (end > rangeStart || (dur === 0 && d >= rangeStart)) {
      out.push({ origDate: key, origStart: d, start: d, end, override: null });
    }
  }

  // Second pass: overridden occurrences (possibly moved in from elsewhere).
  const until = ev.recurrence.until;
  for (const [key, ov] of Object.entries(overrides)) {
    if (exceptions.has(key)) continue;
    if (until && key > until) continue;
    const origDay = parseDateKey(key);
    if (!origDay) continue;
    const origStart = atMinutes(origDay, minutesOfDay(s0));
    const start = ov.start ? parseLocal(ov.start) : origStart;
    const end = ov.end ? parseLocal(ov.end) : new Date(start.getTime() + dur);
    if (start < rangeEnd && end > rangeStart) {
      out.push({ origDate: key, origStart, start, end, override: ov });
    }
  }
  return out;
}

/** Number of series occurrences strictly before date key `key` (used to split COUNT rules). */
export function countBefore(ev, key) {
  let n = 0;
  for (const d of seriesStarts(ev)) {
    if (toDateKey(d) >= key) break;
    n++;
  }
  return n;
}

/** Is `key` a genuine occurrence date of the series? */
export function isOccurrenceDate(ev, key) {
  for (const d of seriesStarts(ev)) {
    const k = toDateKey(d);
    if (k === key) return true;
    if (k > key) return false;
  }
  return false;
}

/** Human readable summary: "Weekly on Mon, Wed, Fri until Jun 12, 2027". */
export function describeRule(r, startStr) {
  if (!r || !r.freq) return 'Does not repeat';
  const start = parseLocal(startStr) || new Date();
  const n = Math.max(1, r.interval || 1);
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq];
  let s = n === 1 ? { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Annually' }[r.freq] : `Every ${n} ${unit}s`;
  if (r.freq === 'weekly') {
    const codes = r.byWeekday && r.byWeekday.length ? r.byWeekday : [WEEKDAY_CODES[start.getDay()]];
    const sorted = [...codes].sort((a, b) => ((weekdayIndex(a) + 6) % 7) - ((weekdayIndex(b) + 6) % 7));
    if (sorted.join() === 'MO,TU,WE,TH,FR') s += ' on weekdays';
    else s += ' on ' + sorted.map((c) => WEEKDAY_SHORT[weekdayIndex(c)]).join(', ');
  } else if (r.freq === 'monthly') {
    s += ` on day ${start.getDate()}`;
  } else if (r.freq === 'yearly') {
    s += ` on ${MONTH_SHORT[start.getMonth()]} ${start.getDate()}`;
  }
  if (r.until) {
    const u = parseDateKey(r.until);
    s += ` until ${MONTH_SHORT[u.getMonth()]} ${u.getDate()}, ${u.getFullYear()}`;
  } else if (r.count) {
    s += `, ${r.count} time${r.count === 1 ? '' : 's'}`;
  }
  return s;
}
