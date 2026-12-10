// Indeed (signed in). "Apply now" opens Indeed's own multi-page form (smartapply.indeed.com, platform
// indeed-apply); "Apply on company site" hands off to the employer's form.
// Draft: written from what Indeed is known to show; the learning loop corrects it on real postings.
export default {
  entry: /^(apply now|easily apply|apply)$/i,
  handoff: /apply on company site/i,
  applied: /^(applied|you applied)\b/i,
};
