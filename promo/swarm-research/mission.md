# Misión del Swarm de Video Viral — Comandante: Astra 6.3

## Feedback exacto del dueño del producto
> "Me gustó la edición en general, pero el formato en sí del video no me gusta porque parece todo muy genérico de Claude. Quiero que tomes referencias de afuera para ver cómo mejorar eso: qué videos se hacen virales, qué tienen que nosotros no, etc., y luego regrabar el video tráiler viral."

## Diagnóstico inicial de Astra 6.3 sobre por qué `build-viral-reel.py` se ve "genérico de Claude / IA"
1. **Gameplay encerrado en solo ~45 % de la pantalla:** marco de celular neón fino, fondo azul marino oscuro (`#0a1024`) y márgenes simétricos que gritan presentación comercial de SaaS/app.
2. **Plantilla repetitiva en las 9 escenas:** misma jerarquía mecánica de píldora neón arriba + titular centrado en Segoe UI negrita con contorno grueso + píldora abajo alternando colores.
3. **Intro explicativa lenta (2,5 s):** fachada con zoom + reloj pulsante + pregunta publicitaria + marca antes de que el espectador viva el juego o escuche un cliente japonés.
4. **Catálogo de features sin historia:** salta de intercomunicador a kanji, gramática, minijuegos, Anki y lecturas sin arco ni situación humana; desaparece el protagonismo de los personajes habituales (como Yuki o Sato-san).
5. **Cierre publicitario eterno (8 s de 32 s):** slides de estadísticas corporativas (`99 NOCHES`, `4.710 VOCES`) + caja de URL + música constante de 120 BPM sin respiros, silencios, tensión ni errores humanos.

## Hipótesis creativas propuestas por Astra 6.3 para validar/cruzar con el swarm
- **H1 — POV de supervivencia laboral:** abrir *in medias res* con la voz real de un cliente japonés y un texto nativo humano (*"Mentiste en el CV diciendo que sabías japonés y ahora te toca atender solo a las 3 AM"*). Gameplay a pantalla completa, tensión real, error/resolución, 15–24 s.
- **H2 — Desafío interactivo de comprensión auditiva:** *"¿Sobrevivís tu primer turno en Tokio?"* — suena un pedido real del juego (voz japonesa real sin traducción inmediata), 2–3 segundos de tensión para que el espectador intente entender/pausar, revelación diegética en el mostrador + remate con participación en comentarios y loop perfecto.
- **H3 — Cortometraje cozy / ASMR de madrugada (estilo *inKONBINI* / *Shashingo*):** fachada lluviosa/nocturna, sonido diegético puro (pin-pon, caja, voces reales, lluvia/neón), encuentro con habituales y amanecer sin un solo slide promocional ni marco de celular.
- **H4 — Híbrido POV humano + micro-historia de 1 turno (sin aspecto de ad):** abrir con un conflicto real de quien estudia japonés (ej. cansancio de Anki / primera noche solo en el local), gameplay **full-bleed vertical** llenando el 9:16 con subtítulos nativos estilo TikTok/Reels (NO cajas neón), mostrar 1 error humano o giro (Anki o Kanji del día) y cerrar con loop limpio hacia el siguiente cliente (`pin-pon`) + mención orgánica breve del juego y link.

## Asignación de agentes buscadores
- **DeepSeek (`web-deepseek.md`):** referentes reales de apps/juegos de japonés y edutainment (*Wagotabi*, *Shashingo*, *Duolingo*, *Migaku*).
- **Helium (`web-helium.md`):** lenguaje visual no-genérico, tendencia *konbini night shift* (*inKONBINI*, *Chilla's Art*), cozy indie Reels ASMR y postmortems reales de juegos indie virales.
- **Haiku (`web-haiku.md`):** psicología de retención (0.3s/3s, curiosity gap), ad-avoidance / lo-fi authenticity frente a AI-slop, quizzes POV interactivos de japonés y loops >100 % APV.

## Assets reales disponibles en este repositorio (NO inventar assets inexistentes)
- Clips verticales reales del juego en `promo/demos/`: `01-palabra-nueva.mp4` a `18-shiritori.mp4` + `19-anki.mp4` (recordar que el gameplay puro dentro de cada MP4 de `demos/` ocupa el rectángulo `740x1600` en `x=170, y=262` — ¡se puede escalar **FULL-BLEED 1080×1920** sin ningún marco neón ni fondo azul oscuro!).
- Ilustraciones propias reales en `konbini/img/`: `fachada-noche.webp`, `fachada-madrugada.webp`, `fachada-amanecer.webp`, `mostrador.webp`, `amanecer-ventana.webp`, `sala-descanso.webp`, retratos de los 8 habituales (`tanaka.webp`, `yuki.webp`, `sato.webp`, `mori.webp`, `ken.webp`, `lucia.webp`, `tao.webp`, `mio.webp`) y `icon-512.png`.
- 4.710 audios reales japoneses en `konbini/audio/voz/*.mp3` (mapeados por `konbini/data/voice.json`) + `promo/trailer.html` + Edge headless (`promo/tools/cdp.mjs`) + Pillow/NumPy/ffmpeg + Node.
- URL real en vivo: `manuelm512.github.io/turno-noche`.
