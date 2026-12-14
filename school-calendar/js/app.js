// app.js — bootstrapping, app state, hash routing and wiring between modules.

import { store } from './store.js';
import {
  addDays, addMonths, startOfDay, toDateKey, parseDateKey, toLocalISO, minutesOfDay, sameDay,
} from './recurrence.js';
import { renderView, updateNowLine, viewRange, periodLabel, onboardingHTML, HOUR_H } from './views.js';
import { initDnd } from './dnd.js';
import { parseQuickAdd } from './nlp.js';
import { startReminders } from './notifications.js';
import {
  setApi, toast, undoToast, icon, openQuickCreate, openEventEditor, openTaskEditor, openClassManager,
  openSettings, openShortcuts, showOccurrenceDetails, changeOccurrenceFlow,
  deleteOccurrenceFlow, renderSidebar, initSidebar, renderTasksPanel, initTasksPanel, setMiniMonth,
  bindShortcuts, closePopover, describeDraft, commitQuickAdd, confirmDialog, fmtTime,
} from './ui.js';

const VIEWS = ['day', 'week', 'month', 'year', 'agenda'];
const narrowSidebar = window.matchMedia('(max-width: 899px)');
const narrowTasks = window.matchMedia('(max-width: 1199px)');
const darkPref = window.matchMedia('(prefers-color-scheme: dark)');

const $ = (sel) => document.querySelector(sel);
const els = {};

const state = {
  view: 'week',
  date: startOfDay(new Date()),
  selectedKey: null,
  query: '',
  viewBeforeSearch: 'week',
  agendaDays: 30,
  drawer: null,           // 'left' | 'right' | null (narrow screens)
  lastRender: { view: null, periodKey: null },
  scrollTop: null,
  scrollToNow: true,
};
let occMap = new Map();
let dnd = null;
let lastDayKey = toDateKey(new Date());

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------
function effectiveTheme() {
  return store.settings.theme || (darkPref.matches ? 'dark' : 'light');
}

function applyTheme() {
  const t = effectiveTheme();
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'dark' ? '#121212' : '#FFFFFF';
  if (els.theme) {
    els.theme.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
    const label = t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    els.theme.setAttribute('aria-label', label);
    els.theme.title = label;
  }
}

function toggleTheme() {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next; // apply before the re-render that saving triggers
  store.updateSettings({ theme: next });
  applyTheme();
}

// ---------------------------------------------------------------------------
// Routing: #/week/2026-12-14
// ---------------------------------------------------------------------------
function readHash() {
  const m = /^#\/(day|week|month|year|agenda|trash)(?:\/(\d{4}-\d{2}-\d{2}))?/.exec(location.hash);
  if (!m) return false;
  state.view = m[1];
  if (m[2]) state.date = parseDateKey(m[2]) || state.date;
  return true;
}

function writeHash() {
  if (state.view === 'search') return;
  const h = `#/${state.view}${state.view === 'trash' ? '' : '/' + toDateKey(state.date)}`;
  if (location.hash !== h) history.replaceState(null, '', h);
}

function navigate(date, view) {
  if (view && view !== state.view) {
    if (state.view === 'search' && view !== 'search') clearSearch(false);
    if (view === 'day' || view === 'week') state.scrollToNow = true;
    state.view = view;
  }
  if (date) state.date = startOfDay(date);
  if (state.view === 'agenda' && view === 'agenda') state.agendaDays = 30;
  setMiniMonth(state.date);
  render();
}

function step(dir) {
  const d = state.date;
  const v = state.view;
  if (v === 'day') state.date = addDays(d, dir);
  else if (v === 'week') state.date = addDays(d, 7 * dir);
  else if (v === 'month') state.date = addMonths(new Date(d.getFullYear(), d.getMonth(), 1), dir);
  else if (v === 'year') state.date = new Date(d.getFullYear() + dir, d.getMonth(), 1);
  else if (v === 'agenda') state.date = addDays(d, 7 * dir);
  else return;
  state.slideDir = dir;
  setMiniMonth(state.date);
  render();
}

