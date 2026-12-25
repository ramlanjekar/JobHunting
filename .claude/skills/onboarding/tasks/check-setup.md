# Task: check that a profile is ready to use

**Inputs:** profile name.

Change nothing. Run the first three side by side:

1. `npm test`
2. `node src/apply.mjs profiles`: the profile and its CV are found.
3. `npm run filter -- list --profile <name>`: no filter is broken or waiting for review.
4. A trial scan, which saves nothing: `npm run scan -- --profile <name> --source sites --dry-run --why`. If companies are
   tracked, also `npm run scan -- --profile <name> --source ats --dry-run --why`.

Then look for settings that hide too much:
- fewer than about 10 matches: which rule rejected most (the `Not saved` line and the `--why` sample)?
- in the `--why` sample, any rejected job that fits the person's titles and places? Quote it and name the rule.
- values still copied from `profiles/example/search/` that don't fit this person's roles.

**Report:** works / doesn't work, one line per check; jobs matched, by region; up to 3 wrongly rejected jobs; the one
change that would help most. If a source failed, say which, and whether the others make up for it.
