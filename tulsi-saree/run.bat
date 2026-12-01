@echo off
REM Start Tulsi Saree locally on http://localhost:5000
cd /d "%~dp0"
if not exist .venv python -m venv .venv
call .venv\Scripts\activate.bat
pip install -q -r requirements.txt
python app.py
