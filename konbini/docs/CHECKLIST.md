# Turno Noche — checklist verificado (12-dic-2026)

Cómo jugar: doble clic en `jugar.cmd` (o `python tools/serve.py` en esta carpeta) y abrir `http://localhost:8140/`. Desde el celular en la misma wifi: `jugar-en-el-celular.cmd` (la dirección aparece en la ventana).
Cómo re-verificar: `node --test` (337 pruebas), `node tools/validate.mjs --summary` (99 noches, 0 errores), `http://localhost:8140/index.html?selftest=2&unit=u30&ep=1&due=30` (autotest en navegador).

Leyenda: ✅ verificado con evidencia · 🟡 hecho, verificación parcial · ⬜ pendiente / necesita tu decisión.

## A. Enseña japonés de verdad

| | Ítem | Evidencia / por qué importa |
|---|---|---|
| ✅ | Curso completo kana → N5 → N4 → N3: 99 noches en tres temporadas, 194 kana, 2.723 palabras, 629 kanji, 284 puntos de gramática, 1.812 oraciones, 1.161 líneas de diálogo, 299 preguntas de comprensión | `node tools/validate.mjs --summary` → 0 errores (175 avisos: 170 "palabra sin oración propia" y 5 por las noches de katakana intercaladas en N5) |
| ✅ | Japonés revisado por terceros: cada noche la escribió un agente y la revisó otro independiente (~150 arreglos en N5, ~170 en N4), más segunda opinión de Gemini sobre 50 oraciones dudosas | Informes de revisión; ejemplos corregidos: 社会に出る mal usado, なく (llorar) aplicado a gatitos, keigo con dirección equivocada |
| ✅ | **Tercera temporada (N3, noches 65–99)**: 35 noches, 350 kanji (10 por noche), 125 puntos de gramática, 1.265 palabras (1.138 de la temporada más 127 sumadas después desde la lista de JLPT Sensei), 770 oraciones (22 por noche; 277 para armar). Personaje nuevo: みおさん, la aprendiz; el arco es "enseñar es soltar" y cierra en la noche 99, al amanecer en el terraplén. Cada noche la escribió un agente y la corrigió otro independiente (entre 14 y 30 arreglos por noche; las noches clave, con el modelo más exigente), y al final hubo una lectura de continuidad de la temporada entera (20 arreglos de resúmenes, ganchos y narración) | `node tools/validate.mjs --summary` → N3: 35 noches, 0 errores; `node tools/check-spelling.mjs` → 1 hallazgo aceptado (お母様, forma honorífica de お母さん); autotest en navegador de las noches 65, 90, 98 y 99: 0 errores, los 13 tipos de ejercicio |
| 🟡 | **Qué cubre de N3 y qué no**: kanji, casi todo lo que se suele pedir (629 de unos 650); gramática, los puntos centrales; vocabulario, unas 2.700 palabras de las 3.500–3.700 que se estiman para N3 (no hay lista oficial). Alcanza para leer y entender a nivel N3 dentro de los temas del curso; para rendir el examen conviene sumar escucha a velocidad real, que el juego no entrena (la lectura larga ya está: ver la fila siguiente). 51 palabras de N3 quedaron sin oración propia (se enseñan como tarjeta, sin ejemplo) porque no entraban con naturalidad en ninguna escena | Conteo contra las listas no oficiales de uso corriente; `content-src/n3/DESIGN-NOTES.md` |
| ✅ | **Lectura larga al final de cada noche** (como la sección de lectura del examen): 84 lecturas, una por cada noche de N5 (24), N4 (25) y N3 (35); las noches de kana no tienen. Unos 34.500 caracteres en total (N5 ~200 por lectura, N4 ~375, N3 ~580) y 273 preguntas de 4 opciones en japonés, con la explicación de por qué en español. Géneros variados: avisos, diarios, cartas, folletos, artículos, ensayos, mails, recetas, reglamentos. Se abre al terminar la noche, queda fuera del turno y del repaso, y la primera vez paga ¥25. «Modo examen» esconde el furigana; tocar una palabra muestra lectura y significado; hay notas （注） y partes subrayadas como en el examen. Solo usa palabras, kanji y gramática ya enseñados hasta esa noche. Cada lectura la escribió un agente y la corrigió otro que primero contestó las preguntas a ciegas | `node tools/validate.mjs --summary` → columna readings: 84, 0 errores; `node tools/check-spelling.mjs <noches> --reading` → 0 hallazgos en las 84; probado en navegador (noches 13, 17, 23, 33, 52, 61, 65, 99): texto, renglones, preguntas, cierre y registro en el cuaderno; sin desborde a 360 px |
| 🟡 | **Palabras de la lista de JLPT Sensei (N3)**: la página enlazada trae 192 palabras; 64 ya estaban en el curso, 127 se sumaron (cada una aparece en la lectura de su noche) y quedó afuera 週刊 (su kanji 刊 no se enseña y en kana se confunde con 習慣). Con eso el vocabulario sigue lejos de una lista completa de N3: sumar el resto es trabajo futuro | `content-src/lecturas/vocab.json`; comprobación: 127 de 127 presentes en el texto de su lectura |
| ✅ | Kanji auditados uno por uno (lecturas, partes visibles, mnemotecnias sin etimología falsa, parecidos): 67 correcciones en N5, 118 en N4 | `kanji-fixes*.json` aplicados; validador en 0 errores |
| ✅ | Repetición espaciada FSRS-6 sin autoevaluación; dos facetas por ítem (reconocer / producir), acopladas para no duplicar repasos | `tests/srs.test.mjs`, `tests/pacing*.test.mjs` |
| ✅ | 13 tipos de ejercicio (lectura, escucha, escritura en kana, armar frases, partículas, conjugación, kanji por partes, detectar la lectura trucha, diálogo con comprensión…) | Autotest en navegador: 0 errores, los 13 tipos completados |
| ✅ | Distractores y sinónimos justos: nunca dos opciones defendibles; un sinónimo válido da reintento gratis; "té" ≠ "te" | `tests/tuning.test.mjs` sobre el curso real; ningún par de palabras comparte traducción principal |
| ✅ | Se lee una palabra real desde el primer minuto: prólogo すし y orden "letras → palabras que ya se pueden leer" | Probado a mano en navegador; orden noche 1: あ い う → いい → え お → あおい いいえ → … |
| ✅ | En las noches de kana nada pide leer lo que todavía no se enseñó: la tarjeta de una palabra nueva no muestra notas ni ejemplos con letras desconocidas, y una oración solo se pregunta si la palabra practicada está escrita con letras ya vistas | Lo encontré jugando (al minuto 2 preguntaba «よかったですね！»); 3 pruebas nuevas en `tests/pilot.test.mjs` |
| ✅ | Una oración muy corta nunca compite con otra de la misma palabra (antes: «いい。» con opciones «Bien.» / «¡Qué bueno!» / «No, gracias (estoy bien)») | Prueba en `tests/pilot.test.mjs` |
| ✅ | **Cartel a mano**: orden de trazos animado y trazado con el dedo o el mouse de los 785 caracteres del curso (156 kana + 629 kanji), con corrección amable (al revés, fuera de lugar, muy corto), demostración tras dos fallos y segunda ronda sin guía. Es práctica: no puntúa ni toca el repaso. Se abre desde la tarjeta de cada letra o kanji nuevo, la Libreta y la sala de descanso | Datos de KanjiVG (CC BY-SA 3.0, con crédito en Ajustes y `data/strokes.LICENSE.md`); 9 pruebas del juez de trazos sobre los 6.068 trazos reales; probado en Chrome con el mouse (trazo al revés → aviso, trazo correcto → queda en tinta). No probado con dedo en un teléfono real |
| ✅ | La furigana se apaga sola al dominar la palabra y el ticket lo festeja | `furigana-off` en el motor y en el ticket |
| ✅ | Prueba de nivel y "rendir la noche" para no repetir lo sabido | Probado por el agente de pantallas en navegador (aprobar y no aprobar) |
| ✅ | Audio con voz japonesa real en Microsoft Edge, sin instalar nada: Edge trae dos voces naturales en línea (七海 y 圭太) y el juego las detecta aunque carguen tarde | Probado en Edge: el juego marcó la voz como disponible y «いらっしゃいませ» se pronunció hasta el final. `jugar-en-edge.cmd` abre el juego ahí |
| 🟡 | En Chrome de esta PC sigue sin haber voz japonesa: al 12-dic Windows solo tiene registradas voces en-US (ni en SAPI ni en OneCore, y la lista de idiomas es en-US, es-UY), así que la instalación no quedó hecha o no terminó. Sin voz, el juego reemplaza los ejercicios de escuchar por lectura y marca el ritmo con pulsos | Revisado en el registro de Windows y en `speechSynthesis.getVoices()` de Chrome |
| 🟡 | Retención medida solo en simulación (93–94 % alumno aplicado, ~80 % alumno irregular); falta gente real | `tests/helpers/pacing.mjs` |

