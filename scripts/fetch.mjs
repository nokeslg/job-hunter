// Pulls design jobs from free sources, scores them and writes site/jobs.json.
// Node 20+, no dependencies.  Usage: node scripts/fetch.mjs [--offline file.json]
import { readFile, writeFile } from 'node:fs/promises';
import { classify, dedupe } from './score.mjs';
import { jsearch } from './jsearch.mjs';

const root = new URL('..', import.meta.url);
const read = async p => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const profile = await read('config/profile.json');
const watch = (await read('config/watchlist.json')).companies;
// Hard no: these companies' jobs are dropped before scoring.
profile.blocklist = (await read('config/blocklist.json')).companies;
const UA = { 'User-Agent': 'job-hunter-dashboard (personal job search; github actions)' };

async function get(url, as = 'json') {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return as === 'json' ? r.json() : r.text();
}
const day = d => { const t = typeof d === 'number' ? (d < 1e12 ? d * 1000 : d) : Date.parse(d); return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10); };
const money = (min, max, cur = 'USD') => (min || max) ? `${cur === 'USD' ? '$' : cur + ' '}${[min, max].filter(Boolean).map(n => Math.round(n / 1000) + 'k').join('–')}` : '';
const strip = s => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();

const SOURCES = {
  async remotive() {
    const d = await get('https://remotive.com/api/remote-jobs?category=design');
    return d.jobs.map(j => ({ id: 'remotive-' + j.id, title: j.title, company: j.company_name, location: j.candidate_required_location, remote: true, type: j.job_type, posted: day(j.publication_date), salary: j.salary || '', url: j.url }));
  },
  async remoteok() {
    const d = await get('https://remoteok.com/api?tag=design');
    return d.filter(j => j.id && j.position).map(j => ({ id: 'remoteok-' + j.id, title: j.position, company: j.company, location: j.location || 'Remote', remote: true, type: '', posted: day(j.date), salary: money(j.salary_min, j.salary_max), url: j.url }));
  },
  async himalayas() {
    const jobs = [];
    for (let page = 1; page <= 5; page++) {
      const d = await get(`https://himalayas.app/jobs/api/search?q=designer&page=${page}`);
      const got = (d.jobs || []).filter(j => !jobs.some(k => k.guid === j.guid));
      if (!got.length) break;
      jobs.push(...got);
    }
    return jobs.map(j => ({ id: 'himalayas-' + (j.guid || j.applicationLink), title: j.title, company: j.companyName, location: (j.locationRestrictions || []).join(', ') || 'Remote', remote: true, type: j.employmentType, posted: day(j.pubDate), salary: money(j.minSalary, j.maxSalary, j.currency), url: j.applicationLink }));
  },
  async jobicy() {
    const d = await get('https://jobicy.com/api/v2/remote-jobs?count=100&tag=designer');
    return (d.jobs || []).map(j => ({ id: 'jobicy-' + j.id, title: strip(j.jobTitle), company: j.companyName, location: j.jobGeo, remote: true, type: [].concat(j.jobType || []).join(', '), posted: day(j.pubDate), salary: money(j.annualSalaryMin, j.annualSalaryMax, j.salaryCurrency), url: j.url }));
  },
  async weworkremotely() {
    const xml = await get('https://weworkremotely.com/categories/remote-design-jobs.rss', 'text');
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
      const tag = t => strip((it.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1]);
      const [company, ...rest] = tag('title').split(': ');
      return { id: 'wwr-' + tag('guid'), title: rest.join(': ') || company, company: rest.length ? company : '', location: tag('region') || 'Remote', remote: true, type: tag('type'), posted: day(tag('pubDate')), salary: '', url: tag('link') };
    });
  },
  async themuse() {
    const out = [];
    for (let page = 0; page < 5; page++) {
      const d = await get(`https://www.themuse.com/api/public/jobs?category=Design%20and%20UX&page=${page}`);
      for (const j of d.results || []) {
        const level = (j.levels || []).map(l => l.name).join(' ');
        out.push({ id: 'muse-' + j.id, title: j.name + (/entry/i.test(level) ? ' (entry level)' : ''), company: j.company?.name, location: (j.locations || []).map(l => l.name).join(' • '), remote: /flexible|remote/i.test(JSON.stringify(j.locations)), type: j.type || '', posted: day(j.publication_date), salary: '', url: j.refs?.landing_page });
      }
      if (page + 1 >= (d.page_count || 0)) break;
    }
    return out;
  },
  jsearch,
  async adzuna() {
    const { ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key } = process.env;
    if (!id || !key) throw new Error('skipped: no ADZUNA keys set');
    const out = [];
    for (const where of ['Kansas City', 'Lawrence, Kansas', '']) {
      const q = new URLSearchParams({ app_id: id, app_key: key, what_or: 'designer ux motion', results_per_page: '50', ...(where && { where, distance: '60' }) });
      const d = await get(`https://api.adzuna.com/v1/api/jobs/us/search/1?${q}`);
      for (const j of d.results || []) out.push({ id: 'adzuna-' + j.id, title: strip(j.title), company: j.company?.display_name, location: j.location?.display_name, remote: /remote/i.test(j.title + j.description), type: j.contract_time || '', posted: day(j.created), salary: money(j.salary_min, j.salary_max), url: j.redirect_url });
    }
    return out;
  },
};

