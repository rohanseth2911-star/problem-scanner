// nlp.js — quick-add natural-language parser (no dependencies).
//
// Strategy: run a fixed sequence of regex "extractors" over the text. Each one
// that matches records what it found (date, time, recurrence…) and blanks out
// the matched words. Whatever text survives becomes the title. Extractors run
// from most specific to least specific so that, e.g., "2026-12-20" is consumed
// as a date before the time-range extractor could read "12-20" as a range.

import { addDays, startOfDay, atMinutes, startOfWeek, WEEKDAY_CODES, daysInMonth } from './recurrence.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
// Weekday names incl. common abbreviations: mon, tue/tues, wed/weds, thu/thur/thurs, fri, sat, sun.
const DAY_RE = '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const MER = '(am|pm|a\\.m\\.|p\\.m\\.)';
const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function dayIndex(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  return ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'].indexOf(w.slice(0, 2));
}

function monthIndex(word) {
  return MONTHS.indexOf(word.toLowerCase().slice(0, 3));
}

/** Convert an hour/minute/meridiem triple into minutes after midnight. */
function toMinutes(h, m, mer) {
  h = +h;
  m = +(m || 0);
  if (h > 24 || m > 59) return null;
  if (mer) {
    const pm = mer[0].toLowerCase() === 'p';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  return h * 60 + m;
}

/** Bare hours without am/pm: school-day heuristic (1–6 → afternoon). */
function guessMeridiem(h) {
  h = +h;
  if (h >= 13 || h === 0) return null; // already 24h
  return h >= 1 && h <= 6 ? 'pm' : h === 12 ? 'pm' : 'am';
}

function makeDate(y, mo, d) {
  if (mo < 0 || mo > 11 || d < 1 || d > daysInMonth(y, mo)) return null;
  return new Date(y, mo, d);
}

/** Month/day without a year → this year, or next year if already past. */
function rollForward(mo, d, today) {
  let dt = makeDate(today.getFullYear(), mo, d);
  if (dt && dt < today) dt = makeDate(today.getFullYear() + 1, mo, d);
  return dt;
}

/**
 * Parse free text into a draft item.
 * @returns {{kind:'event'|'task', title, start, end, allDay, recurrence, isExam,
 *            dueDate, dueTime, confidence:'high'|'low', notes:string[]}}
 */
export function parseQuickAdd(input, { now = new Date(), weekStart = 0, defaultDuration = 60 } = {}) {
  let text = ` ${String(input || '').replace(/\s+/g, ' ').trim()} `;
  const today = startOfDay(now);
  const found = { date: null, startMin: null, endMin: null, duration: null, recurrence: null, task: false, until: null };
  const notes = [];

  // Replace the first match of `re` (case-insensitive) using `fn`; if `fn`
  // returns false the text is left unchanged (the match was rejected).
  const take = (re, fn) => {
    let matched = false;
    text = text.replace(re, (...args) => {
      const r = fn(...args);
      if (r === false) return args[0];
      matched = true;
      return ' ';
    });
    return matched;
  };

  // ---- 1. Recurrence ------------------------------------------------------
  take(new RegExp(`\\b(?:every|each)\\s+(other\\s+)?(day|weekday|weekdays|week|month|year)\\b`, 'i'), (_, other, unit) => {
    const interval = other ? 2 : 1;
    const u = unit.toLowerCase();
    if (u.startsWith('weekday')) found.recurrence = { freq: 'weekly', interval, byWeekday: ['MO', 'TU', 'WE', 'TH', 'FR'] };
    else found.recurrence = { freq: { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }[u], interval, byWeekday: [] };
  });
  if (!found.recurrence) {
    // "every Mon Wed Fri", "every monday and wednesday", "every other tue"
    take(new RegExp(`\\b(?:every|each)\\s+(other\\s+)?(${DAY_RE}s?\\.?(?:\\s*(?:,|and|&|\\/)?\\s*${DAY_RE}s?\\.?)*)\\b`, 'i'), (_, other, list) => {
      const codes = [];
      for (const w of list.split(/[\s,&/]+|and/i)) {
        const i = w ? dayIndex(w) : -1;
        if (i >= 0 && !codes.includes(WEEKDAY_CODES[i])) codes.push(WEEKDAY_CODES[i]);
      }
      if (!codes.length) return false;
      found.recurrence = { freq: 'weekly', interval: other ? 2 : 1, byWeekday: codes };
    });
  }
  if (!found.recurrence) {
    take(/\b(daily|weekly|monthly|yearly|annually)\b/i, (_, w) => {
      const f = w.toLowerCase();
      found.recurrence = { freq: f === 'annually' ? 'yearly' : f, interval: 1, byWeekday: [] };
    });
  }
  if (found.recurrence) {
    // "until Dec 20" / "until 6/12"
    take(new RegExp(`\\b(?:until|till|through)\\s+${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'), (_, mo, d, y) => {
      const dt = y ? makeDate(+y, monthIndex(mo), +d) : rollForward(monthIndex(mo), +d, today);
      if (!dt) return false;
      found.until = dt;
    });
    take(/\b(?:until|till|through)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i, (_, mo, d, y) => {
      const dt = y ? makeDate(+y < 100 ? 2000 + +y : +y, +mo - 1, +d) : rollForward(+mo - 1, +d, today);
      if (!dt) return false;
      found.until = dt;
    });
    take(/\bfor\s+(\d{1,2})\s+(weeks?|times|occurrences)\b/i, (_, n, unit) => {
      if (/^week/i.test(unit)) found.untilWeeks = +n;
      else found.recurrence.count = +n;
    });
  }

  // ---- 2. Task keyword -----------------------------------------------------
  take(/\b(?:due(?:\s+(?:on|by))?|deadline)\b/i, () => { found.task = true; });
  take(/^\s*(?:todo|task)\s*:\s*/i, () => { found.task = true; });

  // ---- 3. Absolute dates ---------------------------------------------------
  const setDate = (dt) => { if (!dt) return false; found.date = dt; };
  take(/\b(?:on\s+)?(\d{4})-(\d{1,2})-(\d{1,2})\b/i, (_, y, mo, d) => setDate(makeDate(+y, +mo - 1, +d)));
  if (!found.date) {
    take(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i, (_, mo, d, y) =>
      setDate(y ? makeDate(+y < 100 ? 2000 + +y : +y, +mo - 1, +d) : rollForward(+mo - 1, +d, today)));
  }
  if (!found.date) {
    take(new RegExp(`\\b(?:on\\s+)?(?:${DAY_RE},?\\s+)?${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'), (_, mo, d, y) =>
      setDate(y ? makeDate(+y, monthIndex(mo), +d) : rollForward(monthIndex(mo), +d, today)));
  }
  if (!found.date) {
    take(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\.?(?:,?\\s*(\\d{4}))?\\b`, 'i'), (_, d, mo, y) =>
      setDate(y ? makeDate(+y, monthIndex(mo), +d) : rollForward(monthIndex(mo), +d, today)));
  }

  // ---- 4. Relative dates ---------------------------------------------------
  if (!found.date) {
    take(/\b(?:the\s+)?day\s+after\s+(?:tomorrow|tmrw)\b/i, () => setDate(addDays(today, 2)));
  }
  if (!found.date) {
    take(/\b(today|tonight|tomorrow|tmrw|tmr|tomorow)\b/i, (_, w) => {
      const lw = w.toLowerCase();
      if (lw === 'tonight') found.tonight = true;
      return setDate(lw === 'today' || lw === 'tonight' ? today : addDays(today, 1));
    });
  }
  if (!found.date) {
    take(/\bin\s+(\d{1,3}|a|an|one|two|three|four|five|six)\s+(days?|weeks?|months?)\b/i, (_, n, unit) => {
      const k = NUM_WORDS[n.toLowerCase()] || +n;
      const u = unit.toLowerCase();
      if (u.startsWith('day')) return setDate(addDays(today, k));
      if (u.startsWith('week')) return setDate(addDays(today, 7 * k));
      return setDate(new Date(today.getFullYear(), today.getMonth() + k, today.getDate()));
    });
  }
  if (!found.date) {
    // "next Tuesday" = the Tuesday in NEXT week (relative to the user's week
    // start). "this Tuesday" / "on Tuesday" / "Tuesday" = the next Tuesday on
    // or after today.
    take(new RegExp(`\\b(next|this|coming|on)?\\s*(${DAY_RE})\\b\\.?`, 'i'), (m, qual, day) => {
      const idx = dayIndex(day);
      if (idx < 0) return false;
      const q = (qual || '').toLowerCase();
      if (q === 'next') {
        const nextWeekStart = addDays(startOfWeek(today, weekStart), 7);
        return setDate(addDays(nextWeekStart, (idx - weekStart + 7) % 7));
      }
      return setDate(addDays(today, (idx - today.getDay() + 7) % 7));
    });
  }
  if (!found.date) {
    take(/\bnext\s+week\b/i, () => setDate(addDays(today, 7)));
  }

  // ---- 5. Times ---------------------------------------------------------------
  // Range: "4pm to 5:30pm", "7-8am", "from 3 to 4:30", "11-1pm". To avoid
  // reading "chapters 3-4" as a time, require a meridiem, a colon or "from".
  const T = `(noon|midnight|\\d{1,2}(?::\\d{2})?\\s*${MER}?)`;
  take(new RegExp(`\\b(from\\s+|at\\s+)?${T}\\s*(?:-|–|—|to|until|till|til)\\s*${T}(?!\\s*\\/)`, 'i'), (m, from, a, merA, b, merB) => {
    if (!from && !merA && !merB && !/:/.test(a + b) && !/noon|midnight/i.test(a + b)) return false;
    const parse = (s) => {
      const t = s.trim().toLowerCase();
      if (t === 'noon') return { h: 12, m: 0, mer: 'pm' };
      if (t === 'midnight') return { h: 12, m: 0, mer: 'am', midnight: true };
      const mm = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(t);
      return mm ? { h: +mm[1], m: +(mm[2] || 0), mer: mm[3] || null } : null;
    };
    const A = parse(a);
    const B = parse(b);
    if (!A || !B) return false;
    if (!A.mer && B.mer) {
      // Borrow B's meridiem; flip it if that would put A after B ("11-1pm" → 11am).
      A.mer = B.mer;
      if (toMinutes(A.h, A.m, A.mer) > toMinutes(B.h, B.m, B.mer)) A.mer = B.mer[0] === 'p' ? 'am' : 'pm';
    }
    if (!A.mer) A.mer = guessMeridiem(A.h);
    const sa = toMinutes(A.h, A.m, A.mer);
    if (!B.mer) {
      B.mer = A.mer;
      if (toMinutes(B.h, B.m, B.mer) <= sa) B.mer = A.mer && A.mer[0] === 'a' ? 'pm' : 'am';
    }
    let sb = B.midnight ? 1440 : toMinutes(B.h, B.m, B.mer);
    if (sa == null || sb == null) return false;
    if (sb <= sa) sb += 1440;
    found.startMin = sa;
    found.endMin = sb;
  });
  if (found.startMin == null) {
    take(/\b(?:at\s+|@\s*)?(noon|midnight|midday|lunchtime)\b/i, (_, w) => {
      found.startMin = /midnight/i.test(w) ? 0 : 720;
    });
  }
  if (found.startMin == null) {
    take(new RegExp(`(?:\\bat\\s+|@\\s*|\\b)(\\d{1,2})(?::(\\d{2}))?\\s*${MER}`, 'i'), (_, h, mi, mer) => {
      const v = toMinutes(h, mi, mer);
      if (v == null || +h > 12) return false;
      found.startMin = v;
    });
  }
  if (found.startMin == null) {
    take(/(?:\bat\s+|@\s*)(\d{1,2})(?::(\d{2}))?\b/i, (_, h, mi) => {
      const v = toMinutes(h, mi, guessMeridiem(h));
      if (v == null) return false;
      found.startMin = v;
    });
  }
  if (found.startMin == null) {
    take(/\b(\d{1,2}):(\d{2})\b/, (_, h, mi) => {
      const v = toMinutes(h, mi, +h <= 12 ? guessMeridiem(h) : null);
      if (v == null) return false;
      found.startMin = v;
    });
  }
  if (found.startMin == null) {
    take(/\b(morning|afternoon|evening)\b/i, (_, w) => {
      found.startMin = { morning: 540, afternoon: 840, evening: 1140 }[w.toLowerCase()];
    });
  }
  if (found.tonight && found.startMin != null && found.startMin < 720) found.startMin += 720;

  // ---- 6. Duration -------------------------------------------------------------
  take(/\bfor\s+(half\s+an?|an?|one|two|three|four|five|six|\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i, (_, n, unit) => {
    const ln = n.toLowerCase();
    const k = ln.startsWith('half') ? 0.5 : NUM_WORDS[ln] || parseFloat(n);
    found.duration = /^h/i.test(unit) ? Math.round(k * 60) : Math.round(k);
  });
  if (found.duration == null) {
    take(/\bfor\s+(\d+)\s*h(?:ours?)?\s*(\d+)\s*m(?:in(?:utes?)?)?\b/i, (_, h, m) => { found.duration = +h * 60 + +m; });
  }

  // ---- 7. Title ------------------------------------------------------------------
  let title = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) {
    title = title
      .replace(/^(?:on|at|from|for|by|the|,|-|–)\s+/i, '')
      .replace(/\s+(?:on|at|from|for|by|to|the|and|,|-|–)$/i, '')
      .replace(/[,;\s]+$/, '')
      .trim();
  }
  const isExam = /\b(exams?|midterms?|finals?|quiz(?:zes)?|tests?)\b/i.test(title);

  // ---- 8. Assemble ----------------------------------------------------------------
  const hasTime = found.startMin != null;
  let date = found.date;
  if (!date && found.recurrence) {
    // First matching day on or after today (today only if the time hasn't passed).
    const days = found.recurrence.byWeekday || [];
    for (let i = 0; i < 8; i++) {
      const cand = addDays(today, i);
      const dayOk = !days.length || days.includes(WEEKDAY_CODES[cand.getDay()]);
      const timeOk = i > 0 || !hasTime || atMinutes(cand, found.startMin) > now;
      if (dayOk && timeOk) { date = cand; break; }
    }
  }
  if (!date && hasTime) {
    // No date: today, or tomorrow if that time has already passed.
    date = atMinutes(today, found.startMin) > now ? today : addDays(today, 1);
    notes.push(date === today ? 'today' : 'tomorrow (time already passed today)');
  }

  if (found.recurrence) {
    if (found.recurrence.freq === 'weekly' && !found.recurrence.byWeekday.length && date) {
      found.recurrence.byWeekday = [WEEKDAY_CODES[date.getDay()]];
    }
    if (found.until) found.recurrence.until = toKey(found.until);
    else if (found.untilWeeks && date) found.recurrence.until = toKey(addDays(date, found.untilWeeks * 7 - 1));
  }

  const result = {
    kind: found.task ? 'task' : 'event',
    title: title || '',
    start: null,
    end: null,
    allDay: false,
    recurrence: found.recurrence,
    isExam,
    dueDate: null,
    dueTime: null,
    confidence: 'high',
    notes,
  };

  if (date) {
    if (hasTime) {
      result.start = atMinutes(date, found.startMin);
      const endMin = found.endMin != null ? found.endMin : found.startMin + (found.duration || defaultDuration);
      result.end = atMinutes(date, endMin);
    } else {
      result.allDay = true;
      result.start = date;
      result.end = addDays(date, 1);
    }
  }
  if (result.kind === 'task') {
    result.dueDate = date ? toKey(date) : null;
    result.dueTime = hasTime ? `${String(Math.floor(found.startMin / 60) % 24).padStart(2, '0')}:${String(found.startMin % 60).padStart(2, '0')}` : null;
  }

  // Uncertain if we understood nothing beyond a title, or nothing is left for a title.
  if (!result.title || (!date && !found.recurrence && result.kind !== 'task')) result.confidence = 'low';
  return result;
}

function toKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
