{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'jobhunter.v1';
const STAGES = [['saved', 'Saved'], ['applied', 'Applied'], ['interviewing', 'Interviewing'], ['offer', 'Offer'], ['rejected', 'Rejected'], ['passed', 'Not a fit']];
const STAGE = Object.fromEntries(STAGES);
const COLUMNS = [['saved', 'Saved', ['saved']], ['applied', 'Applied', ['applied']], ['interviewing', 'Interviewing', ['interviewing']], ['offer', 'Offer', ['offer']], ['closed', 'Closed', ['rejected', 'passed']]];
const ACTIVE = ['applied', 'interviewing', 'offer'];
const CSTATUS = [['todo', 'To contact'], ['messaged', 'Messaged'], ['replied', 'Replied'], ['talked', 'Talked']];
const TRACKS = { uiux: 'UI/UX & product', visual: 'Motion & visual', eng: 'Design eng & AI', music: 'Music industry' };
const WHERE = { remote: 'Remote', local: 'KC / Lawrence', relocate: 'Relocation city', us: 'Other US city', abroad: 'Abroad' };
const FOLLOW_DAYS = 7;

let data = { jobs: [], sources: [], watchlist: [], boards: {} };
let tab = 'all';
const opened = new Set();
const blank = () => ({ status: {}, hidden: {}, notes: {}, apps: {}, contacts: [] });
let store = blank();
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };

const today = new Date(); today.setHours(0, 0, 0, 0);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TODAY = iso(today);
const plus = n => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };
const daysAgo = d => { if (!d) return null; const [y, m, dd] = d.split('-').map(Number); return Math.round((today - new Date(y, m - 1, dd)) / 864e5); };
const ago = d => { const n = daysAgo(d); if (n === null) return ''; if (n <= 0) return 'today'; if (n < 7) return `${n}d ago`; if (n < 60) return `${Math.round(n / 7)}w ago`; return `${Math.round(n / 30)}mo ago`; };
const day = d => { if (!d) return ''; const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
const isNew = j => Math.min(daysAgo(j.firstSeen) ?? 99, daysAgo(j.posted) ?? 99) <= 3;
const app = id => store.apps[id];
const st = j => app(j.id)?.stage || '';
const short = l => !l ? '' : l.length > 60 ? (/united states|u\.s\./i.test(l) ? 'Americas, incl. United States' : l.slice(0, 57) + '…') : l;
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const li = q => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(q);
const kuLink = co => li(`"University of Kansas" "${co}"`);
const p3Link = co => li(`Propaganda3 "${co}"`);
const netLink = co => li(`"${co}"`) + '&network=%5B%22F%22%2C%22S%22%5D';
const liJobs = co => 'https://www.linkedin.com/jobs/search/?keywords=' + encodeURIComponent(`"${co}" designer`);
const compact = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(inc|llc|ltd|gmbh|co|corp|corporation|company|the)\b/g, '').replace(/[^a-z0-9]/g, '');
const coKeys = c => [c.name, ...(c.aliases || [])].map(compact);
const contactsAt = c => store.contacts.filter(p => coKeys(c).includes(compact(p.company)));
const due = a => ACTIVE.includes(a.stage) && a.followUp && a.followUp <= TODAY;

function track(j, stage) {
  const a = app(j.id) || { id: j.id, title: j.title, company: j.company, url: j.url, location: short(j.location), added: TODAY, applied: '', followUp: '', contact: '', history: [] };
  setStage(a, stage);
}
function setStage(a, stage) {
  if (!stage) { delete store.apps[a.id]; save(); render(); return; }
  if (a.stage !== stage) a.history = [...(a.history || []), { s: stage, d: TODAY }];
  if (stage === 'applied' && !a.applied) { a.applied = TODAY; if (!a.followUp) a.followUp = plus(FOLLOW_DAYS); }
  if (!ACTIVE.includes(stage)) a.followUp = '';
  a.stage = stage;
  store.apps[a.id] = a; save(); render();
}

