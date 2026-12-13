# Tráiler de Turno Noche

`turno-noche-trailer.mp4` — 62 segundos, 1920×1080, 30 fps, con música.

Todo lo que se ve del juego son capturas reales: el juego corriendo en un navegador aparte, con partidas de prueba
(`?store=…` y `?selftest=…`), nunca con la partida real. La música y los efectos están sintetizados por código.

## Verlo sin exportar

Servir esta carpeta y abrir `trailer.html` (espacio: pausa · ← →: saltar 2,5 s):

```
python -m http.server 8141 --bind 127.0.0.1
# http://127.0.0.1:8141/trailer.html
```

## Volver a generarlo

Hace falta Node 22+, Python con Pillow, ffmpeg y Edge. Con el juego servido en el puerto 8140 (`python tools/serve.py 8140`
dentro de `konbini/`) y esta carpeta en el 8141:

```
# 1. capturas del juego (solo si cambió la interfaz) → shots/*.png
node tools/capture-ex.mjs   shots <perfil-temporal>
node tools/capture-rest.mjs shots <perfil-temporal>
node tools/capture-games.mjs shots <perfil-temporal> cuaderno,conexiones,pico
node tools/capture-kanji.mjs shots <perfil-temporal>
node tools/capture-shiritori.mjs shots <perfil-temporal>
#    …y pasarlas a assets/s/*.jpg (600 px de ancho)

# 2. música
node tools/music.mjs out/music.wav

# 3. cuadros y video
node tools/render.mjs out/frames <perfil-temporal> 30
ffmpeg -framerate 30 -i out/frames/f%05d.jpg -i out/music.wav -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p \
       -c:a aac -b:a 192k -movflags +faststart -shortest turno-noche-trailer.mp4
```

`<perfil-temporal>` es una carpeta vacía cualquiera: el navegador de las capturas usa un perfil propio y descartable.

## Dónde se edita

- `trailer.html`: las diez escenas, con sus tiempos en segundos. Los cortes caen cada 2,5 s (un compás a 96 BPM).
- `tools/music.mjs`: la música y los efectos; los tiempos de los efectos son los mismos que los de `trailer.html`.

## Demos cortas de cada juego

`demos/` tiene 18 clips verticales (1080×1920, con sonido, 6 a 18 segundos): los 13 ejercicios del turno, la lectura
larga y los cuatro juegos de la sala de descanso. Es el juego real, jugado a ritmo humano en un navegador aparte
con partidas de prueba.

El sonido es el del juego: los efectos se registran mientras se juega y se generan después con el mismo motor de
audio del navegador; la voz se genera con la voz japonesa instalada en Windows (`tools/tts.ps1`), en el momento exacto
en que el juego habla.

Con `DEMO_TTS=openai:cedar` delante del comando, la voz la genera el modelo de voz de OpenAI (`tools/tts-openai.mjs`;
lee `OPENAI_API_KEY` del `.env` de la raíz del repositorio, que git ignora, y guarda cada frase en `out/tts-cache` para
pagarla una sola vez). A ese modelo las frases se le mandan palabra por palabra, separadas por espacios: con el texto
todo en kana corta mal las palabras («…で はたらきます» sale «…では たらきます»). `voces-prueba/` tiene las mismas
frases en varias voces para comparar de oído.

Para volver a grabarlos, con el juego servido en el puerto 8140:

```
node tools/demos.mjs demos <perfil-temporal> <carpeta-temporal>            # todos
node tools/demos.mjs demos <perfil-temporal> <carpeta-temporal> 15-,17-    # solo algunos
```
