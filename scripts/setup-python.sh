#!/usr/bin/env sh
# Create .venv and install requirements.txt (JobSpy). Uses uv when it is installed, else python3 + pip.
# Safe to re-run. src/providers/jobspy.mjs picks up .venv/bin/python on its own.
set -e
cd "$(dirname "$0")/.."

if command -v uv >/dev/null 2>&1; then
  [ -x .venv/bin/python ] || uv venv --python 3.12 .venv
  uv pip install --python .venv/bin/python -r requirements.txt
else
  PY=${PYTHON:-python3}
  "$PY" -c 'import sys; sys.exit(sys.version_info < (3, 10))' || { echo "Python 3.10+ needed (found $("$PY" --version))."; exit 1; }
  [ -x .venv/bin/python ] || "$PY" -m venv .venv
  .venv/bin/python -m ensurepip --upgrade >/dev/null 2>&1 || true
  .venv/bin/python -m pip install -q --upgrade pip
  # python-jobspy has pinned a numpy that clashes with newer ones before; fall back to --no-deps if so.
  .venv/bin/python -m pip install -q -r requirements.txt || {
    .venv/bin/python -m pip install -q --no-deps python-jobspy==1.5.0
    grep -v '^python-jobspy' requirements.txt | .venv/bin/python -m pip install -q -r /dev/stdin
  }
fi

.venv/bin/python -c "import jobspy; print('JobSpy ready in .venv')"
