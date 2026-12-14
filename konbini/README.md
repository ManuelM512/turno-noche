# Turno Noche · ヨルマート

Juego para aprender japonés desde cero hasta N3 trabajando el turno noche de un konbini de Tokio.
Turnos de unos 5 minutos, repaso espaciado (FSRS), historia por episodios, 99 noches en tres temporadas (kana y N5, N4, N3).
Al terminar cada noche de N5, N4 y N3 se abre una lectura larga con preguntas, como la sección de lectura del examen (84 en total).

## Jugar

- **En esta computadora:** doble clic en `jugar.cmd` y se abre `http://localhost:8140/`.
- **En el celular (misma wifi):** doble clic en `jugar-en-el-celular.cmd` y escribir en el celular la dirección que aparece en la ventana.
- **La voz japonesa viene con el juego:** 4.710 audios grabados (palabras, frases, kana, carteles), iguales en cualquier navegador y celular. Lo que no está grabado (las formas conjugadas) lo dice la voz japonesa del dispositivo si tiene una; `jugar-en-edge.cmd` abre el juego en Edge, que trae voces japonesas en línea.
- Hace falta Python 3 instalado (solo para servir los archivos). El juego en sí no tiene dependencias ni paso de compilación.

La partida se guarda en el navegador. En Ajustes se puede exportar e importar.

## Verificar

```
node --test                       # 342 pruebas del motor, del contenido y de la voz grabada
node tools/validate.mjs --summary # valida las 99 noches
```

Autotest en navegador (usa una partida aparte): `http://localhost:8140/index.html?selftest=2&unit=u30&ep=1&due=30`

## Carpetas

| Carpeta | Qué hay |
|---|---|
| `data/` | El curso: kana, 99 noches (`units/`), personajes, carteles reales |
| `js/core/` | Lógica pura con pruebas: motor del turno, repaso espaciado, dosificación, economía |
| `js/ui/`, `js/ex/`, `js/descanso/` | Pantallas, los 13 tipos de ejercicio, los minijuegos |
| `img/` | Ilustraciones propias (ver `docs/ART-DIRECTION.md`) |
| `audio/voz/` | La voz grabada: un MP3 por cada cosa que el juego dice (40 MB); `data/voice.json` lista los que existen |
| `content-src/` | Programa de estudios, biblia de la historia, guía de revisión |
| `docs/` | `CHECKLIST.md` (qué está verificado y por qué), `SPEC.md`, `API.md` |
| `tools/` | Validador de contenido, servidor local y `build-voice.mjs` (graba y comprueba la voz) |

## La voz grabada

Es una voz sintética, generada con inteligencia artificial (OpenAI, modelo `gpt-4o-mini-tts`, voz «cedar»): no es una persona, y el juego lo dice en Ajustes.

- `node tools/build-voice.mjs plan` muestra qué hay para grabar; `run` graba lo que falte (se puede cortar y retomar); `pack` arma `audio/voz/` y `data/voice.json`; `report` lista lo rechazado; `spot` pide una tercera opinión a un Whisper local sobre una muestra.
- Cada toma se transcribe con dos modelos que no saben qué debía decir y solo se acepta si alguno oyó exactamente la lectura del curso; si no, se graba de nuevo (hasta 5 veces). Lo que nunca pasa queda afuera y el juego usa la voz del dispositivo para eso. Es un control de máquina: detecta palabras y lecturas equivocadas, no un acento raro.
- Al cambiar una frase o una palabra del curso hay que volver a correr `run` y `pack` (una prueba avisa si quedó un audio de un texto que ya no existe).
- Hace falta `OPENAI_API_KEY` (variable de entorno o `.env` en la raíz del repositorio), ffmpeg y Windows (para leer las transcripciones en kana). **OpenAI apaga estos modelos de voz el 6 de enero de 2027**: después de esa fecha lo ya grabado sigue andando, pero para grabar cosas nuevas habrá que cambiar de modelo en el script.
- Sin conexión: cada audio se guarda la primera vez que se escucha; en Ajustes hay un botón para guardarlos todos.

## Publicar

Es un sitio estático con rutas relativas: sirve cualquier hosting de archivos con https (por ejemplo GitHub Pages), copiando esta carpeta tal cual. Con https se puede instalar como app y jugar sin conexión.

## Créditos

Voz japonesa grabada: sintética, generada con inteligencia artificial (OpenAI, voz «cedar»).

Trazos de kana y kanji: [KanjiVG](https://kanjivg.tagaini.net) © 2009-2013 Ulrich Apel, licencia CC BY-SA 3.0 (`data/strokes.json` es una obra derivada bajo la misma licencia; ver `data/strokes.LICENSE.md`).
