@echo off
rem Sirve Turno Noche en tu red local para abrirlo desde el celular (misma wifi).
rem La direccion para escribir en el celular aparece en esta ventana. Cerrarla detiene el juego.
rem Windows puede preguntar si permitis el acceso a la red: hace falta aceptar en "redes privadas".
cd /d "%~dp0"
python tools\serve.py 8140 --red
if errorlevel 1 (
  echo.
  echo No se pudo iniciar. Hace falta Python instalado, o el puerto 8140 ya esta en uso
  echo (cerra la ventana de jugar.cmd si estaba abierta).
  pause
)
