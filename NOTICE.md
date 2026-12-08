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

The original MIT license text is kept in `LICENSE.career-ops`.
