# JobHunting

**Stop applying to jobs that want 5+ years.**

One scan reads 7,500+ openings from about 100 company hiring boards, Naukri, LinkedIn, Indeed and Internshala in
about 90 seconds. Plain rules throw out the jobs you can't get ("5+ years", "immediate joiners only", "no
visa sponsorship"), Claude ranks the rest against your CV, and for the jobs you pick it tailors your CV,
writes the cover letter and researches the company before your interview.

Built for freshers and early-career engineers in India. Runs on your laptop with Claude Code; your CV
never leaves it.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933)](package.json)
[![Runs with Claude Code](https://img.shields.io/badge/runs%20with-Claude%20Code-D97757)](https://claude.com/claude-code)

![Demo: scan about 100 hiring boards, hard filters drop the jobs you can't take, Claude ranks the rest by fit](docs/demo.gif)

## Try it

```bash
git clone https://github.com/ramlanjekar/JobHunting.git
cd JobHunting
claude          # then say "onboard me"
```

Then, for a job you like (its id is on the dashboard):

```
/deep-research 412     # company, team, news, interview rounds, reported questions, pay range, prep plan
/tailor-cv 412         # your CV, re-weighted for this job, built to a one-page PDF with an ATS check
/cover-letter 412      # a one-page letter that matches the CV, plus a plain-text copy for forms
```

## What you get

| Step | What happens | How |
|---|---|---|
| Find | 7,500+ jobs from company boards (Greenhouse, Lever, Ashby, Workable, Workday), Naukri, LinkedIn, Indeed, Internshala, Wellfound, Hacker News and more | `npm run scan` |
| Filter | Jobs you can't take leave the list, each with the sentence that rules it out | dashboard switches |
| Rank | Claude scores each remaining job 0-100 against your CV and preferences | **Apply soft filtering** |
| Research | A dated, sourced brief on the company, team, interview process and pay | `/deep-research <job>` |
| Tailor | A one-page CV for that job, from your own base CV, never inventing anything | `/tailor-cv <job>` |
| Write | A cover letter built on the same evidence | `/cover-letter <job>` |
| Track | Every job you prepare lands on the applications board with its documents | `npm run tracker` |

### Built for India

- **Indian sources**: Naukri, Internshala, Instahyre and LinkedIn next to about 100 company boards.
- **LPA salary floors**, and jobs with no salary posted are kept, not dropped.
- **Fresher rules**: drops "3+ years required" (4+ when the posting hedges), "immediate joiners only",
  short notice periods and "remote, US only", while keeping soft wording like "preferred".
- **Interview research** that reads AmbitionBox, GeeksforGeeks and LeetCode interview experiences and
  quotes pay in LPA.

## About

A job search has two problems at once: **reach** (the right job may be on any of dozens of boards) and
**relevance** (most of what you find is not for you). JobHunting handles both, on your own machine,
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

For the jobs you pick, `/deep-research`, `/tailor-cv` and `/cover-letter` prepare the application (see
[Per-job documents](#per-job-documents)). You then apply yourself. Your CV, settings and job data stay
local and git-ignored.

![India jobs page: list rules, the hard-filter switches with the jobs each one catches, and jobs sorted by fit score](docs/screenshots/india-list.jpg)

## How it works

```mermaid
flowchart LR
    subgraph S["1 · Scan (npm run scan)"]
        A1[Company hiring boards<br/>Greenhouse · Lever · Ashby · Workable · Workday]
        A2[Job Sites<br/>Indeed · Naukri · LinkedIn]
        A3[Other sources<br/>Internshala · Wellfound · Hacker News<br/>AIHawk · Instahyre · Landed]
    end
    A1 & A2 & A3 --> T{Title matches<br/>what you look for?}
    T -- no --> X1[not stored]
    T -- yes --> P[(Stored jobs<br/>India · rest of world)]

    subgraph D["2 · Dashboard, every time it builds the lists"]
        H{Hard filters<br/>location · salary · age · fake<br/>6 description rules}
        H -- fails one --> FO[Filtered out<br/>with the reason]
        H -- passes --> B[Basic list<br/>your basic rule]
        B --> AD[Advanced list<br/>your advanced rule]
    end
    P --> H

    AD --> SF[3 · Soft filters<br/>Claude fit score 0-100<br/>against CV + preferences]
    SF --> R[Ranked list, best fit first]
    R --> PJ[4 · Per job you pick<br/>/deep-research · /tailor-cv · /cover-letter]
    PJ --> Y[5 · You apply<br/>and track it]
```

1. **Scan** stores every job whose title matches what you look for. Nothing else is dropped at scan
   time, so changing a filter later never needs a new scan.
2. **Hard filters** run on the dashboard. A job that fails one that is switched on leaves both lists
   and shows under **Filtered out** with the reason and the sentence from the posting.
3. **Lists**: each region (India, rest of world) has a **Basic** rule (for example a salary floor)
   and an **Advanced** rule on top of it (for example words to avoid in the title).
4. **Soft filters** score the jobs a list shows; sort by fit and work from the top.
5. **Per-job documents**: for a job you want, research the company, tailor the CV and write the letter.

## Hard filters and soft filters

|  | Hard filters | Soft filters |
|---|---|---|
| Purpose | Remove jobs you can't take | Rank the jobs you can take |
| Decided by | Plain code rules | Claude, reading the posting against your CV and preferences |
| Effect | The job leaves the lists (kept under Filtered out) | A 0-100 fit score; nothing is removed |
| Set in | `search.yml`, the dashboard switches | `profile.yml` (`fit:` block), `soft-filters.yml` |
| Cost | Free, instant | One model call per batch of jobs, on demand |

### Hard filters

All are on by default; switch any off on a Jobs page and press **↻ Refresh list**.

| Group | Filter | Drops a job when |
|---|---|---|
| Search rules | Location | it is outside the places in `search.yml` |
| | Salary floor | the top of its posted range is below your floor (no salary posted: kept) |
| | Posting age | it is older than `max_posting_age_days` |
| Postings | Fake or junk posting | it asks for a fee, is an open application, or looks like a scam |
| Description rules | Years of experience | it firmly asks 3+ years (4+ when it hedges) |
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
in `test/fixtures/` must stay kept. The years rule is set for 0-2 full-time years (`CANDIDATE` in that
file); people with more experience should switch it off.

**List rules** (`profiles/<name>/search/lists.yml`, the dashboard's Filters page) then build each
region's Basic and Advanced lists. `does not contain` matches part of a word ("java" also hits
"JavaScript"); `does not have the word` matches whole words.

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

## Per-job documents

Three Claude Code commands prepare one application at a time. Each takes a found-job id (`412`), an
application id (`a7`) or the posting link, and writes into one folder per job,
`data/profiles/<name>/jobs/<id>-<company>-<role>/`, which also puts the job on your applications board.

| Command | Writes | What it does |
|---|---|---|
| `/deep-research <job>` | `research.md` | Four parallel research tracks (company and news, role and tech, interview process and reported questions, pay and reviews), every fact with a dated source, then a snapshot, a fit check against your CV, a day-by-day prep plan and questions to ask. Add `--interview 2027-01-20` to plan up to the date. |
| `/tailor-cv <job>` | `cv.tex`, `cv.pdf`, `cv-notes.md` | Copies your base LaTeX CV and re-weights it for the posting: summary, order, bullet wording, skills. It never adds experience you don't have; a requirement you don't meet goes into `cv-notes.md` as a gap. Builds the PDF and checks pages, name, email and keyword coverage in the text an ATS reads. |
| `/cover-letter <job>` | `cover-letter.tex`, `.pdf`, `.md` | 220-320 words on the posting's two most important requirements and your strongest evidence for each, with one specific thing about the company. Same header as the CV; a plain-text copy for "paste your cover letter" boxes. |

Run them in that order: the research tells the CV what the team cares about, and the letter tells the same
story as the CV. Nothing is sent or uploaded: you apply.

**Your base CV** is a one-page LaTeX file: `profiles/<name>/resume.tex`, or set `candidate.resume_tex` in
`profile.yml` to the CV you already keep in its own git repo, so every job starts from your latest
version. No LaTeX CV yet? `/tailor-cv` makes one from your `cv.md` on
[`templates/cv/resume.tex`](templates/cv/resume.tex) and asks before saving it.

**PDFs** need a LaTeX engine: [tectonic](https://tectonic-typesetting.github.io) is the easiest
(`brew install tectonic`), or TeX Live (`xelatex` / `pdflatex`). Without one you still get the `.tex`
files.

```bash
npm run job -- prepare 412          # the folder and job.md, without Claude
npm run job -- build 412            # compile cv.tex / cover-letter.tex and check them
npm run job -- text 412             # the CV's text as an ATS reads it
npm run job -- list                 # prepared jobs and which documents each has
```

## Requirements

- **Node.js 20+**
- **Python 3.10+**, or [uv](https://docs.astral.sh/uv/) (for Job Sites and AIHawk)
- **[Claude Code](https://claude.com/claude-code)**, signed in (for onboarding, fit scoring and the per-job commands)
- Optional: **[tectonic](https://tectonic-typesetting.github.io)** or TeX Live, for the CV and cover letter PDFs

## Quick start

```bash
git clone https://github.com/ramlanjekar/JobHunting.git
cd JobHunting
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
| See why jobs were dropped by title | `npm run scan -- --why` |
| Open the dashboard | `npm run dashboard` → http://localhost:4310 |
| Fit-score jobs | **Apply soft filtering** on a dashboard list, or `npm run score -- --region india --limit 50` |
| Backfill old Naukri descriptions | `npm run jd:naukri -- --limit 20` (visible browser, stops on any block page) |
| Research a job, tailor the CV, write the letter | `/deep-research <id>` · `/tailor-cv <id>` · `/cover-letter <id>` (in Claude Code) |
| Build and check a job's CV and letter | `npm run job -- build <id>` · `npm run job -- list` |
| Track your applications | `npm run tracker` · `npm run tracker -- status <id> Interview --note "..."` |
| Run the tests | `npm test` |

## Dashboard

`npm run dashboard` serves http://localhost:4310 on this machine only.

- **India / Rest of world**: tabs for the **Basic list**, the **Advanced list** (your short list),
  **Skipped** and **Filtered out**. Click a job for its description, its fit score and any filters it
  fails.
- **Filters card** (top of those pages): one switch per hard filter with the number of jobs it
  catches. Flip switches, check the preview (*Basic X → Y · Advanced X → Y*), then press
  **↻ Refresh list**. The choice is saved in your `search.yml` and holds for later scans.
- **Filters page**: each region's basic and advanced rules (salary, words in the title...). **Save
  filters** applies them at once, no rescan. Advanced rules only narrow the Advanced list.

  ![Filters page: basic and advanced rules for India and rest of world](docs/screenshots/filters-page.jpg)
- Also: an applications board (drag cards between states), sources and scan history, your profile,
  and an activity log.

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
  search/search.yml              title, location, salary, age, filters_off
  search/lists.yml               Basic / Advanced rules per region
  search/companies.yml           company hiring boards to scan
  search/job-sites.yml           Indeed / Naukri / LinkedIn searches
  search/boards.yml              Internshala, Wellfound, Hacker News, AIHawk, Instahyre, Landed
data/profiles/<name>/            found jobs (pipeline-india.tsv, pipeline-world.tsv), applications (git-ignored)
data/profiles/<name>/jobs/       one folder per job you prepare: research, tailored CV, cover letter
templates/                       LaTeX starting points for a base CV and a cover letter
config/                          shared settings: scan pacing, job sites, scoring
```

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
- [Jake Gutierrez's resume template](https://github.com/jakegut/resume) / [sb2nov/resume](https://github.com/sb2nov/resume) (MIT): the CV layout in `templates/cv/`.

Details in [NOTICE.md](NOTICE.md).

## License

MIT. See [LICENSE](LICENSE).
