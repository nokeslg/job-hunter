{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'jobhunter.v1';
const STATUS = [['', 'Status'], ['saved', 'Saved'], ['applied', 'Applied'], ['interviewing', 'Interviewing'], ['offer', 'Offer'], ['passed', 'Not a fit']];
const TRACKS = { uiux: 'UI/UX & product', visual: 'Motion & visual', eng: 'Design eng & AI', music: 'Music industry' };
const WHERE = { remote: 'Remote', local: 'KC / Lawrence', relocate: 'Relocation city' };

let data = { jobs: [], sources: [], watchlist: [] };
let tab = 'all';
const opened = new Set();
let store = { status: {}, hidden: {}, notes: {} };
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };

const today = new Date(); today.setHours(0, 0, 0, 0);
const daysAgo = d => { if (!d) return null; const [y, m, dd] = d.split('-').map(Number); return Math.round((today - new Date(y, m - 1, dd)) / 864e5); };
const ago = d => { const n = daysAgo(d); if (n === null) return ''; if (n <= 0) return 'today'; if (n < 7) return `${n}d ago`; if (n < 60) return `${Math.round(n / 7)}w ago`; return `${Math.round(n / 30)}mo ago`; };
const isNew = j => Math.min(daysAgo(j.firstSeen) ?? 99, daysAgo(j.posted) ?? 99) <= 3;
const st = j => store.status[j.id] || '';
const short = l => !l ? '' : l.length > 60 ? (/united states|u\.s\./i.test(l) ? 'Americas, incl. United States' : l.slice(0, 57) + '…') : l;

function pick() {
  const q = $('#q').value.trim().toLowerCase(), tr = $('#track').value, wh = $('#where').value, age = +$('#age').value || 0, senior = $('#senior').checked;
  const pipeline = tab === 'saved' || tab === 'applied' || tab === 'hidden';
  let rows = data.jobs.filter(j => {
    const hid = !!store.hidden[j.id];
    if (tab === 'hidden') return hid;
    if (hid) return false;
    if (tab === 'saved') return st(j) === 'saved';
    if (tab === 'applied') return ['applied', 'interviewing', 'offer', 'passed'].includes(st(j));
    if (tab === 'new' && !isNew(j)) return false;
    if (tab === 'watch' && !j.watchlist) return false;
    return true;
  }).filter(j =>
    (pipeline || senior || j.level !== 'senior') &&
    (!q || `${j.title} ${j.company}`.toLowerCase().includes(q)) &&
    (!tr || j.tracks.includes(tr)) &&
    (!wh || j.where === wh) &&
    (!age || (daysAgo(j.posted) ?? 999) <= age));
  const s = $('#sort').value;
  rows.sort(s === 'new' ? (a, b) => (b.posted || '').localeCompare(a.posted || '')
    : s === 'company' ? (a, b) => (a.company || '').localeCompare(b.company || '')
    : (a, b) => b.score - a.score);
  return rows;
}

function row(j) {
  const s = st(j), hid = !!store.hidden[j.id];
  const tags = [
    ...j.tracks.map(t => `<span class="tag">${esc(TRACKS[t] || t)}</span>`),
    `<span class="tag">${esc(WHERE[j.where] || j.where)}</span>`,
    j.level === 'senior' ? '<span class="tag senior">Senior</span>' : j.level === 'junior' ? '<span class="tag new">Early career</span>' : '',
    j.watchlist ? '<span class="tag watch">Watchlist</span>' : '',
    isNew(j) ? '<span class="tag new">New</span>' : '',
  ].join('');
  const opts = STATUS.map(([v, l]) => `<option value="${v}"${v === s ? ' selected' : ''}>${l}</option>`).join('');
  const ask = opened.has(j.id) && !s ? `<button class="btn on" data-act="applied" data-id="${esc(j.id)}">Mark applied</button>` : '';
  return `<li class="job">
    <div class="fit${j.score >= 70 ? ' hi' : ''}" title="Fit score out of 100">${esc(j.score)}</div>
    <div>
      <a class="t" href="${esc(j.url)}" target="_blank" rel="noopener" data-act="open" data-id="${esc(j.id)}">${esc(j.title)}</a>
      <div class="meta">${esc(j.company)} · ${esc(short(j.location) || 'Location not listed')}${j.salary ? ' · ' + esc(j.salary) : ''} · ${esc(ago(j.posted) || 'date unknown')}</div>
      <div class="tags">${tags}</div>
      <p class="why">Why: ${esc(j.why)}</p>
    </div>
    <div class="acts">
      ${ask}
      <button class="btn icon${s === 'saved' ? ' on' : ''}" data-act="save" data-id="${esc(j.id)}" aria-label="${s === 'saved' ? 'Unsave' : 'Save'}" title="Save">${s === 'saved' ? '★' : '☆'}</button>
      <select class="status" data-act="status" data-id="${esc(j.id)}" aria-label="Status">${opts}</select>
      <button class="btn" data-act="hide" data-id="${esc(j.id)}">${hid ? 'Unhide' : 'Hide'}</button>
      <a class="btn primary" href="${esc(j.url)}" target="_blank" rel="noopener" data-act="open" data-id="${esc(j.id)}">Apply ↗</a>
    </div>
    <details class="note"${store.notes[j.id] ? ' open' : ''}>
      <summary>${store.notes[j.id] ? 'Note' : 'Add a note'}</summary>
      <textarea data-act="note" data-id="${esc(j.id)}" rows="2" placeholder="Contact, deadline, portfolio pieces to send…">${esc(store.notes[j.id] || '')}</textarea>
    </details>
  </li>`;
}