// ---- Watchlist career boards ----
const compact = s => (s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(inc|llc|ltd|gmbh|co|corp|corporation|company|the)\b/g, '').replace(/[^a-z0-9]/g, '');
const named = (c, text) => { const words = [c.name, ...(c.aliases || [])].map(compact).filter(w => w.length >= 4); const t = compact(text); return words.some(w => t.includes(w) || (t.length >= 4 && w.includes(t))); };
const mentions = (c, jobs, field) => jobs.slice(0, 5).some(j => named(c, String(j[field] || '').slice(0, 4000)));
const wdDay = s => { const m = /(\d+)\+? days? ago/i.exec(s || ''); if (/today/i.test(s || '')) return day(Date.now()); if (/yesterday/i.test(s || '')) return day(Date.now() - 864e5); return m ? day(Date.now() - m[1] * 864e5) : null; };
async function tryGet(url, opt) { try { const r = await fetch(url, { headers: { ...UA, 'Content-Type': 'application/json', Accept: 'application/json' }, signal: AbortSignal.timeout(15000), ...opt }); return r.ok ? await r.json() : null; } catch { return null; } }

// Looks for a company's public board. A board only counts when it names the company, so a shared slug can't pull in a stranger's jobs.
async function discover(c) {
  for (const t of c.try || []) {
    const gh = await tryGet(`https://boards-api.greenhouse.io/v1/boards/${t}`);
    if (gh?.name && named(c, gh.name)) return { ats: 'greenhouse', token: t };
    const lv = await tryGet(`https://api.lever.co/v0/postings/${t}?mode=json&limit=5`);
    if (Array.isArray(lv) && lv.length && mentions(c, lv, 'descriptionPlain')) return { ats: 'lever', token: t };
    const ab = await tryGet(`https://api.ashbyhq.com/posting-api/job-board/${t}`);
    if (ab?.jobs?.length && mentions(c, ab.jobs, 'descriptionPlain')) return { ats: 'ashby', token: t };
    const wk = await tryGet(`https://apply.workable.com/api/v1/widget/accounts/${t}`);
    if (wk?.name && named(c, wk.name)) return { ats: 'workable', token: t };
    const rc = await tryGet(`https://${t}.recruitee.com/api/offers/`);
    if (rc?.offers?.length && named(c, rc.offers[0].company_name)) return { ats: 'recruitee', token: t };
    const sr = await tryGet(`https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=1`);
    if (sr?.totalFound && named(c, sr.content?.[0]?.company?.name)) return { ats: 'smartrecruiters', token: t };
  }
  for (const { tenant, sites } of c.workday || []) for (const wd of ['wd1', 'wd3', 'wd5', 'wd12']) for (const site of sites) {
    const host = `${tenant}.${wd}.myworkdayjobs.com`;
    const d = await tryGet(`https://${host}/wday/cxs/${tenant}/${site}/jobs`, { method: 'POST', body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: '' }) });
    if (d && typeof d.total === 'number') return { ats: 'workday', host, tenant, site };
  }
  return null;
}

