<!-- Adapted from AIHawk (github.com/feder-cr/Jobs_Applier_AI_Agent, MIT, commit 2e7599c, 2026-12-02); see NOTICE.md.
     AIHawk's tool names map to ours: browser_snapshot/browser_read_html -> `snapshot`; browser_click/browser_type/
     browser_select_option -> `fill` steps; finish_form ready -> your "ready" report; finish_form blocked -> stop and report.
     Its account and mailbox steps do NOT apply here: the user creates accounts and reads codes, never the agent. -->
# Greenhouse ([greenhouse.io])

Status: draft (AIHawk's notes, not yet run with this tool unless a dated line below says so).

## From AIHawk

The page shows the job and, below it, the form. There is no need to click "Apply": the fields are already on the page. Do not use "Autofill my application", Dropbox or Google Drive.

`#first_name`, `#last_name`, `#email` and `#phone` are the basics. Upload the CV to `#resume`, a file input hidden by CSS. `#cover_letter` is a file too: leave it empty unless it is required.

Questions a company adds have ids such as `#question_39108683002`: find each by its label. A required label ends with a `*`. Many fields look like text but are lists (`role="combobox"`, showing "Select..."), such as `#country` and `#candidate-location`. Each has a "Toggle flyout" button beside it.

Gender, ethnicity, veteran and disability questions are lists too (`#gender`, `#hispanic_ethnicity`, `#veteran_status`).

Education can repeat: "Add another" adds a row (`#school--0`, `#degree--0`, `#discipline--0`). Its months are lists (`#start-month--0`) and its years are number fields (`#start-year--0`).

The CV goes to `[aria-labelledby='upload-label-resume'] button`; the input `#resume` is hidden and refuses the file. The send control is `button[type='submit']`. A closed posting sends the browser to the board's own page at `/<company>?error=true`, which says the job is no longer open, in the page's language: call finish_form with status blocked and say the posting is closed.

A field's error goes in an element with the id `<field>-error`, which the field names in `aria-describedby`: after a send that did not go through, read those elements and fix the fields they name.

Pages at boards.greenhouse.io have the same fields and layout, with more questions.

The submit control is the button "Submit application".

After sending: the page usually changes to the employer's confirmation page, which says the organization received the application. The wording is set per job board, so do not look for one exact phrase. The confirmation page is usually at the job's `/confirmation` address. The form still on the page with no error on it is not a confirmation but unknown, as a send can take seconds to leave it; only a validation error or a failure message means rejected.

## Known quirks (career-ops, MIT: modes/apply.md "Known ATS Quirks")

- Dropdowns are react-select type-aheads that rebuild their DOM on every keystroke: `combo` (types character by
  character), then read the field back with `fields --all`.
- Some boards embed the form in an iframe on the company's own site: `reach` opens the `greenhouse.io` address.
- Demographic/EEO questions are optional: "Decline to self identify" unless the profile says otherwise.
- Some boards send an email code after the first submit: the user reads it from their mailbox.
