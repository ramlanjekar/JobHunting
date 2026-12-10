# Naukri (naukri.com) — job board, signed in

Status: draft. Script: `src/apply/platforms/naukri.mjs`. Daily limit: config/apply.yml.

- A posting shows one of: **"Apply"**: a one-click apply that sends the Naukri profile at once, so it is the
  send control and needs the user's yes (`reach` reports ONE-CLICK APPLY; the click guard refuses it);
  **"Apply on company site"**: a handoff to the employer's form, which `reach` follows and the employer's own
  platform then handles (never edit naukri.mjs for what happens on the employer's site);
  **"Applied"**: already done.
- After a one-click apply Naukri may open a chat panel on the right with the recruiter's questions
  (notice period, CTC, years of a skill). Answer from the profile and saved answers; ask the user for facts that
  are not written down.
- "Login to apply" means the window lost the Naukri sign-in: the user signs in again.
- What a confirmation looks like: not yet seen here. Record it below the first time.
