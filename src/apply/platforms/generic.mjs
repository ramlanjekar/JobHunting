// The adapter every platform starts from. A platform's own file (naukri.mjs, lever.mjs...) sets only
// what differs. Agents may edit those files (see .claude/skills/job-apply/references/learning.md); this
// one changes only with tests.
//
// Button texts are matched as regular expressions against a control's visible text, case ignored.
export default {
  // 'verified': a person watched it work. Anything else is a draft: see trust() in index.mjs.
  status: 'draft',
  // ISO time of the last edit by an agent. Trust counts only runs after it.
  changed: '',
  // Appended to a posting URL to reach the form directly (Lever: '/apply'). Empty: the posting is the form.
  applyPath: '',
  // CSS selectors of type-ahead inputs the field reader would not recognise as one.
  combos: [],
  // The site needs an account per company (Workday): the user creates it, never the agent.
  account: false,
  // Opens the form; safe to click while nothing is filled.
  entry: /^(apply|apply now|apply for this (job|position|role)|apply to this (job|position|role)|i'?m interested|start (your |my )?application|apply manually|easy apply|submit (your |my )?(resume|cv))$/i,
  // Leaves this site for the employer's own form.
  handoff: /apply (on|at|via|through) (the )?(company|employer|external|corporate)('?s)? ?(site|website|page|portal)?|apply externally|apply on company website|go to (the )?company (site|website)/i,
  // A one-click apply that sends at once: the click IS the send, so it needs the user's yes. null: none.
  quickApply: null,
  // The final send on a filled form.
  send: /^\s*(submit|send|finish|complete)\b.*|.*\b(submit|send) (my |your |the )?application\b.*|^apply( now)?$/i,
  // Moves a multi-page form on.
  next: /^(next|continue|next step|proceed|save (and|&) continue|continue to next step|review( application)?)$/i,
  // The user already applied to this job here.
  applied: /^(applied|already applied|you applied|application sent|application submitted)\b/i,
  // Must sign in before applying.
  loginWall: /^(log ?in|sign ?in|register|sign ?up) to apply\b/i,
  // Text after sending that says it was received.
  confirm: /thank(s| you) for (applying|your (application|interest))|application (was |has been )?(received|submitted|sent)|successfully (submitted|applied)|we('ve| have) received your application|you('ve| have) (successfully )?applied/i,
  // Optional: async (page, ctx) => ({ state, note }) to take over the posting-to-form step; return
  // nothing (or state 'continue') to let the generic steps run.
  toForm: null,
};
