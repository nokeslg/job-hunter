# Job Hunter

A clean, minimal dashboard of full-time design jobs, pulled every morning and ranked by fit.
The look is a placeholder: every colour, font and spacing value lives in `site/tokens.css`, so rebranding means editing that one file.

## What's in here

- `config/profile.json`: your tracks, title keywords, location rules and scoring weights.
- `config/watchlist.json`: companies whose career pages are read directly (Greenhouse, Lever or Ashby).
- `scripts/fetch.mjs`: pulls, filters, scores and writes `site/jobs.json` (Node 20, no packages).
- `site/`: the dashboard (`index.html`, `app.js`, `styles.css`, `tokens.css`) and the data it reads.
- `.github/workflows/refresh.yml`: runs every morning, saves the list and publishes to GitHub Pages.

## Sources

Free, no key needed: Remotive, Remote OK, Himalayas, Jobicy, We Work Remotely (design), The Muse (Design & UX), plus every company in the watchlist.
Optional: Adzuna, which adds Kansas City and Lawrence listings from many local boards. Get a free key at developer.adzuna.com and add `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` under Settings → Secrets and variables → Actions.

## Turn it on

1. Put these files in a GitHub repo.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Actions → Refresh jobs → Run workflow. The dashboard is then at `https://<you>.github.io/<repo>/`.

Free GitHub Pages needs a public repo (or GitHub Pro, which the GitHub Student Developer Pack includes). Nothing personal is in these files; your tracker, contacts and notes stay in your browser. The Reach out tab only links to LinkedIn searches; nothing is scraped. You can paste a ranked outreach list (name, company, why, a drafted note and follow-up) into Reach out → Paste an outreach list; it stays in your browser and is never committed or published.

## How fit is scored (0 to 100)

Design track match 45, early-career title +20, mid-level +10, senior title −25 (hidden by default), KC/Lawrence +20, remote +15, relocation city +5, watchlist company +10, music industry +10, posted in the last week +10 (last month +5).
Internships, part-time and non-US roles are dropped. Tune any of it in `config/profile.json`.

## Run locally

```bash
node scripts/fetch.mjs                      # live pull
node scripts/fetch.mjs --offline tests/sample-raw.json   # sample data, no network
cd site && python3 -m http.server 8000      # open http://localhost:8000
```
