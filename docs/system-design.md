# System design: what to change, and in what order

A proposal; nothing here is built yet. Written 2026-12-22 for a tool that runs on one laptop.

**How the numbers were made.** "Measured" means timed on this laptop (Windows 11, Node 24.13.1) against a temporary
copy of the real data: 2,212 saved jobs, 6,114 saved descriptions, 972 fit scores. Line numbers refer to commit
`a787d14`; several of these files are being edited, so lines may have moved. "Estimate" marks a judgment, not a test.

## 1. What works and should stay

- **Settings in hand-edited YAML** (`profiles/`, `config/`), with comments that explain them.
- **Cheap filters first.** A rejected job costs nothing more, and the rules are fast (70-100 ms for all jobs).
- **The rule that doubt keeps a job**, and the tests that protect it.
- **Three dependencies, no build step**, and a plain Node server. This is easy to run and to repair.
- **The scan as its own process.** It survives closing the dashboard.

## 2. What hurts today

| Problem | Evidence (measured unless noted) | Effect on you |
|---|---|---|
| Two programs saving at once lose data | Two processes each saved 60 scores to `fit-scores.json`: 56-61 of 120 survived in 7 of 8 runs. In the eighth, all 972 earlier scores were wiped too. Cause: the file is read, changed and rewritten whole with no lock, and an unreadable file counts as empty (`src/lib/fit.mjs:31`, `:42-48`). This was a stress test, far busier than normal use | Scoring in a terminal while the dashboard also scores can lose paid-for scores |
| The same weakness in the job lists | Two processes each marked 40 jobs as skipped: 65 of 80 kept, and one broken line left in the list (`src/lib/store.mjs:76-83`; both use the same `.tmp` name) | A skip can come back, or a row can be damaged |
| Saving can fail because something else is reading | One writer and one busy reader: 6 of 100 saves failed with Windows error `EPERM` | A scoring run can stop partway |
| First page load is slow after any filter edit | 13.5 s, against 2.6 s with cached results. Any byte changed in three rule files discards every cached result (`src/lib/hardfilters.mjs:73-75`) | The dashboard freezes for about 13 s |
| Every restart compares descriptions again | Grouping postings into roles takes 2.0-2.3 s of the 2.6 s. About 1.3 s is comparing text, the rest reading files (`src/lib/roles.mjs:72`) | A pause at each start |
| Small changes redo everything | One skip rewrites both job files, rebuilds the list and sends 2.0 MB to the page: 130-200 ms, then 350-460 ms (`dashboard/server.mjs:121-127`, `:90-97`) | Each click takes about half a second |
| Old descriptions are never removed | 3,936 of 6,114 files (25 of 41 MB) belong to no saved job. No code deletes them | Slow copies and backups: copying the job data took 35 s |
| Scan results are saved only at the end | All sources must finish before the first job is saved (`src/scan.mjs:157`, `:200`). One source may take up to 10 minutes (`date_check_seconds: 600`) | Stop a scan early and you keep no new jobs |
| The dashboard reads the scan's printed text | It finds results by matching sentences (`dashboard/lib/scan.mjs:71-78`) | Rewording a message can break the scan summary |
| The same logic lives in several places | Choosing jobs to score: `src/score.mjs:23-46` and `dashboard/lib/score.mjs:28-40`. Changing an application: `dashboard/server.mjs:241-274` and `src/tracker.mjs:124-157`. "Write to `.tmp`, then rename": 7 copies. Shared code also imports from the dashboard (`src/lib/roles.mjs:11`, `src/score.mjs:15`) | A fix in one place misses the other. Already true: skipping by command stores no reason |

**Who writes the shared files.** Job lists: scan, dashboard, `tracker`, apply. Applications: dashboard, `tracker`, apply.
Fit scores: dashboard and `npm run score`. Cached filter results: dashboard and `npm run score`. None of them use a lock.
Most are replaced in one step by a rename. Descriptions, saved answers, apply-window state and YAML edits from the
dashboard are written directly, so a crash can leave them half-written.

## 3. Proposals, best value for effort first

Effort: S = one or two files, M = several files plus tests, L = touches most of the code.

| # | What changes | Why | Effort | Risk | What you notice |
|---|---|---|---|---|---|
| 1 | **Safe saving now.** One shared save function: a lock, a unique temporary name, a retry on `EPERM`. An unreadable file stops the save instead of counting as empty | Closes the data-loss hole before anything bigger | S | Low | Nothing, which is the point |
| 2 | **Do the slow work in the scan.** The scan ends by running the filters and grouping, and saves both results. After a rule edit, the dashboard shows the old list while it rechecks | Removes the 13 s freeze and most of the 2.6 s start | M | Low | Page opens in under 1 s (estimate) |
| 3 | **SQLite for job data** (below) | Fixes lost updates for good; changes one row, not a whole file | L | Medium: every reader and writer moves | Faster clicks; one file to back up |
| 4 | **Save each source as it finishes**, and write the scan summary as JSON | A stopped scan keeps its work; messages can be reworded freely | M | Low: duplicates must be checked per source | Jobs appear during the scan |
| 5 | **One place per action.** `src/core/` holds skip, track, score and list building; the dashboard and commands only call it | One fix covers both; ends the backwards imports | M | Low, if moved without behaviour changes | Same result from button and command |
| 6 | **Send only what changed** to the page after a skip, note or status change | 2.0 MB is sent again today | M | Medium: grouped rows must stay right | Clicks under 100 ms (estimate) |
| 7 | **Clean-up command** for descriptions with no saved job and older than 60 days; shows the count first | Frees 25 MB, speeds up copying | S | Low: a job found again needs its text read again | Smaller data folder |

