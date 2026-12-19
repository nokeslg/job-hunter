# Job Hunter

A clean, minimal dashboard of full-time design jobs, pulled every morning and ranked by fit.
The look is a placeholder: every colour, font and spacing value lives in `site/tokens.css`, so rebranding means editing that one file.

## What's in here

- `config/profile.json`: your tracks, title keywords, location rules and scoring weights.
- `config/watchlist.json`: about 250 companies you'd love to design for, grouped (music software, drums, music platforms, labels, games, creative tools, studios, brands). Their careers boards are read directly (Greenhouse, Lever, Ashby, Workable, Recruitee, SmartRecruiters or Workday). Leave a company's board out and the refresh finds it, keeping it only when the board names that company, and looks again weekly if none turns up.
- `scripts/fetch.mjs`: pulls, filters, scores and writes `site/jobs.json` (Node 20, no packages).
- `site/`: the dashboard (`index.html`, `app.js`, `styles.css`, `tokens.css`) and the data it reads.
- `.github/workflows/refresh.yml`: runs every morning, saves the list and publishes to GitHub Pages.

## Sources

Free, no key needed: Remotive, Remote OK, Himalayas, Jobicy, We Work Remotely (design), The Muse (Design & UX), plus every company in the watchlist.
Optional: Adzuna, which adds Kansas City and Lawrence listings from many local boards. Get a free key at developer.adzuna.com and add `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` under Settings → Secrets and variables → Actions.

Optional: JSearch, which brings in LinkedIn, Indeed, Glassdoor and ZipRecruiter listings (through Google for Jobs). Its free Basic plan on RapidAPI allows 200 requests a month, needs no card, and stops at the limit instead of charging. Job Hunter never uses more than that:

- It pulls at most once a day, 3 queries a day (each query is 10 pages, up to 100 jobs, billed as 2 requests), about 180 requests a month.
- It reads how many requests are left from RapidAPI and spreads them evenly over the days until the quota resets, always holding 8 back.
- Queries rotate (product designer, UI/UX, junior product designer, Kansas City, remote UX, visual, motion, design engineer), and each asks only for jobs posted since its last turn.
- Every job it pulls stays on the dashboard for 30 days (`data/jsearch-cache.json`); usage is logged in `data/jsearch-state.json`.

To turn it on:
1. Sign up at rapidapi.com and open the JSearch API (by OpenWeb Ninja).
2. On its Pricing tab, subscribe to **Basic**. It should say $0 a month. If it asks for a card, stop: that's not the free plan.
3. Copy your `X-RapidAPI-Key` from the API's Playground page.
4. In this repo, go to Settings → Secrets and variables → Actions → New repository secret. Name it `RAPIDAPI_KEY` and paste the key.

The next morning's refresh starts pulling. Without the secret, JSearch is skipped and nothing else changes.

## Turn it on

1. Put these files in a GitHub repo.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Actions → Refresh jobs → Run workflow. The dashboard is then at `https://<you>.github.io/<repo>/`.

Free GitHub Pages needs a public repo (or GitHub Pro, which the GitHub Student Developer Pack includes). Nothing personal is in these files; your tracker, contacts and notes stay in your browser. The Reach out tab only links to LinkedIn searches; nothing is scraped. You can paste a ranked outreach list (name, company, why, a drafted note and follow-up) into Reach out → Paste an outreach list; it stays in your browser and is never committed or published.

## How fit is scored (0 to 100)

Design track match 45, early-career title +20, mid-level +10 (senior, staff, lead, principal, director and manager titles are left out entirely), KC/Lawrence +20, remote +15, relocation city +5, watchlist company +15, other US city at a watchlist company +5, abroad at a watchlist company +0 (shown, since a dream job abroad is still worth knowing about), music industry +10, posted in the last week +10 (last month +5).
Internships, part-time and non-US roles are dropped. Tune any of it in `config/profile.json`.

## Run locally

```bash
node scripts/fetch.mjs                      # live pull
node scripts/fetch.mjs --offline tests/sample-raw.json   # sample data, no network
cd site && python3 -m http.server 8000      # open http://localhost:8000
```

## Watchlist tab

Every watchlist company with its HQ, why it's there, how many design roles are open, any hiring pattern seen, and anyone from your pasted outreach list who works there. Each row links to the careers page and to LinkedIn searches (jobs there, your 1st and 2nd-degree network there, KU people, Propaganda3 alumni). The links open LinkedIn's own search while you're signed in; nothing is scraped. For you sorts watchlist roles to the top by default.

When you change app.js or a stylesheet, bump the `?v=` date on its tag in site/index.html so browsers load the new file instead of a cached one.

## Product first, stretch picks, and companies to skip

- Product, UI and UX roles get a scoring bonus (`track_bonus` in `config/profile.json`), so they lead the list.
- Motion roles that usually ask for After Effects, Blender or Cinema 4D stay in, ranked lower and tagged **Stretch pick** (`stretch` in `config/profile.json`). Titles with AI in them aren't counted as a stretch.
- `config/blocklist.json` lists companies whose jobs never show, matched on the name or any alias. Add a company there to keep it out.