function goToday() {
  state.date = startOfDay(new Date());
  state.scrollToNow = true;
  if (state.view === 'trash' || state.view === 'search') {
    clearSearch(false);
    state.view = VIEWS.includes(store.settings.defaultView) ? store.settings.defaultView : 'week';
  }
  setMiniMonth(state.date);
  render();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function periodKey() {
  if (state.view === 'search') return `search:${state.query}`;
  const [s] = viewRange(state.view, state.date, store.settings.weekStart);
  return `${state.view}:${toDateKey(s)}`;
}

function render() {
  const ws = store.settings.weekStart;
  const [rangeStart, rangeEnd] = viewRange(state.view, state.date, ws);
  // Header
  els.label.textContent = periodLabel(state.view, state.date, ws, window.innerWidth < 700);
  document.title = `${periodLabel(state.view, state.date, ws)} · SchoolCal`;
  els.viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
  els.viewSelect.value = VIEWS.includes(state.view) ? state.view : '';
  const navigable = VIEWS.includes(state.view);
  els.prev.disabled = !navigable;
  els.next.disabled = !navigable;
  els.today.querySelector('.today-num').textContent = new Date().getDate();
  // Layout state
  const sidebarCollapsed = !narrowSidebar.matches && !store.settings.sidebarOpen;
  const tasksCollapsed = !narrowTasks.matches && !store.settings.tasksOpen;
  document.body.classList.toggle('sidebar-collapsed', sidebarCollapsed);
  document.body.classList.toggle('tasks-collapsed', tasksCollapsed);
  document.body.classList.toggle('drawer-left-open', state.drawer === 'left');
  document.body.classList.toggle('drawer-right-open', state.drawer === 'right');
  els.backdrop.hidden = !state.drawer;
  els.menu.setAttribute('aria-expanded', String(narrowSidebar.matches ? state.drawer === 'left' : !sidebarCollapsed));
  els.tasksBtn.setAttribute('aria-expanded', String(narrowTasks.matches ? state.drawer === 'right' : !tasksCollapsed));
  els.sidebar.toggleAttribute('inert', narrowSidebar.matches ? state.drawer !== 'left' : sidebarCollapsed);
  els.tasks.toggleAttribute('inert', narrowTasks.matches ? state.drawer !== 'right' : tasksCollapsed);

  renderSidebar(els.sidebar, { ...state, rangeStart, rangeEnd });
  renderTasksPanel(els.tasks);

  // Onboarding card for empty first-run state.
  const d = store.data;
  const empty = !d.meta.onboarded && !d.classes.length && !d.events.length && !d.tasks.length;
  els.onboarding.innerHTML = empty ? onboardingHTML() : '';

  // Main view (keep scroll position on re-render of the same period).
  const prevScroller = els.view.querySelector('.tg-scroll');
  const prevScroll = prevScroller ? prevScroller.scrollTop : null;
  const pk = periodKey();
  const changed = state.lastRender.view !== state.view || state.lastRender.periodKey !== pk;
  const res = renderView(els.view, {
    view: state.view, date: state.date, store, selectedKey: state.selectedKey, query: state.query, agendaDays: state.agendaDays,
  });
  occMap = res.occMap;
  const sc = els.view.querySelector('.tg-scroll');
  if (sc) {
    if (state.scrollToNow || prevScroll == null) {
      const target = sameDay(state.date, new Date()) || state.view === 'week'
        ? Math.max(0, ((minutesOfDay(new Date()) - 60) / 60) * HOUR_H)
        : 7.5 * HOUR_H;
      sc.scrollTop = target;
      state.scrollToNow = false;
    } else {
      sc.scrollTop = prevScroll;
    }
  }
  if (changed) {
    const first = els.view.firstElementChild;
    if (first) {
      first.classList.add(state.slideDir > 0 ? 'anim-next' : state.slideDir < 0 ? 'anim-prev' : 'anim-fade');
    }
  }
  state.slideDir = 0;
  state.lastRender = { view: state.view, periodKey: pk };
  writeHash();
}

function select(key) {
  state.selectedKey = key;
  els.view.querySelectorAll('.is-selected').forEach((x) => x.classList.remove('is-selected'));
  if (key) els.view.querySelectorAll(`[data-key="${CSS.escape(key)}"]`).forEach((x) => x.classList.add('is-selected'));
}

function flash(key) {
  const el = els.view.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('is-flash');
  setTimeout(() => el.classList.remove('is-flash'), 1600);
}

// ---------------------------------------------------------------------------
// Drawers / panels
// ---------------------------------------------------------------------------
function toggleSidebar() {
  if (narrowSidebar.matches) {
    state.drawer = state.drawer === 'left' ? null : 'left';
    render();
    if (state.drawer === 'left') els.sidebar.querySelector('button')?.focus();
  } else {
    store.updateSettings({ sidebarOpen: !store.settings.sidebarOpen });
  }
}

function toggleTasks(force) {
  if (narrowTasks.matches) {
    const open = force === undefined ? state.drawer !== 'right' : force;
    state.drawer = open ? 'right' : null;
    render();
    if (open) els.tasks.querySelector('.task-add input')?.focus();
    else els.tasksBtn.focus();
  } else {
    const open = force === undefined ? !store.settings.tasksOpen : force;
    store.updateSettings({ tasksOpen: open });
  }
}

function closeDrawers() {
  if (!state.drawer) return false;
  state.drawer = null;
  render();
  return true;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
let searchTimer = 0;
function onSearchInput() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const q = els.search.value;
    if (q.trim()) {
      if (state.view !== 'search') state.viewBeforeSearch = state.view;
      state.query = q;
      state.view = 'search';
    } else if (state.view === 'search') {
      state.query = '';
      state.view = state.viewBeforeSearch || 'week';
    }
    render();
  }, 120);
}

