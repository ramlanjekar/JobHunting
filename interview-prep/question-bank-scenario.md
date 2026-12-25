# Question bank: Scenarios

**Tags:** `[new]` not practised · `[weak · best X.X · date]` practised, not yet at the bar. Answered well → moved to `completed.md`.
**Marks:** ★ high priority · (M) mid · (S) senior/lead.
Real-life "Suppose…" questions. Answer with the **scenario flow** in `initial_msg.md`:
clarify → stop the bleeding → measure → root cause and fix → prevent → (optional) a line from your real experience.
These are general starter questions. Ask Claude to add scenarios from your own field (see `README.md`).

## 1. Performance
- [new] ★ T-SCN-PERF-01 (M) A page takes 10 seconds in production but is fast on your machine. How do you find the cause?
- [new] ★ T-SCN-PERF-02 (M) The server has 2 GB of RAM and a big import runs out of memory. What do you do?
- [new] T-SCN-PERF-03 (S) Traffic suddenly goes up 10 times. How do you keep the site up tonight, and what do you change this month?

## 2. Data
- [new] ★ T-SCN-DATA-01 (M) A query that took 50 ms now takes 8 seconds. Find it and fix it.
- [new] ★ T-SCN-DATA-02 (M) Someone ran DELETE without WHERE on production. How do you recover?
- [new] T-SCN-DATA-03 (S) Two requests update the same balance at once and it ends up wrong. How do you prevent it?

## 3. Third-party services
- [new] ★ T-SCN-EXT-01 (M) A service you depend on is down or very slow. What do your users see?
- [new] ★ T-SCN-EXT-02 (M) The same webhook arrives twice, or out of order. How do you handle it?

## 4. Security
- [new] ★ T-SCN-SEC-01 (M) A secret key was committed to a public repository. What do you do?
- [new] T-SCN-SEC-02 (S) A user can see another user's data by changing the ID in the URL. How do you fix it everywhere?

## 5. Leading through problems
- [new] ★ T-SCN-LEAD-01 (M) A release broke production. What do you do in the first 10 minutes?
- [new] ★ T-SCN-LEAD-02 (S) A junior's change deleted production data. What do you do now, and what do you change afterwards?
- [new] T-SCN-LEAD-03 (S) Business wants a feature live tomorrow and it isn't tested. What do you do?

## Case studies
For a bigger design question, add a "Coach checklist" under it: the points a strong answer should cover. The coach checks
your answer against that list.
