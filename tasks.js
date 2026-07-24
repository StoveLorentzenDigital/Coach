import { state, save, logEvent, esc, nowISO, uid, estimateOf, totalPomos, trackedPomos, paceSummary } from './state.js';
import { activeTab } from './nav.js';
import { renderPlanning } from './planning.js';
import { renderAnalysis, renderTagStats, setCompletedDate, renderWeeks, dateInputVal } from './analysis.js';

// ================= TASKS =================
const taskList = document.getElementById('taskList');

function render() {
  taskList.innerHTML = '';
  // The execution view shows only Today. Other horizons live in Planning;
  // completed tasks live at the bottom of Analysis.
  const today = state.tasks.filter(t => !t.completedAt && t.bucket === 'today');
  if (!today.length) taskList.innerHTML = '<div class="empty">Nothing scheduled for today. Capture tasks in <b>Planning</b> and drag them into Today — or quick-add one above.</div>';
  else today.forEach(t => taskList.appendChild(taskEl(t)));

  if (activeTab === 'planning') renderPlanning();
  else if (activeTab === 'analysis') renderAnalysis();
}

function startEdit(el, commit) {
  const orig = el.textContent;
  el.contentEditable = 'true';
  el.spellcheck = false;
  el.classList.add('editing');
  el.focus();
  const range = document.createRange(); range.selectNodeContents(el);
  const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
  let done = false;
  const finish = (savep) => {
    if (done) return; done = true;
    el.contentEditable = 'false'; el.classList.remove('editing');
    const v = el.textContent.trim();
    if (savep && v && v !== orig) commit(v);
    render();
  };
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); el.textContent = orig; finish(false); }
  });
  el.addEventListener('blur', () => finish(true));
}

let dragId = null;
function moveTask(fromId, targetId, before) {
  if (fromId === targetId) return;
  const from = state.tasks.findIndex(t => t.id === fromId);
  if (from < 0) return;
  const [moved] = state.tasks.splice(from, 1);
  const to = state.tasks.findIndex(t => t.id === targetId);
  if (to < 0) state.tasks.push(moved);
  else state.tasks.splice(before ? to : to + 1, 0, moved);
  save(); render();
}

// subtask reorder (within a single task)
let subDragId = null, subDragTask = null;
function moveSub(taskId, fromId, targetId, before) {
  if (fromId === targetId) return;
  const t = state.tasks.find(x => x.id === taskId);
  if (!t) return;
  const from = t.subtasks.findIndex(s => s.id === fromId);
  if (from < 0) return;
  const [moved] = t.subtasks.splice(from, 1);
  const to = t.subtasks.findIndex(s => s.id === targetId);
  if (to < 0) t.subtasks.push(moved);
  else t.subtasks.splice(before ? to : to + 1, 0, moved);
  save(); render();
}

// progress bar of pips — one per subtask, colored by completion speed:
// gold ⚡ faster · green on estimate · red 🐌 over · neutral = not done yet
function pipsHtml(t) {
  if (!t.subtasks.length) return '';
  const pips = t.subtasks.map(s => {
    let cls = 'pip';
    if (s.done) cls += s.fast ? ' fast' : (Math.max(1, s.pomos) > 1 ? ' over' : ' on');
    return `<span class="${cls}"></span>`;
  }).join('');
  const doneN = t.subtasks.filter(s => s.done).length;
  return `<span class="pips" title="${doneN}/${t.subtasks.length} subtasks — ⚡ faster (lighter) · 🍅 on time · 🐌 late (deeper red)">${pips}</span>`;
}

