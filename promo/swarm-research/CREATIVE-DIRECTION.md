# Primer turno sola

«¿Vino o leche?» La cajera duda mientras Sato-san espera. La partida muestra un acierto directo. Cuando Ken pregunta cuánto sale el juego, «Gratis, sin descargar» le contesta a él. La marca aparece sola durante 1,27 segundos y la campanilla trae de vuelta a Sato-san.

## Qué tomamos de las referencias del swarm

- DeepSeek propuso contar la duda desde el mostrador. De [Wagotabi](https://store.steampowered.com/app/2701720/) y [Shashingo](https://store.steampowered.com/app/1632490/) queda la secuencia de diálogo, decisión y traducción visible.
- Helium señaló la cercanía con los habituales de [inKONBINI](https://store.steampowered.com/app/2723430/). Conservamos a Sato-san durante dos pedidos y dejamos que la tienda ocupe el cuadro entero.
- Haiku propuso darle al público tiempo para elegir. La segunda pregunta queda abierta hasta el toque. El enlace y la invitación a comentar van en el pie de publicación.

Estas referencias orientan el montaje. La retención y las repeticiones se podrán medir después de publicar.

## Corte de 21,9 segundos

| Tiempo | Partida | Pensamiento o respuesta |
|---|---|---|
| 0–1,23 | Intercomunicador, cuatro opciones visibles | ¿Vino o leche? |
| 1,23–3,60 | Toque en Escuchar y elección de leche | Dijo «miruku». |
| 3,60–6,20 | Aparece la traducción | Menos mal. Era leche. |
| 6,20–9,93 | Tres etiquetas, <span lang="ja">日・白・百</span>. Se elige C | ¿Cuál dice cien? |
| 9,93–12,50 | Se revela <span lang="ja">百</span> | Por una rayita. |
| 12,50–17,63 | Ken pregunta <span lang="ja">この ゲーム、いくら？</span> y se elige la traducción | Pará. Esta la sé. |
| 17,63–19,63 | El juego confirma «¿Cuánto sale este juego?» | Gratis, sin descargar. |
| 19,63–20,90 | Sigue Ken en el local | Turno Noche |
| 20,90–21,90 | Campanilla y cuadros 0 a 29 de la 04. El inicio sigue en el 30 | Sin texto añadido |

Pie sugerido para la publicación

> ¿Cuál elegiste para «cien», A, B o C? Jugá a Turno Noche en https://manuelm512.github.io/turno-noche/

## Render y control

Desde la raíz, con Python 3 y NumPy, Node, FFprobe y FFmpeg con libass, libx264, AAC, alimiter y loudnorm.

~~~sh
python -m py_compile promo/tools/build-viral-reel-v2.py
python promo/tools/test_viral_reel_v2.py
python promo/tools/build-viral-reel-v2.py
ffmpeg -stream_loop 1 -i promo/turno-noche-reel-viral-v2.mp4 -af loudnorm=print_format=json -f null -
~~~

Se necesitan los MP4 originales de 30 fps en promo/demos/ llamados 04-intercomunicador, 06-etiqueta-trucha y 05-que-te-dijo. Git ignora las capturas y el MP4 final. El montaje recorta 740 × 1316 dentro del juego. Los subtítulos marfil tienen contorno opaco y centro fijo en (540, 410). Se mide cada línea renderizada con libass antes de codificar. Las fuentes candidatas son Trebuchet MS, Liberation Sans y DejaVu Sans. La sustitución local puede cambiar la apariencia.

El catálogo konbini/data/voice.json identifica la voz japonesa grabada del juego (`gpt-4o-mini-tts`). La pista final conserva las voces reales y efectos originales de los tres clips («ミルク», «このゲーム、いくら？», toques y aciertos) mezclados sobre el ambiente nocturno de aire y heladera del konbini más la campanilla `chime` de `sfxPlan` en el empalme del loop (`20,90 s`), con limitador y normalización en dos pasadas a −15 LUFS.

Antes de reemplazar la salida se verifican los 657 cuadros H.264 a 1080 × 1920, los 30 fps y la duración de la pista AAC a 48 kHz. Si se cambian las capturas, revisar en particular la última opción de leche, el rostro de Ken, la sincronización de los toques y el empalme entre vueltas.
