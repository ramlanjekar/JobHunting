# Sign-ins, accounts and verification codes

Claude (and every agent) never types a password, a one-time code or an email verification link, never creates
an account with a password it chose, and never reads the mailbox to get a code. These are the user's steps. The
agent stops, says what the site wants, and the job waits under "needs you" until the user says done.

## Where the logins live

The apply window (Playwright Chromium, `data/apply-browsers/<profile>/`) is the only browser the scripts drive.
It keeps every sign-in done in it, per profile, until the site logs out:
- Job boards: the user signed in to Naukri and Wellfound there on 2026-12-08; Indeed, Glassdoor and Internshala
  may need doing. Google sign-in is blocked in this window: use email + password or an emailed code.
- Account sites (Workday, SuccessFactors, iCIMS): one account per company, made by the user in this window.
  Tip for the user: one password for all of them, saved in the window's password manager, makes later sign-ins
  one click (the user's click).

The Claude app's browser pane and the user's own Chrome do not share these logins.

## When a site asks to sign in or create an account

1. Read the page again first (`reach`): the window may already be signed in.
2. Stop and report SIGN-IN: the site, the company, and what it asks for (sign in, create account, code).
3. The email to use is the profile's `email` in `profiles/<name>/profile.yml`; the agent may type the email
   address and the name into an account form, never the password.
4. The user does the rest in the window and says "done"; then `reach` again from the same tab.

## Never

- Use "Sign in with Google / LinkedIn / Apple" or "Apply with LinkedIn/Indeed".
- Try a second password after a failed sign-in (Workday locks accounts after a few tries).
- Sign out, change account settings, or accept terms the user has not seen.
