# Task: write what the fit score reads

**Inputs:** profile name; the confirmed strengths; the confirmed preferences, each with what silence means.

Files you may change: `profiles/<name>/profile.yml` (only its `fit:` block) and `profiles/<name>/soft-filters.yml`.

1. In `fit:` set `core_skills`, `secondary_skills`, `missing_skills`, `domains`, `adjacent_domains`, `similar_work`, `seniority`.
   Leave the other fields as they are.
2. In `soft-filters.yml` write one rule per preference, and remove the ones the person dropped:

```yaml
rules:
  - id: product_company          # short, a-z and _
    rule: >-
      Prefer product companies. Fail if it is an IT services or outsourcing firm.
    if_not_mentioned: pass       # pass: silence is fine. unclear: a small minus. fail: silence breaks it
```

Write each rule so that a reader who knows nothing about the person judges it the same way every time: say what passes
and what fails. Keep the person's meaning; don't make it stricter. A rule that repeats a fact already in `profile.yml`
(years, joining date, pay, city, degree) counts that fact twice: leave it out and report it, unless they asked for it.

If a change to how scoring itself works is needed (weights, scoring prompt), don't make it: those are shared by all
profiles. Report it.

**Check:** the file parses and its rules are valid:
`node -e "import('./src/lib/profile.mjs').then((m) => console.log(m.loadSoftFilters(m.loadProfile('<name>'))))"`: `errors` is empty.

**Report:** the final rules as a table (id, meaning, if not mentioned), and, when jobs were scored before, that they need
a new score: `npm run score -- --profile <name> --force`.
