# JobHuntingNew

A small job-search toolkit for one or more people: read a CV, find matching jobs on company
career boards, fill applications in a visible browser (sent only after your yes), and track them.

Based on [career-ops](https://github.com/santifer/career-ops) (MIT), cut down to the
parts that matter here. See [NOTICE.md](NOTICE.md).

## What it does

| Step | Command | What happens |
|---|---|---|
| Profile | `npm run cv -- --profile <name>` | Extracts text from the CV in `profiles/<name>/`; Claude turns it into that person's `cv.md` + `profile.yml` (`modes/cv-intake.md`). One folder per person. |
| Find jobs | `npm run scan` | Pulls ~100 company boards (Greenhouse, Lever, Ashby, Workable public APIs, no login, no AI tokens) plus keyword searches on LinkedIn, Indeed, Naukri and Glassdoor via [JobSpy](https://github.com/speedyapply/JobSpy), Internshala, Wellfound and HN "Who is hiring?", and keeps jobs that pass your filters. New ones go to `data/pipeline.tsv`. |
| Review | `npm run tracker -- pipeline` | Lists new matches. `skip <id>` hides one, `track <id>` moves it to your tracker. |
| Apply | ask Claude "apply to 15, 22 for ram" | The `apply` skill: opens each form in a visible window, uploads the résumé, fills text fields, dropdowns, type-aheads and radios from the profile and saved answers, asks you what it doesn't know (and remembers it), shows you a review, and sends **only after your yes for that application**. Captchas and account sign-ups are yours. By hand: `node src/apply.mjs <id>`. |
| Track | `npm run tracker` | Your applications and counts by status. `status <id> Interview --note "..."` to update. |
| Soft check | ask Claude "soft-check 12 15" (also done before every "apply to ...") | Claude reads each posting against `profiles/<name>/soft-filters.yml` (visa, joining date, degree, AI domain...) and records the verdict: `npm run tracker -- softcheck <id> pass\|fail\|unclear --reason "..."`. Fails are not applied (state **SoftFailed**); unclear ones are asked about. Never run after a scan. |

Default filters (`config/search.yml`):

- Title contains **AI**, **GenAI / Gen AI** or **Agentic**.
- Location: **Pune** (on-site, hybrid or remote), or **fully remote** open to India, global or the US.
  Remote roles restricted to Europe, UK, Canada and similar are dropped.
- Salary: at least **18 LPA** (top of the posted range, converted from USD/EUR/etc.).
  Jobs without a posted salary are kept.
- Posted in the last 180 days.

## Setup

Needs Node 20+.

```bash
npm install
npx playwright install chromium   # only needed for `npm run apply`
cp -R profiles/example profiles/<your-name>   # then put your CV there as resume.pdf
```

For job-site search (optional, needs Python 3.10+):

```bash
npm run setup:jobspy              # creates .venv and installs python-jobspy
```

Put your CV in `profiles/<your-name>/` (PDF, .md or .txt), then:

```bash
npm run cv -- --profile <your-name>
npm run scan
npm run tracker -- pipeline
```

## Dashboard

```bash
npm run dashboard                 # http://localhost:4310 (this machine only)
```

One page for everything above: India and rest-of-world lists (each with a basic and an advanced rule,
edited on the Filters page and saved to `config/lists.yml`), bulk **Apply & submit**, the apply queue,
an applications board (drag cards between statuses, add next steps and dates), scan filters, sources and
scans, the profile and its saved answers, and an activity log.

**Apply & submit** lists the jobs you picked; confirming it lets the dashboard open each form in the
visible apply window, fill it from the profile and saved answers, upload the résumé and submit it. A job
stops under *Needs you* when a required question has no saved answer (answer it there and tick “save” so
no form asks again), a captcha or login appears, or the result is unclear. Nothing is submitted without
that confirmation. A queued job also needs a soft-check verdict from Claude: without one it waits under
*Needs soft check* (copy the `soft-check <ids>` line to Claude); a fail is never applied; an unclear one
waits for your **Apply anyway**. The Filters page lists the profile's soft rules (read-only). The Claude
panel is a design preview; it is not connected yet.

## Files

```
config/companies.yml   companies to scan (add a board URL to add a company)
config/jobspy.yml      job-site keyword searches (LinkedIn, Indeed, Naukri...)
config/boards.yml      Internshala, Wellfound, Hacker News searches
config/search.yml      title / location / salary / age filters
profiles/<name>/       one person each: profile.yml, cv.md, answers.yml, soft-filters.yml, résumé (git-ignored)
profiles/example/      template for a new person
data/                  pipeline-india.tsv, pipeline-us.tsv, applications.tsv, scan-runs.tsv (git-ignored)
src/                   scan, tracker, apply, cv-extract
src/apply/             apply helper: browser session, field reader, auto-fill planner, actions, site rules
.claude/skills/apply/  the apply skill Claude follows, with per-site notes (sites/*.md)
src/providers/         ats.mjs (Greenhouse, Lever, Ashby, Workable), workday.mjs, jobspy.mjs
src/boards/            internshala.mjs, wellfound.mjs, hackernews.mjs
scripts/jobspy_fetch.py  Python bridge to JobSpy, called by the scan
modes/                 instructions Claude follows for CV intake and applying
```

### Adding a company

Find its job board. If the URL looks like one of these, add it to `config/companies.yml`:

- `https://jobs.ashbyhq.com/<slug>`
- `https://job-boards.greenhouse.io/<slug>`
- `https://jobs.lever.co/<slug>`
- `https://apply.workable.com/<slug>`
- `https://<tenant>.wd<N>.myworkdayjobs.com/<locale>/<site>` (Workday; add `search: AI` to narrow big boards)

Run `npm run scan -- --company <name> --dry-run` to check it.

### Internshala, Wellfound, Hacker News

Ported from career-ops, configured in `config/boards.yml`, run with every `npm run scan`
(or alone: `npm run scan -- --source boards [--boards wellfound]`).

- **Internshala**: keyword + city searches (`/jobs/<keyword>-jobs-in-<city>/`), public JSON.
  Use its category names (`artificial intelligence ai`, not `ai`: ~130 jobs vs ~40).
- **Wellfound**: role × location search pages (`roles: [ai-engineer]`, `locations: [india]`,
  `remote: true`), read from the page's embedded data. Only the few jobs per company that the
  search page highlights are read.
- **Hacker News**: every post in the latest "Ask HN: Who is hiring?" thread. The whole first
  line ("Company | Role | Location | ...") is the title, so the title filter sees every role.

### India and US pipelines

New jobs are split by where you could do them: `data/pipeline-india.tsv` (India locations, plus
remote roles open to India / APAC / Asia / global) and `data/pipeline-us.tsv` (US / North America,
and remote roles that name no region). Ids are shared, so `npm run tracker` and `npm run apply <id>`
see both. Upgrading from a single `data/pipeline.tsv`: run `node scripts/split-pipeline.mjs` once.

### What each source can do (tested 2026-12-07)

`npm run scan` runs the three groups (company boards, job sites, Internshala/Wellfound/HN) at the
same time; a full run took ~85 s and found ~9,100 jobs. The report prints `Time:` and
`Matched by source:` so you can see which sources earn their place.

| Source | Per run | Limit seen | Verdict |
|---|---|---|---|
| Greenhouse / Ashby / Lever / Workable | ~7,500 jobs, 98 boards in 13-25 s | none (0 errors at 24 in parallel) | workable |
| Indeed (JobSpy) | 150/search, 300 in 4 s | none | workable |
| Naukri (JobSpy) | 60/search, ~3-4 jobs/s | none (300 in 85 s) | workable |
| Internshala | ~40 jobs/page at 1 page/s (robots.txt) | none over 20 pages | workable |
| Wellfound | ~20-25 jobs/page, every page of a search | none, even at 0.3 s/page | workable |
| Hacker News | ~160 posts, 1 request, 2 s | none | workable (monthly) |
| Glassdoor (JobSpy) | 100/search when it answers | 403 on ~3 of 4 searches | unreliable |
| LinkedIn (JobSpy) | 10 jobs, one page | 429 on the 2nd page, even after a 10-min pause | not workable without proxies |
| Workday | 20 jobs/page | 429 "Security Check" on 7 of 8 employers tried | per employer (Salesforce works) |
| Google Jobs (JobSpy) | 0 | "no job data returned" | broken upstream |

### Job-site search (JobSpy)

`config/jobspy.yml` lists searches (`term`, `location`, optional `remote: true`) and the sites to
hit. Each result goes through the same filters as company boards and is saved with source
`jobspy:<site>`. Where the site gives the employer's own posting link, that is stored instead of
the job-site link, so `npm run apply` can open it. Job-site links (LinkedIn, Naukri, Indeed) are
refused by `npm run apply`: open those yourself.

```bash
npm run scan -- --source jobspy --dry-run   # only job sites, write nothing
npm run scan -- --source ats                # only company boards
npm run scan -- --source jobspy --sites linkedin,glassdoor   # other sites for one run
```

Every `scrape_jobs()` option can go in `defaults`, in one search, or in `site_options.<site>`
(e.g. `job_type`, `distance`, `easy_apply`, `linkedin_company_ids`, `enforce_annual_salary`).
Each site runs in its own thread with a `site_timeout` (150 s), so one stuck board can't stall
the scan. The header of `config/jobspy.yml` lists which of the 10 sites work from here.

- LinkedIn rate-limits quickly and answers `429` (shown under "source(s) failed"; the rest of the
  scan still runs). Keep searches few and `results_wanted` small, run it a few times a day at most,
  and wait it out. Never add your LinkedIn login. `proxies:` exists if you really need it.
- Indeed often gives only "MH, India" for jobs near the searched city; those are saved as
  "MH, India (near Pune)" so the city filter keeps them.
- If `pip install python-jobspy` fails on a pinned numpy version, run
  `.venv/bin/pip install --no-deps python-jobspy`, then install its dependencies by hand
  (`pandas numpy requests beautifulsoup4 markdownify pydantic curl_cffi`).

## Ground rules

- Nothing is sent without your explicit yes for that application. You see a review first.
- No logged-in LinkedIn automation, no CAPTCHA solving or bypassing, no scraping behind logins.
  Captchas, passwords and email codes are yours to enter in the window.
- Your CV and personal data stay local and git-ignored.