function pick() {
  const q = $('#q').value.trim().toLowerCase(), tr = $('#track').value, wh = $('#where').value, age = +$('#age').value || 0, senior = $('#senior').checked;
  let rows = data.jobs.filter(j => {
    const hid = !!store.hidden[j.id];
    if (tab === 'hidden') return hid;
    if (hid) return false;
    if (tab === 'new' && !isNew(j)) return false;
    if (tab === 'watch' && !j.watchlist) return false;
    return true;
  }).filter(j =>
    (tab === 'hidden' || senior || j.level !== 'senior') &&
    (!q || `${j.title} ${j.company}`.toLowerCase().includes(q)) &&
    (!tr || j.tracks.includes(tr)) &&
    (!wh || j.where === wh) &&
    (!age || (daysAgo(j.posted) ?? 999) <= age));
  const s = $('#sort').value;
  rows.sort(s === 'watch' ? (a, b) => (b.watchlist - a.watchlist) || b.score - a.score
    : s === 'new' ? (a, b) => (b.posted || '').localeCompare(a.posted || '')
    : s === 'company' ? (a, b) => (a.company || '').localeCompare(b.company || '')
    : (a, b) => b.score - a.score);
  return rows;
}

function stageOpts(cur, empty) {
  return (empty ? `<option value="">${empty}</option>` : '') + STAGES.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('');
}
const people = co => `<span class="people">Find people at ${esc(co)}: <a href="${esc(kuLink(co))}" target="_blank" rel="noopener">KU ↗</a> <a href="${esc(p3Link(co))}" target="_blank" rel="noopener">Propaganda3 ↗</a></span>`;

function row(j) {
  const s = st(j), hid = !!store.hidden[j.id];
  const tags = [
    ...j.tracks.map(t => `<span class="tag">${esc(TRACKS[t] || t)}</span>`),
    `<span class="tag">${esc(WHERE[j.where] || j.where)}</span>`,
    j.level === 'senior' ? '<span class="tag senior">Senior</span>' : j.level === 'junior' ? '<span class="tag new">Early career</span>' : '',
    j.watchlist ? '<span class="tag watch">Watchlist</span>' : '',
    isNew(j) ? '<span class="tag new">New</span>' : '',
  ].join('');
  const ask = opened.has(j.id) && (!s || s === 'saved') ? `<button class="btn on" data-act="applied" data-id="${esc(j.id)}">Mark applied</button>` : '';
  return `<li class="job">
    <div class="fit${j.score >= 70 ? ' hi' : ''}" title="Fit score out of 100">${esc(j.score)}</div>
    <div>
      <a class="t" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener" data-act="open" data-id="${esc(j.id)}">${esc(j.title)}</a>
      <div class="meta">${esc(j.company)} · ${esc(short(j.location) || 'Location not listed')}${j.salary ? ' · ' + esc(j.salary) : ''} · ${esc(ago(j.posted) || 'date unknown')}</div>
      <div class="tags">${tags}</div>
      <p class="why">Why: ${esc(j.why)}</p>
      <p class="why">${people(j.company)}</p>
    </div>
    <div class="acts">
      ${ask}
      <button class="btn icon${s === 'saved' ? ' on' : ''}" data-act="save" data-id="${esc(j.id)}" aria-label="${s === 'saved' ? 'Unsave' : 'Save'}" title="Save">${s === 'saved' ? '★' : '☆'}</button>
      <select class="status" data-act="status" data-id="${esc(j.id)}" aria-label="Tracker stage">${stageOpts(s, 'Track…')}</select>
      <button class="btn" data-act="hide" data-id="${esc(j.id)}">${hid ? 'Unhide' : 'Hide'}</button>
      <a class="btn primary" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener" data-act="open" data-id="${esc(j.id)}">Apply ↗</a>
    </div>
    <details class="note"${store.notes[j.id] ? ' open' : ''}>
      <summary>${store.notes[j.id] ? 'Note' : 'Add a note'}</summary>
      <textarea data-act="note" data-id="${esc(j.id)}" rows="2" placeholder="Contact, deadline, portfolio pieces to send…">${esc(store.notes[j.id] || '')}</textarea>
    </details>
  </li>`;
}

