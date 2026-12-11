# Dirección de arte — "Turno Noche"

Origen: se le pidió a Gemini (Nano Banana) que imaginara cómo podría verse el juego con todas sus características. Generó tres mockups (`docs/mockups/home.jpg`, `ejercicio.jpg`, `ticket.jpg`). Comparados con la primera implementación (kit CSS con fachada dibujada en CSS y avatares emoji), los mockups son mejores en casi todo lo que hace que uno *quiera* abrir el juego. Esta es la dirección a implementar.

## Comparación (primera implementación → mockup)

| Aspecto | Primera implementación | Mockup de Gemini | Decisión |
|---|---|---|---|
| Mundo | Fachada esquemática en CSS, neón dibujado con sombras | Ilustración tinta + gouache del local de esquina, calle mojada, cables, luna | **Adoptar**: arte ilustrado real (`img/fachada-*.webp`) |
| Personajes | Avatar emoji dentro de un círculo | El habitual parado en el local, de la cintura para arriba, con el globo a su derecha | **Adoptar**: escena por personaje (`img/<personaje>.webp`), retrato recortado como avatar |
| Ejercicio | Tarjeta clara sobre fondo azul plano | Escena arriba (cliente + globo), mostrador de madera abajo con los "productos" como opciones | **Adoptar** la composición escena / mostrador / barra de acción |
| Paleta | Azul marino + crema + botón índigo | Índigo nocturno, papel marfil cálido, madera, botón bermellón-naranja con brillo, reloj ámbar de segmentos | **Adoptar**: el botón principal deja de ser índigo |
| Estado | Chips sueltos bajo el cartel | Barra superior fija: reloj ámbar, turnos de hoy, racha, francos, yenes | **Adoptar** |
| Episodio de hoy | Tarjeta de texto | Tarjeta de papel con retrato, "EPISODIO N · ESTA NOCHE", título serif y el gancho entre comillas | **Adoptar** (el texto sale del gancho real del episodio) |
| Repasos | Estante con medias etiquetas | Repisa de madera con etiqueta 半額 y contador "N pendientes" | **Adoptar** (con el tope visual que ya existe: nunca un número que asuste) |
| Encargos | Lista con barras | Memo de papel pinchado con chinche, casillas y recompensa en yenes a la derecha | **Adoptar** |
| Ticket | Papel térmico sobre fondo plano | Ticket sobre la vidriera al amanecer, sellos hanko (racha, "buen turno"), cupón troquelado con el adelanto de mañana y retrato, vaso de café y almohadilla de sellos | **Adoptar** (`img/amanecer-ventana.webp` de fondo) |
| Navegación | Turno · Cuaderno · Libreta · Tienda · Ajustes | El local · Cuaderno · Descanso · Clientes | **Adaptar**: El local · Cuaderno · Descanso · Libreta (tienda y ajustes se abren desde el local / la libreta) |
| Japonés | Grande y legible | Grande, oscuro sobre marfil, furigana chica encima | Ya coincidía: **mantener** |
| Lo que el mockup no resuelve | Kana nuevos, teclado LCD, imanes de kanji, impresora, parejas | No aparecen | **Mantener** los componentes actuales, re-tematizados con la paleta y el mostrador de madera |
| Lo que el mockup hace mal | — | Números inventados ("propina de Tanaka"), 9:16 fijo, nada de accesibilidad | **No adoptar**: los datos salen del motor; diseño fluido 360 px → escritorio; contraste AA |

## Paleta (tokens)

- Noche: `#0f1730` (fondo), `#16213f` (barras), `#22305a` (bordes), acento neón rosa `#ff6f7d`.
- Papel marfil: `#f4ead4` (tarjetas), `#e9dcbf` (papel viejo / memo), tinta `#2a2118`, tinta suave `#6b5d4c`.
- Madera: `#8a5a35` → `#5b3a21` (mostrador y repisa, con veta sutil).
- Bermellón (acción principal y sellos): `#e2552d` → `#c8411f`, brillo cálido `#ffb347`.
- Ámbar de reloj (dígitos de segmentos): `#ffb347` con halo.
- Verde LCD de la caja: se mantiene.
- Correcto: verde té `#3f8f5a`; error: ámbar (nunca rojo castigo).

## Recursos (`img/`, todos WebP, ~1 MB en total)

| Archivo | Uso |
|---|---|
| `fachada-noche.webp` (16:9) | Cabecera del local de 22:00 a 01:59 |
| `fachada-madrugada.webp` | Cabecera de 02:00 a 04:29 (llovizna) |
| `fachada-amanecer.webp` | Cabecera desde las 04:30 y pantalla de turno cumplido |
| `mostrador.webp` (4:3) | Escena del turno sin personaje (narración, 店長 fuera de cuadro, personajes sin ilustración) |
| `tanaka.webp`, `yuki.webp` (4:3) | Escena del turno con ese habitual a la izquierda; el globo va a la derecha |
| `avatar-tanaka.webp`, `avatar-yuki.webp`, `avatar-sato.webp` (192 px) | Retratos para tarjetas de episodio, notas, cupón del ticket |
| `amanecer-ventana.webp` (9:16) | Fondo del ticket del turno |
| `sala-descanso.webp` (16:9) | Cabecera de la sala de descanso |

Los siete habituales y el personal tienen escena (`tanaka`, `yuki`, `sato`, `mori`, `ken`, `lucia`, `tao` `.webp`, 1000×750) y retrato (`avatar-*.webp`, 192 px; los de Mori, Ken, Lucía y Tao son recortes de su escena). Si un archivo falta, la escena cae a `mostrador.webp` y el retrato a un sello hanko con la inicial. En franjas muy bajas la cara se mantiene dentro del recorte (`css/screens.css`, regla final; Ken tiene encuadre propio por ser más bajo).

## Reglas

- El arte es decoración: nada del juego depende de que la imagen cargue (texto alternativo vacío, colores de fondo equivalentes).
- El texto nunca va sobre la ilustración sin una superficie propia (globo o tarjeta de papel).
- Móvil primero (360 px); en escritorio la columna del juego queda centrada (máx. ~520 px) con la ilustración de la fachada desenfocada detrás.
- Respetar `reducedMotion`. Sin fuentes web: serif del sistema para títulos de episodio, sans del sistema para el resto, monoespaciada para el ticket.
