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