function card(a) {
  const id = esc(a.id), url = safeUrl(a.url);
  const hist = (a.history || []).map(h => `${STAGE[h.s] || h.s} ${day(h.d)}`).join(' → ');
  const flag = due(a) ? `<span class="tag due">Follow up ${a.followUp < TODAY ? 'overdue' : 'today'}</span>` : '';
  return `<li class="card${due(a) ? ' is-due' : ''}">
    <div class="c-co">${esc(a.company || 'Company')}</div>
    ${url ? `<a class="c-t" href="${esc(url)}" target="_blank" rel="noopener">${esc(a.title || 'Role')} ↗</a>` : `<div class="c-t">${esc(a.title || 'Role')}</div>`}
    ${a.location ? `<div class="c-meta">${esc(a.location)}</div>` : ''}
    ${flag}
    <label class="f"><span>Stage</span><select data-act="stage" data-id="${id}">${stageOpts(a.stage)}</select></label>
    <div class="f2">
      <label class="f"><span>Applied</span><input type="date" data-act="field" data-field="applied" data-id="${id}" value="${esc(a.applied)}"></label>
      <label class="f"><span>Follow up</span><input type="date" data-act="field" data-field="followUp" data-id="${id}" value="${esc(a.followUp)}"></label>
    </div>
    <label class="f"><span>Contact</span><input type="text" data-act="field" data-field="contact" data-id="${id}" value="${esc(a.contact)}" placeholder="Recruiter or referral"></label>
    <details class="note"${store.notes[a.id] ? ' open' : ''}>
      <summary>${store.notes[a.id] ? 'Note' : 'Add a note'}</summary>
      <textarea data-act="note" data-id="${id}" rows="3" placeholder="Interview dates, who you talked to, what to send next…">${esc(store.notes[a.id] || '')}</textarea>
    </details>
    <div class="c-foot">
      <span class="c-hist">${esc(hist)}</span>
      <span>${people(a.company || '')}</span>
      <button class="link" data-act="remove" data-id="${id}">Remove</button>
    </div>
  </li>`;
}

function renderTracker() {
  const apps = Object.values(store.apps);
  const dueList = apps.filter(due).sort((a, b) => a.followUp.localeCompare(b.followUp));
  $('#dueBox').innerHTML = dueList.length
    ? `<b>${dueList.length} follow-up${dueList.length === 1 ? '' : 's'} due:</b> ` + dueList.map(a => `${esc(a.company)} (${esc(a.title)})`).join(', ')
    : '';
  $('#dueBox').hidden = !dueList.length;
  $('#board').innerHTML = COLUMNS.map(([k, label, stages]) => {
    const list = apps.filter(a => stages.includes(a.stage)).sort((a, b) => (b.history?.at(-1)?.d || '').localeCompare(a.history?.at(-1)?.d || ''));
    return `<section class="col" aria-label="${label}"><h3>${label} <span class="n">${list.length}</span></h3>
      <ol class="cards">${list.length ? list.map(card).join('') : `<li class="c-empty">${k === 'saved' ? 'Star a job or add one above.' : 'Nothing here yet.'}</li>`}</ol></section>`;
  }).join('');
}

function companies() {
  const set = new Map();
  for (const a of Object.values(store.apps)) if (a.company) set.set(a.company.toLowerCase(), a.company);
  for (const c of store.contacts) if (c.company) set.set(c.company.toLowerCase(), c.company);
  return [...set.values()].sort((a, b) => a.localeCompare(b));
}

