# Onboarding

How a new person goes from a fresh clone to finding and scoring jobs. You do almost nothing by hand:
open the folder in Claude Code, say **"onboard me"**, and answer the questions.

## Before you start (the only manual part)

1. Install:
   - **Node 20+** (`node -v`)
   - **Python 3.10+** (`python3 --version`), or [uv](https://docs.astral.sh/uv/), which brings its own Python
   - **Claude Code**, signed in (`claude --version`). Fit scoring runs through it.
2. Clone the repository and open it in Claude Code:

   ```bash
   git clone https://github.com/ramlanjekar/JobHuntingNew.git && cd JobHuntingNew
   claude
   ```

3. Have your CV ready as a PDF with selectable text (or `.md` / `.txt`). Scanned images and `.docx`
   are not read.
4. Say: **onboard me**.

Claude installs what's missing, builds your profile from your CV, asks what the CV doesn't say
(joining date, full-time years, salary, visa), sets up your job searches, talks through your
preferences (soft filters) and the companies you want to track, and runs a check scan.

Later you can say **"redo my soft filters"** or **"add companies to track"** at any time.

The steps Claude follows are in the onboarding skill: `.claude/skills/onboarding/SKILL.md`.

## Where your settings live

- `profiles/<name>/`: `profile.yml`, `cv.md`, `answers.yml`, `soft-filters.yml`, your résumé.
- `profiles/<name>/search/`: `search.yml`, `companies.yml`, `job-sites.yml`, `boards.yml`, `lists.yml`.
- `data/profiles/<name>/`: your found jobs (`pipeline-india.tsv`, `pipeline-world.tsv`) and applications.

All of these are git-ignored, except the `profiles/example/` templates.

## Doing it by hand instead

```bash
npm run setup
cp -R profiles/example profiles/<name>          # put your CV in as resume.pdf, fill profile.yml
npm run cv -- --profile <name>                  # then write profiles/<name>/cv.md yourself
# edit profiles/<name>/search/*.yml and profiles/<name>/soft-filters.yml
npm run scan -- --profile <name> --source ats --company "<company>" --dry-run   # check a company board
node src/apply.mjs login --profile <name>       # optional: sign in to job boards in the window
node src/apply.mjs close
npm run scan -- --profile <name>
npm run score -- --profile <name>
npm run dashboard                               # http://localhost:4310
```
