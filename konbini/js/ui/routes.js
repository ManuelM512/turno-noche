// Screen registry: one line per screen. To add a screen, create js/ui/<name>.js exporting a
// screen definition (see docs/UI-ARCH.md) and register it here.
import { registerScreen, addGuard } from './app.js';
import home from './home.js';
import turno from './session.js';
import ticket from './results.js';
import welcome, { firstRunGuard } from './welcome.js';
import { placeholder } from './placeholder.js';
import cuaderno from './cuaderno.js';
import episodio from './episodio.js';
import prueba from './prueba.js';
import lectura from './lectura.js';
import libreta from './libreta.js';
import tienda from './tienda.js';
import ankiScreen from './anki.js';
import ajustes from './ajustes.js';
import { descansoScreen, descansoGameScreen } from '../descanso/room.js';

export function registerAll() {
  registerScreen(home);
  registerScreen(turno);
  registerScreen(ticket);
  registerScreen(welcome);
  registerScreen(cuaderno);
  registerScreen(episodio);
  registerScreen(prueba);
  registerScreen(lectura);
  registerScreen(libreta);
  registerScreen(tienda);
  registerScreen(ajustes);
  registerScreen(ankiScreen);
  registerScreen(descansoScreen);
  registerScreen(descansoGameScreen);
  addGuard(firstRunGuard);
}
