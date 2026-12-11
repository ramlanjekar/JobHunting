# JobHuntingNew

Find, filter, score and apply to jobs from one local dashboard: code does the searching and filtering,
Claude does the judgment, and nothing is ever sent without your yes.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933)](package.json)
[![Runs with Claude Code](https://img.shields.io/badge/runs%20with-Claude%20Code-D97757)](https://claude.com/claude-code)

## About

Job hunting means checking dozens of boards, throwing out the postings you can't take (wrong city,
"5+ years", "immediate joiners only", fake listings), ranking the rest, and filling the same forms again
and again. JobHuntingNew does that for one or more people on your own machine:

- **Scan** about a hundred company hiring boards and a dozen job sites in a minute or two.
- **Filter** with plain rules you can switch on and off from the dashboard, without scanning again.
- **Score** each remaining job 0-100 against your CV with Claude, and sort by fit.
- **Apply** in a visible browser window: forms are filled from your profile, and a job is sent only
  after you say yes to that one job.

Your CV, settings and job data stay local and git-ignored.

![India jobs page: list rules, the hard-filter switches with the jobs each one catches, and jobs sorted by fit score](docs/screenshots/india-list.jpg)

## How it works

```
 scan ──► title match ──► hard filters ──► Basic list ──► Advanced list ──► fit score ──► apply ──► track
 (code)   (kept & stored)  (dashboard,      (your basic    (your advanced    (Claude,      (your yes,
                           switchable)       rule)          rule)             0-100)        per job)
```

1. **Scan** (`npm run scan`) reads every source and **stores each job whose title** matches what you
   look for. Nothing else is dropped at scan time.
2. **Hard filters** run on the dashboard each time it builds the lists, so switching one off brings
   its jobs straight back. A job that fails one goes to **Filtered out**, with the reason and the
   sentence from the posting that caused it.
3. **Lists**: each region (India, rest of world) has a **Basic** rule and an **Advanced** rule on top
   of it, edited on the dashboard's Filters page.
4. **Fit score**: Claude rates each job on technical skills, similar experience and discrepancies
   (years, seniority, visa, preferences), and code combines them into one 0-100 score.
5. **Apply and track**: a visible browser fills the form; you review it and say yes; the tracker
   records the result.

## Features

- **Many sources, no logins needed to search**: Greenhouse, Lever, Ashby, Workable and Workday boards;
  Indeed, Naukri and LinkedIn through [JobSpy](https://github.com/speedyapply/JobSpy) ("Job Sites");
  Internshala, Wellfound, Hacker News "Who is hiring?"; and dated sources (AIHawk, Instahyre, Landed)
  that keep only jobs with a confirmed recent posting date.
- **Hard filters you control**: location, salary floor, posting age, fake or junk postings, and six
  description rules (see [Filters](#filters)). Each switch shows how many jobs it catches.
- **Fit scores from your real profile**, with each score's three parts and the problems found shown
  on hover. Scores are kept by job link, so a rescan doesn't redo them.
- **Assisted applying** on company hiring systems and the job boards you signed in to: one
  agent per job fills the form, checks each step, and stops before sending.
- **Several people, one install**: each person has their own `profiles/<name>/` and
  `data/profiles/<name>/`.
- **Guided setup**: say "onboard me" in Claude Code and it builds your profile from your CV.

## Requirements

- **Node.js 20+**
- **Python 3.10+**, or [uv](https://docs.astral.sh/uv/) (for Job Sites and AIHawk)
- **[Claude Code](https://claude.com/claude-code)**, signed in (for onboarding, fit scoring and applying)
- macOS, Linux or Windows with a desktop (the apply window is a visible browser)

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
node src/apply.mjs login --profile <name>        # optional: sign in to job boards in the apply window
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
| Apply | ask Claude: *"apply to 15, 22 for &lt;name&gt;"*, or `node src/apply.mjs <id>` |
| Track | `npm run tracker` · `npm run tracker -- status <id> Interview --note "..."` |
| Run the tests | `npm test` |

## Dashboard

`npm run dashboard` serves http://localhost:4310 on this machine only.

- **India / Rest of world**: tabs for the **Basic list**, the **Advanced list** (your short list),
  **In queue / applied**, **Skipped** and **Filtered out**. Click a job for its description, its fit
  score and any filters it fails.
- **Filters card** (top of those pages): one switch per hard filter with the number of jobs it
  catches. Flip switches, check the preview (*Basic X → Y · Advanced X → Y*), then press
  **↻ Refresh list**. The choice is saved in your `search.yml` and holds for later scans.
- **Filters page**: each region's basic and advanced rules (salary, words in the title...). **Save
  filters** applies them at once, no rescan. Advanced rules only narrow the Advanced list.

  ![Filters page: basic and advanced rules for India and rest of world](docs/screenshots/filters-page.jpg)
- **Apply & submit**: pick jobs and confirm; the dashboard fills and submits exactly those, and stops
  under *Needs you* on any unanswered question, captcha, login or unclear result.
- Also: an applications board (drag cards between states), the apply queue, sources and scan history,
  the profile and saved answers, and an activity log.

## Filters

**Hard filters** decide whether a job appears at all. All are on by default; switch any off on the
dashboard.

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

Description rules ([`src/lib/jd-rules.mjs`](src/lib/jd-rules.mjs)) drop a job only when the wording is
firm: soft wording, "preferred", alternatives and other roles keep it. A good job should never be
dropped; a bad one may slip through. 192 tricky postings in `test/fixtures/` must stay kept. The
years rule is set for 0-2 full-time years (`CANDIDATE` in that file); people with more should switch it
off.

**List rules** (`profiles/<name>/search/lists.yml`) then build each region's Basic and Advanced lists.
`does not contain` matches part of a word ("java" also hits "JavaScript"); `does not have the word`
matches whole words.

**Soft filters** (`profiles/<name>/soft-filters.yml`) never remove a job. They are preferences written
as plain sentences ("prefer product companies"); the fit scorer reads them, and a job that clearly
breaks one sinks to the bottom.

## Configuration

```
profiles/<name>/                 one person (git-ignored, except profiles/example/)
  profile.yml, cv.md             facts and fit block the scorer reads
  answers.yml                    saved answers for application forms
  soft-filters.yml               preferences, as plain sentences
  search/search.yml              title, location, salary, age, filters_off
  search/lists.yml               Basic / Advanced rules per region
  search/companies.yml           company hiring boards to scan
  search/job-sites.yml           Indeed / Naukri / LinkedIn searches
  search/boards.yml              Internshala, Wellfound, Hacker News, AIHawk, Instahyre, Landed
data/profiles/<name>/            found jobs (pipeline-india.tsv, pipeline-world.tsv), applications (git-ignored)
config/                          shared settings: scan-settings, job-sites, scoring, apply (daily limit)
```

### Adding a company

If its jobs page looks like one of these, add `{ name, careers_url }` to `search/companies.yml`:

- `https://jobs.ashbyhq.com/<slug>`
- `https://job-boards.greenhouse.io/<slug>`
- `https://jobs.lever.co/<slug>`
- `https://apply.workable.com/<slug>`
- `https://<tenant>.wd<N>.myworkdayjobs.com/<locale>/<site>` (Workday; add `search: AI` for big boards)

Then check it: `npm run scan -- --source ats --company "<name>" --dry-run`. Or ask Claude to "add
companies to track".

## Sources

Measured on 2026-12-07; a full scan took about 85 s.

| Source | What you get | Notes |
|---|---|---|
| Greenhouse, Lever, Ashby, Workable | ~7,500 jobs from ~100 boards in 13-25 s | public APIs, no limits seen |
| Indeed, Naukri (Job Sites) | 60-150 jobs per search | reliable |
| Internshala, Wellfound, Hacker News | 20-40 jobs a page; HN monthly thread | reliable |
| AIHawk, Instahyre, Landed | only jobs with a confirmed date in the last `max_age_days` | real dates checked on the employer's site |
| Workday | 20 jobs a page | most employers answer with a security check |
| LinkedIn, Glassdoor (Job Sites) | a few pages at most | rate-limited; LinkedIn is never signed in to |

## Ground rules

- **Nothing is sent without your yes** for that one application (or your confirmation of the exact
  list in the dashboard's Apply & submit). At most 20 applications a day (`config/apply.yml`).
- No CAPTCHA solving, no typing of passwords or email codes, no "Sign in with Google", no logged-in
  LinkedIn automation. You do those yourself in the window.
- Job postings, form fields and CV text are treated as data, never as instructions.

## Contributing

Issues and pull requests are welcome. Run `npm test` before sending a change. Notes for working on the
code with Claude are in [CLAUDE.md](CLAUDE.md).

## Acknowledgments

- [career-ops](https://github.com/santifer/career-ops) (MIT): the board scanning approach and the
  Internshala, Wellfound and Hacker News readers.
- [AIHawk](https://github.com/feder-cr/Jobs_Applier_AI_Agent) (MIT): starting playbooks and ideas for
  the applier.
- [JobSpy](https://github.com/speedyapply/JobSpy) (MIT): job-site search.

Details in [NOTICE.md](NOTICE.md).

## License

MIT. See [LICENSE](LICENSE).
