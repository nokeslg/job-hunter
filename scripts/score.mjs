// Classifies and scores one normalized job against config/profile.json.
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (text, words) => words.some(w => new RegExp(`(^|[^a-z0-9])${esc(w)}([^a-z0-9]|$)`, 'i').test(text));
const hasLoose = (text, words) => words.some(w => text.includes(w));
const compact = s => (s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(inc|llc|ltd|gmbh|co|corp|corporation|company|the)\b/g, '').replace(/[^a-z0-9]/g, '');

// Which watchlist company a job belongs to: read from its own board, or the same name (or an alias) on a job board.
export function watchMatch(job, watch) {
  if (job.watch) return job.watch;
  const co = compact(job.company);
  if (!co) return null;
  const c = watch.find(c => [c.name, ...(c.aliases || [])].some(n => compact(n) === co));
  return c ? c.name : null;
}

export function onBlocklist(job, list = []) {
  const co = compact(job.company);
  return !!co && list.some(c => [c.name, ...(c.aliases || [])].some(n => compact(n) === co || co.startsWith(compact(n))));
}

export function classify(job, profile, watch) {
  const title = (job.title || '').toLowerCase();
  const company = (job.company || '').toLowerCase();
  const loc = (job.location || '').toLowerCase();
  const type = (job.type || '').toLowerCase();
  const w = profile.weights;

  // Companies he'll never work for, matched on the name or any alias.
  if (onBlocklist(job, profile.blocklist)) return null;
  if (has(title, profile.exclude_title) || /part|intern|temporary|freelance|contract/.test(type)) return null;

  const tracks = [];
  for (const [key, t] of Object.entries(profile.tracks)) {
    if (key === 'music') continue;
    if (hasLoose(title, t.title)) tracks.push(key);
  }
  const m = profile.tracks.music;
  let isMusic = hasLoose(company, m.companies) || (tracks.length && has(title, m.title));
  if (!tracks.length) return null; // not a design role

  // Senior, lead and manager roles are left out entirely: he graduates May 2027.
  if (has(title, profile.senior_words)) return null;
  const level = has(title, profile.junior_words) ? 'junior' : 'mid';

  const watchName = watchMatch(job, watch);
  const onWatch = !!watchName;
  const L = profile.locations;
  const usNamed = /(^|[^a-z])(us|usa|u\.s\.|united states)([^a-z]|$)/.test(loc);
  const blocked = has(loc, L.remote_block) && !usNamed;
  let where = null;
  if (hasLoose(loc, L.local)) where = 'local';
  else if (!blocked && (loc === '' || hasLoose(loc, L.remote_ok))) where = 'remote';
  if (!where && hasLoose(loc, L.relocate)) where = 'relocate';
  // A watchlist company is worth seeing anywhere: another US city, or abroad (likely needs a visa).
  if (!where && onWatch) where = (usNamed || /,\s*[A-Z]{2}\b/.test(job.location || '')) && !blocked ? 'us' : 'abroad';
  if (!where) return null; // outside US / not a place you'd go
  const ageDays = job.posted ? Math.floor((Date.now() - Date.parse(job.posted)) / 864e5) : null;

  const bonus = profile.track_bonus || {};
  const trackBonus = Math.max(...tracks.filter(t => t !== 'music').map(t => bonus[t] ?? 0));
  let score = w.track + trackBonus, why = [];
  // Motion roles (After Effects, Blender, Cinema 4D) stay in as stretch picks, ranked below product, UI and UX.
  // AI motion doesn't count as a stretch, since that's motion work he does.
  const stretch = !!profile.stretch && hasLoose(title, profile.stretch.title) && !has(title, ['ai']);
  if (stretch) score += profile.stretch.penalty;
  why.push(tracks.filter(t => t !== 'music').map(t => profile.tracks[t].label).join(' + '));
  if (level === 'junior') { score += w.junior; why.push('early-career title'); }
  else score += w.midlevel;
  if (where === 'local') { score += w.local; why.push('KC / Lawrence area'); }
  else if (where === 'remote') { score += w.remote; why.push('remote'); }
  else if (where === 'relocate') { score += w.relocate; why.push('relocation city'); }
  else if (where === 'us') { score += w.relocate; why.push('other US city'); }
  else { score += w.abroad || 0; why.push('abroad, likely needs a visa'); }
  if (onWatch) { score += w.watchlist; why.push('on your watchlist'); }
  const wc = watch.find(c => c.name === watchName);
  const isMusicCo = wc && /music|drums/i.test(wc.group || '');
  if (isMusicCo) isMusic = true;
  if (isMusic) { tracks.push('music'); score += w.music; why.push('music industry'); }
  if (ageDays !== null && ageDays <= 7) score += w.fresh7;
  else if (ageDays !== null && ageDays <= 30) score += w.fresh30;

  if (stretch) why.push('stretch pick: may ask for After Effects or Blender');
  return { ...job, ...(watchName && { watch: watchName }), tracks, level, where, watchlist: onWatch, stretch, score: Math.max(0, Math.min(100, score)), why: why.join(' · ') };
}

export function dedupe(jobs) {
  const seen = new Map();
  for (const j of jobs) {
    const key = `${j.company}|${j.title}`.toLowerCase().replace(/[^a-z0-9|]/g, '');
    const prev = seen.get(key);
    if (!prev || (j.score > prev.score)) seen.set(key, j);
  }
  return [...seen.values()];
}
