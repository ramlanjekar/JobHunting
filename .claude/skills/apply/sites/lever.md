# Lever (jobs.lever.co, jobs.eu.lever.co)

Verified on a real form (Mindtickle, Dec 2026), up to the send control; nothing sent.

- One page. The form is at `<posting>/apply`; the script adds it.
- Résumé: `#resume-upload-input`. After upload Lever parses the résumé and **prefills "Current company"
  (`[name="org"]`)** from it, often with an internship. Check it against the profile.
- Never click "Apply with LinkedIn" (it signs in with LinkedIn).
- "Current location" (`#location-input`) is a type-ahead: plain text is cleared unless a suggestion is
  picked, so it is a `combo`. Suggestions abbreviate countries ("Maharashtra, IND") and have
  look-alikes ("Pune, Phungyar, Kamjong, Manipur, IND"); give the value with its region,
  e.g. "Pune, Maharashtra". Its hidden `selectedLocation` holds what was picked.
- "Which location are you applying for?" (`[name="opportunityLocationId"]`) is a native select of the
  posting's locations.
- Custom questions sit in cards: `[name="cards[<uuid>][fieldN]"]`, labels in `.application-label`.
  Required ones end in `*` or `✱`. Companies sometimes leave a card for another role on the form
  (seen: a "Senior Program Manager" card on an AI Product Engineer posting): optional ones can stay empty.
- The marketing-consent checkbox (`consent[marketing]`) is optional: leave it unticked unless the user wants it.
- hCaptcha is on the page, invisible; it can show a challenge on submit.
- Send control: "SUBMIT APPLICATION".

After sending: the page goes to an address ending in `/thanks` and says "Application submitted!".
The form still on the page with no error is not a confirmation.