function boardUrl(b) {
  if (!b) return '';
  return { greenhouse: `https://boards.greenhouse.io/${b.token}`, lever: `https://jobs.lever.co/${b.token}`, ashby: `https://jobs.ashbyhq.com/${b.token}`, workable: `https://apply.workable.com/${b.token}/`, recruitee: `https://${b.token}.recruitee.com/`, smartrecruiters: `https://careers.smartrecruiters.com/${b.token}`, workday: `https://${b.host}/${b.site}` }[b.ats] || '';
}

async function companyBoard(c, b) {
  const base = { company: c.name, watch: c.name };
  if (b.ats === 'greenhouse') {
    const d = await get(`https://boards-api.greenhouse.io/v1/boards/${b.token}/jobs`);
    return d.jobs.map(j => ({ ...base, id: `gh-${b.token}-${j.id}`, title: j.title, location: j.location?.name || '', remote: /remote/i.test(j.location?.name), type: '', posted: day(j.first_published || j.updated_at), salary: '', url: j.absolute_url }));
  }
  if (b.ats === 'lever') {
    const d = await get(`https://api.lever.co/v0/postings/${b.token}?mode=json`);
    return d.map(j => ({ ...base, id: `lever-${b.token}-${j.id}`, title: j.text, location: j.categories?.location || '', remote: j.workplaceType === 'remote', type: j.categories?.commitment || '', posted: day(j.createdAt), salary: '', url: j.hostedUrl }));
  }
  if (b.ats === 'ashby') {
    const d = await get(`https://api.ashbyhq.com/posting-api/job-board/${b.token}`);
    return d.jobs.map(j => ({ ...base, id: `ashby-${b.token}-${j.id}`, title: j.title, location: j.location || '', remote: !!j.isRemote, type: j.employmentType || '', posted: day(j.publishedAt), salary: '', url: j.jobUrl }));
  }
  if (b.ats === 'workable') {
    const d = await get(`https://apply.workable.com/api/v1/widget/accounts/${b.token}`);
    return (d.jobs || []).map(j => ({ ...base, id: `workable-${b.token}-${j.shortcode}`, title: j.title, location: [j.city, j.state, j.country].filter(Boolean).join(', '), remote: !!j.telecommuting, type: j.employment_type || '', posted: day(j.published_on || j.created_at), salary: '', url: j.url || j.shortlink }));
  }
  if (b.ats === 'recruitee') {
    const d = await get(`https://${b.token}.recruitee.com/api/offers/`);
    return (d.offers || []).map(j => ({ ...base, id: `recruitee-${b.token}-${j.id}`, title: j.title, location: j.location || '', remote: !!j.remote, type: j.employment_type_code || '', posted: day(j.published_at || j.created_at), salary: '', url: j.careers_url }));
  }
  if (b.ats === 'smartrecruiters') {
    const d = await get(`https://api.smartrecruiters.com/v1/companies/${b.token}/postings?limit=100&q=design`);
    return (d.content || []).map(j => ({ ...base, id: `sr-${b.token}-${j.id}`, title: j.name, location: [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(', '), remote: !!j.location?.remote, type: j.typeOfEmployment?.label || '', posted: day(j.releasedDate), salary: '', url: `https://jobs.smartrecruiters.com/${b.token}/${j.id}` }));
  }
  if (b.ats === 'workday') {
    const out = [];
    for (const q of ['designer', 'design']) for (let offset = 0; offset < 100; offset += 20) {
      const r = await fetch(`https://${b.host}/wday/cxs/${b.tenant}/${b.site}/jobs`, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: q }), signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      for (const j of d.jobPostings || []) if (!out.some(o => o.url.endsWith(j.externalPath))) out.push({ ...base, id: `wd-${b.tenant}-${j.externalPath}`, title: j.title, location: j.locationsText || '', remote: /remote/i.test(j.locationsText || ''), type: '', posted: wdDay(j.postedOn), salary: '', url: `https://${b.host}/${b.site}${j.externalPath}` });
      if ((d.jobPostings || []).length < 20) break;
    }
    return out;
  }
  throw new Error(`unknown ats "${b.ats}"`);
}

