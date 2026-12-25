# Before we start
Read this once, slowly.

## First, the honest part

Look at the results on your CV: what you built, who used it, and what changed because of it. That is real work.

If interviews aren't going well, the problem is often not the work but **how it comes out of your mouth.**
If the interviewer cannot hear the value in 2 minutes, they decide it isn't there.
The good news is that this is a skill, and a skill gets better with practice.

## How this will work

**Each session (about 30 minutes):**
1. Open a new Claude Code session in your copy of this folder (see `README.md`).
2. Type: `Read main_prompt.md and start today's session.`
3. **You choose the mode**, and if you want, a section or topic: "Technical, databases basics", "Scenario, performance". Claude stays there.
4. Claude asks one question. You answer by voice (mic).
5. Claude scores you strictly, ranks your weaknesses, and gives tips for the top 2. You answer again, up to 4 times (say "more" for extra).
6. Say **"save"** at the end, then `/clear`.

**The modes:**
| Mode | What you practise |
|---|---|
| 1. CV & experience | Explain your projects and your experience |
| 2. Scenario | Real-life problems ("Suppose your server…") |
| 3. Technical | Concepts by topic, **Basics** or **Advanced** |
| 4. HR & lead | Why are you leaving, salary, notice period, team situations |
| 5. Build a story | Claude asks about one project and saves your facts (no scoring) |
| 6. Real interview | Full mock round: "Tell me about yourself" → scenario questions on the tech you mention → scorecard at the end |

**Questions move forward:** when you answer a question well (3.5/5 or better, and technically correct), it **moves to
`completed.md`** and won't be asked again, except a random check every 3rd session. So every session brings new questions.
A question you struggle with comes back first next time. After 2 sessions on it, it moves to completed marked
"needs revision". Say **"done"** if you already know a question: Claude asks one hard follow-up, and if you answer it well, it's completed.

**Commands:** `more` · `next` · `hint` · `done` · `switch` · `save` · `show my progress`

**Your numbers:** every "save" also writes your scores to `numbers.md`. Say **"show my progress"** any time for charts:
questions completed per day/week, score trend, which areas improved, and how regularly you practise.

**The scores will be strict.** A 2 out of 5 on day one is normal. The score measures the answer, not you. Watch the trend.

**How interviews for experienced people often go:** intro → scenario or technical questions on the tech you mentioned →
project questions. Your intro steers the technical questions you get, so mention what you're strongest at.

**The files:**
| File | What it is |
|---|---|
| `candidate.md` | Who you are and what you're aiming for |
| `main_prompt.md` | The coach's rules |
| `question-bank-scenario.md` | Scenario questions (ordered by importance) |
| `question-bank-technical.md` | Technical topics, each with Basics and Advanced |
| `question-bank-cv-hr.md` | CV & experience, HR & lead questions |
| `completed.md` | Questions you have answered well |
| `story-bank.md` | Your project facts (they come from you) |
| `session-log.md` | One short summary per session (what to work on next) |
| `numbers.md` | Your scores and counts per session and per question (for progress charts) |
| `target-companies.md` | Companies you're aiming for and what they test |
| `trust.md` | Where the research and questions came from |

---

## How to speak in an interview

### 1. Use STAR for every "tell me about…" question

**S**ituation → **T**ask → **A**ction → **R**esult. It is a fixed shape, so you never have to think about
*what comes next*. You only fill in the parts.

| Part | Say | Length |
|---|---|---|
| Situation | What was the business problem? Who had it? | 1–2 sentences |
| Task | What was **your** job in it? | 1 sentence |
| Action | What **you** did, step by step. The tech, and **why** you chose it. **How big was the impact? Use a number if you have one.** | Most of the answer |
| Result | A number. What changed? | 1–2 sentences |

Example (invented):
> "Customers had to phone us to change a booking, so the support team was overloaded. *(S)*
> I was asked to build a self-service page. *(T)*
> I built it so customers could log in and change their own booking. I used a queue for the confirmation emails, because
> the mail provider was sometimes slow. *(A)*
> After launch, booking calls went down by about 40%. *(R)*"

That is about 40 seconds and it is complete. Then you **stop** and let them ask more.

### 1b. Use the scenario flow for every "Suppose…" question
For experienced people, most technical questions sound like this: *"Suppose your server has 2 GB RAM and…"* or
*"The payment went through but the order failed…"*. Interviewers don't want a list of features. They want to see **how you think
in a real incident**. Use this order every time:

| Step | Say | Example (2 GB RAM, site crawling) |
|---|---|---|
| 1. Clarify | "First I'd check…" + 1–2 questions | "Is it all pages, or one heavy page? Since when?" |
| 2. Stop the bleeding | the quick fix that protects users | "If users are affected, I'd first restart or scale up, or switch off the heavy job." |
| 3. Measure | where you look | "Then I'd check memory per app process, the slow query log, and what is loading so much data." |
| 4. Root cause and fix | the real fix, with the reason | "Usually it's loading whole tables into memory. I'd paginate, use chunking or queues, add indexes, and cache." |
| 5. Prevent | so it doesn't come back | "Then I'd add monitoring and alerts, and size the worker count to the RAM." |
| 6. Your experience | one line from your real work | "We had a similar issue with a large import. I moved it to a queue, in chunks." |

Step 6 is where your own experience shows, if you have some. One real line beats ten textbook lines.

### 2. Learn these sentence starters
Learn them like a formula. They make your English sound clear even when you are nervous.

**Starting**
- "The problem was…"
- "The business needed…"
- "My role was…"

**Explaining**
- "So what I did was…"
- "I chose X because…"
- "The main challenge was…"
- "To solve that, I…"

**Results**
- "As a result…"
- "This reduced / increased … by …"
- "Today it handles …"

**Buying time (this is completely fine)**
- "That's a good question. Let me think for a second."
- "Let me explain it step by step."

**When you don't know**
- "I haven't used that in production, but my understanding is…"
- "I haven't worked with X, but I've solved a similar problem with Y."

**Ending an answer**
- "So that's how it worked." (then **stop talking**)

### 3. Rules that matter more than grammar
1. **Say "I", not "we"**, for what you did. Interviewers hire you, not your team.
2. **Always give a number.** "Many users" is weak. "around 500 orders a day" is strong.
3. **Short sentences.** One idea per sentence. Long sentences are where grammar breaks.
4. **Answer first, details after.** Q: "Have you used queues?" A: "Yes. I used queues for… " Don't start with history.
5. **Stop at 1–2 minutes.** Then stop. A short, clear answer beats a long, lost one. They will ask if they want more.
6. **Slow down.** Speak at about 80% of your normal speed. Slow speech sounds confident.
7. **Pauses are OK. Filler words are not.** Silence for 2 seconds is better than "basically… actually… so…".
8. **Small grammar mistakes don't matter.** Interviewers in India and abroad hear accents all day. They listen for **clarity and structure**, not perfect English.

### 4. Your 30-second "Tell me about yourself"
You will build this in the first session. The shape is:
> Who I am (title + years) → what I'm strong at (2–3 skills) → one or two proof points with numbers →
> what I'm looking for next.

---

You have done the hard part already. You built the systems. Now we practise telling people about them.
