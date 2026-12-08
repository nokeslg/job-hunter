// Pulls design jobs from free sources, scores them and writes site/jobs.json.
// Node 20+, no dependencies.  Usage: node scripts/fetch.mjs [--offline file.json]
import { readFile, writeFile } from 'node:fs/promises';
import { classify, dedupe } from './score.mjs';

const root = new URL('..', import.meta.url);
const read = async p => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const profile = await read('config/profile.json');
const watch = (await read('config/watchlist.json')).companies;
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

async function companyBoard(c) {
  if (c.ats === 'greenhouse') {
    const d = await get(`https://boards-api.greenhouse.io/v1/boards/${c.token}/jobs`);
    return d.jobs.map(j => ({ id: `gh-${c.token}-${j.id}`, title: j.title, company: c.name, watch: c.name, location: j.location?.name || '', remote: /remote/i.test(j.location?.name), type: '', posted: day(j.first_published || j.updated_at), salary: '', url: j.absolute_url }));
  }
  if (c.ats === 'lever') {
    const d = await get(`https://api.lever.co/v0/postings/${c.token}?mode=json`);
    return d.map(j => ({ id: `lever-${c.token}-${j.id}`, title: j.text, company: c.name, watch: c.name, location: j.categories?.location || '', remote: j.workplaceType === 'remote', type: j.categories?.commitment || '', posted: day(j.createdAt), salary: '', url: j.hostedUrl }));
  }
  if (c.ats === 'ashby') {
    const d = await get(`https://api.ashbyhq.com/posting-api/job-board/${c.token}`);
    return d.jobs.map(j => ({ id: `ashby-${c.token}-${j.id}`, title: j.title, company: c.name, watch: c.name, location: j.location || '', remote: !!j.isRemote, type: j.employmentType || '', posted: day(j.publishedAt), salary: '', url: j.jobUrl }));
  }
  throw new Error(`unknown ats "${c.ats}"`);
}

async function collect() {
  const raw = [], sources = [];
  const run = async (name, fn) => {
    try { const jobs = await fn(); raw.push(...jobs); sources.push({ name, ok: true, count: jobs.length }); }
    catch (e) { sources.push({ name, ok: false, count: 0, error: String(e.message || e).slice(0, 140) }); }
  };
  await Promise.all([
    ...Object.entries(SOURCES).map(([n, fn]) => run(n, fn)),
    ...watch.map(c => run(`${c.name} careers`, () => companyBoard(c))),
  ]);
  return { raw, sources };
}

const off = process.argv.indexOf('--offline');
const { raw, sources } = off > -1 ? await read(process.argv[off + 1].replace(/^\.?\//, '')) : await collect();

let previous = {};
try { const prev = await read('site/jobs.json'); if (!prev.sample) for (const j of prev.jobs) previous[j.id] = j.firstSeen; } catch {}
const firstRun = off > -1 || !Object.keys(previous).length;
const today = new Date().toISOString().slice(0, 10);

const jobs = dedupe(raw.filter(j => j.title && j.url).map(j => classify(j, profile, watch)).filter(Boolean))
  .map(j => ({ ...j, firstSeen: previous[j.id] || (firstRun ? (j.posted || today) : today) }))
  .sort((a, b) => b.score - a.score || (b.posted || '').localeCompare(a.posted || ''));

const out = { generated: new Date().toISOString(), sample: off > -1, sources, watchlist: watch, jobs };
await writeFile(new URL('site/jobs.json', root), JSON.stringify(out, null, 1));
console.log(`${jobs.length} jobs kept from ${raw.length} pulled`);
for (const s of sources) console.log(`${s.ok ? 'ok  ' : 'FAIL'} ${s.name.padEnd(20)} ${s.count}${s.error ? '  ' + s.error : ''}`);
