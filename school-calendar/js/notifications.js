// notifications.js — reminders while the tab is open.
//
// A browser page cannot wake itself up once it is closed (that would need a
// push server), so reminders are checked on a timer while the page is open.
// Each tick looks for reminder times that fell between the previous tick and
// now; this also catches reminders missed while a laptop was asleep (capped at
// five minutes so you don't get a flood of stale alerts on wake).

import { parseDateKey, atMinutes, parseHM } from './recurrence.js';

const TICK_MS = 15000;
const MAX_CATCH_UP_MS = 5 * 60000;
const FIRED_KEY = 'schoolcal:fired';

let lastTick = Date.now() - TICK_MS;
let timer = null;
let deps = null;
let fired = new Set();

function loadFired() {
  try { fired = new Set(JSON.parse(sessionStorage.getItem(FIRED_KEY) || '[]')); } catch (_) { fired = new Set(); }
}

function saveFired() {
  try { sessionStorage.setItem(FIRED_KEY, JSON.stringify([...fired].slice(-500))); } catch (_) { /* ignore */ }
}

/**
 * Ask for Notification permission — only called when the user turns
 * reminders on (Settings toggle or the link in the event editor).
 */
export async function enableReminders(store, toast) {
  if (!('Notification' in window)) {
    store.updateSettings({ remindersEnabled: true });
    toast('This browser has no desktop notifications; reminders will appear inside the app.');
    return;
  }
  let perm = Notification.permission;
  if (perm === 'default') {
    try { perm = await Notification.requestPermission(); } catch (_) { perm = 'denied'; }
  }
  if (perm === 'granted') {
    store.updateSettings({ remindersEnabled: true });
    toast('Reminders on. They only fire while this page is open.');
  } else {
    store.updateSettings({ remindersEnabled: false });
    toast('Notifications are blocked, so reminders will appear inside the app instead.', { timeout: 8000 });
  }
}

function fire(title, body, onClick) {
  const { store, toast } = deps;
  toast(`🔔 ${title} — ${body}`, { action: 'Open', onAction: onClick, timeout: 15000 });
  if (store.settings.remindersEnabled && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, { body, tag: `${title}|${body}` });
      n.onclick = () => { window.focus(); onClick && onClick(); n.close(); };
    } catch (_) { /* some mobile browsers only allow notifications from a service worker */ }
  }
}

function tick() {
  if (!deps) return;
  const { store, onOpen, fmtTime } = deps;
  const now = Date.now();
  const from = Math.max(lastTick, now - MAX_CATCH_UP_MS);
  lastTick = now;
  // Look ahead one week: the longest reminder option is one week before.
  const occs = store.occurrences(new Date(now - 60000), new Date(now + 8 * 86400000), { includeTasks: false });
  for (const o of occs) {
    for (const m of o.reminders || []) {
      const at = o.start.getTime() - m * 60000;
      if (at > from && at <= now) {
        const key = `${o.key}|${o.start.getTime()}|${m}`;
        if (fired.has(key)) continue;
        fired.add(key);
        const when = o.allDay ? 'all day' : m === 0 ? `now (${fmtTime(o.start)})` : `starts at ${fmtTime(o.start)}`;
        fire(o.title, `${when}${o.location ? ' · ' + o.location : ''}`, () => onOpen(o));
      }
    }
  }
  // Tasks with a due time use the default reminder.
  const lead = store.settings.defaultReminder;
  if (lead || lead === 0) {
    for (const t of store.data.tasks) {
      if (t.completed || !t.dueDate || !t.dueTime) continue;
      const due = atMinutes(parseDateKey(t.dueDate), parseHM(t.dueTime));
      const at = due.getTime() - lead * 60000;
      if (at > from && at <= now) {
        const key = `task|${t.id}|${due.getTime()}`;
        if (fired.has(key)) continue;
        fired.add(key);
        fire(t.title, `due at ${fmtTime(due)}`, () => deps.onOpenTask && deps.onOpenTask(t));
      }
    }
  }
  saveFired();
}

export function startReminders(d) {
  deps = d;
  loadFired();
  lastTick = Date.now() - TICK_MS;
  clearInterval(timer);
  timer = setInterval(tick, TICK_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  tick();
}

