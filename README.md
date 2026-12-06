# JobHuntingNew

A small, personal job-search toolkit: read your CV, find matching jobs on company
career boards, help fill applications (you always press Submit), and track them.

Based on [career-ops](https://github.com/santifer/career-ops) (MIT), cut down to the
parts that matter here. See [NOTICE.md](NOTICE.md).

## What it does

| Step | Command | What happens |
|---|---|---|
| CV | `npm run cv` | Extracts text from your CV in `documents/`; Claude turns it into `cv.md` + `config/profile.yml` (`modes/cv-intake.md`). |
| Find jobs | `npm run scan` | Pulls ~100 company boards (Greenhouse, Lever, Ashby, Workable public APIs, no login, no AI tokens) and keeps jobs that pass your filters. New ones go to `data/pipeline.tsv`. |
| Review | `npm run tracker -- pipeline` | Lists new matches. `skip <id>` hides one, `track <id>` moves it to your tracker. |
| Apply | `npm run apply -- <id>` | Opens the form in a fresh browser, fills name/email/phone/links/location, uploads your resume, lists the questions left. **Never submits.** Asks afterwards whether you submitted and records it. |
| Track | `npm run tracker` | Your applications and counts by status. `status <id> Interview --note "..."` to update. |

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
cp config/profile.example.yml config/profile.yml
```

Put your CV in `documents/` (PDF, .md or .txt), set `candidate.resume_path` in
`config/profile.yml`, then:

```bash
npm run cv
npm run scan
npm run tracker -- pipeline
```

## Files

```
config/companies.yml   companies to scan (add a board URL to add a company)
config/search.yml      title / location / salary / age filters
config/profile.yml     your details for forms (git-ignored)
cv.md                  your canonical CV (git-ignored)
documents/             source CVs (git-ignored)
data/                  pipeline.tsv, applications.tsv, scan-runs.tsv (git-ignored)
src/                   scan, tracker, apply, cv-extract, providers/
modes/                 instructions Claude follows for CV intake and applying
```

### Adding a company

Find its job board. If the URL looks like one of these, add it to `config/companies.yml`:

- `https://jobs.ashbyhq.com/<slug>`
- `https://job-boards.greenhouse.io/<slug>`
- `https://jobs.lever.co/<slug>`
- `https://apply.workable.com/<slug>`

Run `npm run scan -- --company <name> --dry-run` to check it.

## Ground rules

- Applications are never submitted automatically. You review and submit.
- No logged-in LinkedIn automation, no CAPTCHA bypassing, no scraping behind logins.
- Your CV and personal data stay local and git-ignored.
