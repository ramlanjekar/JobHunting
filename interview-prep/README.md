# Interview practice with Claude

Files that turn a Claude Code session into a mock interview coach. It asks one question at a time, scores your answer
strictly, helps you fix the two weakest points, and remembers your progress between days. You can answer by voice or by typing.

This folder is a **template**: it has no personal data, and the question banks hold only general starter questions.

## Set up (once)
1. **Copy this folder first**, because your answers, scores and salary notes will be saved in it. Put the copy outside the
   repo, or in `data/interview-prep/<name>/`, which git ignores. Don't fill in the template itself: git tracks it.
2. Fill in `candidate.md`.
3. Open Claude Code in your copy and build your own questions:
   > Read main_prompt.md, candidate.md and my CV. Fill question-bank-technical.md and question-bank-scenario.md with
   > questions for my target role, keeping the format. Add one story per main project to story-bank.md, with guiding
   > questions only: ask me for the facts, never invent them.

## Practise
Read `initial_msg.md` once. Then, for each session, type:
> Read main_prompt.md and start today's session.

Say **"save"** at the end, then `/clear`.

## Files
| File | What it holds |
|---|---|
| `candidate.md` | Who you are and what you're aiming for |
| `main_prompt.md` | The coach's rules: modes, scoring, what to save |
| `initial_msg.md` | A short guide to speaking in interviews |
| `question-bank-*.md` | Questions still to practise |
| `story-bank.md` | Your project stories, in your own facts |
| `completed.md`, `session-log.md`, `numbers.md` | Your progress, written by the coach |
| `target-companies.md`, `trust.md` | Your research on companies, and where it came from |
| `voice-tool/` | Optional voice recorder |

## Voice recorder (optional, Windows)
Records an answer in the browser, transcribes it on your computer, and measures pace, pauses and filler words. Recordings
stay in `voice-tool/recordings/`, which git ignores. Set it up once, from `voice-tool/`:

```powershell
python -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
venv\Scripts\python -c "from faster_whisper import download_model; download_model('small.en', output_dir='models/small.en')"
```

The last command downloads the speech model (about 500 MB). Then open `Start recorder.bat`, or go to
http://localhost:8765 after running `venv\Scripts\python server.py`. To help it recognise your project or company names,
add them to `TECH_WORDS` in `server.py`.
