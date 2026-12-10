// Naukri (signed in). A posting shows either "Apply", a one-click apply that sends the profile at once,
// or "Apply on company site", which hands off to the employer's own form. After a one-click apply Naukri
// may ask the recruiter's questions in a chat panel on the right.
// Draft: written from what Naukri is known to show; the learning loop corrects it on real postings.
export default {
  quickApply: /^apply$/i,
  handoff: /apply on company (site|website)/i,
  applied: /^(applied|already applied)\b/i,
  loginWall: /^(login|register) to apply\b/i,
  confirm: /(you have )?successfully applied|applied to|application sent/i,
};
