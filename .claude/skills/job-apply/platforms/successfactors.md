# SAP SuccessFactors (white-label: careers.<company>.com, *.jobs2web.com) — account per company

Status: draft. Script: `src/apply/platforms/successfactors.mjs`. Found by page signs, since the host is the
company's own.

- Seen 2026-12-07 (Wipro): the posting page has a cookie banner with checkboxes (not the form) and two "Apply now"
  buttons (top and bottom: the same entry, not a send). "Apply now" leads to sign-in or account creation for that
  company: the user's part.
- The uploaded résumé can be parsed once and stored; later edits may not reach the stored profile (career-ops
  quirk #1870). If the site offers a profile preview after sending, tell the user to check it.
