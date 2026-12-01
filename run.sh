#!/usr/bin/env bash
# Start Tulsi Saree locally on http://localhost:5000
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
. .venv/bin/activate
pip install -q -r requirements.txt
python app.py