let prevBoards = {};
try { prevBoards = (await read('site/jobs.json')).boards || {}; } catch {}
const RECHECK_DAYS = 7;
const stale = d => !d || (Date.now() - Date.parse(d)) / 864e5 >= RECHECK_DAYS;

// Finds each company's board (pinned, remembered, or searched for) and reads its jobs.
async function watchBoards(raw) {
  const boards = {}, now = new Date().toISOString().slice(0, 10);
  let i = 0;
  const one = async c => {
    const prev = prevBoards[c.name];
    // A remembered board only stands while its name is still on the company's try list, so removing a wrong one forces a fresh search.
    let b = c.board || (prev?.ats && !prev.error && (prev.ats === 'workday' || (c.try || []).includes(prev.token)) ? prev : null);
    let checked = prev?.checked || null;
    if (!b && !(c.try || c.workday) ) { boards[c.name] = { none: true, checked: now }; return; }
    if (!b && (stale(checked) || prev?.error || prev?.ats)) { b = await discover(c); checked = now; }
    if (!b) { boards[c.name] = { none: true, checked }; return; }
    const keep = { ats: b.ats, token: b.token, host: b.host, tenant: b.tenant, site: b.site, url: boardUrl(b), checked: checked || now };
    try { const jobs = await companyBoard(c, b); raw.push(...jobs); boards[c.name] = { ...keep, count: jobs.length }; }
    catch (e) { boards[c.name] = { ...keep, error: String(e.message || e).slice(0, 80) }; }
  };
  await Promise.all(Array.from({ length: 10 }, async () => { while (i < watch.length) await one(watch[i++]); }));
  return boards;
}

async function collect() {
  const raw = [], sources = [];
  let boards = {};
  const run = async (name, fn) => {
    try { const res = await fn(); const jobs = Array.isArray(res) ? res : res.jobs; raw.push(...jobs); sources.push({ name, ok: true, count: jobs.length, ...(res.note && { note: res.note }) }); }
    catch (e) { sources.push({ name, ok: false, count: 0, error: String(e.message || e).slice(0, 140) }); }
  };
  await Promise.all([
    ...Object.entries(SOURCES).map(([n, fn]) => run(n, fn)),
    (async () => {
      const got = [];
      boards = await watchBoards(got);
      raw.push(...got);
      const v = Object.values(boards);
      sources.push({ name: 'watchlist careers', ok: true, count: got.length, note: `${v.filter(b => b.ats && !b.error).length} boards read, ${v.filter(b => b.error).length} failed, ${v.filter(b => b.none).length} with no public board found` });
    })(),
  ]);
  return { raw, sources, boards };
}

const off = process.argv.indexOf('--offline');
const { raw, sources, boards = prevBoards } = off > -1 ? await read(process.argv[off + 1].replace(/^\.?\//, '')) : await collect();

let previous = {};
try { const prev = await read('site/jobs.json'); if (!prev.sample) for (const j of prev.jobs) previous[j.id] = j.firstSeen; } catch {}
const firstRun = off > -1 || !Object.keys(previous).length;
const today = new Date().toISOString().slice(0, 10);

const jobs = dedupe(raw.filter(j => j.title && j.url).map(j => classify(j, profile, watch)).filter(Boolean))
  .map(j => ({ ...j, firstSeen: previous[j.id] || (firstRun ? (j.posted || today) : today) }))
  .sort((a, b) => b.score - a.score || (b.posted || '').localeCompare(a.posted || ''));

const watchlist = watch.map(({ try: _t, workday: _w, board: _b, ...c }) => c);
const out = { generated: new Date().toISOString(), sample: off > -1, sources, watchlist, boards, jobs };
await writeFile(new URL('site/jobs.json', root), JSON.stringify(out, null, 1));
console.log(`${jobs.length} jobs kept from ${raw.length} pulled`);
for (const s of sources) console.log(`${s.ok ? 'ok  ' : 'FAIL'} ${s.name.padEnd(20)} ${s.count}${s.error ? '  ' + s.error : ''}${s.note ? '  ' + s.note : ''}`);
