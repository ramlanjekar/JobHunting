// Indeed's own application form (smartapply.indeed.com): contact info, resume, questions, review, then
// "Submit your application". Draft.
export default {
  next: /^(continue|next|review your application)$/i,
  send: /^submit (your )?application$/i,
  confirm: /your application has been submitted|application submitted/i,
};
