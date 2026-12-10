# Controls on any site

- **Native `<select>`**: `select` by the option's label. `fields` lists the options.
- **Type-ahead / custom dropdown** (react-select on Greenhouse, Ashby, Workday "prompt" lists; any
  field listed as `combo`): `combo` types and picks the suggestion containing every comma part of the
  value. If it reports no match, it lists the suggestions: pick one and retry with that exact text, or
  with `"type"` set to a shorter search ("Bengal" for "Bengaluru, Karnataka, India").
- **A custom dropdown `fields` does not list** (a button that opens a list): `click` it, `shot` or
  `fields --all`, then `click` the option by text selector, e.g. `"sel":"text=Bachelor's Degree"` or
  `"sel":"[role=option]:has-text(\"Yes\")"`. Check the value with `fields --all` afterwards.
- **Yes/No buttons** (Ashby): listed as a `buttons` group; `click` the option's selector.
- **Radio and checkbox groups**: `check` the option's selector. Never tick optional marketing or
  "contact me later" boxes unless the user wants it.
- **Date fields**: try `fill` with the format in the placeholder; for a calendar widget `click` the days.
- **Covered control** ("element intercepts pointer events"): a cookie banner or modal. Dismiss it with
  the least-sharing choice ("Reject all"/"Decline"/"Dismiss" on a notice-only banner), then retry.
- **Upload button that is not an `<input type=file>`**: `fields` lists hidden file inputs too; `upload`
  to the input near the "Resume/CV" label, never to a cover-letter input.
- **Selectors**: Playwright selectors work (`#id`, `[name="..."]`, `text=...`, `:has-text()`).
  `[data-jh=...]` selectors are tags `fields` put on the page; they last until the page reloads.

## Telling list kinds apart (adapted from AIHawk's menus.md, MIT)

A field that makes you choose is one of five things, and which one decides what works. Read it with `snapshot`
or `fields --all` first, and tell them apart by what takes the focus:

1. A native `<select>`: `select` by the option's label. A click on it is wasted.
2. A listbox: what takes the focus is a div or a button, often showing "--" or "Select One". `click` it, read the
   options with `snapshot`, `click` the one you want (`role=option[name="..."]`).
3. A type-ahead: an editable text input whose typing filters rows: `combo`.
4. A radio or checkbox drawn as a menu: nothing opens, the real input is hidden, a div beside it takes the click.
   Click that div by what it holds, e.g. `div[role="radio"]:has(input[name="Q_1"][value="true"])`.
5. A tag field: one input that keeps several values, each added by typing and Enter: `fill` then `press Enter`,
   one value at a time.

A click reported as done often leaves the field empty: read the field back (`fields --all`) and see your answer.

When a click does not land ("intercepts pointer events", "not actionable"), do not click it again: something
covers it. Open the list and use `press ArrowDown` / `press Enter`, or dismiss the cover. When one field has
beaten you three times, leave it: optional, go on; required, stop and report it.
