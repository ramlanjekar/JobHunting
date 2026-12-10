<!-- Adapted from AIHawk (github.com/feder-cr/Jobs_Applier_AI_Agent, MIT, commit 2e7599c, 2026-12-02); see NOTICE.md.
     AIHawk's tool names map to ours: browser_snapshot/browser_read_html -> `snapshot`; browser_click/browser_type/
     browser_select_option -> `fill` steps; finish_form ready -> your "ready" report; finish_form blocked -> stop and report.
     Its account and mailbox steps do NOT apply here: the user creates accounts and reads codes, never the agent. -->
# Personio ([jobs.personio.de, jobs.personio.com])

Status: draft (AIHawk's notes, not yet run with this tool unless a dated line below says so).

## From AIHawk

The form needs no sign-in.

Fields by name: `first_name`, `last_name`, `email`, `phone`, `birthday`, `available_from`, `salary_expectations` (ids `field-<name>`). The company's own questions are `#field-custom_attribute_<number>`. `gender` is a native select: choose by label.
The language switcher in the header is a custom combobox (`role="combobox"`): not part of the form, leave it alone.
The CV goes to `[aria-labelledby="doc-label-cv"] button`, the control under "Datei hinzufügen". The input behind it, `#doc-input-cv`, is hidden and refuses the file.
`birthday`, `available_from` and `salary_expectations` take the format their own placeholder shows.

The submit control is `form button[type="submit"]`, labelled "Bewerbung senden" or the same in the page's language, which is English on some `jobs.personio.com` postings. It stays disabled until the required fields are filled.

A Cloudflare Turnstile box can sit above the send control, and it passed on two postings of four. If the send control stays disabled with every required field filled, call finish_form with status blocked and say whether a Turnstile box was there and whether it was ticked.

After sending: read the page: the form still on the page with no error on it is not a confirmation but unknown, as a send can take seconds to leave it; only a validation error or a failure message means rejected.