function renderReach() {
  $('#coList').innerHTML = companies().map(co => {
    const n = store.contacts.filter(c => (c.company || '').toLowerCase() === co.toLowerCase()).length;
    return `<li><b>${esc(co)}</b><span class="muted">${n ? `${n} contact${n === 1 ? '' : 's'}` : ''}</span>
      <a class="btn" href="${esc(kuLink(co))}" target="_blank" rel="noopener">KU people ↗</a>
      <a class="btn" href="${esc(p3Link(co))}" target="_blank" rel="noopener">Propaganda3 alumni ↗</a></li>`;
  }).join('') || '<li class="muted">Track a job or add a contact and its company shows up here.</li>';
  $('#contacts').innerHTML = store.contacts.length ? store.contacts.map((c, i) => {
    const url = safeUrl(c.url);
    const opts = CSTATUS.map(([v, l]) => `<option value="${v}"${v === c.status ? ' selected' : ''}>${l}</option>`).join('');
    const copies = [['note', 'Copy note'], ['follow', 'Copy follow-up']].filter(([k]) => c[k])
      .map(([k, l]) => `<button class="btn" data-act="ccopy" data-k="${k}" data-i="${i}">${l}</button>`).join('');
    return `<li class="contact">
      <div><b>${c.rank ? `<span class="c-rank">#${esc(c.rank)}</span> ` : ''}${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(c.name)} ↗</a>` : esc(c.name)}</b>
        <div class="c-meta">${esc([c.company, c.how, c.via].filter(Boolean).join(' · '))}</div>
        ${c.why ? `<div class="c-why">${esc(c.why)}</div>` : ''}</div>
      <select data-act="cstatus" data-i="${i}" aria-label="Contact status">${opts}</select>
      <label class="f"><span>Last contact</span><input type="date" data-act="cfield" data-i="${i}" value="${esc(c.last || '')}"></label>
      <button class="link" data-act="cremove" data-i="${i}">Remove</button>
      ${copies ? `<div class="c-copy">${copies}<span class="muted" aria-live="polite"></span></div>` : ''}
    </li>`;
  }).join('') : '<li class="muted">No contacts yet. When you find someone through the links above, add them here.</li>';
}

function render() {
  const visible = data.jobs.filter(j => !store.hidden[j.id]);
  const apps = Object.values(store.apps);
  const listTab = !['tracker', 'reach', 'watch'].includes(tab);
  $('#bar').hidden = !listTab; $('#count').hidden = !listTab; $('#list').hidden = !listTab;
  $('#tracker').hidden = tab !== 'tracker'; $('#reach').hidden = tab !== 'reach';

  if (listTab) {
    const rows = pick();
    const seniorHidden = !$('#senior').checked && tab !== 'hidden' ? visible.filter(j => j.level === 'senior').length : 0;
    $('#count').textContent = `${rows.length} ${rows.length === 1 ? 'job' : 'jobs'}` + (seniorHidden ? ` · ${seniorHidden} senior roles hidden` : '');
    $('#list').innerHTML = rows.length ? rows.map(row).join('') : '<li class="empty">Nothing matches these filters yet.</li>';
  }
  if (tab === 'tracker') renderTracker();
  if (tab === 'reach') renderReach();

  const counts = {
    all: visible.length, new: visible.filter(isNew).length,
    tracker: apps.length, reach: store.contacts.length,
    watch: (data.watchlist || []).length, hidden: Object.keys(store.hidden).filter(id => data.jobs.some(j => j.id === id)).length,
  };
  for (const b of document.querySelectorAll('#tabs button')) {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.innerHTML = `${esc(b.dataset.label)}<span class="n">${counts[b.dataset.tab]}</span>`;
  }
  const dueN = apps.filter(due).length;
  $('#stats').innerHTML = [['New jobs', counts.new], ['Applied', apps.filter(a => ACTIVE.includes(a.stage)).length], ['Interviewing', apps.filter(a => a.stage === 'interviewing').length], ['Follow-ups due', dueN]]
    .map(([l, n]) => `<div${l === 'Follow-ups due' && n ? ' class="hot"' : ''}><dt>${l}</dt><dd>${n}</dd></div>`).join('');

  $('#watch').hidden = tab !== 'watch';
  if (tab === 'watch') renderWatch();
}

function renderWatch() {
  const q = compact($('#wq').value), g = $('#wgroup').value, show = $('#wshow').value;
  const roles = c => data.jobs.filter(j => j.watchlist && (j.watch === c.name || coKeys(c).includes(compact(j.company))) && !store.hidden[j.id]);
  const list = (data.watchlist || []).map(c => ({ c, r: roles(c), p: contactsAt(c) })).filter(({ c, r, p }) =>
    (!q || coKeys(c).some(k => k.includes(q)) || compact(c.group).includes(q)) && (!g || c.group === g) &&
    (show !== 'open' || r.length) && (show !== 'people' || p.length) && (show !== 'pattern' || c.pattern));
  const open = list.filter(x => x.r.length).length;
  $('#wcount').textContent = `${list.length} ${list.length === 1 ? 'company' : 'companies'} · ${open} hiring a designer now`;
  const groups = [...new Set((data.watchlist || []).map(c => c.group))];
  $('#wlist').innerHTML = groups.map(group => {
    const rows = list.filter(x => x.c.group === group);
    if (!rows.length) return '';
    rows.sort((a, b) => b.r.length - a.r.length || b.p.length - a.p.length);
    return `<h2>${esc(group)} <span class="n">${rows.length}</span></h2><ul class="wl">${rows.map(({ c, r, p }) => {
      const b = data.boards?.[c.name] || {};
      const careers = safeUrl(c.careers || b.url);
      const senior = r.filter(j => j.level === 'senior').length;
      const status = r.length
        ? `<button class="link hot" data-act="wroles" data-co="${esc(c.name)}">${r.length} design ${r.length === 1 ? 'role' : 'roles'} open${senior ? ` (${senior} senior)` : ''}</button>`
        : '<span class="muted">No design roles open</span>';
      const src = b.ats && !b.error ? `Read daily from its ${esc(b.ats[0].toUpperCase() + b.ats.slice(1))} board` : b.error ? 'Its board failed on the last refresh' : b.none ? 'No public board found, so check LinkedIn' : 'Board not checked yet';
      return `<li>
        <div class="wl-main"><b>${esc(c.name)}</b> <span class="muted">${esc(c.hq || '')}</span>
          <div class="wl-why">${esc(c.why || '')}</div>
          <div class="wl-meta">${status}${c.pattern ? ` · <span class="muted">Hiring pattern: ${esc(c.pattern)}</span>` : ''}</div>
          ${p.length ? `<div class="wl-meta">You know: ${p.map(x => esc(x.name)).join(', ')}</div>` : ''}
          <div class="wl-src muted">${src}</div></div>
        <div class="wl-links">
          ${careers ? `<a class="btn" href="${esc(careers)}" target="_blank" rel="noopener">Careers ↗</a>` : ''}
          <a class="btn" href="${esc(liJobs(c.name))}" target="_blank" rel="noopener">LinkedIn jobs ↗</a>
          <a class="btn" href="${esc(netLink(c.name))}" target="_blank" rel="noopener">My network ↗</a>
          <a class="btn" href="${esc(kuLink(c.name))}" target="_blank" rel="noopener">KU ↗</a>
          <a class="btn" href="${esc(p3Link(c.name))}" target="_blank" rel="noopener">Propaganda3 ↗</a>
        </div></li>`;
    }).join('')}</ul>`;
  }).join('') || '<p class="empty">No companies match.</p>';
}

const job = id => data.jobs.find(j => j.id === id);

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const id = t.dataset.id, act = t.dataset.act, j = id && job(id);
  if (act === 'save' && j) { if (st(j) === 'saved') setStage(app(id), ''); else track(j, 'saved'); }
  if (act === 'applied' && j) { opened.delete(id); track(j, 'applied'); }
  if (act === 'hide') { if (store.hidden[id]) delete store.hidden[id]; else store.hidden[id] = true; save(); render(); }
  if (act === 'open') { opened.add(id); setTimeout(render, 300); }
  if (act === 'remove' && app(id) && confirm(`Remove ${app(id).company || 'this application'} from your tracker?`)) setStage(app(id), '');
  if (act === 'wroles') { tab = 'all'; $('#q').value = t.dataset.co; $('#senior').checked = true; $('#track').value = ''; $('#where').value = ''; $('#age').value = ''; render(); window.scrollTo(0, 0); }
  if (act === 'cremove') { store.contacts.splice(+t.dataset.i, 1); save(); render(); }
  if (act === 'ccopy') {
    const c = store.contacts[+t.dataset.i], text = c && c[t.dataset.k], msg = t.parentElement.querySelector('.muted');
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => { msg.textContent = 'Copied. Paste it into LinkedIn and make it yours.'; },
      () => { msg.textContent = text; });
  }
});
document.addEventListener('change', e => {
  const t = e.target, id = t.dataset.id;
  if (t.dataset.act === 'status') { const j = job(id); if (!j) return; if (t.value) track(j, t.value); else if (app(id)) setStage(app(id), ''); }
  if (t.dataset.act === 'stage' && app(id)) setStage(app(id), t.value);
  if (t.dataset.act === 'field' && app(id)) { app(id)[t.dataset.field] = t.value.trim(); save(); if (t.dataset.field !== 'contact') render(); }
  if (t.dataset.act === 'cstatus') { store.contacts[+t.dataset.i].status = t.value; save(); }
  if (t.dataset.act === 'cfield') { store.contacts[+t.dataset.i].last = t.value; save(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.act === 'note') { const v = t.value.trim(); if (v) store.notes[t.dataset.id] = t.value; else delete store.notes[t.dataset.id]; save(); }
});
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.tab; render(); } });
for (const id of ['#q', '#track', '#where', '#age', '#sort', '#senior', '#wq', '#wgroup', '#wshow']) $(id).addEventListener('input', render);

$('#addApp').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target), title = f.get('title').trim(), company = f.get('company').trim();
  if (!title || !company) return;
  const a = { id: 'm-' + Date.now().toString(36), manual: true, title, company, url: f.get('url').trim(), location: '', added: TODAY, applied: '', followUp: '', contact: '', history: [] };
  const date = f.get('applied');
  setStage(a, f.get('stage'));
  if (date && a.applied) { a.applied = date; if (ACTIVE.includes(a.stage)) { const d = new Date(date + 'T00:00'); d.setDate(d.getDate() + FOLLOW_DAYS); a.followUp = iso(d); } save(); render(); }
  e.target.reset();
});
$('#addContact').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target), name = f.get('name').trim();
  if (!name) return;
  store.contacts.push({ name, company: f.get('company').trim(), how: f.get('how'), url: f.get('url').trim(), status: 'todo', last: '' });
  save(); render(); e.target.reset();
});
$('#importBtn').addEventListener('click', () => {
  const out = $('#importMsg');
  let list;
  try { list = JSON.parse($('#importBox').value); } catch { out.textContent = "That doesn't look like a list. Paste the whole block from the outreach doc, brackets included."; return; }
  if (!Array.isArray(list)) { out.textContent = 'Paste the whole list, starting with [ and ending with ].'; return; }
  const key = c => `${(c.name || '').toLowerCase()}|${(c.company || '').toLowerCase()}`;
  let added = 0, updated = 0;
  for (const p of list) {
    if (!p || typeof p.name !== 'string' || !p.name.trim()) continue;
    const c = { name: p.name.trim() };
    for (const k of ['company', 'how', 'via', 'url', 'why', 'note', 'follow']) if (typeof p[k] === 'string') c[k] = p[k].trim();
    if (Number.isFinite(+p.rank) && +p.rank > 0) c.rank = +p.rank;
    const old = store.contacts.find(x => key(x) === key(c));
    if (old) { Object.assign(old, c); updated++; } else { store.contacts.push({ ...c, status: 'todo', last: '' }); added++; }
  }
  store.contacts = store.contacts.map((c, i) => [c, i]).sort(([a, i], [b, j]) => (a.rank || 1e9) - (b.rank || 1e9) || i - j).map(([c]) => c);
  save(); render();
  out.textContent = `Added ${added}, updated ${updated}. They stay in this browser only.`;
  $('#importBox').value = '';
});
$('#csv').addEventListener('click', () => {
  const head = ['Company', 'Role', 'Stage', 'Applied', 'Follow up', 'Contact', 'Link', 'Note'];
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head, ...Object.values(store.apps).map(a => [a.company, a.title, STAGE[a.stage], a.applied, a.followUp, a.contact, a.url, store.notes[a.id] || ''])].map(r => r.map(q).join(','));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  link.download = `applications-${TODAY}.csv`; link.click(); URL.revokeObjectURL(link.href);
});

$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(store)); $('#ioMsg').textContent = 'Copied. Paste it somewhere safe.'; }
  catch { $('#paste').value = JSON.stringify(store); $('#ioMsg').textContent = 'Copying was blocked, so the backup is in the box above. Select it and copy it yourself.'; }
});
$('#restore').addEventListener('click', () => {
  try { const v = JSON.parse($('#paste').value); store = { ...blank(), ...v }; migrate(); save(); render(); $('#ioMsg').textContent = 'Restored.'; }
  catch { $('#ioMsg').textContent = 'That doesn’t look like a backup from this page.'; }
});

// Older versions kept only a status per job. Copy each one into the tracker so it survives the job leaving the feed.
function migrate() {
  for (const [id, s] of Object.entries(store.status || {})) {
    const j = job(id);
    if (!j) continue;
    if (!store.apps[id]) store.apps[id] = { id, title: j.title, company: j.company, url: j.url, location: short(j.location), added: TODAY, applied: s === 'saved' ? '' : TODAY, followUp: '', contact: '', history: [{ s, d: TODAY }], stage: s };
    delete store.status[id];
  }
  save();
}

fetch('jobs.json', { cache: 'no-store' }).then(r => r.json()).then(d => {
  data = d;
  migrate();
  $('#wgroup').innerHTML = '<option value="">All groups</option>' + [...new Set((d.watchlist || []).map(c => c.group))].map(g => `<option>${esc(g)}</option>`).join('');
  $('#track').innerHTML = '<option value="">All tracks</option>' + Object.entries(TRACKS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  const when = new Date(d.generated);
  $('#updated').textContent = d.sample
    ? 'Sample listings gathered in Nov and Dec 2026. Live listings arrive once the daily refresh runs.'
    : `Updated ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · refreshes every morning`;
  $('#sources').innerHTML = (d.sources || []).map(s => `<li class="${s.ok ? '' : 'bad'}">${esc(s.name)}: ${s.ok ? esc(s.count) + ' pulled' + (s.note ? ' (' + esc(s.note) + ')' : '') : esc(s.error || 'failed')}</li>`).join('');
  render();
}).catch(() => { $('#updated').textContent = 'Couldn’t load jobs.json.'; render(); });
}
