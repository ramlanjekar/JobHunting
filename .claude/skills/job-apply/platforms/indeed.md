# Indeed (indeed.com, in.indeed.com) — job board, signed in

Status: blocked (not automated). Script: `src/apply/platforms/indeed.mjs`.

- Not automated since 2026-12-08 (user's choice): find the same job on the company's site, or leave it.
- **"Apply now"** opens Indeed's own form at smartapply.indeed.com (platform `indeed-apply`, playbook
  `indeed-apply.md`), often in a new tab: `reach` brings it into the job's tab.
- **"Apply on company site"** hands off to the employer's form: `reach` follows it; the employer's platform
  handles the rest.
- Indeed shows a "verify you are human" check often: the user solves it. Never retry to dodge it.
  Seen 2026-12-08: opening a `viewjob` link in the apply window, while signed in, lands on Cloudflare's full-page
  "Additional Verification Required" (no widget). `reach` reports it as CAPTCHA; the user clears it in the window,
  then `reach` again.
- Sign-in trouble seen on 2026-12-08 (cause unknown): if "Sign in" shows, report SIGN-IN.
