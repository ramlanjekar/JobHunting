// Wellfound (signed in). "Apply" opens a panel with a note to the company, then "Send application".
// Draft.
export default {
  entry: /^(apply|apply now)$/i,
  send: /^send( application)?$/i,
  applied: /^(applied|application sent)\b/i,
};