// ---- per-task tags (always shown at the bottom of each card) ----
// Distinct tags across all tasks, for the autocomplete datalist.
function allTags() {
  const seen = new Map(); // lowercase key -> original-cased label
  state.tasks.forEach(t => (t.tags || []).forEach(tag => { const k = tag.toLowerCase(); if (!seen.has(k)) seen.set(k, tag); }));
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
function refreshTagSuggestions() {
  const dl = document.getElementById('tag-suggestions');
  if (dl) dl.innerHTML = allTags().map(t => `<option value="${esc(t)}"></option>`).join('');
}
function buildTags(box, t) {
  box.className = 'tags';
  box.innerHTML =
    t.tags.map(tag => `<span class="tag-chip">${esc(tag)}<button data-rmtag="${esc(tag)}" title="Remove tag">×</button></span>`).join('') +
    `<button class="tag-add" title="Add tag">+</button>` +
    `<input class="tag-input" list="tag-suggestions" placeholder="tag…" style="display:none">`;
  box.querySelectorAll('[data-rmtag]').forEach(b => b.onclick = () => {
    t.tags = t.tags.filter(x => x !== b.dataset.rmtag);
    logEvent({ type: 'tags_changed', taskId: t.id, taskTitle: t.title, tags: t.tags.slice() });
    save(); refreshTagSuggestions(); buildTags(box, t); if (activeTab === 'analysis') renderTagStats();
  });
  const addBtn = box.querySelector('.tag-add');
  const inp = box.querySelector('.tag-input');
  const openInput = () => { addBtn.style.display = 'none'; inp.style.display = ''; inp.focus(); };
  const closeInput = () => { inp.style.display = 'none'; addBtn.style.display = ''; };
  const addTag = (reopen) => {
    const v = inp.value.trim();
    if (v && !t.tags.some(x => x.toLowerCase() === v.toLowerCase())) {
      t.tags.push(v);
      logEvent({ type: 'tags_changed', taskId: t.id, taskTitle: t.title, tags: t.tags.slice() });
      save(); refreshTagSuggestions(); if (activeTab === 'analysis') renderTagStats();
    }
    buildTags(box, t);
    if (reopen) { // keep adding without an extra click
      const nb = box.querySelector('.tag-add'), ni = box.querySelector('.tag-input');
      if (nb && ni) { nb.style.display = 'none'; ni.style.display = ''; ni.focus(); }
    }
  };
  addBtn.onclick = openInput;
  inp.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(true); }
    else if (e.key === 'Escape') { e.preventDefault(); inp.value = ''; closeInput(); }
  };
  inp.oninput = e => {
    // clicking a suggestion in the autocomplete dropdown should commit it right away,
    // no extra Enter. Chromium flags that as an "insertReplacementText" input; fall back
    // to an exact match against known tags for browsers that report no inputType.
    const fromPick = e.inputType === 'insertReplacementText' ||
      (!e.inputType && allTags().some(x => x.toLowerCase() === inp.value.trim().toLowerCase()));
    if (fromPick && inp.value.trim()) addTag(true);
  };
  inp.onblur = () => { if (inp.value.trim()) addTag(false); else closeInput(); };
}
function wireTags(el, t) {
  const box = el.querySelector('.tags');
  if (box) buildTags(box, t);
}

// which completed cards have their subtask breakdown expanded (Analysis tab)
const completedExpanded = new Set();

