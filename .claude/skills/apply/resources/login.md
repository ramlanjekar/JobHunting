# Sign-ins, accounts and verification codes

Claude never types a password, a one-time code (OTP) or an email verification link, and never reads
the mailbox to get one. The user does those steps. Claude stops, says what the site wants, waits for
"done", and continues from the same page.

## Which browser holds which login

- **In-app browser pane** (the Claude desktop app's browser): the user is signed in to the job portals
  here (Naukri, Internshala, Foundit, Wellfound) and to Gmail. Claude applies to portal jobs here.
- **Apply window** (Playwright Chromium, `data/apply-browsers/<profile>/`): used by `node src/apply.mjs`
  and the dashboard runner for company forms (Greenhouse, Lever, Ashby, Workable, Workday).
  Logins from the pane are **not** here. A sign-in done once in this window is kept for that site.

## When a site asks to sign in or create an account

1. Check first: the browser may already be signed in. Read the page again before stopping.
2. Stop and tell the user: the site, which browser (pane or apply window), and what it asks for
   (sign in, create account, OTP, email link).
3. The email to use is the profile's `email` in `profiles/<name>/profile.yml`. Never put it in this file.
4. The user types the password, or lets the browser's saved password fill it, and clicks the button.
   Tip for the user: one password for all Workday companies, saved in the browser, makes this one click.
5. OTP or email link: the user opens Gmail (https://mail.google.com/mail/u/0/#inbox), takes the newest
   message from the site, and types the code or opens the link.
6. The user says "done". Claude reads the page again and continues filling.

## Never

- Type a password, OTP or code; open the mailbox to read one.
- Use "Sign in with Google / LinkedIn / Apple" or "Apply with LinkedIn/Indeed".
- Try a second password after a failed sign-in (Workday locks accounts after a few tries).
- Sign out, change account settings, or accept terms the user has not seen.
