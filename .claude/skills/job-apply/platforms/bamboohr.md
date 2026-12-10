<!-- Adapted from AIHawk (github.com/feder-cr/Jobs_Applier_AI_Agent, MIT, commit 2e7599c, 2026-12-02); see NOTICE.md.
     AIHawk's tool names map to ours: browser_snapshot/browser_read_html -> `snapshot`; browser_click/browser_type/
     browser_select_option -> `fill` steps; finish_form ready -> your "ready" report; finish_form blocked -> stop and report.
     Its account and mailbox steps do NOT apply here: the user creates accounts and reads codes, never the agent. -->
# Bamboohr ([bamboohr.com])

Status: draft (AIHawk's notes, not yet run with this tool unless a dated line below says so).

## From AIHawk

The careers page shows the job. A posting that has closed sends the browser to the company's whole list at `/careers`, with no job on it: call finish_form with status blocked and say the posting is closed. Click the "Apply for This Job" button; the form opens on the same page (the URL does not change). There is no sign-in.

Stable ids: `#firstName`, `#lastName`, `#email`, `#phone`, `#desiredPay`, `#websiteUrl`, `#linkedinUrl`. Labels are the reliable way to find the rest, because `FabricTextField-<n>` and `fab-select<n>` ids change between postings.

Country, state or province, and education are MUI controls: a button with `aria-label="Country <name>"` (or "State –Select–", "Province –Select–") and `aria-haspopup`, next to a native `select` with numeric values. Use the native select by its label and read back the value.

Date available is a text field with placeholder mm/dd/yyyy, beside a "Pick a date." button; type the date in the format shown.

Yes/no and multiple-choice questions are `role="radiogroup"` groups with `input[name^="customQuestionAnswers."]` radios; find each group by its `legend`. Custom short-text questions use the same name prefix.

Leave `#nickname_hpcsaf` empty: it is a hidden trap labelled "Please leave this field blank".

Resume: "Choose File" buttons: read the page to find the file input behind them.

A reCAPTCHA box may sit just above the send button. A tick goes stale in a couple of minutes, so it is the last thing done, and a second tick undoes the first. An image puzzle in its place ends the form: call finish_form with status blocked and say the captcha became a puzzle.

The send control is the `button[type=submit]` labelled "Submit Application".

After sending: read the page: the form still on the page with no error on it is not a confirmation but unknown, as a send can take seconds to leave it; only a validation error or a failure message means rejected.
