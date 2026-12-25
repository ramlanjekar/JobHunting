# Job Autofill (Chrome extension)

Fills job application forms with your saved details and attaches your resume. **It never clicks Submit.**

## Install (once)
1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `chrome-autofill` folder.
4. Pin it: puzzle-piece icon → pin **Job Autofill**.

## Set up your details (once)
It starts blank. Open the popup, fill in the sections under "Edit details" below, pick your resume and click **Save**.
Don't put your details in `defaults.js`: that file is committed to git. A `resume.pdf` placed in this folder is
git-ignored and used until you pick one in the popup.

## Use
- Open an application form → click the extension → **Fill this page** (the popup closes and the page fills; the
  badge shows how many fields). Or press **Alt+Shift+F**. Reopen the popup to see what was left.
- Fields are typed in like a person would (real input, key and blur events), so site validation sees them.
- Green outline = filled. Orange dashed = required field it couldn't answer: fill those yourself.
- Check the page, then submit yourself.
- "Overwrite fields that already have a value" replaces what a site pre-filled (off by default).

## Edit details
In the popup: **Profile details**, **Work experience** (one card per job, most recent first), **Education** (one card
per degree, highest first; *Level* answers questions like "10th percentage" or "Graduation year"), **Saved answers** (question words → answer, for custom questions), **Resume**
(replace the PDF). Click **Save**. Data is stored only in this Chrome profile.

## Test
The test pages use an invented person from `test/sample-data.js`.

`test/history-form.html` (56 checks): Workday-style "Work Experience 1/2/3" blocks, month/year dropdowns,
"I currently work here", education blocks, Indian "10th / Diploma / Graduation percentage" fields.
`test/test-form.html` has 134 checks (label variants like Name/Full name/Your name, Phone/Mobile/Contact no.,
CTC in LPA vs INR, ranges like "10-15 years", Yes/No questions, shadow DOM, React inputs, strict validators that only accept real typing, and traps that must stay
empty). Serve the folder (`python -m http.server 4321`) and open `http://localhost:4321/test/test-form.html`.

## Limits
- Custom dropdowns built from divs (some Workday/react-select widgets) aren't filled; native selects and radios are.
- Login, captchas and "Apply with LinkedIn" are left to you.
