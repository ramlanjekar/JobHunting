# Learning: fixing a platform's script

Each platform has a small script, `src/apply/platforms/<id>.mjs`, that tells the shared code what that site's
buttons mean and how to reach its form. When the script is wrong about the site, the applier fixes it, so the
next job on that site runs on code instead of tokens. The shared code (`generic.mjs`, `index.mjs`,
`../actions.mjs`, `../flow.mjs`, `../page-fields.mjs`) is not the applier's to change: a problem there goes in a
note for the main session.

## When to change a script

Only for what happens on that platform's own pages, after reading the page with `snapshot` and seeing that the
script got it wrong. Typical cases:

| What you see | What to change |
|---|---|
| `reach` reports NO FORM, but the page has an apply button with other words ("Easy Apply", "I'm interested") | add the words to `entry` (opens the form) or `handoff` (leaves for the employer's site) |
| A button that sends at once was reported as entry | add it to `quickApply` |
| The final button is not listed as a send control | add its text to `send` |
| A multi-page form whose "next" button is not listed | add its text to `next` |
| After a send, the site's thank-you text was not recognised | add it to `confirm` |
| The form is always at another address than the posting | set `applyPath` |
| A type-ahead listed as plain text | add its CSS selector to `combos` |
| Reaching the form needs steps the patterns cannot express | write `toForm(page)` (see naukri/hackernews for the shape) |

Not a script problem, so not a script change:
- The job board said "Apply on company site" and the employer's page misbehaved. That page is another platform:
  the change, if any, goes in that platform's script, or `generic` gets a note. Never teach naukri.mjs about a
  company's careers site.
- A captcha, a sign-in, a closed posting, a missing fact about the person: these are the user's or the
  tracker's, never a script's.

## Guard rails, and why

The scripts decide which clicks send an application. A wrong edit could send an application without the user's
yes, at scale. So:
- `quickApply` and `send` may gain texts and never lose them. Never move a text that sends into `entry`,
  `handoff` or `next`.
- Never set `status: 'verified'`. Trust is earned by runs (three confirmed sends after your change) or set by
  the user.
- Set `changed:` to the current ISO time on every edit: runs before it no longer count toward trust.
- Change the least that fixes what you saw, with the exact text from the page. Regexes are case-insensitive;
  anchor short words (`^apply$`) so they do not match inside longer labels.

## Steps

1. Back up: `cp src/apply/platforms/<id>.mjs data/agent-scratch/<id>.mjs.bak-$(date +%s)` (skip if the file
   does not exist yet; then create it with only the settings that differ from generic.mjs, plus a top comment
   saying what the site is and that it is a draft).
2. Edit with the exact text you saw.
3. Check: `node --check src/apply/platforms/<id>.mjs && npm test --silent 2>&1 | tail -3`. If either fails,
   restore the backup and count it as a failure.
4. Run the step again on the same tab (`reach --job <id>` or `autofill --job <id>`) and read the result.
5. Add one dated line under "## Seen here" in `.claude/skills/job-apply/platforms/<id>.md`: a fact the page does
   not show at a glance (a trap, a selector, what the confirmation says). Not the steps you took.
6. Say in your report which file you changed and why (`script_changed`).

## Throwaway scripts

For a step no command can do (a widget in a shadow root, a list that needs scrolling inside its own box), write
a short script and run it in the job's tab:

```js
// data/agent-scratch/tmp-<what>.mjs
export default async ({ page, log }) => {
  const box = page.locator('[data-automation-id="formField-country"]');
  await box.click();
  log(await page.locator('[role=option]').allInnerTexts());
};
```

`node src/apply.mjs run data/agent-scratch/tmp-<what>.mjs --job <id>` runs it and keeps a copy. A throwaway
script never clicks a send control, a one-click apply, or anything that signs in: the click guard does not see
inside it, so this rule is yours to keep. Delete your file afterwards (`rm`); the kept copy is enough. If the
trick worked and the site will need it again, it belongs in that platform's `toForm` or playbook instead.

## Notes for everyone

`node src/apply.mjs note <platform> "<what happened, what would fix it>"` adds a line to
`.claude/skills/job-apply/suggestions.md`. Write one when you stop on a job, when the shared code misread a page,
or when the same thing went wrong twice. One line, no personal data (no names, emails, salaries). The main
session reads the file after each batch.
