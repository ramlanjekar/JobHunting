# Task: get the machine ready

**Inputs:** none.

1. Check the versions: `node -v` (20 or newer), Python 3.10+ (`python3 --version`, on Windows `python --version`) or
   `uv --version`, and `claude --version`.
2. Node too old, or neither Python nor uv: stop and report what to install. Don't install system software yourself.
3. Run `npm run setup` (Node packages, a browser for the apply window, and Python packages for the job sites). If only
   the Python part fails, run `npm run setup:python` once more.

Change nothing else in the project.

**Report:** `ready`, or one line per problem: what failed (the error's key line), what doesn't work because of it, what
still does. Without the Python part the job sites (Indeed, Naukri, LinkedIn) and AIHawk don't work; company boards,
Internshala, Wellfound and Hacker News do.
