@echo off
cd /d "%~dp0"
echo Starting Investor Lead Follow-Up Tracker...
start "" http://127.0.0.1:5050
python lead_tracker\server.py
pause
