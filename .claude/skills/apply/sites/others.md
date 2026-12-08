# Other ATS: notes not yet verified here

Each of these is from public knowledge of the site, not a run of this tool. When a real run confirms
or corrects one, move it to its own `sites/<name>.md` with the date, like `lever.md`.

## Greenhouse (boards.greenhouse.io, job-boards.greenhouse.io)
- The form is on the posting page, below the description. Older boards may embed it in an iframe on
  the company's own site: open the `boards.greenhouse.io/...` address instead.
- Dropdowns (country, "Are you authorized...", demographic questions) are react-select type-aheads: `combo`.
- Résumé: a file input inside the "Resume/CV" block (an "Attach" button); "Enter manually" is not needed.
- Demographic/EEO questions are optional: "Decline to self identify" unless the user says otherwise.
- Some boards send an email code after the first submit; the user reads it from their mailbox.

## Ashby (jobs.ashbyhq.com)
- The form is at `<posting>/application`; the script adds it.
- Yes/No questions are buttons, not radios. Type-aheads for location.
- Ashby parses the résumé and can prefill fields: check them.
- The send button sometimes stays disabled until every required field is valid: read `fields` for empties.

## Workable (apply.workable.com)
- The form is at `<posting>/apply/`. A cookie banner can cover controls: decline it first.
- Can show a Cloudflare check on submit: the user ticks it.

## Workday (myworkdayjobs.com, myworkdaysite.com)
- Needs an account on each company's tenant: stop at "Create Account"/"Sign In" for the user.
- Several pages ("My Information", "My Experience", "Application Questions", "Voluntary Disclosures",
  "Review"); "Save and Continue" between them. The page redraws after each click: run `fields` again.
- "Autofill with Resume" uploads and parses the résumé: check every parsed entry afterwards.
- Dropdowns are custom lists (`button` that opens a list) and "prompt" type-aheads.

## SmartRecruiters (jobs.smartrecruiters.com)
- Form fields can sit in a shadow root; if `fields` lists little, `shot` and tell the user what is missing.
- Rate-limits hard (DataDome slider): do not open many postings quickly; the user solves a slider.