## B. Es entretenido

| | Ítem | Evidencia / por qué importa |
|---|---|---|
| ✅ | Fantasía coherente: todo es trabajo del local (cajas, carteles, caja registradora, imanes, 半額), nunca "lección" ni "XP" | Revisión de textos; búsqueda sin resultados de vocabulario escolar |
| ✅ | Historia serializada en 2 temporadas con 7 habituales, biblia de continuidad y final que cierra todos los hilos | `content-src/STORY-BIBLE.md`; dos pases de continuidad (152 + ~60 campos corregidos, 11 ganchos impagos arreglados) |
| ✅ | Dirección de arte tomada de los mockups de Gemini (Nano Banana) y aplicada: fachada ilustrada que cambia noche/madrugada/amanecer, cliente dibujado en el local con globo, mostrador de madera, memo de encargos, ticket con sellos hanko y cupón de mañana | `docs/ART-DIRECTION.md` (comparación punto por punto), `docs/mockups/`, capturas a 360 px y 1280 px revisadas; segunda pasada con 11 correcciones de la crítica de Gemini |
| ✅ | Sin castigo: no hay vidas; lo errado vuelve más tarde con la respuesta y el porqué | Probado a mano (camino con error) |
| ✅ | Sala de descanso con 4 minijuegos diarios (palabra escondida, hora pico, conexiones, shiritori) | 17 pruebas + recorrido en navegador |
| ✅ | Turnos de ~5 minutos: 14–24 tareas, nunca más de 26 | `tests/pacing.test.mjs` |
| ✅ | Los 7 personajes tienen ilustración propia en el local y retrato (Tanaka, Yuki, Satō, Mori, Ken, Lucía, Tao), todos con el mismo fondo y estilo | Generadas por Gemini, revisadas una por una, integradas en `img/` y `js/ui/art.js`; vistas en el turno (Mori, Ken) y el cuaderno |
| ⬜ | "Noches raras" (apagón, tormenta, inspección) para romper la rutina | Idea de Gemini, no implementada |

