# Hacker News "Who is hiring?" (news.ycombinator.com) — not a form

Status: draft. Script: `src/apply/platforms/hackernews.mjs`.

- A comment names an email address (often written as "name at company dot com") or links to a careers page or a
  hiring-system posting. `reach` follows a single hiring-system link; otherwise it reports CONTACT with the emails
  and links.
- For an email: draft a short email from cv.md and the post for the user to send from their own mailbox. Claude
  never sends email. Record it Applied only after the user says they sent it.
