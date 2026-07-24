import { state, save, logEvent, esc, estimationTotals } from './state.js';
import { taskEl } from './tasks.js';

// ================= ANALYSIS =================
function stripTime(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function dayKey(d) { return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
// value for <input type="date"> — local Y-M-D, not UTC
function dateInputVal(iso) { const d = new Date(iso); if (isNaN(d)) return ''; return dayKey(d); }
function setCompletedDate(t, value) {
  if (!value) return;
  const [y, m, d] = value.split('-').map(Number);
  const orig = new Date(t.completedAt);
  // keep the original time-of-day so heatmap/burndown ordering stays sensible
  const nd = new Date(y, m - 1, d, isNaN(orig) ? 12 : orig.getHours(), isNaN(orig) ? 0 : orig.getMinutes(), isNaN(orig) ? 0 : orig.getSeconds());
  t.completedAt = nd.toISOString();
  logEvent({ type: 'completed_date_edited', taskId: t.id, taskTitle: t.title, completedAt: t.completedAt });
  save(); // no render() here — see the onchange wiring note; the list re-sorts on blur
}

function renderAnalysis() {
  renderCalibration();
  renderTagStats();
  renderBurndown();
  renderHeatmap();
  renderCompleted();
}

// Per-tag pace: for every completed subtask under a task carrying a tag, score it
// (⚡ fast ≈ 0.5, 🍅 on ≈ 1, 🐌 over ≈ its pomodoro count). The tag's average score
// vs. 1 tells us whether that kind of work tends to beat or blow the estimate.
function renderTagStats() {
  const host = document.getElementById('tagStats');
  const map = {};
  state.tasks.forEach(t => {
    if (!t.tags || !t.tags.length) return;
    t.subtasks.forEach(s => {
      if (!s.done) return;
      const isFast = !!s.fast;
      const isOver = !isFast && Math.max(1, s.pomos) > 1;
      const score = isFast ? 0.5 : (isOver ? Math.max(1, s.pomos) : 1);
      t.tags.forEach(tag => {
        const k = tag.toLowerCase();
        const m = map[k] || (map[k] = { label: tag, done: 0, fast: 0, on: 0, over: 0, score: 0 });
        m.done++; m.score += score;
        if (isFast) m.fast++; else if (isOver) m.over++; else m.on++;
      });
    });
  });
  const rows = Object.keys(map).map(k => map[k]).filter(m => m.done > 0);
  if (!rows.length) { host.innerHTML = '<div class="empty">Tag some tasks and finish their subtasks — tags that trend fast or slow will surface here.</div>'; return; }
  rows.forEach(m => m.avg = m.score / m.done);
  rows.sort((a, b) => b.avg - a.avg); // slowest tags first
  const seg = (n, total, cls) => n ? `<span class="${cls}" style="width:${(n / total * 100).toFixed(1)}%"></span>` : '';
  host.innerHTML = rows.map(m => {
    const tend = m.avg > 1.15 ? '🐌 tends slower' : m.avg < 0.9 ? '⚡ tends faster' : '🍅 on estimate';
    return `<div class="tag-stat">
      <span class="tag-name">${esc(m.label)}</span>
      <span class="tag-bar" title="${m.fast} faster · ${m.on} on estimate · ${m.over} over">${seg(m.fast, m.done, 'f')}${seg(m.on, m.done, 'o')}${seg(m.over, m.done, 'l')}</span>
      <span class="tag-tend">${m.done} done · ${tend}</span>
    </div>`;
  }).join('');
}

function renderCompleted() {
  const host = document.getElementById('completedList');
  host.innerHTML = '';
  const done = state.tasks.filter(t => t.completedAt)
    .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  if (!done.length) { host.innerHTML = '<div class="empty">No completed tasks yet. Finished tasks land here with the date they were done.</div>'; return; }
  done.forEach(t => host.appendChild(taskEl(t)));
}

function renderCalibration() {
  const { done, fast, on, over } = estimationTotals();
  const bars = document.getElementById('calBars');
  const note = document.getElementById('calNote');
  if (!done) {
    bars.innerHTML = '';
    note.innerHTML = 'No finished subtasks yet. Complete a few and your estimation pattern will show up here.';
    return;
  }
  // one stacked bar showing each category's share of all finished subtasks
  const pct = n => n / done * 100;
  const seg = (n, cls) => n ? `<span class="${cls}" style="width:${pct(n).toFixed(1)}%"></span>` : '';
  const item = (cls, label, n) => `<span class="cal-item"><i class="sw ${cls}"></i>${label} <b>${n}</b> · ${Math.round(pct(n))}%</span>`;
  bars.innerHTML = `
    <div class="cal-bar" title="Faster ${fast} · on estimate ${on} · over ${over}">
      ${seg(fast, 'f')}${seg(on, 'o')}${seg(over, 'l')}
    </div>
    <div class="cal-legend">
      ${item('f', 'Faster', fast)}
      ${item('o', 'On estimate', on)}
      ${item('l', 'Over', over)}
    </div>`;
  const pctOn = Math.round((on / done) * 100);
  let msg;
  if (over > fast + on) msg = `You run over on most subtasks (${over}/${done}). Try slicing them thinner, or budget ~2× when you plan.`;
  else if (fast > over + on) msg = `You beat your estimate more often than not (${fast}/${done}). You may be sandbagging — you have more capacity than the plan assumes.`;
  else msg = `Reasonably calibrated — ${pctOn}% land right on the one-pomodoro estimate.`;
  note.innerHTML = `<b>${done}</b> finished subtask${done>1?'s':''}. ${msg}`;
}

function renderBurndown() {
  const host = document.getElementById('burndown');
  const today = stripTime(new Date());
  // this week's window = the 7 days ending on the upcoming Friday (Sat → Fri)
  const endFriday = new Date(today);
  endFriday.setDate(endFriday.getDate() + ((5 - endFriday.getDay() + 7) % 7));
  const start = new Date(endFriday); start.setDate(start.getDate() - 6);

  // in-scope subtasks: open work scheduled for this week (Today + This Week buckets)
  // plus everything finished inside the window, each with its creation day so work
  // added mid-week bends the line upward instead of being counted from day one.
  // Creation before the window (or unknown, for pre-tracking data) clamps to the start.
  const items = [];
  state.tasks.forEach(t => t.subtasks.forEach(s => {
    const doneDay = s.done && s.doneAt ? stripTime(new Date(s.doneAt)) : null;
    const openScheduled = !s.done && !t.completedAt && (t.bucket === 'today' || t.bucket === 'week');
    const doneThisWeek = doneDay && !isNaN(doneDay) && doneDay >= start && doneDay <= endFriday;
    if (!openScheduled && !doneThisWeek) return;
    let created = s.createdAt ? stripTime(new Date(s.createdAt)) : null;
    if (!created || isNaN(created) || created < start) created = start;
    items.push({ created, doneDay: doneThisWeek ? doneDay : null });
  }));

  const scope = items.length;
  if (scope === 0) {
    host.innerHTML = '<div class="empty">Nothing scheduled for this week yet. Put tasks in Today or This Week (Planning), or finish some — this week\'s burndown draws here.</div>';
    return;
  }

  const days = [];
  for (let d = new Date(start); d <= endFriday; d.setDate(d.getDate() + 1)) days.push(new Date(d));

  // remaining line: rise as work is created, burn down through completions up to
  // today, then hold flat to Friday
  const remaining = days.map(day => {
    const upto = day < today ? day : today; // no crediting future days
    return items.filter(it => it.created <= upto && !(it.doneDay && it.doneDay <= upto)).length;
  });

  const W = 600, H = 160, pad = 18;
  const xs = (i) => pad + (W - 2 * pad) * (i / (days.length - 1));
  const ys = (v) => pad + (H - 2 * pad) * (1 - v / scope);
  const line = remaining.map((v, i) => xs(i) + ',' + ys(v)).join(' ');
  const area = xs(0) + ',' + ys(0) + ' ' + line + ' ' + xs(days.length - 1) + ',' + ys(0);
  const ideal = days.map((d, i) => xs(i) + ',' + ys(scope * (1 - i / (days.length - 1)))).join(' ');
  const todayIdx = days.findIndex(d => +d === +today);
  const dun = items.filter(it => it.doneDay).length, remNow = scope - dun;

  const fmt = (d) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  host.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="This week's burndown">
      <line x1="${pad}" y1="${ys(0)}" x2="${W-pad}" y2="${ys(0)}" stroke="var(--line)" stroke-width="1"/>
      ${todayIdx > 0 && todayIdx < days.length - 1 ? `<line x1="${xs(todayIdx)}" y1="${pad}" x2="${xs(todayIdx)}" y2="${H-pad}" stroke="var(--line)" stroke-width="1" stroke-dasharray="3 3"/>` : ''}
      <polyline points="${ideal}" fill="none" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4 4" opacity="0.5" vector-effect="non-scaling-stroke"/>
      <polygon points="${area}" fill="var(--accent-soft)" opacity="0.7"/>
      <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg>
    <div class="axis-labels"><span>${fmt(days[0])}</span><span>${fmt(endFriday)}</span></div>
    <div class="chart-caption"><b>${scope}</b> subtasks this week · <b>${dun}</b> done · <b>${remNow}</b> to go by Friday. Dashed line is an even pace to zero.</div>`;
}

function activityByDay() {
  const m = {};
  state.events.forEach(ev => {
    if (ev.type === 'subtask' || ev.type === 'pomodoro') {
      const d = new Date(ev.at);
      if (isNaN(d)) return;
      const k = dayKey(d);
      m[k] = (m[k] || 0) + 1;
    }
  });
  return m;
}
function hmLevel(n) { return n === 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4; }

function renderHeatmap() {
  const host = document.getElementById('heatmap');
  const summary = document.getElementById('hmSummary');
  const act = activityByDay();
  const WEEKS = 27;
  const today = stripTime(new Date());
  const start = new Date(today);
  start.setDate(start.getDate() - (WEEKS * 7 - 1));
  start.setDate(start.getDate() - start.getDay()); // align to Sunday

  let html = '';
  const cursor = new Date(start);
  while (cursor <= today || cursor.getDay() !== 0) {
    // build a week column
    let col = '<div class="hm-week">';
    for (let dow = 0; dow < 7; dow++) {
      const d = new Date(cursor);
      const future = d > today;
      const n = future ? 0 : (act[dayKey(d)] || 0);
      const lvl = hmLevel(n);
      const cls = future ? 'hm-day future' : (lvl ? 'hm-day hm-l' + lvl : 'hm-day');
      const title = future ? '' : `${d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})} — ${n} action${n===1?'':'s'}`;
      col += `<span class="${cls}"${title ? ` title="${title}"` : ''}></span>`;
      cursor.setDate(cursor.getDate() + 1);
    }
    col += '</div>';
    html += col;
    if (cursor > today && cursor.getDay() === 0) break;
  }
  host.innerHTML = html;

  // summary stats over the window
  let total = 0, activeDays = 0, best = 0;
  const d = new Date(start);
  const perDay = [];
  while (d <= today) {
    const n = act[dayKey(d)] || 0;
    perDay.push(n);
    if (n > 0) { activeDays++; total += n; }
    if (n > best) best = n;
    d.setDate(d.getDate() + 1);
  }
  // current streak: count back from today
  let streak = 0;
  for (let i = perDay.length - 1; i >= 0; i--) { if (perDay[i] > 0) streak++; else break; }
  summary.innerHTML = total
    ? `<b>${total}</b> actions across <b>${activeDays}</b> active day${activeDays===1?'':'s'} · best day <b>${best}</b> · current streak <b>${streak}</b> day${streak===1?'':'s'}.`
    : 'No activity logged yet. Completing subtasks and running focus sessions will fill in these squares.';
}


export { renderAnalysis, renderTagStats, renderCompleted, setCompletedDate, dateInputVal };
