// Glassdoor (signed in). "Easy Apply" opens Indeed's form (indeed-apply); "Apply on employer site" hands off.
// Draft.
export default {
  entry: /^(easy apply|apply now)$/i,
  handoff: /apply on (employer|company) (site|website)/i,
};
