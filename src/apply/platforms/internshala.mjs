// Internshala (signed in). "Apply now" leads to the cover letter / availability / assessment questions,
// then "Submit". Draft.
export default {
  entry: /^(apply now|apply)$/i,
  send: /^submit( application)?$/i,
  applied: /^(applied|already applied)\b/i,
};
