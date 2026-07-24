import { state, save, logEvent, nowISO } from './state.js';
import { activeSub, paintCurrent, render } from './tasks.js';

// ================= POMODORO =================
let timer = { remaining: 0, running: false, mode: 'work', round: 0, interval: null };
const clockEl = document.getElementById('clock');
const startBtn = document.getElementById('startBtn');

['workMin','breakMin','longMin'].forEach(id => {
  const el = document.getElementById(id);
  const key = id === 'workMin' ? 'workMin' : id === 'breakMin' ? 'breakMin' : 'longMin';
  el.value = state.pomo[key];
  el.onchange = () => { state.pomo[key] = Math.max(1, +el.value || 1); save(); if (!timer.running) resetTimer(); };
});
document.getElementById('lenToggle').onclick = () => {
  const open = document.getElementById('lenSettings').classList.toggle('open');
  document.getElementById('lenToggle').classList.toggle('on', open);
};

function minsFor(mode) { return mode === 'work' ? state.pomo.workMin : mode === 'long' ? state.pomo.longMin : state.pomo.breakMin; }
function resetTimer() { stopTick(); timer.remaining = minsFor(timer.mode) * 60; timer.running = false; startBtn.textContent = 'Start'; paint(); }
function paint() {
  const m = Math.floor(timer.remaining / 60), s = timer.remaining % 60;
  clockEl.textContent = String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
  document.title = (timer.running ? clockEl.textContent + ' · ' : '') + 'Coach';
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === timer.mode));
  document.getElementById('sessionCount').textContent = state.sessions.count;
}
function stopTick() { if (timer.interval) { clearInterval(timer.interval); timer.interval = null; } }
function tick() { if (timer.remaining > 0) { timer.remaining--; paint(); } else advance(); }
function advance() {
  stopTick(); ding();
  if (timer.mode === 'work') {
    state.sessions.count++; timer.round++;
    const a = activeSub();
    if (a) {
      a.sub.fast = false;
      a.sub.pomos++;
      logEvent({ type: 'pomodoro', taskId: a.task.id, taskTitle: a.task.title, subtaskId: a.sub.id, subtaskTitle: a.sub.title, durationMin: state.pomo.workMin });
      if (a.sub.pomos > 1) notify(`"${a.sub.title}" has taken ${a.sub.pomos} pomodoros — meant to be one. All good; just noting it.`);
    } else {
      logEvent({ type: 'pomodoro', taskId: null, taskTitle: '(no subtask)', durationMin: state.pomo.workMin });
    }
    save();
    timer.mode = (timer.round % state.pomo.roundsBeforeLong === 0) ? 'long' : 'break';
  } else { timer.mode = 'work'; }
  timer.remaining = minsFor(timer.mode) * 60; timer.running = false; startBtn.textContent = 'Start';
  paint(); render();
  notify(timer.mode === 'work' ? 'Break over — back to focus.' : 'Focus session done. Take a break.');
}
startBtn.onclick = () => {
  if (timer.running) { timer.running = false; stopTick(); startBtn.textContent = 'Resume'; }
  else {
    if (timer.remaining <= 0) timer.remaining = minsFor(timer.mode) * 60;
    timer.running = true; startBtn.textContent = 'Pause';
    timer.interval = setInterval(tick, 1000);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  }
};
document.getElementById('resetBtn').onclick = () => resetTimer();
document.querySelectorAll('.mode-btn').forEach(b => b.onclick = () => setMode(b.dataset.mode));
function setMode(mode) {
  timer.mode = mode;
  timer.round = 0;
  resetTimer();
}
document.getElementById('completeBtn').onclick = () => {
  const a = activeSub();
  if (!a) return;
  a.sub.fast = true; a.sub.done = true; a.sub.doneAt = nowISO();
  logEvent({ type: 'subtask', taskId: a.task.id, taskTitle: a.task.title, subtaskId: a.sub.id, subtaskTitle: a.sub.title, pomos: a.sub.pomos, fast: true });
  const next = a.task.subtasks.find(x => !x.done);
  state.activeSubId = next ? next.id : null;
  stopTick(); timer.mode = 'work'; timer.remaining = minsFor('work') * 60; timer.running = false; startBtn.textContent = 'Start';
  save(); render(); paintCurrent(); paint();
};
function ding() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination); o.frequency.value = 660; g.gain.value = 0.001;
    o.start(); g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6); o.stop(ctx.currentTime + 0.65);
  } catch (e) {}
}
function notify(msg) { try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Coach', { body: msg }); } catch(e){} }


export { resetTimer, timer };
