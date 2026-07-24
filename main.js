// ================= ENTRY =================
// Loaded from index.html as <script type="module" src="main.js">. Importing the
// feature modules evaluates them (defining functions + wiring DOM handlers); the
// init sequence at the bottom runs last, once every module is ready.
import { state, nowISO, normalize, save } from './state.js';
import { setActiveTab } from './nav.js';
import { render, paintCurrent, refreshTagSuggestions } from './tasks.js';
import { renderPlanning, setupBoard } from './planning.js';
import { renderAnalysis } from './analysis.js';
import { resetTimer } from './pomodoro.js';
import { initPersistence, registerSW } from './persistence.js';

function updateHeaderClock() {
  const d = new Date();
  document.getElementById('date').textContent =
    d.toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' }) +
    ' · ' + d.toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' });
}
updateHeaderClock();
setInterval(updateHeaderClock, 1000);

// ================= TABS =================
document.querySelectorAll('.tab').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
function switchTab(name) {
  setActiveTab(name);
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const view = document.getElementById('view-' + name);
  view.classList.remove('active'); void view.offsetWidth; view.classList.add('active'); // re-trigger fade
  if (name === 'planning') renderPlanning();
  else if (name === 'analysis') renderAnalysis();
}

// ================= EXPORT / IMPORT / FILE SYNC =================
function exportData() { return { app: 'coach', version: 4, exportedAt: nowISO(), tasks: state.tasks, events: state.events }; }

function download(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.getElementById('exportJson').onclick = () =>
  download('coach-data.json', JSON.stringify(exportData(), null, 2), 'application/json');

document.getElementById('importBtn').onclick = () => document.getElementById('importFile').click();
document.getElementById('importFile').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data.tasks) throw new Error('not a coach file');
      if (!confirm('Replace current data with the imported file? (Export first if unsure.)')) return;
      state.tasks = data.tasks; state.events = data.events || [];
      state.activeSubId = null; normalize(); save(); render(); paintCurrent(); refreshTagSuggestions();
    } catch (err) { alert('Could not read that file: ' + err.message); }
  };
  r.readAsText(f);
};

// ================= INIT =================
setupBoard();
render(); paintCurrent(); resetTimer();
refreshTagSuggestions();
initPersistence();
registerSW();