## C. Da ganas de volver

| | Ítem | Evidencia / por qué importa |
|---|---|---|
| ✅ | **Sin pared de repasos** (el hallazgo más importante): antes, tras el primer mes había ~25 turnos seguidos sin nada nuevo; ahora cada turno trae algo nuevo | Simulación 120 días sobre el curso real: turnos sin novedad 26 → 0; volver tras 8 días: 36 tareas → 22 |
| ✅ | Noche piloto: el primer episodio y su gancho llegan en el segundo turno (antes, al tercer día) | `tests/pilot.test.mjs` |
| ✅ | Gancho de mañana en cada ticket (cupón troquelado) y en la tarjeta del local | Capturas del ticket y del local |
| ✅ | Racha con francos, reparación en 48 h, cambio de día a las 04:00; meta diaria aparte | `tests/progress.test.mjs`, `tests/meta.test.mjs`, `tests/dates.test.mjs` |
| ✅ | Encargos del día, yenes, tienda de decoración (cada objeto se ve en la fachada), puesto (nombres sin género), afinidad y notas en el vuelto, 45 tickets raros, semana contra tu mejor semana | Pruebas de economía/encargos/tickets; bug de encargos arreglado con prueba de regresión |
| ✅ | "Carteles reales": 80 carteles auténticos de konbini y calle; el juego avisa cuando ya podés leer uno nuevo | `tests/realworld.test.mjs`; con la partida de prueba: 17 de 80 |
| ✅ | Se instala como app y funciona sin conexión; ofrece agendar el turno en el calendario (.ics); recuerda exportar la partida | Probado de verdad: con el servidor **apagado** el juego recargó y abrió local, turno (con ilustración), sala de descanso, libreta y carteles, sin errores. La caché guarda 175 archivos (64 noches, 75 módulos, 21 imágenes) desde la primera visita. La hoja "Fichá en la puerta" apareció tras el primer turno |
| 🟡 | Sin servidor no hay notificaciones push: el recordatorio depende del calendario del teléfono | Limitación asumida |
| 🟡 | Ritmo honesto, y dicho en la bienvenida: con 1 turno diario (5 min) las 15 noches de letras llevan ~5 meses a quien aprende bien (~9 a quien le cuesta); con 2 turnos ~2 meses; con 3, ~1 mes. Todo N5 con 3 turnos diarios: ~5 meses. Es el costo real del repaso espaciado (≈2,5 cosas nuevas sostenibles por turno), no un freno artificial | Simulación sobre el curso real (`tests/helpers/pacing.mjs`); falta medirlo con gente |

