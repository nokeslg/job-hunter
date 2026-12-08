// Classifies and scores one normalized job against config/profile.json.
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (text, words) => words.some(w => new RegExp(`(^|[^a-z0-9])${esc(w)}([^a-z0-9]|$)`, 'i').test(text));
const hasLoose = (text, words) => words.some(w => text.includes(w));

export function classify(job, profile, watch) {
  const title = (job.title || '').toLowerCase();
  const company = (job.company || '').toLowerCase();
  const loc = (job.location || '').toLowerCase();
  const type = (job.type || '').toLowerCase();
  const w = profile.weights;

  if (has(title, profile.exclude_title) || /part|intern|temporary|freelance|contract/.test(type)) return null;

  const tracks = [];
  for (const [key, t] of Object.entries(profile.tracks)) {
    if (key === 'music') continue;
    if (hasLoose(title, t.title)) tracks.push(key);
  }
  const m = profile.tracks.music;
  const isMusic = hasLoose(company, m.companies) || (tracks.length && has(title, m.title));
  if (!tracks.length) return null; // not a design role
  if (isMusic) tracks.push('music');

  const level = has(title, profile.senior_words) ? 'senior' : has(title, profile.junior_words) ? 'junior' : 'mid';

  const L = profile.locations;
  const usNamed = /(^|[^a-z])(us|usa|u\.s\.|united states)([^a-z]|$)/.test(loc);
  const blocked = has(loc, L.remote_block) && !usNamed;
  let where = null;
  if (hasLoose(loc, L.local)) where = 'local';
  else if (!blocked && (loc === '' || hasLoose(loc, L.remote_ok))) where = 'remote';
  if (!where && hasLoose(loc, L.relocate)) where = 'relocate';
  if (!where) return null; // outside US / not a place you'd go

  const onWatch = watch.some(c => company === c.name.toLowerCase() || job.watch === c.name);
  const ageDays = job.posted ? Math.floor((Date.now() - Date.parse(job.posted)) / 864e5) : null;

  let score = w.track, why = [];
  why.push(tracks.filter(t => t !== 'music').map(t => profile.tracks[t].label).join(' + '));
  if (level === 'junior') { score += w.junior; why.push('early-career title'); }
  else if (level === 'mid') score += w.midlevel;
  else { score += w.senior; why.push('senior title'); }
  if (where === 'local') { score += w.local; why.push('KC / Lawrence area'); }
  else if (where === 'remote') { score += w.remote; why.push('remote'); }
  else { score += w.relocate; why.push('relocation city'); }
  if (onWatch) { score += w.watchlist; why.push('on your watchlist'); }
  if (isMusic) { score += w.music; why.push('music industry'); }
  if (ageDays !== null && ageDays <= 7) score += w.fresh7;
  else if (ageDays !== null && ageDays <= 30) score += w.fresh30;

  return { ...job, tracks, level, where, watchlist: onWatch, score: Math.max(0, Math.min(100, score)), why: why.join(' · ') };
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
