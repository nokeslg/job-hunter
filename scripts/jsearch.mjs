// JSearch (LinkedIn, Indeed, Glassdoor, ZipRecruiter and more, via Google for Jobs) on RapidAPI's free Basic plan.
// The free plan allows 200 requests a month and stops there; it never charges. This file paces those
// requests evenly across the billing month so jobs posted late in the month are caught too.
//
// How the budget works:
//   - One pull per day at most (pushes and manual runs on the same day reuse the saved jobs).
//   - Each query asks for 10 pages (up to 100 jobs). JSearch bills that as 2 requests.
//   - Requests left in the month (read from RapidAPI's own headers) are split evenly over the days
//     left until the quota resets, capped at 6 a day: normally 3 queries a day, about 180 a month.
//   - 8 requests are always held back, so the job never hits the hard stop.
//   - Queries rotate, and each asks only for jobs posted since its last turn came round.
//   - Every job pulled is kept for 30 days in data/jsearch-cache.json, so a job stays on the
//     dashboard after its query moves on.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const STATE = new URL('data/jsearch-state.json', root);
const CACHE = new URL('data/jsearch-cache.json', root);
const HOST = 'jsearch.p.rapidapi.com';
const MONTHLY = 200, RESERVE = 8, MAX_PER_DAY = 6, COST = 2, KEEP_DAYS = 30;

// Full-time, US. Rotated in this order. Product, UI and UX lead.
export const QUERIES = [
  { query: 'product designer in USA' },
  { query: 'UI UX designer in USA' },
  { query: 'junior product designer', job_requirements: 'under_3_years_experience,no_experience' },
  { query: 'designer in Kansas City, MO' },
  { query: 'UX designer remote', work_from_home: 'true' },
  { query: 'visual designer in USA' },
  { query: 'motion designer in USA' },
  { query: 'design engineer in USA' },
];

const chicagoDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(t);
const load = async (u, d) => { try { return JSON.parse(await readFile(u, 'utf8')); } catch { return d; } };
const iso = t => new Date(t).toISOString().slice(0, 10);
const money = (min, max, period) => (period === 'YEAR' && (min || max)) ? '$' + [min, max].filter(Boolean).map(n => Math.round(n / 1000) + 'k').join('–') : '';

export function normalize(j) {
  const country = j.job_country === 'US' ? 'United States' : j.job_country || '';
  const place = [j.job_city, j.job_state].filter(Boolean).join(', ');
  const t = j.job_posted_at_datetime_utc ? Date.parse(j.job_posted_at_datetime_utc) : j.job_posted_at_timestamp ? j.job_posted_at_timestamp * 1000 : NaN;
  return {
    id: 'jsearch-' + j.job_id,
    title: j.job_title, company: j.employer_name,
    location: j.job_is_remote ? ['Remote', place, country].filter(Boolean).join(', ') : [place, country].filter(Boolean).join(', '),
    remote: !!j.job_is_remote, type: j.job_employment_type || '',
    posted: isNaN(t) ? null : iso(t),
    salary: money(j.job_min_salary, j.job_max_salary, j.job_salary_period),
    url: j.job_apply_link, via: j.job_publisher || '',
  };
}

// Pure: how many queries today and which posting window each should use.
export function plan(state, now = Date.now()) {
  let { remaining = MONTHLY, resetAt = null } = state;
  if (!resetAt) resetAt = new Date(now + 30 * 864e5).toISOString();
  if (now >= Date.parse(resetAt)) {
    // The quota has reset since the last run: start a fresh month.
    remaining = MONTHLY;
    let t = Date.parse(resetAt);
    while (t <= now) t += 30 * 864e5;
    resetAt = new Date(t).toISOString();
  }
  const daysLeft = Math.max(1, Math.ceil((Date.parse(resetAt) - now) / 864e5));
  const perDay = Math.min(MAX_PER_DAY, Math.floor((remaining - RESERVE) / daysLeft));
  const queries = Math.max(0, Math.floor(perDay / COST));
  const cycle = queries ? Math.ceil(QUERIES.length / queries) : 99;
  const window = cycle <= 3 ? '3days' : cycle <= 7 ? 'week' : 'month';
  return { remaining, resetAt, daysLeft, queries, window };
}

export async function jsearch() {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) throw new Error('skipped: no RAPIDAPI_KEY set');
  const state = await load(STATE, {});
  const cache = await load(CACHE, { jobs: [] });
  const today = chicagoDay();
  const cutoff = iso(Date.now() - KEEP_DAYS * 864e5);
  const kept = () => cache.jobs.filter(j => (j.posted || j.pulled) >= cutoff);
  const done = async (note, extra = {}) => {
    cache.jobs = kept().slice(0, 2000);
    await mkdir(new URL('data/', root), { recursive: true });
    await writeFile(CACHE, JSON.stringify(cache));
    await writeFile(STATE, JSON.stringify({ ...state, ...extra }, null, 1));
    return { jobs: cache.jobs, note };
  };

  if (state.lastRun === today) return done(`already pulled today; ${kept().length} saved jobs kept, ${state.remaining ?? '?'} requests left this month`);

  const p = plan(state);
  if (!p.queries) return done(`saving quota: ${p.remaining} requests left, ${p.daysLeft} days to reset`, { remaining: p.remaining, resetAt: p.resetAt });

  let { remaining, resetAt } = p, next = state.next || 0, used = 0, fresh = 0, err = '';
  for (let n = 0; n < p.queries && remaining - COST >= RESERVE; n++) {
    const q = QUERIES[next % QUERIES.length];
    const params = new URLSearchParams({ ...q, page: '1', num_pages: '10', country: 'us', date_posted: p.window, employment_types: 'FULLTIME' });
    let r;
    try { r = await fetch(`https://${HOST}/search?${params}`, { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': HOST }, signal: AbortSignal.timeout(60000) }); }
    catch (e) { err = String(e.message || e); break; }
    const left = +r.headers.get('x-ratelimit-requests-remaining'), reset = +r.headers.get('x-ratelimit-requests-reset');
    if (r.headers.has('x-ratelimit-requests-remaining') && !isNaN(left)) remaining = left; else if (r.ok) remaining -= COST;
    if (reset > 0) resetAt = new Date(Date.now() + reset * 1000).toISOString();
    if (r.status === 429) { remaining = 0; err = 'monthly limit reached'; break; }
    if (r.status === 401 || r.status === 403) { err = `key refused (HTTP ${r.status}): check the RAPIDAPI_KEY secret and that you're subscribed to JSearch's free Basic plan`; break; }
    if (!r.ok) { err = `HTTP ${r.status}`; break; }
    used += COST; next++;
    const d = await r.json();
    const ids = new Set(cache.jobs.map(j => j.id));
    for (const j of d.data || []) {
      const job = { ...normalize(j), pulled: today };
      if (!ids.has(job.id) && (job.posted || today) >= cutoff) { cache.jobs.unshift(job); fresh++; }
    }
  }
  const log = [...(state.log || []), { day: today, requests: used, newJobs: fresh, window: p.window }].slice(-45);
  const note = `${used / COST} queries today (${p.window} window), ${fresh} new, ${remaining} requests left until ${resetAt.slice(0, 10)}${err ? '; stopped: ' + err : ''}`;
  if (!used && err) { await done(note, { remaining, resetAt, log }); throw new Error(err); }
  return done(note, { lastRun: today, next: next % QUERIES.length, remaining, resetAt, log });
}
