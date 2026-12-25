# Task: find companies whose job boards can be read

**Inputs:** profile name; companies or kinds of company the person named; their target roles and places.

1. For a kind of company, think of up to 15 real ones that fit the roles and places.
2. Find each one's board. These can be read:
   `https://jobs.ashbyhq.com/<slug>`, `https://job-boards.greenhouse.io/<slug>`, `https://jobs.lever.co/<slug>`,
   `https://apply.workable.com/<slug>`, `https://<tenant>.wd<N>.myworkdayjobs.com/<site>`.
   Search for the company's careers page and take the board link from there. Don't guess a slug and keep it because it
   answers: another company can own it, so check that the board shows the right company.
3. Add the candidates to `profiles/<name>/search/companies.yml` as `{ name, careers_url }`, and test each:
   `npm run scan -- --profile <name> --source ats --company "<name>" --dry-run`. Working = no error; zero matches is fine.
4. Take out every one you added that failed. Leave the companies that were there before.

**Report:** a table of the working ones (company, why it fits, jobs matched now), marked as suggestions the person still has
to pick from, and the ones without a readable board. Those can still turn up through the job sites. When you are told
which ones the person picked, take the others you added out again.
