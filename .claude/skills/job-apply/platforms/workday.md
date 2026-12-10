<!-- Adapted from AIHawk (github.com/feder-cr/Jobs_Applier_AI_Agent, MIT, commit 2e7599c, 2026-12-02); see NOTICE.md.
     AIHawk's tool names map to ours: browser_snapshot/browser_read_html -> `snapshot`; browser_click/browser_type/
     browser_select_option -> `fill` steps; finish_form ready -> your "ready" report; finish_form blocked -> stop and report.
     Its account and mailbox steps do NOT apply here: the user creates accounts and reads codes, never the agent. -->
# Workday ([myworkdayjobs.com, myworkdaysite.com])

Status: draft (AIHawk's notes, not yet run with this tool unless a dated line below says so).

## From AIHawk

A Workday form needs a candidate account on the company's own site: every company is a separate account, and the browser profile keeps each sign-in. The pages are one web app, and the address barely changes as it moves. Controls are best found by their `data-automation-id`, as `[data-automation-id="email"]`; the `id` attributes are numbered and change.

The page at `/apply` is "Start Your Application" with `applyManually` ("Apply Manually"), `autofillWithResume`, `useMyLastApplication` and a LinkedIn frame: click `applyManually`. Do not use "Autofill with Resume", "Sign in with Google", "Sign in with LinkedIn" or the LinkedIn frame: the account is made with the candidate's email, never through another service.

Sign in or create the account. The step "Create Account/Sign In" shows `SignInWithEmailButton` ("Sign in with email"): click it. The sign-in form has `email`, `password`, `signInSubmitButton` ("Sign In"), `createAccountLink` ("Create Account") and `forgotPasswordLink`. The brief says whether an account of yours is known on this site. Sign in with the candidate's email and the `account_password` from the answers, or click `createAccountLink` where there is none yet. The create form has `email`, `password`, `verifyPassword`, the checkbox `createAccountCheckbox` ("I agree", the terms and the privacy notice of the company) and `createAccountSubmitButton` ("Create Account"). Use the `account_password` from the answers, the same on every company, so the candidate can sign in again; if the answers have none, call finish_form with status blocked and say so.

Both forms carry a hidden text field `beecatcher` (name `website`, "This input is for robots only"): never type in it.

A code sent by email. After "Create Account", or at sign-in, the site may ask to verify the email address with a code it sent. Workday's messages are expected from an address at `myworkday.com`, often `<company>@myworkday.com`, though no real Workday mail has been read: read it as the mail instructions say, then come back to the form's address, read the page again and type the code where it asks.

If sign-in with the account_password fails and the site says the account already exists, call finish_form with status blocked and say the account needs a password the answers do not hold. Do not try another password: Workday locks an account after a few attempts, and that account is the person's only way back to this company.

The steps after sign-in, shown in the progress bar: "My Information", "My Experience", "Application Questions", "Voluntary Disclosures", "Self Identify" on some sites, and "Review". Each step ends with `[data-automation-id="bottom-navigation-next-button"]` ("Save and Continue"), and the page lists its errors at the top in red when a required field is missing: read them and fix each field before clicking again.

My Information: "How Did You Hear About Us?" is a list and "Have you previously worked for ..." a yes or no. Then the legal name (`legalNameSection_firstName`, `legalNameSection_lastName`), the address (`addressSection_addressLine1`, `addressSection_city`, `addressSection_postalCode`, with a region list on most countries) and the phone (`phone-device-type`, a country code list, `phone-number`).

My Experience: work experience, education and skills are blocks added with "Add" buttons. Upload the CV with the file input in the "Resume/CV" section, `[data-automation-id="file-upload-input-ref"]` or the `input[type="file"]` there, and wait until the file name shows. Websites and social links are optional.

Application Questions: the company's own questions, mostly lists and yes or no, all usually required. Voluntary Disclosures and Self Identify: demographic questions with a "prefer not to say" or "I do not wish to answer" option, and a "Terms and Conditions" checkbox that is required.

Review shows every answer; the send control is `[data-automation-id="bottom-navigation-next-button"]` there, labelled "Submit". Some sites name that button `[data-automation-id="pageFooterNextButton"]` instead, on every step.

After sending: the address leaves `/apply` for `/jobTasks/completed/application`, and the page says the application was submitted and offers the candidate home or more jobs. The Review page can stay on screen for some seconds after the click, its "Submit" button included: seen on a real form, where it was read as a refusal just before the address moved on. Only errors shown at the top mean the application was not received.

## Known quirks (career-ops, MIT: modes/apply.md "Known ATS Quirks")

- Setting a text field's value without real keystrokes leaves it looking filled but empty to Workday: use the
  `type` action (real keystrokes) for required text fields, and check with `fields --all` before "Save and Continue".
- Yes/No dropdowns change their option order per question: pick by text, never by position.
- Each experience block adds a required "Role Description": before every "Save and Continue", read every required
  field again; filling can reveal new required fields.
- A direct `/apply` link can 404 while the posting is live: open the posting without `/apply` and use its button.

## Here

Account creation and sign-in are the user's: stop at "Create Account/Sign In" and report SIGN-IN. The browser
keeps each company's sign-in, so it is once per company.

## Seen here

- 2026-12-08 (Deutsche Bank tenant `db.wd3`): the posting's "Apply" opens a choice with "Apply Manually"; the
  window went straight to "My Information" (step 1 of 5) with no sign-in asked. Required there: "How Did You
  Hear About Us?" (a long list: pick the board the job came from), "Have you previously worked at Deutsche Bank"
  (Yes/No), "Phone Device Type". Country defaults to India and the phone code to +91.
- 2026-12-08, same tenant, pages 1-3: every "Select One" control is a button that opens a list; `fields` lists
  it as a `combo` field (label = the question). Fill it with `{"sel":"<sel>","do":"combo","value":"<exact option
  text>"}`; to see the options first, `click` it and `snapshot | grep -i option`. "How Did You Hear About Us?" is
  two levels and has no Indeed: pick the category, "Job Board". Phone: the number without +91 (the country code
  is its own control), extension empty (autofill does both now). Page 2 "My Experience": upload the résumé; the
  work and education blocks are optional. Page 3 "Application Questions": right to work (Yes from the profile),
  then two AI-tool consent questions and a data-retention choice: consent choices only the user makes; once
  answered, `remember` them, since every Workday tenant of DB asks the same. Pages 4-5: Voluntary Disclosures,
  Review (the send control is on Review).
