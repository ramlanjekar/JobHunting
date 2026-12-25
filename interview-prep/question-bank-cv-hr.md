# Question bank: CV & experience, HR & lead

**Tags:** `[new]` not practised · `[weak · best X.X · date]` practised, not yet at the bar. Answered well → moved to `completed.md`.
**Marks:** ★ high priority · (M) mid level · (S) senior/lead level.
The IDs in 1B are examples: add one question per story in your `story-bank.md`.

---

# MODE 1: CV & experience
Answers come from `story-bank.md`. Interviewers score: ownership ("I" not "we"), numbers, trade-offs, failures and reflection.

## 1A. Openers
- [new] ★ CV-01 Tell me about yourself. (S0)
- [new] ★ CV-02 Walk me through your career in 2 minutes. Why each move? (S0)
- [new] ★ CV-03 Walk me through the project you're most proud of, in 2 minutes.
- [new] ★ CV-04 Walk me through the technical architecture of your current product.
- [new] CV-05 What do you do day to day in your current role?

## 1B. Project stories (one per story; the coach adds the general probes from 1C)
- [new] ★ CV-10 Explain [project 1] end to end. (S1)
- [new] ★ CV-11 Explain [project 2] to someone outside your field. (S2)
- [new] ★ CV-12 Tell me about leading or working in your team. (S3)
- [new] ★ CV-13 Tell me about your worst production incident. (S4)
- [new] CV-14 How did you get [a result with a number on your CV]?
- [new] CV-21 What was the hardest technical problem in your career?

## 1C. Deep-dive probes (the coach applies these to any story)
### Scope and ownership
- [new] ★ CV-30 What did *you* personally design, write or decide, versus the team? Which boxes on the diagram were yours?
- [new] CV-31 How big was the team, and who else was involved in the key decision?
- [new] CV-32 Did you find this problem yourself, or was it assigned? How did it get prioritised?
- [new] CV-33 How did you define success before you started?
- [new] CV-34 What were the biggest unknowns at the start, and how did you reduce the risk?
### Architecture and data flow
- [new] ★ CV-35 Trace one request (one order, one payment) from entry point to the last downstream system.
- [new] ★ CV-36 Show me the core tables and their key columns. Why that shape? Which indexes?
- [new] CV-37 Where is the source of truth for this state? What happens when two systems disagree?
- [new] CV-38 Which parts were synchronous and which async (queues, crons)? Why?
- [new] ★ CV-39 How did it integrate with third parties? What happened when they were slow or down?
### Decisions and trade-offs
- [new] ★ CV-40 What alternatives did you consider, and why did you reject them?
- [new] CV-41 Why this technology over the obvious alternative? What did that choice cost you?
- [new] CV-42 Build vs buy: why build it in-house?
- [new] CV-43 Where did you knowingly take on tech debt, and how did you contain it?
- [new] CV-44 Who pushed back on your approach, and what changed their mind?
### Scale and performance
- [new] ★ CV-45 What were the real numbers: requests per day, peak, data volume, response time?
- [new] CV-46 What was the bottleneck, and how did you find it?
- [new] ★ CV-47 What breaks first at 10x load? At 100x?
- [new] CV-48 What happens when a batch job or cron overruns its window?
### Reliability
- [new] CV-49 What were the failure modes, and how did you detect them? What did you monitor and alert on?
- [new] CV-50 How did you deploy safely and roll back?
- [new] CV-51 How many incidents a month did you have? What did you do to bring it down?
### Metrics and impact
- [new] ★ CV-52 How did you measure that number? What was the baseline and the time window?
- [new] CV-53 How do you know the improvement came from your change and not something else?
- [new] CV-54 What did it mean in money, time saved or risk reduced?
### Reflection
- [new] ★ CV-55 What would you do differently if you rebuilt it today? (Give a specific, tactical change.)
- [new] CV-56 What went wrong, and what did you change because of it? (Must differ from CV-55.)

---

# MODE 4: HR & lead

## HR round
- [new] ★ HR-01 Why are you looking for a change now?
- [new] ★ HR-02 Why did you stay at your last company as long (or as short) as you did?
- [new] HR-03 Are you comfortable with change and new tech?
- [new] ★ HR-04 What is your current pay (CTC)? Break it into fixed, variable and bonus.
- [new] ★ HR-05 What pay do you expect?
- [new] ★ HR-06 That's a big increase. How do you justify it?
- [new] HR-07 Is it negotiable? What's your minimum?
- [new] ★ HR-08 What is your notice period? Can you join earlier, or will you take a buyout?
- [new] HR-09 Do you have other offers or interviews in progress?
- [new] HR-10 If your company makes a counter-offer, will you stay?
- [new] HR-11 Are you OK with onsite/hybrid, or relocation?
- [new] HR-12 Do you want to manage people, or stay hands-on?
- [new] HR-13 Where do you see yourself in 3–5 years?
- [new] HR-14 What are you looking for in your next company? Any deal-breakers?
- [new] ★ HR-15 Why this company? What do you know about us?
- [new] HR-16 Can you work with overseas time zones? (remote foreign roles)
- [new] HR-17 Can you share payslips or tax documents for verification?
- [new] HR-18 Rate yourself out of 10 in your main technologies.
- [new] ★ HR-19 Do you have any questions for us?
- [new] HR-20 What would you change about our product?

## Team lead / behavioural (answers use S3, S4 and B1–B5)
- [new] ★ LD-01 Tell me about a conflict between two people on your team.
- [new] ★ LD-02 A time you disagreed with your manager, or implemented something you disagreed with.
- [new] LD-03 A time you pushed back on a deadline or scope.
- [new] ★ LD-04 How did you handle an underperformer?
- [new] LD-05 A project that missed its deadline: what went wrong, and what did you change?
- [new] ★ LD-06 Production is down and a junior caused it: what do you do, now and afterwards?
- [new] LD-07 How do you estimate? When were you badly wrong?
- [new] LD-08 A big production bug a week before a release: how do you prioritise?
- [new] ★ LD-09 How do you run code reviews? What do you always block?
- [new] LD-10 How do you mentor juniors? Name one person you helped grow.
- [new] LD-11 How do you split your time between coding and managing?
- [new] LD-12 A stakeholder keeps changing requirements: how do you handle it?
- [new] LD-13 Technical debt vs new features: how do you decide?
- [new] LD-14 A hard hiring or firing decision.
- [new] LD-15 How do you keep the team motivated when people are leaving?
- [new] LD-16 A decision of yours that turned out wrong: what did you learn?
- [new] LD-17 How do you ensure quality, security and compliance in releases?
- [new] LD-18 How do you explain a technical trade-off to business or ops (e.g. pausing a feature during a vendor outage)?

---

## Salary negotiation notes (for HR-04 to HR-08)
- Back a large increase with evidence: scope, results, and the market rate for the role. **Tie the number to the role, not
  to your current pay.**
- Know 3 numbers before every call: current fixed, current in-hand, and your target fixed.
- Be exact about current pay if you share it. Companies may check documents.
- Give a **range whose bottom is your real target**, not one number.
- If they say "we can't justify that jump": "I'm looking at the value of this role, not a percentage over my current pay. What's the budget band for this position?"
- Negotiate the whole package: fixed, joining bonus (covers notice buyout or lost variable pay), and a review after 6 months.
- For remote foreign roles, quote in their currency. Don't anchor to your local pay.

_Technical and scenario questions are in `question-bank-technical.md` and `question-bank-scenario.md`._
