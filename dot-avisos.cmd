@echo off
python -I -B "%~dp0scripts\dot_avisos.py" %*
exit /b %errorlevel%
