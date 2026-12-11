@echo off
rem Abre Turno Noche en el navegador. Cerrar esta ventana detiene el juego.
cd /d "%~dp0"
start "" http://localhost:8140/
python tools\serve.py 8140
if errorlevel 1 (
  echo.
  echo No se pudo iniciar. Hace falta Python instalado, o el puerto 8140 ya esta en uso.
  pause
)
