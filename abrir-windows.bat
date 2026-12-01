@echo off
REM Doble clic en Windows: abre la app (http://127.0.0.1:8765). Deja esta ventana abierta.
cd /d "%~dp0"
python app\server.py
pause