function clearSearch(rerender = true) {
  els.search.value = '';
  state.query = '';
  document.querySelector('.appbar').classList.remove('search-open');
  if (state.view === 'search') state.view = state.viewBeforeSearch || 'week';
  if (rerender) render();
}

// ---------------------------------------------------------------------------
// Quick add
// ---------------------------------------------------------------------------
function updateQuickAddPreview() {
  const text = els.qaInput.value.trim();
  if (!text) { els.qaPreview.hidden = true; return; }
  const r = parseQuickAdd(text, { weekStart: store.settings.weekStart });
  const { html } = describeDraft(r);
  els.qaPreview.innerHTML = `${html}<span class="qa-hint"><kbd>Enter</kbd> to save · <kbd>Esc</kbd> to clear</span>`;
  els.qaPreview.hidden = false;
}

// ---------------------------------------------------------------------------
// View interactions (delegated)
// ---------------------------------------------------------------------------
async function onViewClick(e) {
  const b = e.target.closest('[data-action]');
  if (!b || !els.view.contains(b) && !els.onboarding.contains(b)) return;
  const a = b.dataset.action;
  const date = b.dataset.date ? parseDateKey(b.dataset.date) : null;
  switch (a) {
    case 'goto-day': navigate(date, 'day'); break;
    case 'goto-month': navigate(date, 'month'); break;
    case 'open-occ': { const o = occMap.get(b.dataset.key); if (o) showOccurrenceDetails(o, b); break; }
    case 'open-task': { const t = store.task(b.dataset.taskId); if (t) openTaskEditor(t); break; }
    case 'open-class': openClassManager(b.dataset.classId); break;
    case 'agenda-more': state.agendaDays += 30; render(); break;
    case 'create': openEventEditor(); break;
    case 'restore': undoToast('Restored', store.restoreTrash(b.dataset.id)); break;
    case 'purge': {
      if (await confirmDialog('Delete this item forever? This cannot be undone.', { title: 'Delete forever', ok: 'Delete forever', danger: true })) store.deleteForever(b.dataset.id);
      break;
    }
    case 'empty-trash': {
      if (await confirmDialog(`Permanently delete all ${store.data.trash.length} items in the trash?`, { title: 'Empty trash', ok: 'Empty trash', danger: true })) store.emptyTrash();
      break;
    }
    case 'clear-search': clearSearch(); break;
    case 'search-goto': {
      const key = b.dataset.key;
      const target = ['day', 'week', 'month'].includes(state.viewBeforeSearch) ? state.viewBeforeSearch : 'week';
      clearSearch(false);
      state.view = target;
      state.date = date;
      state.selectedKey = key;
      state.scrollToNow = false;
      setMiniMonth(date);
      render();
      const el = els.view.querySelector(`[data-key="${CSS.escape(key)}"]`);
      const sc = els.view.querySelector('.tg-scroll');
      if (el && sc && el.classList.contains('evt')) sc.scrollTop = Math.max(0, el.offsetTop - 80);
      flash(key);
      break;
    }
    case 'onb-class': openClassManager(); break;
    case 'onb-sample': undoToast('Sample data loaded', store.loadSample()); navigate(new Date(), 'week'); break;
    case 'onb-dismiss': store.setOnboarded(); break;
    default: break;
  }
}