### Storage: use SQLite, through Node's built-in module

Your example is half right. **SQLite fits; SQLAlchemy does not.**

| Option | Verdict |
|---|---|
| `node:sqlite` (built into Node) | **Recommended.** Nothing to install. Node's documentation calls it a "release candidate" from 24.15, so not yet fully stable. The installed 24.13.1 works but prints an "experimental" warning |
| `better-sqlite3` | The fallback. Mature, with a similar interface, but it adds a compiled package that must match the Node version |
| SQLAlchemy Core | No. The code that reads and writes jobs is all Node, so each query would have to start Python (0.15 s before any work) or need a second server. It would suit a Python project |

Two conditions:

- **Raise the minimum Node version from 20 to 24.15.** Node 20 stopped getting security fixes on 2026-04-30.
- **Keep all database code in one file**, `src/lib/db.mjs`. Node 26 renames the main class (`DatabaseSync` to
  `Database`), and one file also makes a switch to `better-sqlite3` small.

Measured with a trial database on the same data:

| | Files today | SQLite |
|---|---|---|
| Two processes, 60 saves each | about half lost | 120 of 120 kept |
| Mark one job skipped | about 130 ms (read and rewrite) | 0.1-3.5 ms |
| Read the descriptions of all saved jobs | about 400 ms | 60-90 ms |
| Load jobs with filter results and scores | not timed as one step | 50-70 ms |
| Full backup | 35 s to copy the job data | 0.3 s |
| Size | 41 MB of descriptions alone | 48 MB, everything |

SQLite does **not** speed up the filter rules or the text comparison. Proposal 2 does that.

**Tables** (`data/jobs.db`):

```
jobs          id, profile, region, company, title, location, workplace, lpa, salary, posted, found,
              url, source, status, note, role_key            unique (profile, url)
applications  id, profile, job_id, company, role, status, date, updated, next, next_date, notes, url ...
descriptions  url, source, fetched_at, text, error           shared by all profiles
verdicts      profile, url, rules_version, drops             cached filter results
scores        profile, url, technical, experience, discrepancy, evidence, prompt_version, model, at
skip_reasons  profile, role_key, codes, note, urls, at
closed        url, proof, checked_at
real_dates    url, date, method, checked_at
scan_runs     id, profile, started, finished, summary
```

**Stays out of the database:**

- Everything you edit by hand: `profile.yml`, `cv.md`, `answers.yml`, `soft-filters.yml`, `search/*.yml`, `config/*.yml`.
- Logs that are only added to: `activity.jsonl` and `sent.jsonl`.
- The AIHawk download cache (81 MB, replaced by the scan).
- The apply queue, which only the dashboard writes.

**Moving over, with a way back:**

1. Send every read and write through one storage layer, still using files. Nothing else changes.
2. Add `npm run migrate`. It refuses to run during a scan or while the dashboard is open, copies the current files to
   `data/backup-<date>/`, imports them in one step, then compares every row with the original. Any difference cancels it.
3. Switch with one setting, `storage: sqlite`. The old files stay where they are, untouched.
4. **To go back:** run `npm run export`, which writes the database out in today's file formats, then set `storage: files`.
   Without the export you return to the state on the day you migrated.
5. After a month without problems, delete the file version of the code. Keep `export`, so the lists still open in a
   spreadsheet.

The cost: you can no longer open the live job list as a text file, and the two skills that name these files need updating.

## 4. Extra features worth considering

1. **Automatic morning scan** (Windows Task Scheduler): new postings are waiting when you open the page.
2. **"Due today" on the first page:** applications already store a next step and date, but only the applications table shows them.
3. **Which sources pay off:** jobs, strong fits and applications per source, so you can switch off the ones that only cost time.
4. **Suggestions from skip reasons:** "you skipped 12 jobs for salary; raise the floor?" Only with your yes, since you
   chose to store reasons without using them yet.
5. **`npm run doctor`:** checks Node, Python, sign-in and data files, and says in plain words what to fix.

## 5. Not worth doing on a laptop

- A database server (Postgres), Docker or cloud hosting: more to run, with no gain for one user.
- An ORM (a layer that writes the database queries for you): nine small tables don't need one.
- Rewriting the page in React or the code in TypeScript: large effort, and none of the problems above go away.
- Dashboard logins: it only listens on this machine.
- Faster scan pacing: the limits were tuned to avoid being blocked.

## 6. Suggested order

1. **Safe saving** (1). Do this even if nothing else is approved.
2. **Slow work in the scan** (2) and the **clean-up command** (7): the biggest visible gain.
3. **One place per action** (5). It makes the storage move much smaller.
4. **SQLite** (3), using the steps above. It replaces the lock from step 1.
5. **Save per source** (4), then **send only what changed** (6).

Stopping after step 2 is reasonable: the data is safe and the page is quick. SQLite is worth it if you expect more
profiles, more jobs, or more scoring from the terminal while the dashboard is open.
