import { state, setState, normalize, todayKey, setOnSave } from './state.js';
import { render, paintCurrent, refreshTagSuggestions } from './tasks.js';
import { resetTimer, timer } from './pomodoro.js';

// storage status line (moved here from the monolith's status section)
const syncEl = document.getElementById('sync');
function setSync(cls, msg) { syncEl.className = 'sync ' + cls; syncEl.textContent = msg; }

// ================= OPFS PERSISTENCE (primary auto-save) =================
const OPFS_DIR = 'coach';
const OPFS_FILE = 'data.json';
const OPFS_LEGACY = 'coach-data.json';
let opfsReady = false, opfsTimer = null;
async function opfsRead() {
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_DIR, { create: false });
    const t = await (await (await dir.getFileHandle(OPFS_FILE, { create: false })).getFile()).text();
    if (t) return JSON.parse(t);
  } catch (e) {}
  try {
    const root = await navigator.storage.getDirectory();
    const t = await (await (await root.getFileHandle(OPFS_LEGACY, { create: false })).getFile()).text();
    if (t) return JSON.parse(t);
  } catch (e) {}
  return null;
}
async function opfsWrite() {
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_DIR, { create: true });
    const h = await dir.getFileHandle(OPFS_FILE, { create: true });
    const w = await h.createWritable();
    await w.write(JSON.stringify(state, null, 2));
    await w.close();
    return true;
  } catch (e) { return false; }
}
function scheduleOpfsSync() {
  if (!opfsReady) return;
  clearTimeout(opfsTimer);
  opfsTimer = setTimeout(opfsWrite, 500);
}
async function initPersistence() {
  if (!(window.isSecureContext && navigator.storage && navigator.storage.getDirectory)) {
    setSync('warn', 'Private app storage needs https or localhost — running from this browser only. Use Export to back up.');
    return;
  }
  const disk = await opfsRead();
  if (disk && disk.tasks) {
    setState(disk); normalize();
    if (state.sessions.date !== todayKey()) state.sessions = { date: todayKey(), count: 0 };
    document.getElementById('workMin').value = state.pomo.workMin;
    document.getElementById('breakMin').value = state.pomo.breakMin;
    document.getElementById('longMin').value = state.pomo.longMin;
    render(); paintCurrent(); refreshTagSuggestions(); if (!timer.running) resetTimer();
  }
  opfsReady = true;
  await opfsWrite();
  try { const root = await navigator.storage.getDirectory(); await root.removeEntry(OPFS_LEGACY); } catch (e) {}
  setSync('on', 'Auto-saving to private app storage (OPFS). Export anytime for a portable copy.');
}
function registerSW() {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}


setOnSave(scheduleOpfsSync);   // route state.save() -> debounced OPFS write
export { initPersistence, registerSW };
