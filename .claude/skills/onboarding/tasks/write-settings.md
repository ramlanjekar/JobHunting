# Task: write confirmed answers into a person's settings

**Inputs:** profile name; the confirmed answers, by field; the onboarding step just finished.

Files you may change: `profiles/<name>/profile.yml`, `cv.md`, `answers.yml` and `search/*.yml`. Never `config/`, code or another
person's folder.

- Change only the values you were given. Keep comments, order and everything else in the file. Edit the text; don't
  rewrite the YAML from scratch. A value that is already there and isn't covered by the inputs stays.
- For `cv.md`, use `data/cv-text/<name>/proposed-cv.md` with the person's corrections.
- An answer you weren't given stays blank. Don't derive it, even when it looks obvious.

**Where answers go**

| Answer | Fields |
|---|---|
| Titles | `target.roles`; `search.yml` `title.positive` (all variants), `title.negative` (rule-out words). Use `word:` for a short word that sits inside others (`word:Intern` keeps "International", `word:Java` keeps "JavaScript") |
| Places | `fit.onsite_cities`, `fit.remote_ok`, `target.work_mode`; `search.yml` `location`: `any: false` with `cities` and `remote.allow`, or `any: true` for anywhere. Add a city's other spellings (Bengaluru, Bangalore). Keep `keep_unknown_location: true` |
| Pay | `target.min_salary_lpa`, `search.yml` `salary.min_lpa`; keep `keep_missing: true` |
| Age | `search.yml` `max_posting_age_days` |
| Filters switched off | `search.yml` `filters_off` |
| Blocked companies | `profile.yml` `blocklist` |
| Sources | `job-sites.yml` `searches`: one per title and place, under about 12, with places abroad only if they want jobs abroad. `boards.yml`: Internshala `keyword`, Wellfound `roles` / `locations`, Landed `lists` that fit the titles; replace the example's values |

Save the reusable answers for application forms too:
`node src/apply.mjs remember "notice period" "<answer>" --profile <name>`, and the same for `"expected ctc|expected salary"`,
`"current ctc"`, `"immediate joiner|join immediately"`, `"sponsorship"` and `"relocate"`. Only those that were answered.

Keep the progress at the end of `profile.yml`: `onboarding: { mode: explained|quick, done: [1, 2, 3] }`, and
`finished: YYYY-MM-DD` when you are told that onboarding is finished.

**Check:** `node src/apply.mjs profiles` finds the profile, and `npm run filter -- list --profile <name>` runs (it reads
`profile.yml` and `search.yml`).

**Report:** a short list of field: old → new, and the number of Job Sites searches. Say if an answer had no field.