## D. Robustez técnica

| | Ítem | Evidencia |
|---|---|---|
| ✅ | 337 pruebas en verde (motor, FSRS, contenido, economía, minijuegos, dosificación) | `node --test` (una prueba de rendimiento es sensible a la carga de la PC: si falla, `node --test --test-concurrency=1` da 337 de 337) |
| ✅ | Recorrido completo de jugador nuevo en Chrome: bienvenida → prólogo → primer turno (22 pasos, 8 cosas nuevas) → ticket → local, sin errores de consola; autotest con los 13 tipos de ejercicio en 0 errores después de los últimos cambios | Hecho el 11-dic con las ilustraciones nuevas ya integradas |
| ✅ | Actualizar el juego no deja archivos viejos mezclados: el servidor propio (`tools/serve.py`, solo biblioteca estándar) obliga a revalidar | Lo detecté en la prueba: con `python -m http.server` Chrome seguía usando CSS y motor viejos tras un cambio |
| ✅ | Cero dependencias, sin build, sin URLs externas, sin `innerHTML`, sin diálogos bloqueantes | Búsqueda en el código sin resultados |
| ✅ | Recargar a mitad de turno no pierde lo puntuado; turno jugable solo con teclado | Autotest (`resumeTested`) y recorrido manual con teclas |
| ✅ | 360 px sin scroll horizontal en todas las pantallas; escritorio con columna centrada | Capturas a 360×640, 360×740, 1280×800 |
| ✅ | Textos en rioplatense, sin género sobre quien juega | Revisión + correcciones (bienvenida, puestos, preguntas) |
| 🟡 | No probado en un teléfono real ni con teclado japonés (IME) | Solo Chrome/Edge de escritorio emulando móvil |

## E. Decisiones: qué quedó hecho y qué te toca a vos

| | Tema | Estado |
|---|---|---|
| ✅ | **Git** | Guardado en el repositorio que ya existía en `japones/`, en la rama `feat/konbini-turno-noche` (sin tocar `main`, sin subir a ningún servidor: el repositorio no tiene remoto). |
| ✅ | **Jugar desde el celular sin publicar** | `jugar-en-el-celular.cmd`: sirve el juego en tu wifi y muestra la dirección. Limitación: por esa vía no se instala como app ni funciona sin conexión (eso exige https). |
| ⏸ | **Publicarlo en internet** (para instalarlo como app en el celular) | Decidido el 12-dic: **queda como paso a futuro, no se publica ahora.** Cuando quieras: es un sitio estático con rutas relativas, sirve cualquier hosting con https (por ejemplo GitHub Pages) copiando la carpeta `konbini/` tal cual. |
| 🟡 | **Voz japonesa** | Resuelto por otra vía: jugá en Edge (`jugar-en-edge.cmd`) y hay voz ya mismo. Si preferís Chrome, falta que Windows tenga la voz: Configuración → Hora e idioma → Idioma y región → Agregar un idioma → 日本語 con «Texto a voz» tildado, esperar la descarga y reiniciar el navegador. La partida se pasa de un navegador a otro con Ajustes → Exportar / Importar. |
| ✅ | **Trazos de kanji** | Hecho el 12-dic: descargué `kanjivg-20260714.xml.gz` (3,6 MB, del repositorio oficial de KanjiVG) a una carpeta temporal y generé `data/strokes.json` (530 KB desde que el curso llega a N3; solo los caracteres del curso) con `tools/build-strokes.py`. |
