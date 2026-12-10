# Any other site (a company's own careers page)

No script of its own: `src/apply/platforms/generic.mjs` applies. What usually works:

- `reach` declines cookie banners, opens an embedded hiring-system form, follows "Apply" (one button) or
  "Apply on company site". If it reports SEVERAL ways in, read `snapshot` and click the one for this job.
- Many company pages hand off to a known hiring system (Workday, Greenhouse, SmartRecruiters, iCIMS): `detect`
  after each step, and follow that platform's playbook from then on.
- When a company site recurs (three or more jobs), it deserves its own script: see references/learning.md.
