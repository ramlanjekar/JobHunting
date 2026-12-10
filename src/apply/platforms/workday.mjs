// Workday: an account per company (the user creates it), then several pages ending in "Submit" on Review.
// "Apply" opens "Start Your Application": use "Apply Manually", never "Autofill with Resume" or LinkedIn.
export default {
  account: true,
  entry: /^(apply|apply now|apply manually)$/i,
  next: /^(next|continue|save and continue)$/i,
  send: /^submit$/i,
  confirm: /application (was |has been )?submitted|thank you for applying|jobTasks\/completed/i,
};
