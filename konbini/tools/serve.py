"""Servidor local de Turno Noche (solo biblioteca estándar de Python).

Igual que `python -m http.server`, pero pide al navegador que revalide cada archivo
(`Cache-Control: no-cache`). Sin esa cabecera el navegador decide solo cuánto tiempo
reutilizar un archivo y, después de una actualización, puede mezclar archivos nuevos
con viejos. Por defecto solo escucha en esta computadora (127.0.0.1).

Uso: python tools/serve.py [puerto] [--red]

Con --red escucha tambien en la red local, para abrir el juego desde el celular en la misma wifi.
"""
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.json': 'application/json',
        '.webmanifest': 'application/manifest+json',
        '.webp': 'image/webp',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, fmt, *args):  # una consola limpia: solo los errores
        if args and str(args[1] if len(args) > 1 else '').startswith(('4', '5')):
            super().log_message(fmt, *args)


def lan_ip():
    """Direccion de esta computadora en la red local (no envia nada: solo elige la interfaz)."""
    import socket
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    lan = '--red' in sys.argv[1:]
    port = int(args[0]) if args else 8140
    server = ThreadingHTTPServer(('0.0.0.0' if lan else '127.0.0.1', port), partial(Handler, directory=ROOT))
    print(f'Turno Noche en http://localhost:{port}/  (Ctrl+C o cerrar la ventana para detenerlo)')
    if lan:
        ip = lan_ip()
        print('Modo red local: cualquier dispositivo de tu misma red puede abrir el juego mientras esta ventana siga abierta.')
        print(f'En el celular (misma wifi): http://{ip}:{port}/' if ip else 'No pude detectar la direccion de red de esta computadora.')
        print('Nota: por esta via no se puede instalar como app ni jugar sin conexion (eso pide https).')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
