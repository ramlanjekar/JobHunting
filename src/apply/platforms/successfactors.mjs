// SAP SuccessFactors (white-label: careers.<company>.com, jobs2web). "Apply now" leads to a sign-in or
// account page per company; the user does that part. Draft: written from one run (Wipro, 2026-12-07).
export default {
  account: true,
  entry: /^(apply|apply now)$/i,
};