function taskEl(t) {
  const el = document.createElement('div');
  el.className = 'task' + (t.completedAt ? ' done' : '');
  const est = estimateOf(t);
  const total = totalPomos(t);
  const over = total > est && est > 0;

  if (t.completedAt) {
    el.innerHTML = `
      <div class="task-top">
        <span class="check task-check on" title="Reopen task"></span>
        <div class="task-main">
          <div class="title-row">${t.subtasks.length ? '<button class="exp-arrow" data-exp title="Show subtask pace">▸</button>' : ''}<div class="task-title">${esc(t.title)}</div></div>
          <div class="task-summary">${pipsHtml(t)}</div>
          ${t.subtasks.length ? '<div class="csubs"></div>' : ''}
        </div>
      </div>
      <div class="final">${paceSummary(t)}</div>
      <div class="completed-date">
        <span>Completed</span>
        <input type="date" class="cdate" value="${dateInputVal(t.completedAt)}" max="${dateInputVal(nowISO())}" title="Pick a date to correct it">
      </div>
      <div class="tags"></div>`;
    el.querySelector('.task-check').onclick = () => toggleTaskComplete(t);
    const ctitle = el.querySelector('.task-title');
    ctitle.title = 'Double-click to rename';
    ctitle.ondblclick = () => startEdit(ctitle, (v) => { t.title = v; logEvent({ type: 'task_edited', taskId: t.id, taskTitle: v }); save(); });
    wireTags(el, t);
    // expandable per-subtask pace breakdown: arrow collapses the pip bar and lists
    // each subtask with a colored pip bullet; the pace label lives in the hover title
    if (t.subtasks.length) {
      const arrow = el.querySelector('.exp-arrow');
      const summaryEl = el.querySelector('.task-summary');
      const box = el.querySelector('.csubs');
      const fill = () => {
        box.innerHTML = t.subtasks.map(s => {
          const n = Math.max(1, s.pomos);
          const cls = s.done ? (s.fast ? 'fast' : (n > 1 ? 'over' : 'on')) : '';
          const tip = s.done ? (s.fast ? 'fast' : (n > 1 ? n + 'x🍅' : 'on estimate')) : 'not finished';
          return `<div class="csub ${s.done ? '' : 'notdone'}" title="${tip}">
            <span class="csub-pip ${cls}"></span>
            <span class="csub-title">${esc(s.title)}</span>
          </div>`;
        }).join('');
      };
      const sync = () => {
        const open = completedExpanded.has(t.id);
        arrow.textContent = open ? '▾' : '▸';
        summaryEl.style.display = open ? 'none' : ''; // hide the pip line when expanded — no empty row
        box.style.display = open ? 'block' : 'none';
        if (open) fill();
      };
      sync();
      arrow.onclick = () => { completedExpanded.has(t.id) ? completedExpanded.delete(t.id) : completedExpanded.add(t.id); sync(); };
    }
    const cdate = el.querySelector('.cdate');
    // Update the model on change, but DON'T re-render here — rebuilding the list would
    // destroy this input and kick focus out mid-edit (the per-keystroke bug). Re-sort
    // into date order only on blur, once editing is finished. Typing + calendar both work.
    cdate.onchange = (e) => setCompletedDate(t, e.target.value);
    cdate.onblur = () => renderWeeks(); // re-group into the right week once editing is done
    return el;
  }

  el.innerHTML = `
    <div class="task-top">
      <span class="drag-handle" draggable="true" title="Drag to reorder">⠿</span>
      <span class="check task-check" title="Mark task complete"></span>
      <div class="task-main">
        <div class="task-title">${esc(t.title)}</div>
        <div class="task-summary">
          ${pipsHtml(t)}
          ${over ? `<span class="over">over by ${total - est}</span>` : ''}
        </div>
      </div>
      <div class="task-actions"><button data-edit title="Rename">✎</button><button data-del title="Delete">✕</button></div>
    </div>
    <div class="subs">
      ${t.subtasks.map(s => {
        const isActive = state.activeSubId === s.id;
        const n = Math.max(1, s.pomos);
        const disp = s.fast ? '⚡' : (n > 1 ? '🐌×' + n : '🍅×1');
        const pcls = s.fast ? 'fast' : (n > 1 ? 'over' : '');
        return `<div class="sub ${s.done ? 'done' : ''} ${isActive ? 'active' : ''}" data-sub="${s.id}">
          <span class="sub-drag" draggable="true" title="Drag to reorder">⠿</span>
          <span class="check sub-check ${s.done ? 'on' : ''}"></span>
          <span class="sub-title">${esc(s.title)}</span>
          <span class="sub-pomos ${pcls}" title="Pace vs. the 1-pomodoro estimate — − faster, + slower">
            <button class="pstep" data-pdelta="-1" title="Faster">−</button>${disp}<button class="pstep" data-pdelta="1" title="Slower">+</button>
          </span>
          ${s.done ? '' : `<button class="sub-focus ${isActive ? 'on' : ''}" data-focus>${isActive ? '● focusing' : 'Focus'}</button>`}
          <button class="sub-edit" title="Rename">✎</button>
          <button class="sub-del" title="Remove">✕</button>
        </div>`;
      }).join('')}
      <div class="add-sub">
        <input type="text" placeholder="Add a subtask (≈ one pomodoro)…">
        <button>+</button>
      </div>
    </div>
    <div class="tags"></div>`;

  el.querySelector('.task-check').onclick = () => toggleTaskComplete(t);
  el.querySelector('[data-del]').onclick = () => {
    state.tasks = state.tasks.filter(x => x.id !== t.id);
    if (t.subtasks.some(s => s.id === state.activeSubId)) { state.activeSubId = null; paintCurrent(); }
    save(); render();
  };
  const titleEl = el.querySelector('.task-title');
  titleEl.title = 'Double-click to rename';
  const editTask = () => startEdit(titleEl, (v) => { t.title = v; logEvent({ type: 'task_edited', taskId: t.id, taskTitle: v }); save(); });
  titleEl.ondblclick = editTask;
  el.querySelector('[data-edit]').onclick = editTask;

  el.querySelectorAll('.sub').forEach(subEl => {
    const s = t.subtasks.find(x => x.id === subEl.dataset.sub);
    subEl.querySelector('.sub-check').onclick = () => toggleSub(t, s);
    const fb = subEl.querySelector('[data-focus]');
    if (fb) fb.onclick = () => setActiveSub(s.id);
    subEl.querySelectorAll('[data-pdelta]').forEach(b => b.onclick = () => adjustPomos(t, s, +b.dataset.pdelta));
    subEl.querySelector('.sub-del').onclick = () => {
      t.subtasks = t.subtasks.filter(x => x.id !== s.id);
      if (state.activeSubId === s.id) { state.activeSubId = null; paintCurrent(); }
      save(); render();
    };
    const st = subEl.querySelector('.sub-title');
    st.title = 'Double-click to rename';
    const editSub = () => startEdit(st, (v) => { s.title = v; logEvent({ type: 'subtask_edited', taskId: t.id, subtaskId: s.id, subtaskTitle: v }); save(); });
    st.ondblclick = editSub;
    subEl.querySelector('.sub-edit').onclick = editSub;

    // drag-to-reorder within this task
    const sdh = subEl.querySelector('.sub-drag');
    sdh.addEventListener('dragstart', (e) => {
      subDragId = s.id; subDragTask = t.id;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', s.id); e.dataTransfer.setDragImage(subEl, 16, 12); } catch (_) {}
      setTimeout(() => subEl.classList.add('dragging'), 0);
    });
    sdh.addEventListener('dragend', () => {
      subEl.classList.remove('dragging');
      el.querySelectorAll('.sub.drop-before, .sub.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
      subDragId = null; subDragTask = null;
    });
    subEl.addEventListener('dragover', (e) => {
      if (!subDragId || subDragTask !== t.id || subDragId === s.id) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = subEl.getBoundingClientRect();
      const before = (e.clientY - r.top) < r.height / 2;
      subEl.classList.toggle('drop-before', before);
      subEl.classList.toggle('drop-after', !before);
    });
    subEl.addEventListener('dragleave', (e) => {
      if (!subEl.contains(e.relatedTarget)) subEl.classList.remove('drop-before', 'drop-after');
    });
    subEl.addEventListener('drop', (e) => {
      if (!subDragId || subDragTask !== t.id || subDragId === s.id) return;
      e.preventDefault();
      const before = subEl.classList.contains('drop-before');
      subEl.classList.remove('drop-before', 'drop-after');
      const movingId = subDragId; subDragId = null; subDragTask = null;
      moveSub(t.id, movingId, s.id, before);
    });
  });
  const addSub = el.querySelector('.add-sub');
  const subInput = addSub.querySelector('input');
  const doAddSub = () => {
    const v = subInput.value.trim(); if (!v) return;
    t.subtasks.push({ id: uid('s'), title: v, done: false, doneAt: null, pomos: 0, fast: false, createdAt: nowISO() });
    subInput.value = ''; save(); render();
  };
  addSub.querySelector('button').onclick = doAddSub;
  subInput.onkeydown = e => { if (e.key === 'Enter') doAddSub(); };

  wireTags(el, t);

  // drag-to-reorder (active list only)
  const handle = el.querySelector('.drag-handle');
  handle.addEventListener('dragstart', (e) => {
    dragId = t.id;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.setDragImage(el, 20, 16); } catch (_) {}
    setTimeout(() => el.classList.add('dragging'), 0);
  });
  handle.addEventListener('dragend', () => {
    el.classList.remove('dragging');
    document.querySelectorAll('.drop-before, .drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    dragId = null;
  });
  el.addEventListener('dragover', (e) => {
    if (!dragId || dragId === t.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const r = el.getBoundingClientRect();
    const before = (e.clientY - r.top) < r.height / 2;
    el.classList.toggle('drop-before', before);
    el.classList.toggle('drop-after', !before);
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('drop-before', 'drop-after');
  });
  el.addEventListener('drop', (e) => {
    if (!dragId || dragId === t.id) return;
    e.preventDefault();
    const before = el.classList.contains('drop-before');
    el.classList.remove('drop-before', 'drop-after');
    const movingId = dragId; dragId = null;
    moveTask(movingId, t.id, before);
  });

  return el;
}

function toggleSub(t, s) {
  s.done = !s.done;
  s.doneAt = s.done ? nowISO() : null;
  if (s.done) {
    logEvent({ type: 'subtask', taskId: t.id, taskTitle: t.title, subtaskId: s.id, subtaskTitle: s.title, pomos: s.pomos });
    if (state.activeSubId === s.id) {
      const next = t.subtasks.find(x => !x.done);
      state.activeSubId = next ? next.id : null;
      paintCurrent();
    }
  }
  save(); render();
}

function adjustPomos(t, s, delta) {
  const disp = Math.max(1, s.pomos);
  if (delta < 0) {
    if (s.fast) { /* already at the floor */ }
    else if (disp > 1) s.pomos = disp - 1;
    else s.fast = true;
  } else {
    if (s.fast) { s.fast = false; s.pomos = 1; }
    else s.pomos = disp + 1;
  }
  logEvent({ type: 'pomos_adjusted', taskId: t.id, taskTitle: t.title, subtaskId: s.id, subtaskTitle: s.title, pomos: s.pomos, fast: !!s.fast });
  save(); render();
}

function toggleTaskComplete(t) {
  if (t.completedAt) {
    t.completedAt = null;
  } else {
    t.completedAt = nowISO();
    logEvent({ type: 'task_complete', taskId: t.id, taskTitle: t.title, estimate: estimateOf(t), pomosSpent: trackedPomos(t), subtasksDone: t.subtasks.filter(s=>s.done).length, subtasksTotal: t.subtasks.length });
    if (t.subtasks.some(s => s.id === state.activeSubId)) { state.activeSubId = null; paintCurrent(); }
  }
  save(); render();
}

function setActiveSub(id) {
  state.activeSubId = (state.activeSubId === id) ? null : id;
  if (state.activeSubId) {
    const ti = state.tasks.findIndex(t => !t.completedAt && t.subtasks.some(s => s.id === id));
    if (ti > 0) { const [pt] = state.tasks.splice(ti, 1); state.tasks.unshift(pt); }
  }
  save(); render(); paintCurrent();
}
function activeSub() {
  for (const t of state.tasks) {
    if (t.completedAt) continue;
    const s = t.subtasks.find(x => x.id === state.activeSubId);
    if (s) return { task: t, sub: s };
  }
  return null;
}
function paintCurrent() {
  const a = activeSub();
  document.getElementById('currentTask').innerHTML =
    a ? '▶ <b>' + esc(a.sub.title) + '</b><br><small>in ' + esc(a.task.title) + '</small>' : 'No subtask in focus';
  document.getElementById('completeBtn').disabled = !a;
}

// add task (quick-add to Today from the tasks tab; each Planning column has its own)
document.getElementById('addTask').onclick = () => addTask('today', 'newTask');
document.getElementById('newTask').onkeydown = e => { if (e.key === 'Enter') addTask('today', 'newTask'); };
function addTask(bucket, inputId) {
  const inp = document.getElementById(inputId);
  const v = inp.value.trim(); if (!v) return;
  inp.value = ''; createTask(bucket, v);
}
function createTask(bucket, title) {
  const t = { id: uid('t'), title: title, subtasks: [], actualPomos: null, bucket: bucket, tags: [], createdAt: nowISO(), completedAt: null };
  state.tasks.push(t);
  logEvent({ type: 'task_created', taskId: t.id, taskTitle: t.title, bucket: bucket });
  save(); render();
  return t;
}


export { render, taskEl, pipsHtml, startEdit, toggleSub, adjustPomos, paintCurrent, activeSub, createTask, refreshTagSuggestions, wireTags };
