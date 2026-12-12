@echo off
rem Abre Turno Noche en Microsoft Edge, que trae voces japonesas sin instalar nada (con internet).
rem La partida se guarda por navegador: para traerla desde otro, usa Ajustes - Exportar / Importar.
cd /d "%~dp0"
start "" msedge http://localhost:8140/
python tools\serve.py 8140
if errorlevel 1 (
  echo.
  echo No se pudo iniciar. Hace falta Python instalado, o el puerto 8140 ya esta en uso
  echo (si jugar.cmd ya esta abierto, el juego igual se abrio en Edge: podes cerrar esta ventana).
  pause
)
