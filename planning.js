import { state, save, logEvent, esc, uid, estimateOf, BUCKETS } from './state.js';
import { render, pipsHtml, startEdit, toggleSub, adjustPomos, paintCurrent, createTask, wireTags } from './tasks.js';

// ================= PLANNING BOARD =================
let planDragId = null;
const planExpanded = new Set();

function setBucket(t, key) {
  if (t.bucket === key) return;
  t.bucket = key;
  logEvent({ type: 'rescheduled', taskId: t.id, taskTitle: t.title, bucket: key });
  save(); render();
}

function setupBoard() {
  BUCKETS.forEach(b => {
    const col = document.getElementById('col-' + b.key);
    col.addEventListener('dragover', (e) => { if (!planDragId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.classList.add('drop'); });
    col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
    col.addEventListener('drop', (e) => {
      if (!planDragId) return;
      e.preventDefault(); col.classList.remove('drop');
      const t = state.tasks.find(x => x.id === planDragId);
      planDragId = null;
      if (t) setBucket(t, b.key);
    });
    // per-column "New task…" line (col-add lives outside col-body, so re-renders keep it)
    const add = col.querySelector('.col-add');
    const input = add.querySelector('input');
    const doAdd = () => { const v = input.value.trim(); if (!v) return; input.value = ''; createTask(b.key, v); input.focus(); };
    add.querySelector('button').onclick = doAdd;
    input.onkeydown = e => { if (e.key === 'Enter') doAdd(); };
  });
}

function renderPlanning() {
  BUCKETS.forEach(b => {
    const col = document.getElementById('col-' + b.key);
    const body = col.querySelector('.col-body');
    const meta = col.querySelector('.meta');
    body.innerHTML = '';
    const arr = state.tasks.filter(t => !t.completedAt && t.bucket === b.key);
    const est = arr.reduce((a, t) => a + estimateOf(t), 0);
    meta.textContent = arr.length ? arr.length + ' · ' + est + ' 🍅' : '';
    if (!arr.length) { body.innerHTML = '<div class="empty">Empty</div>'; return; }
    arr.forEach(t => body.appendChild(planCardEl(t, b.key)));
  });
}

function planCardEl(t, bucketKey) {
  const el = document.createElement('div');
  el.className = 'pcard';
  const isOpen = planExpanded.has(t.id);
  el.innerHTML = `
    <div class="pcard-top">
      <span class="phandle" draggable="true" title="Drag to reschedule">⠿</span>
      <button class="exp-arrow" data-exp title="Subtasks">${isOpen ? '▾' : '▸'}</button>
      <div class="pcard-title">${esc(t.title)}</div>
    </div>
    <div class="pcard-sum" style="display:${isOpen ? 'none' : ''}">${pipsHtml(t)}</div>
    <div class="pcard-actions">
      <button class="pdel" data-del title="Delete task">✕</button>
    </div>
    <div class="pcard-subs" style="display:${isOpen ? 'block' : 'none'}"></div>
    <div class="tags"></div>`;

  const tl = el.querySelector('.pcard-title');
  tl.title = 'Double-click to rename';
  tl.ondblclick = () => startEdit(tl, (v) => { t.title = v; logEvent({ type: 'task_edited', taskId: t.id, taskTitle: v }); save(); });

  el.querySelector('[data-del]').onclick = () => {
    if (!confirm('Delete "' + t.title + '"?')) return;
    state.tasks = state.tasks.filter(x => x.id !== t.id);
    if (t.subtasks.some(s => s.id === state.activeSubId)) { state.activeSubId = null; paintCurrent(); }
    planExpanded.delete(t.id);
    save(); render();
  };
  const subsBox = el.querySelector('.pcard-subs');
  el.querySelector('[data-exp]').onclick = () => {
    if (planExpanded.has(t.id)) planExpanded.delete(t.id); else planExpanded.add(t.id);
    renderPlanning();
  };
  if (isOpen) fillPlanSubs(subsBox, t);

  const handle = el.querySelector('.phandle');
  handle.addEventListener('dragstart', (e) => {
    planDragId = t.id;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.setDragImage(el, 20, 16); } catch (_) {}
    setTimeout(() => el.classList.add('dragging'), 0);
  });
  handle.addEventListener('dragend', () => {
    el.classList.remove('dragging');
    document.querySelectorAll('.col.drop').forEach(c => c.classList.remove('drop'));
    planDragId = null;
  });

  wireTags(el, t);

  return el;
}

function fillPlanSubs(box, t) {
  box.innerHTML = '';
  t.subtasks.forEach(s => {
    const n = Math.max(1, s.pomos);
    const disp = s.fast ? '⚡' : (n > 1 ? '🐌×' + n : '🍅×1');
    const pcls = s.fast ? 'fast' : (n > 1 ? 'over' : '');
    const row = document.createElement('div');
    row.className = 'psub' + (s.done ? ' done' : '');
    row.innerHTML = `
      <span class="check sub-check ${s.done ? 'on' : ''}"></span>
      <span class="sub-title">${esc(s.title)}</span>
      <span class="sub-pomos ${pcls}">
        <button class="pstep" data-d="-1" title="Faster">−</button>${disp}<button class="pstep" data-d="1" title="Slower">+</button>
      </span>
      <button class="sub-del" title="Remove">✕</button>`;
    row.querySelector('.sub-check').onclick = () => toggleSub(t, s);
    row.querySelectorAll('[data-d]').forEach(b => b.onclick = () => adjustPomos(t, s, +b.dataset.d));
    const st = row.querySelector('.sub-title');
    st.title = 'Double-click to rename';
    st.ondblclick = () => startEdit(st, (v) => { s.title = v; logEvent({ type: 'subtask_edited', taskId: t.id, subtaskId: s.id, subtaskTitle: v }); save(); });
    row.querySelector('.sub-del').onclick = () => {
      t.subtasks = t.subtasks.filter(x => x.id !== s.id);
      if (state.activeSubId === s.id) { state.activeSubId = null; paintCurrent(); }
      save(); render();
    };
    box.appendChild(row);
  });
  const add = document.createElement('div');
  add.className = 'add-sub';
  add.innerHTML = '<input type="text" placeholder="Add a subtask…"><button>+</button>';
  const inp = add.querySelector('input');
  const go = () => {
    const v = inp.value.trim(); if (!v) return;
    t.subtasks.push({ id: uid('s'), title: v, done: false, doneAt: null, pomos: 0, fast: false });
    inp.value = ''; save(); render();
  };
  add.querySelector('button').onclick = go;
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  box.appendChild(add);
}


export { renderPlanning, setupBoard };