function render() {
  const rows = pick();
  const visible = data.jobs.filter(j => !store.hidden[j.id]);
  const seniorHidden = !$('#senior').checked && !['saved', 'applied', 'hidden'].includes(tab) ? visible.filter(j => j.level === 'senior').length : 0;
  $('#count').textContent = `${rows.length} ${rows.length === 1 ? 'job' : 'jobs'}` + (seniorHidden ? ` · ${seniorHidden} senior roles hidden` : '');
  $('#list').innerHTML = rows.length ? rows.map(row).join('') : `<li class="empty">${tab === 'saved' ? 'Star a job to keep it here.' : tab === 'applied' ? 'Jobs you mark Applied show up here.' : 'Nothing matches these filters yet.'}</li>`;

  const counts = {
    all: visible.length, new: visible.filter(isNew).length,
    saved: visible.filter(j => st(j) === 'saved').length,
    applied: data.jobs.filter(j => ['applied', 'interviewing', 'offer', 'passed'].includes(st(j))).length,
    watch: visible.filter(j => j.watchlist).length, hidden: Object.keys(store.hidden).filter(id => data.jobs.some(j => j.id === id)).length,
  };
  for (const b of document.querySelectorAll('#tabs button')) {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.innerHTML = `${esc(b.textContent.replace(/\d+$/, '').trim())}<span class="n">${counts[b.dataset.tab]}</span>`;
  }
  $('#stats').innerHTML = [['Jobs', counts.all], ['New', counts.new], ['Saved', counts.saved], ['Applied', counts.applied]]
    .map(([l, n]) => `<div><dt>${l}</dt><dd>${n}</dd></div>`).join('');

  const w = $('#watch');
  w.hidden = tab !== 'watch';
  if (tab === 'watch') w.innerHTML = (data.watchlist || []).map(c => {
    const n = data.jobs.filter(j => j.watchlist && j.company === c.name).length;
    return `<div class="co"><b>${esc(c.name)}</b><span>${n} matching ${n === 1 ? 'role' : 'roles'}${c.tags?.length ? ' · ' + esc(c.tags.join(', ')) : ''}</span></div>`;
  }).join('');
}

function setStatus(id, v) { if (v) store.status[id] = v; else delete store.status[id]; save(); render(); }

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const id = t.dataset.id, act = t.dataset.act;
  if (act === 'save') setStatus(id, store.status[id] === 'saved' ? '' : 'saved');
  if (act === 'applied') { opened.delete(id); setStatus(id, 'applied'); }
  if (act === 'hide') { if (store.hidden[id]) delete store.hidden[id]; else store.hidden[id] = true; save(); render(); }
  if (act === 'open') { opened.add(id); setTimeout(render, 300); }
});
document.addEventListener('change', e => { const t = e.target; if (t.dataset.act === 'status') setStatus(t.dataset.id, t.value); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.act === 'note') { const v = t.value.trim(); if (v) store.notes[t.dataset.id] = t.value; else delete store.notes[t.dataset.id]; save(); }
});
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.tab; render(); } });
for (const id of ['#q', '#track', '#where', '#age', '#sort', '#senior']) $(id).addEventListener('input', render);

$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(store)); $('#ioMsg').textContent = 'Copied. Paste it somewhere safe.'; }
  catch { $('#paste').value = JSON.stringify(store); $('#ioMsg').textContent = 'Copying was blocked, so the backup is in the box above. Select it and copy it yourself.'; }
});
$('#restore').addEventListener('click', () => {
  try { const v = JSON.parse($('#paste').value); store = { status: v.status || {}, hidden: v.hidden || {}, notes: v.notes || {} }; save(); render(); $('#ioMsg').textContent = 'Restored.'; }
  catch { $('#ioMsg').textContent = 'That doesn’t look like a backup from this page.'; }
});

fetch('jobs.json', { cache: 'no-store' }).then(r => r.json()).then(d => {
  data = d;
  $('#track').innerHTML = '<option value="">All tracks</option>' + Object.entries(TRACKS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  const when = new Date(d.generated);
  $('#updated').textContent = d.sample
    ? 'Sample listings gathered in Nov and Dec 2026. Live listings arrive once the daily refresh runs.'
    : `Updated ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · refreshes every morning`;
  $('#sources').innerHTML = (d.sources || []).map(s => `<li class="${s.ok ? '' : 'bad'}">${esc(s.name)}: ${s.ok ? esc(s.count) + ' pulled' : esc(s.error || 'failed')}</li>`).join('');
  render();
}).catch(() => { $('#updated').textContent = 'Couldn’t load jobs.json.'; });
}
