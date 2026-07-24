// ================= STATE =================
const BUCKETS = [
  { key: 'backlog', label: 'Backlog' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'milestone', label: 'This Milestone' },
];
let state = load();
normalize();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem('coach-state-v2'));
    if (s && s.tasks) return s;
  } catch (e) {}
  return {
    tasks: [],
    events: [],
    pomo: { workMin: 25, breakMin: 5, longMin: 15, roundsBeforeLong: 4 },
    activeSubId: null,
    sessions: { date: todayKey(), count: 0 },
  };
}
// migrate older shapes: pomodoros used to live on the task; now they live on subtasks
function normalize() {
  if (!('activeSubId' in state)) state.activeSubId = null;
  if (!state.pomo) state.pomo = { workMin: 25, breakMin: 5, longMin: 15, roundsBeforeLong: 4 };
  if (!state.sessions) state.sessions = { date: todayKey(), count: 0 };
  if (!Array.isArray(state.events)) state.events = [];
  delete state.activeTaskId;
  // new: creation dates feed the burndown narrative. Backfill older tasks from their
  // task_created event; anything predating the event log stays null and the burndown
  // treats it as created before the week started.
  const createdEv = {};
  state.events.forEach(ev => { if (ev.type === 'task_created' && ev.taskId && !createdEv[ev.taskId]) createdEv[ev.taskId] = ev.at; });
  state.tasks.forEach(t => {
    if (!Array.isArray(t.subtasks)) t.subtasks = [];
    if (!t.createdAt) t.createdAt = createdEv[t.id] || null;
    t.subtasks.forEach(s => {
      if (typeof s.pomos !== 'number') s.pomos = 0;
      if (typeof s.fast !== 'boolean') s.fast = false;
      // subtasks are the burndown's unit of work, so they carry their own creation
      // date; existing ones inherit the task's as the best available guess
      if (!('createdAt' in s)) s.createdAt = t.createdAt;
    });
    if (!('actualPomos' in t)) t.actualPomos = null;
    // new: scheduling bucket. Existing tasks default to Today so nothing vanishes on upgrade.
    if (!t.bucket || !BUCKETS.some(b => b.key === t.bucket)) t.bucket = 'today';
    // new: tags feed the Analysis "Tags & pace" panel
    if (!Array.isArray(t.tags)) t.tags = [];
    delete t.estimate; delete t.pomosSpent;
  });
}
let onSave = null;                         // persistence registers its OPFS sync here
export function setOnSave(fn) { onSave = fn; }
export function setState(s) { state = s; } // replace whole state (disk load / import)
function save() { localStorage.setItem('coach-state-v2', JSON.stringify(state)); if (onSave) onSave(); }
function nowISO() { return new Date().toISOString(); }
function todayKey() { const d = new Date(); return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); }
function uid(p) { return (p||'x') + '-' + Math.random().toString(36).slice(2, 9); }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function logEvent(ev) { state.events.push(Object.assign({ at: nowISO() }, ev)); }

// derived helpers
function estimateOf(t) { return t.subtasks.length; }
function trackedPomos(t) { return t.subtasks.reduce((a, s) => a + s.pomos, 0); }
function totalPomos(t) { return trackedPomos(t); }

// one-line pace summary for completed tasks. Estimate = one 30-min pomodoro per
// subtask. Actual = 15 min for a ⚡ fast finish, else 30 min × pomodoros tracked.
// Count only finished subtasks. Each is estimated at one 30-min pomodoro; actual is
// 15 min for a ⚡ fast finish, else 30 min × pomodoros — Math.max(1,…) so a subtask
// ticked done without running the timer (pomos 0) still counts as its one pomodoro,
// matching how the pips/labels read it.
function estMinutes(t) { return t.subtasks.filter(s => s.done).length * 30; }
function actualMinutes(t) {
  return t.subtasks.filter(s => s.done).reduce((a, s) => a + (s.fast ? 15 : Math.max(1, s.pomos) * 30), 0);
}
function fmtDuration(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (h === 0) return m + ' minutes';
  if (m === 0) return h + (h === 1 ? ' hour' : ' hours');
  if (m === 30) return (h + 0.5) + ' hours';
  return h + ' hr ' + m + ' min';
}
function paceSummary(t) {
  const diff = actualMinutes(t) - estMinutes(t); // + = slower than planned, − = faster
  const minutes = Math.abs(diff);
  if (minutes === 0) return 'Right on estimate';
  return '~<b>' + fmtDuration(minutes) + '</b> ' + (diff < 0 ? 'faster than estimated' : 'slower than estimated');
}

if (state.sessions.date !== todayKey()) { state.sessions = { date: todayKey(), count: 0 }; save(); }
// ================= ESTIMATION STAT =================
function estimationTotals() {
  let done = 0, fast = 0, on = 0, over = 0;
  state.tasks.forEach(t => t.subtasks.forEach(s => {
    if (!s.done) return;
    done++;
    if (s.fast) fast++;
    else if (Math.max(1, s.pomos) > 1) over++;
    else on++;
  }));
  return { done, fast, on, over };
}

export {
  BUCKETS, state, load, normalize, save, nowISO, todayKey, uid, esc, logEvent,
  estimateOf, trackedPomos, totalPomos, estMinutes, actualMinutes, fmtDuration,
  paceSummary, estimationTotals
};
