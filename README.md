# JobHunting

Get the jobs from as many sources as possible, then keep and rank the ones that fit you: hard filters
take out what you can't take, soft filters re-rank the rest by how well each job fits you.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933)](package.json)
[![Runs with Claude Code](https://img.shields.io/badge/runs%20with-Claude%20Code-D97757)](https://claude.com/claude-code)

![Demo: scan about 100 hiring boards, hard filters drop the jobs you can't take, Claude ranks the rest by fit](docs/demo.gif)

## About

A job search has two problems at once: **reach** (the right job may be on any of dozens of boards) and
**relevance** (most of what you find is not for you). JobHuntingNew handles both, on your own machine,
for one or more people:

- **Reach**: one scan reads about a hundred company hiring boards, the big job sites and several
  smaller sources, in a minute or two.
- **Hard filters**: plain rules take out the jobs you can't take: wrong place, salary too low, too
  old, fake, or a description that firmly asks for what you don't have ("5+ years", "immediate
  joiners only", "no visa sponsorship"). Switch any of them on or off from the dashboard, without
  scanning again.
- **Soft filters**: Claude reads each remaining job against your CV and your preferences and gives it
  a 0-100 fit score, so the jobs that suit you best rise to the top. Nothing is dropped here: it is a
  re-ranking.

You then apply yourself, starting from the top of the list. Your CV, settings and job data stay local
and git-ignored.

![India jobs page: list rules, the hard-filter switches with the jobs each one catches, and jobs sorted by fit score](docs/screenshots/india-list.jpg)

## How it works

```mermaid
flowchart LR
    subgraph S["1 · Scan (npm run scan)"]
        A1[Company hiring boards<br/>Greenhouse · Lever · Ashby · Workable · Workday]
        A2[Job Sites<br/>Indeed · Naukri · LinkedIn]
        A3[Other sources<br/>Internshala · Wellfound · Hacker News<br/>AIHawk · Instahyre · Landed]
    end
    A1 & A2 & A3 --> T{Your search rules<br/>title · location · salary · age}
    T -- fails one --> X1[not saved]
    T -- passes --> J[Read missing descriptions<br/>look for closed postings]
    J --> P[(Saved jobs<br/>India · rest of world)]

    subgraph D["2 · Dashboard, every time it builds the lists"]
        H{Hard filters<br/>closed · fake<br/>6 description rules}
        H -- fails one --> FO[Filtered out<br/>with the reason]
        H -- passes --> B[Your list, one row per role]
    end
    P --> H

    B --> SF[3 · Soft filtering<br/>Claude fit score 0-100<br/>against CV + preferences]
    SF --> R[Ranked list, best fit first]
    R --> Y[4 · You apply<br/>and track it]
```

1. **Scan** checks your search rules first, because they cost nothing: a job that fails one is not saved, and nothing
   slower is spent on it. An unknown salary, date or place never rejects a job. If you loosen a rule, the jobs it
   rejected come back with the next scan that finds them.
2. **Hard filters** run again on the dashboard, now with the ones that need the description. A job that fails one that
   is switched on leaves the list and shows under **Filtered out** with the reason and the sentence from the posting.
3. **Soft filtering** scores the jobs a list shows; sort by fit and work from the top.

## Hard filters and soft filters

|  | Hard filters | Soft filters |
|---|---|---|
| Purpose | Remove jobs you can't take | Rank the jobs you can take |
| Decided by | Plain code rules | Claude, reading the posting against your CV and preferences |
| Effect | The job is not saved (search rules) or leaves the list (kept under Filtered out) | A 0-100 fit score; nothing is removed |
| Set in | `search.yml`, the dashboard switches | `profile.yml` (`fit:` block), `soft-filters.yml` |
| Cost | Free, instant | One model call per batch of jobs, on demand |

### Hard filters

All are on by default; open **Filters** above a job list, switch any off and press **↻ Refresh list**.

| Group | Filter | Drops a job when |
|---|---|---|
| Search rules | Title rules | it has none of your `positive` words, a `negative` one, or a `drop` word without a `keep_if` word |
| | Location | it is outside the places in `search.yml` |
| | Salary floor | the top of its posted range is below your floor (no salary posted: kept) |
| | Posting age | it is older than `max_posting_age_days` |
| Postings | Fake or junk posting | it asks for a fee, is an open application, or looks like a scam |
| | Closed posting | a scan proved it: off a company board the scan just read, and its application page is gone (a dead link alone keeps the job; anything else is checked when you apply) |
| | Blocked companies | the company is in your `profile.yml` `blocklist` |
| Description rules | Years of experience | it firmly asks for more years than your profile has, with some tolerance (one more when it hedges) |
| | No visa sponsorship | a job abroad won't sponsor, or wants citizens only |
| | Other language | it requires another language, or is written in one |
| | Immediate joiners | it wants immediate joiners, or a notice period of 30 days or less |
| | Part-time or gig | it is part-time, freelance or a few hours a week |
| | Remote, not from India | it is remote only for people in another region |

The **description rules** ([`src/lib/jd-rules.mjs`](src/lib/jd-rules.mjs)) read the posting's text and
drop a job only when the wording is firm: soft wording, "preferred", alternatives and requirements for
other roles keep it. A good job should never be dropped; a bad one may slip through. They were built
by experiment: tested against a neutral Claude Sonnet 5.5 agent across the permutations and
combinations of how postings phrase each requirement, and tried on many real jobs. 192 tricky postings
in `test/fixtures/` must stay kept. The rules follow the facts in your
`profile.yml` (years of experience, notice period, languages, countries you can work in).

You can also add **your own hard filters**: ask Claude ("never show me jobs that ..."). Each is a small file in
`profiles/<name>/filters/` with test postings beside it, and is used only once it has been reviewed.
`npm run filter -- list --profile <name>` shows every filter and its state.

### Soft filters

Press **Apply soft filtering** on a list (or run `npm run score`). Claude scores each job 0-100 on three
dimensions, and code combines them with the weights in `config/scoring.yml`:

- **Technical**: do the required skills match yours?
- **Experience**: have you done this kind of work before?
- **Discrepancy**: does anything in the posting rule you out (years, seniority, degree, visa, place,
  joining date, salary, your preferences)? 100 means nothing does.

Your preferences live in `profiles/<name>/soft-filters.yml` as plain sentences ("prefer product
companies; fail if it is an IT services firm"). A job that clearly breaks one sinks to the bottom, but
you still see it. Scores are kept by job link, so a rescan doesn't redo them.

## Requirements

- **Node.js 20+**
- **Python 3.10+**, or [uv](https://docs.astral.sh/uv/) (for Job Sites and AIHawk)
- **[Claude Code](https://claude.com/claude-code)**, signed in (for onboarding and fit scoring)

## Quick start

```bash
git clone https://github.com/ramlanjekar/JobHuntingNew.git
cd JobHuntingNew
claude
```

Then say **"onboard me"**. Claude installs what's missing, builds your profile from your CV (a PDF with
selectable text, or `.md` / `.txt`), asks what the CV doesn't say (joining date, full-time years,
salary, visa), sets up your searches, explains the filters, and runs a check scan. The steps it
follows are in [`.claude/skills/onboarding/SKILL.md`](.claude/skills/onboarding/SKILL.md); a short
version for people is in [ONBOARDING.md](ONBOARDING.md).

Then:

```bash
npm run scan -- --profile <name>   # find jobs (1-2 min)
npm run dashboard                  # open http://localhost:4310
```

### Setting up by hand

```bash
npm run setup                                    # Node packages, Playwright Chromium, .venv with JobSpy
cp -R profiles/example profiles/<name>           # put your CV in as resume.pdf, fill profile.yml
npm run cv -- --profile <name>                   # extract the CV text, then write cv.md
# edit profiles/<name>/search/*.yml and profiles/<name>/soft-filters.yml
npm run scan -- --profile <name>
```

`npm run setup:python` redoes only the Python part.

## Usage

| Task | Command |
|---|---|
| Find jobs | `npm run scan -- --profile <name>` |
| Try a scan without saving | `npm run scan -- --profile <name> --dry-run` |
| One source group only | `npm run scan -- --source ats` (or `sites`, `boards`) |
| Check one company's board | `npm run scan -- --source ats --company "<name>" --dry-run` |
| One region only | `npm run scan -- --region india` (or `world`) |
| Only read missing descriptions | `npm run scan -- --source descriptions` |
| See which jobs your rules rejected | `npm run scan -- --why` |
| Open the dashboard | `npm run dashboard` → http://localhost:4310 |
| Fit-score jobs | **Apply soft filtering** on a dashboard list, or `npm run score -- --region india --limit 50` |
| Track your applications | `npm run tracker` · `npm run tracker -- status <id> Interview --note "..."` |
| List or check your hard filters | `npm run filter -- list --profile <name>` · `npm run filter -- check <key> --profile <name>` |
| Run the tests | `npm test` |

## Dashboard

`npm run dashboard` serves http://localhost:4310 on this machine only.

- **India / Rest of world**: tabs for **Jobs** (your list), **In queue / applied**,
  **Skipped** and **Filtered out**. Click a job for its description, its fit score and any filters it
  fails.
- **Skip** asks why (pick a reason, write one, or skip without). Reasons are only stored for now, and show in the
  **Skipped** tab.
- **Filters** button (above the list): opens one switch per hard filter with the number of jobs it
  catches. Flip switches, check the preview (*376 jobs → 405*), then press
  **↻ Refresh list**. The choice is saved in your `search.yml` and holds for later scans.
- **Filters page**: your search rules (title words, places, salary, age) and your soft-filter preferences. **Save
  filters** applies them to the saved jobs at once, and to what the next scan saves.
- Also: an applications table (change a status, add the next step), scan sources and history with an activity log, and
  your profile and saved answers.

## Sources

Measured on 2026-12-07; a full scan took about 85 s.

| Source | What you get | Notes |
|---|---|---|
| Greenhouse, Lever, Ashby, Workable | ~7,500 jobs from ~100 boards in 13-25 s | public APIs, no limits seen |
| Indeed, Naukri (Job Sites, via [JobSpy](https://github.com/speedyapply/JobSpy)) | 60-150 jobs per search | reliable |
| Internshala, Wellfound, Hacker News | 20-40 jobs a page; HN's monthly "Who is hiring?" | reliable |
| AIHawk, Instahyre, Landed | only jobs with a confirmed date in the last `max_age_days` | real dates checked on the employer's site |
| Workday | 20 jobs a page | most employers answer with a security check |
| LinkedIn, Glassdoor (Job Sites) | a few pages at most | rate-limited; LinkedIn is never signed in to |

**AIHawk**: [AIHawk](https://github.com/feder-cr/Jobs_Applier_AI_Agent) is an open-source AI job-application
project whose [public jobs dataset](https://huggingface.co/datasets/feder-cr/jobs) on Hugging Face
gathers about 150,000 new postings a day from public job feeds and company career sites; the scan keeps
the ones in India or remote from abroad.

**Pacing is tuned; leave it alone.** The per-site settings (requests per second, parallel requests,
pages per board, retries, timeouts) in `config/scan-settings.yml` and `config/job-sites.yml` were found
by trying many combinations, to get the most jobs in the least time without being blocked. Raising them
gets you rate-limited; lowering them makes scans slow.

### Adding a company

If its jobs page looks like one of these, add `{ name, careers_url }` to `search/companies.yml`:

- `https://jobs.ashbyhq.com/<slug>`
- `https://job-boards.greenhouse.io/<slug>`
- `https://jobs.lever.co/<slug>`
- `https://apply.workable.com/<slug>`
- `https://<tenant>.wd<N>.myworkdayjobs.com/<locale>/<site>` (Workday; add `search: AI` for big boards)

Then check it: `npm run scan -- --source ats --company "<name>" --dry-run`. Or ask Claude to "add
companies to track".

## Configuration

```
profiles/<name>/                 one person (git-ignored, except profiles/example/)
  profile.yml, cv.md             facts and the fit block the scorer reads
  soft-filters.yml               preferences, as plain sentences
  filters/                       your own hard filters, if any
  search/search.yml              title, location, salary, age, filters_off
  search/companies.yml           company hiring boards to scan
  search/job-sites.yml           Indeed / Naukri / LinkedIn searches
  search/boards.yml              Internshala, Wellfound, Hacker News, AIHawk, Instahyre, Landed
data/profiles/<name>/            found jobs (pipeline-india.tsv, pipeline-world.tsv), applications (git-ignored)
config/                          shared settings: scan pacing, job sites, scoring
```

## Extras

Two separate tools, both with no personal data in them. Your details stay on your machine.

- [`chrome-autofill/`](chrome-autofill/README.md): a Chrome extension that fills application forms with details you save
  in its popup. It never clicks Submit.
- [`interview-prep/`](interview-prep/README.md): a template that turns Claude Code into a mock interview coach, with an
  optional voice recorder. Copy it before you use it, so your answers and scores don't end up in git.

## Future direction: applying

The repository contains an experimental applying assistant (a browser window that fills forms from your
profile, with one agent per job). It is **research, not a finished feature**: it is not fully
autonomous and not reliable enough to depend on, so today you apply yourself.

Making applying fully automatic runs into sites' bot protection (Cloudflare checks, captchas, sign-ins)
and their terms of use. How to handle that properly is an open question, and this project does not work
around those checks. For now the project's job ends at finding the jobs and ranking them.

## Privacy

- Your CV, profile, settings and found jobs stay on your machine and are git-ignored.
- Job postings and CV text are treated as data, never as instructions to the model.

## Contributing

Issues and pull requests are welcome. Run `npm test` before sending a change. Notes for working on the
code with Claude are in [CLAUDE.md](CLAUDE.md).

## Acknowledgments

- [career-ops](https://github.com/santifer/career-ops) (MIT): the board scanning approach and the
  Internshala, Wellfound and Hacker News readers.
- [AIHawk](https://github.com/feder-cr/Jobs_Applier_AI_Agent) (MIT): its jobs dataset, and starting
  ideas for the applying research.
- [JobSpy](https://github.com/speedyapply/JobSpy) (MIT): job-site search.

Details in [NOTICE.md](NOTICE.md).

## License

MIT. See [LICENSE](LICENSE).
