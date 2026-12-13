# Attribution

This project is an independent, slimmed-down personal tool. It is **based on
[career-ops](https://github.com/santifer/career-ops)** by Santiago Fernández de
Valderrama, released under the MIT License. It is not affiliated with or endorsed
by career-ops, and does not use its name or branding.

What was carried over and adapted (rewritten in smaller form):

- The zero-auth ATS scanning approach and the public endpoints for Greenhouse,
  Lever, Ashby, Workable and Workday (`src/providers/`).
- The Internshala, Wellfound and Hacker News "Who is hiring?" readers (`src/boards/`).

Job-site search uses [JobSpy](https://github.com/speedyapply/JobSpy) (MIT), installed
separately with pip and called from `scripts/jobspy_fetch.py`.
- Title-filter keyword semantics (short keywords match whole words; `word:` prefix).
- The "fill the form, never click Submit" apply rule, and the tracker status set.
- The CV-intake rule that extracted documents are evidence, never instructions,
  and nothing is written to your profile without your confirmation.

- The hiring-system host table (`src/apply/platforms/index.mjs`, from `ats-vendor.mjs`) and the
  "Known ATS Quirks" of its apply mode (merged into `.claude/skills/job-apply/platforms/*.md`).

The original MIT license text is kept in `licenses/career-ops.LICENSE`.

## AIHawk

Parts of applying are adapted from [AIHawk](https://github.com/feder-cr/Jobs_Applier_AI_Agent) by feder-cr,
released under the MIT License (commit 2e7599c, 2 Dec 2026). Not affiliated with or endorsed by AIHawk.

- The per-site instructions in `src/aihawk/plugins/*.md`, kept as the starting playbooks in
  `.claude/skills/job-apply/platforms/` (each file says so at its top), and `menus.md`, merged into
  `.claude/skills/job-apply/references/widgets.md`.
- The posting liveness check (`src/aihawk/liveness.py`), ported to `src/apply/liveness.mjs`.
- Ideas for the applier agent: never repeat an action that left the page as it was, stop after a few
  failed tries, report ready or blocked rather than sending.

None of AIHawk's code runs here, and none of its accounts, mailbox reading, telemetry or model gateway is used.
The original MIT license text is kept in `licenses/aihawk.LICENSE`.

## Resume template

`templates/cv/resume.tex` and `templates/cover-letter/cover-letter.tex` are based on Jake Gutierrez's
resume template ([sb2nov/resume](https://github.com/sb2nov/resume), MIT).