function onViewChange(e) {
  const t = e.target;
  if (t.dataset.action === 'toggle-task') store.toggleTask(t.dataset.taskId);
}

function onViewKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest('[data-key]');
  if (!el || e.target.matches('button, input')) return;
  e.preventDefault();
  if (el.dataset.action === 'search-goto') { onViewClick({ target: el }); return; }
  const occ = occMap.get(el.dataset.key);
  if (occ) showOccurrenceDetails(occ, el);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function boot() {
  Object.assign(els, {
    menu: $('#btn-menu'), today: $('#btn-today'), prev: $('#btn-prev'), next: $('#btn-next'),
    label: $('#period-label'), search: $('#search-input'), searchBtn: $('#btn-search'), theme: $('#btn-theme'),
    settings: $('#btn-settings'), tasksBtn: $('#btn-tasks'), viewSelect: $('#view-select'),
    viewBtns: [...document.querySelectorAll('.view-switch [data-view]')], sidebar: $('#sidebar'), tasks: $('#tasks'),
    view: $('#view'), onboarding: $('#onboarding-slot'), backdrop: $('#backdrop'), qaForm: $('#qa-form'),
    qaInput: $('#qa-input'), qaPreview: $('#qa-preview'), fab: $('#fab-create'), help: $('#btn-help'),
  });

  store.onError = (msg) => toast(msg, { type: 'error', timeout: 10000 });
  store.load();
  applyTheme();
  darkPref.addEventListener('change', () => { if (!store.settings.theme) applyTheme(); });

  state.view = VIEWS.includes(store.settings.defaultView) ? store.settings.defaultView : 'week';
  readHash();
  setMiniMonth(state.date);

  setApi({
    navigate, refresh: render, select, flash, applyTheme, closeDrawers,
    toggleTheme,
    getState: () => state,
    toggleTasks,
    showTasks: () => { if (narrowTasks.matches ? state.drawer !== 'right' : !store.settings.tasksOpen) toggleTasks(true); },
  });

  initSidebar(els.sidebar, { onCreate: () => openEventEditor(), getState: () => ({ ...state, ...rangeOf() }) });
  dnd = initDnd(els.view, {
    getOcc: (k) => occMap.get(k),
    onClickOcc: (occ, el) => showOccurrenceDetails(occ, el),
    onSlotClick: (start, end, ghost) => openQuickCreate({ start, end, anchor: ghost }),
    onCreateRange: (start, end, ghost) => openQuickCreate({ start, end, anchor: ghost }),
    onCellClick: (date, pt) => openQuickCreate({ start: date, end: addDays(date, 1), allDay: true, anchor: pt }),
    onMove: (occ, start, end) => changeOccurrenceFlow(occ, { start, end }, 'moved'),
    onResize: (occ, start, end) => changeOccurrenceFlow(occ, { start, end }, 'resized'),
    onTaskDrop: (task, start, end) => {
      undoToast(`Scheduled “${task.title}” · ${fmtTime(start)}`, store.updateTask(task.id, { scheduledBlock: { start: toLocalISO(start), end: toLocalISO(end) } }));
    },
    onTaskDropMiss: () => {
      if (!['day', 'week'].includes(state.view)) toast('Switch to Day or Week view, then drop the task onto the time grid.');
    },
    refresh: render,
  });
  initTasksPanel(els.tasks, {
    onStartDrag: (e, task) => {
      if (narrowTasks.matches) { state.drawer = null; document.body.classList.remove('drawer-right-open'); els.backdrop.hidden = true; }
      dnd.startTaskDrag(e, task, store.taskColor(task));
    },
  });

  // Top bar
  els.menu.addEventListener('click', toggleSidebar);
  els.today.addEventListener('click', goToday);
  els.prev.addEventListener('click', () => step(-1));
  els.next.addEventListener('click', () => step(1));
  els.theme.addEventListener('click', toggleTheme);
  els.settings.addEventListener('click', openSettings);
  els.help.addEventListener('click', openShortcuts);
  els.tasksBtn.addEventListener('click', () => toggleTasks());
  els.viewBtns.forEach((b) => b.addEventListener('click', () => navigate(null, b.dataset.view)));
  els.viewSelect.addEventListener('change', () => navigate(null, els.viewSelect.value));
  els.search.addEventListener('input', onSearchInput);
  els.search.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); clearSearch(); els.search.blur(); } });
  els.searchBtn.addEventListener('click', () => {
    document.querySelector('.appbar').classList.add('search-open');
    els.search.focus();
  });
  els.search.addEventListener('blur', () => { if (!els.search.value) document.querySelector('.appbar').classList.remove('search-open'); });
  els.backdrop.addEventListener('click', closeDrawers);
  els.fab.addEventListener('click', () => openEventEditor());

  // Quick add
  els.qaInput.addEventListener('input', updateQuickAddPreview);
  els.qaInput.addEventListener('focus', updateQuickAddPreview);
  els.qaInput.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== els.qaInput) els.qaPreview.hidden = true; }, 150));
  els.qaInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); els.qaInput.value = ''; els.qaPreview.hidden = true; els.qaInput.blur(); }
  });
  els.qaForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (commitQuickAdd(els.qaInput.value)) {
      els.qaInput.value = '';
      els.qaPreview.hidden = true;
    } else {
      toast('Type what you want to add, e.g. “Chess club 3:30pm”.');
    }
  });

  // Main view
  els.view.addEventListener('click', onViewClick);
  els.onboarding.addEventListener('click', onViewClick);
  els.view.addEventListener('change', onViewChange);
  els.view.addEventListener('keydown', onViewKey);

  bindShortcuts({
    c: () => openEventEditor(),
    t: goToday,
    d: () => navigate(null, 'day'),
    w: () => navigate(null, 'week'),
    m: () => navigate(null, 'month'),
    y: () => navigate(null, 'year'),
    a: () => navigate(null, 'agenda'),
    n: () => step(1),
    j: () => step(1),
    p: () => step(-1),
    k: () => step(-1),
    '/': () => {
      document.querySelector('.appbar').classList.add('search-open');
      els.search.focus();
      els.search.select();
    },
    '?': openShortcuts,
    Delete: () => deleteSelected(),
    Backspace: () => deleteSelected(),
    Escape: () => {
      if (closeDrawers()) return;
      if (state.selectedKey) select(null);
    },
  });

  store.subscribe(() => render());
  window.addEventListener('hashchange', () => { if (readHash()) { setMiniMonth(state.date); render(); } });
  window.addEventListener('storage', (e) => { if (e.key === 'schoolcal:v1') { store.reloadFromStorage(); applyTheme(); } });
  let resizeTimer = 0;
  const onLayoutChange = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.drawer === 'left' && !narrowSidebar.matches) state.drawer = null;
      if (state.drawer === 'right' && !narrowTasks.matches) state.drawer = null;
      render();
    }, 150);
  };
  window.addEventListener('resize', () => onLayoutChange());
  narrowSidebar.addEventListener('change', onLayoutChange);
  narrowTasks.addEventListener('change', onLayoutChange);

  // Every 30s: move the now-line; at midnight re-render everything.
  setInterval(() => {
    const k = toDateKey(new Date());
    if (k !== lastDayKey) { lastDayKey = k; render(); } else updateNowLine(els.view);
  }, 30000);

  startReminders({
    store, toast, fmtTime,
    onOpen: (occ) => { navigate(occ.start, ['day', 'week'].includes(state.view) ? state.view : 'day'); select(occ.key); flash(occ.key); },
    onOpenTask: (t) => openTaskEditor(t),
  });

  state.scrollToNow = true;
  render();
  document.body.classList.add('is-ready');
}

function rangeOf() {
  const [rangeStart, rangeEnd] = viewRange(state.view, state.date, store.settings.weekStart);
  return { rangeStart, rangeEnd };
}

function deleteSelected() {
  if (!state.selectedKey) return;
  const occ = occMap.get(state.selectedKey);
  if (occ) { closePopover(); deleteOccurrenceFlow(occ); }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
