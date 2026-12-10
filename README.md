# JobHuntingNew

A small job-search toolkit for one or more people: read a CV, find matching jobs on company
career boards, fill applications in a visible browser (sent only after your yes), and track them.

Based on [career-ops](https://github.com/santifer/career-ops) (MIT), cut down to the
parts that matter here. See [NOTICE.md](NOTICE.md).

## What it does

| Step | Command | What happens |
|---|---|---|
| Profile | `npm run cv -- --profile <name>` | Extracts text from the CV in `profiles/<name>/`; Claude turns it into that person's `cv.md` + `profile.yml` (`modes/cv-intake.md`). One folder per person. |
| Find jobs | `npm run scan` | Pulls ~100 company boards (Greenhouse, Lever, Ashby, Workable public APIs, no login, no AI tokens) plus keyword searches on LinkedIn, Indeed, Naukri and Glassdoor via [JobSpy](https://github.com/speedyapply/JobSpy), Internshala, Wellfound and HN "Who is hiring?", and keeps jobs that pass your filters. New ones go to `data/profiles/<name>/pipeline-india.tsv` and `data/pipeline-us.tsv`. |
| Review | `npm run tracker -- pipeline` | Lists new matches. `skip <id>` hides one, `track <id>` moves it to your tracker. |
| Apply | ask Claude "apply to 15, 22 for ram" | The `job-apply` skill: opens each job in a visible window, gets from the posting to the form (company sites, Workday, Greenhouse, Naukri, Wellfound...; Indeed is not automated), and starts one Haiku agent per job that checks every step and fixes that site's script when it is wrong. You answer what isn't in your profile once (it is remembered), see a review, and it sends **only after your yes for that application**. At most 20 a day (`config/apply.yml`). Captchas, sign-ins and accounts are yours. By hand: `node src/apply.mjs <id>`. |
| Track | `npm run tracker` | Your applications and counts by status. `status <id> Interview --note "..."` to update. |
| Fit score | **Apply soft filtering** on a dashboard panel, or `npm run score` | Claude (Haiku, `config/scoring.yml`) reads each job description (cached in `data/jd-cache/`) (Naukri's come with the scan; `npm run jd:naukri` backfills older Naukri jobs in a visible browser window) against your CV and `profiles/<name>/soft-filters.yml` and scores three dimensions 0-100 (technical skills, similar experience, discrepancies such as years, seniority, visa or preferences); code combines them into a 0-100 fit score with the weights in `config/scoring.yml`. The panels sort by score; nothing is dropped automatically. |

Default filters (the person's `profiles/<name>/search/search.yml`):

- Title contains **AI**, **GenAI / Gen AI** or **Agentic**.
- Location: **Pune** (on-site, hybrid or remote), or **fully remote** open to India, global or the US.
  Remote roles restricted to Europe, UK, Canada and similar are dropped.
- Salary: at least **18 LPA** (top of the posted range, converted from USD/EUR/etc.).
  Jobs without a posted salary are kept.
- Posted in the last 180 days.

## Setup

New here? Open the folder in Claude Code and say **"onboard me"**: [ONBOARDING.md](ONBOARDING.md)
walks through installing, building your profile from your CV, choosing what jobs to look for, and
signing in to job boards in the apply window.

By hand: needs Node 20+ and Python 3.10+ (or [uv](https://docs.astral.sh/uv/)).

```bash
npm run setup                     # npm install + Playwright Chromium + .venv with JobSpy (requirements.txt)
cp -R profiles/example profiles/<your-name>   # then put your CV there as resume.pdf
npm run cv -- --profile <your-name>
node src/apply.mjs login --profile <your-name>   # optional: sign in to Naukri, Internshala, Wellfound, Glassdoor
npm run scan
npm run tracker -- pipeline
```

`npm run setup:python` redoes only the Python part (uses uv when installed, else `python3 -m venv` + pip).

## Dashboard

```bash
npm run dashboard                 # http://localhost:4310 (this machine only)
```

One page for everything above: India and rest-of-world lists (each with a basic and an advanced rule,
edited on the Filters page and saved to the person's `search/lists.yml`), bulk **Apply & submit**, the apply queue,
an applications board (drag cards between statuses, add next steps and dates), scan filters, sources and
scans, the profile and its saved answers, and an activity log.

**Apply & submit** lists the jobs you picked; confirming it lets the dashboard open each form in the
visible apply window, fill it from the profile and saved answers, upload the résumé and submit it. A job
stops under *Needs you* when a required question has no saved answer (answer it there and tick “save” so
no form asks again), a captcha or login appears, or the result is unclear. Nothing is submitted without
that confirmation. **Apply soft filtering** on the India or Rest of world panel scores the jobs it shows
(those without a score) 0-100 against your CV, with progress shown and logged to Activity; sort by fit to
rank them. The Filters page lists the profile's preferences the scorer reads (read-only). The Claude
panel is a design preview; it is not connected yet.

## Files

```
profiles/<name>/search/  what ONE person searches for (each person has their own):
  companies.yml          companies to scan (add a board URL to add a company)
  job-sites.yml          Job Sites keyword searches (Indeed, Naukri, LinkedIn)
  boards.yml             Internshala, Wellfound, Hacker News searches
  search.yml             title / location / salary / age filters
  lists.yml              dashboard Basic / Advanced list rules
config/scan-settings.yml shared limits: retries, pacing, parallel requests, pages per board, currency rates
config/job-sites.yml   shared Job Sites technical settings (results per site, timeouts)
profiles/<name>/       one person each: profile.yml, cv.md, answers.yml, soft-filters.yml, résumé (git-ignored)
profiles/example/      template for a new person
data/profiles/<name>/  pipeline-india.tsv, pipeline-world.tsv, applications.tsv, scan-runs.tsv, activity (git-ignored)
src/                   scan, tracker, apply, cv-extract
src/apply/             apply helper: browser session, field reader, auto-fill planner, actions, posting-to-form
src/apply/platforms/   one small script per platform (naukri.mjs, workday.mjs, ...): what its buttons mean
.claude/skills/job-apply/   the skill Claude follows: platform playbooks, learning rules, agents' suggestions
.claude/agents/job-applier.md   the Haiku agent that fills one application
src/providers/         ats.mjs (Greenhouse, Lever, Ashby, Workable), workday.mjs, job-sites.mjs
src/boards/            internshala.mjs, wellfound.mjs, hackernews.mjs
scripts/jobspy_fetch.py  Python bridge to JobSpy, called by the scan
modes/cv-intake.md     instructions Claude follows to build a profile from a CV
ONBOARDING.md          first-time setup for a new person ("onboard me")
requirements.txt       Python packages for JobSpy, pinned
```

### Adding a company

Find its job board. If the URL looks like one of these, add it to the person's `profiles/<name>/search/companies.yml`:

- `https://jobs.ashbyhq.com/<slug>`
- `https://job-boards.greenhouse.io/<slug>`
- `https://jobs.lever.co/<slug>`
- `https://apply.workable.com/<slug>`
- `https://<tenant>.wd<N>.myworkdayjobs.com/<locale>/<site>` (Workday; add `search: AI` to narrow big boards)

Run `npm run scan -- --company <name> --dry-run` to check it.

### Internshala, Wellfound, Hacker News

Ported from career-ops, configured in the person's `search/boards.yml`, run with every `npm run scan`
(or alone: `npm run scan -- --source boards [--boards wellfound]`).

- **Internshala**: keyword + city searches (`/jobs/<keyword>-jobs-in-<city>/`), public JSON.
  Use its category names (`artificial intelligence ai`, not `ai`: ~130 jobs vs ~40).
- **Wellfound**: role × location search pages (`roles: [ai-engineer]`, `locations: [india]`,
  `remote: true`), read from the page's embedded data. Only the few jobs per company that the
  search page highlights are read.
- **Hacker News**: every post in the latest "Ask HN: Who is hiring?" thread. The whole first
  line ("Company | Role | Location | ...") is the title, so the title filter sees every role.

### India and rest-of-world lists

New jobs are split by where you could do them: `data/profiles/<name>/pipeline-india.tsv` (India locations, plus
remote roles open to India / APAC / Asia / global) and `data/profiles/<name>/pipeline-world.tsv` (rest of world: US, Europe,
and remote roles that name no region). Ids are shared, so `npm run tracker` and `npm run apply <id>`
see both.

### What each source can do (tested 2026-12-07)

`npm run scan` runs the three groups (company boards, job sites, Internshala/Wellfound/HN) at the
same time; a full run took ~85 s and found ~9,100 jobs. The report prints `Time:` and
`Matched by source:` so you can see which sources earn their place.

| Source | Per run | Limit seen | Verdict |
|---|---|---|---|
| Greenhouse / Ashby / Lever / Workable | ~7,500 jobs, 98 boards in 13-25 s | none (0 errors at 24 in parallel) | workable |
| Indeed (Job Sites) | 150/search, 300 in 4 s | none | workable |
| Naukri (Job Sites) | 60/search, ~3-4 jobs/s | none (300 in 85 s) | workable |
| Internshala | ~40 jobs/page at 1 page/s (robots.txt) | none over 20 pages | workable |
| Wellfound | ~20-25 jobs/page, every page of a search | none, even at 0.3 s/page | workable |
| Hacker News | ~160 posts, 1 request, 2 s | none | workable (monthly) |
| Glassdoor (Job Sites) | 100/search when it answers | 403 on ~3 of 4 searches | unreliable |
| LinkedIn (Job Sites) | 10 jobs, one page | 429 on the 2nd page, even after a 10-min pause | not workable without proxies |
| Workday | 20 jobs/page | 429 "Security Check" on 7 of 8 employers tried | per employer (Salesforce works) |
| Google Jobs (Job Sites) | 0 | "no job data returned" | broken upstream |

### Job Sites (Indeed, Naukri, LinkedIn; powered by JobSpy)

The person's `search/job-sites.yml` lists searches (`term`, `location`, optional `remote: true`) and the sites to
hit. Each result goes through the same filters as company boards and is saved with source
`jobspy:<site>`. Where the site gives the employer's own posting link, that is stored instead of
the job-site link, so `npm run apply` can open it. Naukri, Indeed, Glassdoor, Wellfound and Internshala
links are applied on in the apply window where you signed in to them; LinkedIn links are never automated.

```bash
npm run scan -- --source sites --dry-run   # only job sites, write nothing
npm run scan -- --source ats                # only company boards
npm run scan -- --source sites --sites linkedin,glassdoor   # other sites for one run
```

Every `scrape_jobs()` option can go in `defaults`, in one search, or in `site_options.<site>`
(e.g. `job_type`, `distance`, `easy_apply`, `linkedin_company_ids`, `enforce_annual_salary`).
Each site runs in its own thread with a `site_timeout` (150 s), so one stuck board can't stall
the scan. The header of `config/job-sites.yml` lists which of the 10 sites work from here.

- LinkedIn rate-limits quickly and answers `429` (shown under "source(s) failed"; the rest of the
  scan still runs). Keep searches few and `results_wanted` small, run it a few times a day at most,
  and wait it out. Never add your LinkedIn login. `proxies:` exists if you really need it.
- Indeed often gives only "MH, India" for jobs near the searched city; those are saved as
  "MH, India (near Pune)" so the city filter keeps them.
- If installing python-jobspy fails on a pinned numpy version, `npm run setup:python` retries with
  `--no-deps` and installs the rest of `requirements.txt` itself.

## Ground rules

- Nothing is sent without your explicit yes for that application. You see a review first.
- No logged-in LinkedIn automation, no CAPTCHA solving or bypassing, no scraping behind logins.
  Captchas, passwords and email codes are yours to enter in the window.
- Your CV and personal data stay local and git-ignored.
