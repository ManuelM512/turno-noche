# Tribunal Ciego Multi-Modelo — Evaluación de los Juegos de Turno Noche

> **Metodología (vía orq panel / orq ask, 0% Claude):**
> - **Tribunal 1 (Bucle principal, 13 ejercicios y Lectura larga):** 4 evaluadores independientes anónimos (gpt-6.2-sol, gemini-4-neon-medium, gemini-4-carbon-medium, deepseek) mezclados al azar y sintetizados a ciegas por gemini-4-neon-high.
> - **Tribunal 2 (Sala de Descanso: Kanji del día, Hora pico, Conexiones, Shiritori, Cartel a mano):** 4 evaluadores independientes anónimos (gpt-6.2-sol, gemini-4-neon-medium, gemini-4-hydrogen-medium, deepseek) mezclados al azar y sintetizados a ciegas por gpt-6.2-sol.

---

﻿[agy · gemini-4-neon-high] trabajando en C:\Users\Manuel\Desktop\fun\japones
[agy · 122.7s] # Dictamen del Presidente del Tribunal Ciego — Turno Noche · ヨルマート

Basado únicamente en la lectura directa de [candidaturas-anonimas.md](file:///C:/Users/Manuel/Desktop/fun/japones/.tribunal/core-turno-noche/candidaturas-anonimas.md) (4 evaluaciones anónimas independientes construidas sobre el brief del producto).

> **Aclaración metodológica clave (observaciones vs. supuestos):**
> 1. **Escala de E5:** Los 4 jueces alinearon **E1 (Pedagogía)**, **E2 (Diversión/Retención)**, **E3 (UX móvil 360px)** y **E4 (Solidez mecánica)** con el mismo sentido (10 = mejor). Sin embargo, en **E5** hubo polaridad invertida: los Jueces 1 y 3 puntuaron *madurez* (10 = no tocar), mientras que los Jueces 2 y 4 puntuaron *prioridad/urgencia de intervención* (10 = intervenir ya). En la tabla de abajo promedio solo los 4 ejes comparables y traduzco E5 a una **urgencia consensuada** homogénea.
> 2. **Alcance epistémico:** Ninguno de los 4 jueces leyó código fuente; todos evaluaron la especificación del brief. Por lo tanto, todo "bug lógico" mencionado abajo es una **hipótesis de riesgo inferida del diseño** que debe confirmarse en el código real (`konbini/js/`) antes de escribir cambios.

---

## 1. Tabla de calificaciones consensuadas (1–10) y veredicto honesto

| Juego / Módulo | E1 Pedag. | E2 Divers. | E3 UX 360px | E4 Solidez | **Nota consensuada** | Urgencia (E5 norm.) |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **0. Bucle principal + FSRS-6** | 8,4 | 8,6 | 8,1 | 6,8 | **8,0** | Alta (calibrar señales, no el núcleo) |
| **12. `dialogue` (Episodio habitual)** | 7,4 | 9,0 | 7,6 | 7,0 | **7,8** | Media (pulir preguntas y glosas) |
| **1. `intro` (Sticker de 店長)** | 7,3 | 7,5 | 8,6 | 7,9 | **7,8** | Baja (tocar poco) |
| **11. `trucha` (Etiqueta trucha)** | 7,4 | 7,9 | 8,4 | 6,8 | **7,6** | Media (subir exigencia / evitar 50/50) |
| **5. `listen-pick` (Intercomunicador)** | 7,8 | 7,8 | 7,8 | 6,3 | **7,4** | Alta (fallback sin audio y 0,8×) |
| **7. `cloze` (Nota manchada de café)** | 8,8 | 7,4 | 7,0 | 6,1 | **7,3** | Muy alta (variantes válidas + `why`) |
| **14. `lectura` (84 textos JLPT)** | 8,9 | 6,6 | 7,0 | 6,8 | **7,3** | Muy alta (visibilidad y scroll 360px) |
| **9. `conjugate` (Etiquetadora)** | 8,9 | 6,9 | 6,0 | 6,1 | **7,0** | Muy alta (teclado 360px + diagnóstico) |
| **4. `type-kana` (LCD registradora)** | 8,4 | 7,3 | 5,6 | 5,9 | **6,8** | Crítica (UX móvil + diff de error) |
| **8. `build` (Ordenar 3–7 fichas)** | 7,4 | 7,6 | 6,5 | 5,8 | **6,8** | Alta (orden flexible + sacar `。`) |
| **10. `kanji-parts` (Pizarra imanes)** | 6,8 | 7,5 | 6,4 | 6,1 | **6,7** | Media-alta (`single`, `enc` y tap) |
| **2. `mc-meaning` (JP → 4 signif.)** | 5,8 | 6,3 | 8,5 | 5,9 | **6,6** | Alta (bajar peso en `MIX` + distract.) |
| **3. `mc-form` (Signif. → 4 etiq.)** | 5,9 | 6,1 | 8,3 | 6,0 | **6,6** | Alta (distractores por silueta) |
| **6. `pairs` (Reponer la góndola)** | 5,0 | 7,6 | 6,8 | 5,5 | **6,2** | Alta (cortar inflación FSRS del 5º par) |
| **13. `translate-pick` (Oración → trad.)** | 5,5 | 5,8 | 7,3 | 5,9 | **6,1** | Media-alta (pares mínimos o acotar) |
| **Promedio simple de los 15 módulos** | **7,3** | **7,5** | **7,3** | **6,3** | **7,1** | — |

### Veredicto honesto: ¿qué tan bueno está Turno Noche hoy?
- **Calificación global ponderada del producto hoy: 7,6 / 10.**
- **Lectura franca:** Turno Noche ya está **claramente por encima del promedio de las apps comerciales de japonés para hispanohablantes**. La arquitectura pedagógica (FSRS-6 real con doble faceta `|r`/`|p`, regla estricta `i+1`, furigana auto-ocultable), el catálogo propio (4.710 MP3 validados + 84 lecturas JLPT con `why`) y la identidad diegética del konbini nocturno sin gamificación punitiva están en nivel **8,5–9 / 10**.
- **Dónde pierde puntos hoy:** El cuello de botella no está en las ideas ni en el contenido, sino en **E4 (Solidez mecánica: 6,3)** y en **la UX móvil de producción escrita (5,6–6,0)**. Si no se corrige ese desfasaje, el riesgo es muy concreto: un juego con alma y gran ingeniería que, por exceso de opción múltiple temprana y señales algo permisivas al FSRS, genera *ilusión de competencia* en N5 y se vuelve áspero cuando el jugador choca con la escritura y la gramática de N4–N3 en un celular de 360px. Con una ronda acotada de ajustes quirúrgicos —sin sumar ni un solo ejercicio nuevo— tiene techo real de **8,5+ / 10**.

---

## 2. Consensos fuertes entre los 4 jueces

### Fortalezas reales que NO hay que romper (4/4)
1. **Motor FSRS-6 y progresión sana:** Doble faceta `|r`/`|p` con *cross-refresh*, retención `0.90 → 0.87` en maduras, fuzz de carga, ausencia de muro duro de nuevos y calificación implícita sin botones 1–4 durante el turno.
2. **Regla estricta `i+1`:** Garantizar que oraciones, diálogos y lecturas solo usen material enseñado (con tope ≤5 glosas) es una ventaja pedagógica rara y dificilísima de sostener.
3. **Fantasía diegética y retención sin culpa:** Turno 22:00→05:00, pin-pon, ticket térmico, 8 habituales con continuidad narrativa (`dialogue` sacó **9,0** en E2), francos comprados con yenes y cero vidas/castigos.
4. **Activos propios de alto calibre:** Los 4.710 MP3 locales validados, los 84 textos realistas estilo JLPT con explicaciones `why` (`lectura` sacó **8,9** en E1), y el enfoque de kanji por partes con KanjiVG en lugar de dibujar trazos con el dedo en 360px.
5. **Núcleo de transferencia real:** `conjugate` (**8,9**), `lectura` (**8,9**), `cloze` (**8,8**) y `type-kana` (**8,4**) son los verdaderos motores de aprendizaje hacia N3.

### Debilidades confirmadas por unanimidad (4/4 — a verificar en código)
1. **Exceso de reconocimiento pasivo temprano:** Peso 6 en `MIX` temprano para `mc-meaning`/`mc-form`, sumado a `pairs` (E1 = **5,0**: el 5.º par se acierta 100% por eliminación), `translate-pick` (E1 = **5,5**: resolvible escaneando 1 sustantivo) y `trucha` binario (50% azar), amenaza con inflar la estabilidad de `|r` sin recuerdo independiente real.
2. **Fugas de calibración en las señales al FSRS:**
   - Ambigüedad sobre cómo se registra *error + reintento en el mismo turno* (`Again` vs `Hard`).
   - Latencia de `Easy (4)` sin normalizar por longitud en moras/caracteres ni por modalidad de entrada.
   - Espiar furigana en ítems maduros (`S ≥ 7d`) o resolver `listen-pick` sustituido por lectura cuando el audio está apagado sin diferenciar la señal.
3. **Fricción de escritura en 360px (`type-kana`, `conjugate`, `cloze` escrito):** Es el talón de Aquiles UX del producto (E3 = **5,6–6,0**). El teclado móvil pelea con la conversión romaji→kana (autocorrector, barra predictiva, IME) y comprime el viewport.
4. **Feedback correctivo binario fuera de `lectura.js`:** Mientras `lectura` tiene `why` excelente, `type-kana`, `conjugate`, `cloze` y `build` carecen de diagnóstico accionable (qué carácter falló, qué regla godan/ichidan se rompió, por qué va `に` y no `で`) y corren riesgo de castigar respuestas alternativas válidas en japonés (`に`/`へ`, `は`/`が`, orden libre de adjuntos en `build`).
5. **`lectura.js` sub-aprovechada:** Siendo la joya pedagógica del curso, quedar como extra opcional después del ticket térmico y exigir scroll ida y vuelta en 360px para mirar los fragmentos `下線部` reduce drásticamente su uso real.

---

## 3. Discrepancias interesantes y postura del Presidente

| Tema en disputa | Posiciones enfrentadas | Postura fundada del Presidente |
| :--- | :--- | :--- |
| **1. Botón manual `"Ya me la sé / Fácil"`** | **J1 y J3** lo piden YA (para préstamos katakana y falsos principiantes). **J2 y J4** se oponen: en FSRS el auto-reporte manual infla intervalos y rompe la calificación implícita; J4 prefiere un *skip verificado*. | **Con J2 y J4.** Un botón manual sin verificación erosiona el corazón del sistema implícito. Si más adelante se agrega atajo para vocabulario obvio, que sea un micro-desafío verificado (escribirlo bien sin pista → sube `S`), nunca auto-declaración gratuita. |
| **2. Tolerar hiragana en palabras katakana (`type-kana`)** | **J4** pide conservar esa tolerancia intacta ("es justa"). **J1 y J3** advierten que forma mal hábito en préstamos con `ー` (`コーヒー` ≠ `こおひい`). | **Solución intermedia (J1/J3 solo en maduras).** Mantener tolerancia sin castigo `Again` para no frustrar al inicio, pero en ítems katakana maduros aceptar con aviso amarillo amable (*"En japonés va en katakana: コーヒー"*) y tope `Hard (2)`. |
| **3. Teclado en 360px: ¿kana pad, QWERTY propio o input nativo blindado?** | **J4** propone *kana pad* grande por defecto; **J3** propone QWERTY propio compacto en `<480px`; **J1 y J2** priorizan blindar el `<input>` nativo, convivir con IME japonés real y fijar el viewport. | **Con J1 y J2 (rechazar kana pad por defecto).** Un kana pad de 46 teclas en 360px come media pantalla y no entrena cómo escriben japonés real los adultos (IME romaji o flick 12-teclas). Un teclado propio tiene alto costo y riesgo táctil/accesibilidad. Primero blindar atributos del input, eventos IME (`composition*`) y layout compacto sobre teclado. |
| **4. Modos focalizados ("Solo post-its", "Solo escucha") y 84 MP3 de `lectura`** | **J1 y J3** impulsan micro-turnos nuevos y narrar las 84 lecturas. **J2 y J4** frenan: evitar fragmentar el FSRS y el bucle; J2 admite a lo sumo un acceso liviano a post-its desde el ticket/post-it. | **Con J2 y J4 para esta etapa.** Turno Noche ya tiene 13 ejercicios + 84 lecturas + encargos. Agregar modos nuevos o producir 84 MP3 pesados (impacto PWA) distrae de cerrar las fugas del bucle principal. Dejarlo para una ola posterior. |
| **5. Qué hacer con `pairs` y `translate-pick`** | **J1** sugiere podar `translate-pick` si no tiene pares mínimos. **J2 y J4** defienden conservar `pairs` como descanso rítmico breve si no contamina FSRS. | **No podar, pero sí acotar y desacoplar FSRS.** `pairs` aporta ritmo (E2 = 7,6): basta con sumar +1 etiqueta distractora (o no acreditar el último par en FSRS) y topearlo a 1 por turno. `translate-pick` debe bajar frecuencia y reservarse a contrastes sintácticos reales. |

---

## 4. Hoja de ruta priorizada (máximo 5 mejoras concretas para implementar ahora)

Criterio de selección: **alto impacto pedagógico/UX, bajo riesgo técnico, cero dependencias externas, compatibilidad total con `konbini.save.v1` y verificable con `node --test`.**

### P0 — 1. Blindar la higiene de señales hacia FSRS (`js/core/grading.js`, `scheduler.js`, `pairs`, `trucha`)
- **Alcance concreto:**
  1. Verificar en código y fijar con tests unitarios la precedencia estricta de calificación: un primer intento fallido registra olvido (`Again`), nunca se promueve a `Hard` por reintento inmediato; espiar furigana en un ítem evaluado con `S ≥ 7d` topea la nota en `Hard (2)`.
  2. Normalizar el umbral de `Easy (4)` en producción escrita a **ms por mora/carácter** contra mediana normalizada (en vez de tiempo total bruto).
  3. Eliminar el acierto gratis del último par en `pairs` (agregar +1 etiqueta distractora o excluir el último par de la actualización positiva de FSRS) y en `trucha` subir a 3 opciones cuando existan confundibles (o requerir 2 rondas / topear a `Hard` si es binario 50/50).
  4. Si `listen-pick` se reemplaza por lectura por audio apagado, no acreditarlo como práctica auditiva.
- **Por qué ahora:** 100% lógica pura testeable en Node; corrige el mayor riesgo sistémico acumulado a 99 noches sin tocar estética ni esquema incompatible de guardado.

### P0 — 2. Rebalancear el `MIX` temprano y endurecer distractores (`js/core/scheduler.js`, `mc-meaning`, `mc-form`, `translate-pick`)
- **Alcance concreto:**
  1. Reducir el peso temprano de `mc-meaning` y `mc-form` (de 6 a 3–4) y retirar `mc-meaning` de un ítem en cuanto acumule reconocimiento inicial, dando paso antes a `cloze` y `build`. Limitar `pairs` a máximo 1 por turno y acotar `translate-pick`.
  2. Exigir en el selector de distractores de `mc-meaning` misma categoría gramatical (cuando el dato exista) y en `mc-form` longitud similar (±1 carácter) y mismo script para cortar el acierto por silueta.
- **Por qué ahora:** Cambio acotado y determinista en `js/core/` que ataca de frente el consenso #1 de los 4 jueces (exceso de reconocimiento pasivo).

### P1 — 3. Rescatar la escritura en 360px y sumar feedback diagnóstico (`type-kana`, `conjugate`, `cloze`)
- **Alcance concreto:**
  1. En los inputs escritos, asegurar `autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off"`, compatibilidad con composición IME nativa (`compositionstart`/`compositionend`) y layout CSS compacto a 360px para que consigna + LCD + botón confirmar sigan visibles con el teclado desplegado.
  2. Reemplazar el fallo binario por feedback útil y breve: **diff carácter por carácter** resaltando el primer tramo fallado en `type-kana`; **pista funcional + regla en 1 línea** en `conjugate` (grupo godan/ichidan, cambio eufónico `-te`, excepción `行く→行って`); y aviso amarillo con tope `Hard (2)` (sin `Again`) si escribe hiragana en un ítem katakana maduro.
- **Por qué ahora:** Ataca el peor eje del juego (UX móvil de escritura: 5,6–6,0) y multiplica la eficacia de los 3 ejercicios más valiosos del turno sin construir un teclado virtual riesgoso.

### P1 — 4. Aceptar japonés alternativo válido y quitar pistas accidentales (`cloze`, `build`)
- **Alcance concreto:**
  1. En `cloze`: soportar respuestas alternativas gramaticalmente válidas (`acceptedAlt`) con mensaje sin penalización (*"También es válida, pero acá buscamos X por [matiz]"*), agregar micro-explicación de 1 línea en los choques frecuentes de partículas (`に/で`, `は/が`, `に/へ`) y tolerar `wa→は` / `o→を` con micro-recordatorio en N5.
  2. En `build`: sacar la puntuación final (`。`/`？`) de las fichas (dejarla fija en la bandeja), admitir permutaciones válidas de adjuntos cuando correspondan y asegurar armado/deshacer por toque simple a 360px (objetivos ≥44px).
- **Por qué ahora:** Elimina falsos negativos que rompen la confianza del estudiante adulto; bajo riesgo y totalmente testeable en `js/core/`.

### P2 — 5. Destrabar `lectura.js` en 360px y darle visibilidad desde el cierre
- **Alcance concreto:**
  1. En el ticket térmico de cierre de noche, mostrar un acceso directo claro pero no obligatorio cuando haya una lectura nueva desbloqueada (con pequeño bono opcional de yenes o encargo, nunca como bloqueo).
  2. En pantallas chicas (360px), cuando una pregunta refiera a un fragmento subrayado (`下線部`), mostrar un extracto de 1–2 líneas arriba de las opciones (o botón accesible "Ver pasaje") para evitar scrollear ida y vuelta.
  3. Cerrar con una métrica cálida no punitiva (*"Leíste sin ayuda el X% del texto"*).
- **Por qué ahora:** Desbloquea el activo pedagógico mejor valorado del juego (E1 = 8,9) con cambios mínimos de UI/CSS y cero assets nuevos.

---

### Qué conviene dejar INTACTO (no tocar ahora)
- **Corazón del motor:** Fórmula FSRS-6, objetivos `0.90 / 0.87`, fuzz, doble faceta `|r`/`|p`, ausencia de botones 1–4, ausencia de muro duro de nuevos y regla estricta `i+1`.
- **Identidad y economía emocional:** Fantasía del turno noche, ticket térmico, 8 habituales con cliffhangers, francos con yenes, ausencia de vidas, ausencia de timers visibles o rankings.
- **Decisiones de alcance ya ganadas:** Kanji por partes con KanjiVG (no agregar dibujo manual de trazos), los 4.710 MP3 locales y el formato de 84 textos realistas con `why`.
- **Propuestas de los jueces que conviene rechazar/postergar por ahora:** botón manual `"Ya me la sé"`, nuevos tipos de ejercicio (13 ya es el techo), modos separados ("Solo escucha / Solo kanji / Anki completo"), cronómetro visible de velocidad lectora, teclado kana virtual de 46 teclas y grabación de 84 MP3 completos de pasajes.

---

### Resumen de ejecución y límites
- **Archivos cambiados:** Ninguno (solo lectura directa y dictamen).
- **Pruebas ejecutadas:** Ninguna (por restricción explícita de no ejecutar comandos de terminal ni shell).
- **Limitaciones:** Todo lo anterior sintetiza 4 evaluaciones basadas únicamente en el brief de [candidaturas-anonimas.md](file:///C:/Users/Manuel/Desktop/fun/japones/.tribunal/core-turno-noche/candidaturas-anonimas.md). Antes de implementar cualquiera de las 5 mejoras, el primer paso obligatorio es contrastar cada hipótesis contra la implementación real en `konbini/js/core/` y `konbini/js/ex/`.


---

﻿[codex · gpt-6.2-sol] trabajando en C:\Users\Manuel\Desktop\fun\japones
[codex · 85.1s] # Dictamen del tribunal ciego · Sala de Descanso

**Hora pico es la mejor apuesta para sostener el hábito diario.** La primera mejora debería convertir los errores de la ronda en un repaso activo. Conexiones queda segundo y tiene el mejor diseño de rompecabezas. Su prioridad es ofrecer mejores categorías y dejar claro cuándo se usaron traducciones.

## 1. Comparativa

Cada evaluación pesa lo mismo. Tomé la nota global cuando el juez la dio. En las dos evaluaciones con notas por eje, promedié pedagogía, diversión, móvil y solidez. El potencial de mejora sirve para priorizar cambios. Las notas finales están redondeadas a un decimal.

| Juego | Nota / 10 | Diagnóstico |
|---|---:|---|
| **Hora pico** | **7,2** | El mejor ritmo diario y la mejor entrada táctil. Los precios en kanji exigen precisión. El destello de corrección pasa rápido y el cierre se queda en una lista. |
| **Conexiones** | **6,8** | La solución única y las relaciones lingüísticas hacen un buen rompecabezas. Las categorías del temario, las traducciones sin registro y el 4×4 apretado le quitan calidad. |
| **Cartel a mano** | **6,1** | Buena práctica táctil de escritura a ritmo propio. La plantilla siempre visible deja sin probar si el jugador puede recuperar el carácter de memoria. |
| **Kanji del día** | **6,0** | Tiene gancho diario y una variante inicial bien enfocada. El nombre promete kanji, la partida pide una lectura en hiragana y las cadenas inventadas sirven para sondear letras. |
| **Shiritori** | **5,8** | Es el ejercicio más claro de evocación activa. Las jugadas sin verificar debilitan el récord y el repertorio inicial puede cortar la cadena muy pronto. |
| **Daily Challenge** | — | Los cuatro jueces coinciden en rescatar **Detectar partícula**. La idea encaja como futuro cliente de Hora pico con frases y construcciones ya vistas. El conjunto fijo N4 queda como referencia. |

## 2. Fortalezas que hay que preservar intactas

- **Sala de Descanso.** La identidad de Turno Noche, los retos armados con lo ya visto y la posibilidad de practicar libremente después de anotar la partida diaria.
- **Hora pico.** El minuto de juego, las tres opciones táctiles, los atajos `1`–`3`, los combos y los distractores de precio por cambio o transposición de dígitos.
- **Conexiones.** La verificación de una única partición con todos los predicados, el tablero mini, «Casi» y la ayuda de significados como recurso de aprendizaje.
- **Kanji del día.** Los seis intentos, el tratamiento de kana repetidos, la escritura con romaji y **Kana escondido** como entrada por mnemotecnias.
- **Shiritori y Cartel a mano.** En Shiritori, la evocación sin opciones, las reglas de encadenamiento, las tres pistas y el duelo con el encargado. En Cartel, el lienzo táctil, las guías de KanjiVG y la práctica libre de reloj y puntaje.

## 3. Fallas y fricciones respaldadas por varios jueces

| Juego | Coincidencia del tribunal |
|---|---|
| **Kanji del día** | El nombre desorienta, las secuencias inventadas dan información útil y falta una pista de significado para salir del bloqueo. El teclado concentra la fricción táctil. |
| **Hora pico** | La corrección dura poco, los errores quedan en una lista pasiva y los repertorios chicos vuelven repetitiva la ronda. La fila llena carece de efecto mecánico. Los jueces discrepan sobre la conveniencia de castigar al jugador por eso. |
| **Conexiones** | Las categorías por noche o personaje desvían el reto hacia la memoria del temario. Mostrar traducciones deja el mismo registro que resolver sin verlas. A 360 px, palabra, furigana y traducción compiten por espacio. |
| **Shiritori** | El cupo provisional admite hasta dos cadenas sin verificar y después puede rechazar vocabulario japonés válido. El rival tiene pocas continuaciones al principio, falta audio y el historial creciente compite con el campo y el teclado. |
| **Cartel a mano** | Todos detectan el mismo límite de la plantilla permanente. Hay acuerdo en sumar una opción de memoria y diferencias sobre darle puntaje o convertirla en reto diario. |

## 4. Cuatro mejoras para implementar ya

1. **Hora pico · Repasá lo que erraste.** En `pico-ui.js`, guardá en `missed` la pregunta completa, con sus opciones y respuesta, y deduplicá por tipo e ítem para que una lectura y un significado del mismo vocabulario puedan repasarse por separado. En el resultado, mostrale **Repasar mis errores** solo si hubo errores. Abrí una ronda sin reloj, con un nuevo intento por pregunta y una corrección que quede visible hasta tocar **Siguiente**. Mostrá la lectura y el significado pertinentes y ofrecé **Escuchar** cuando haya una grabación. El repaso vive en memoria y queda fuera del cómputo de puntos, combo y récord.

2. **Conexiones · Mejores tableros y ayuda visible.** En `conexiones.js`, probá primero un **4×4**, luego un **3×3**, con prioridad para semántica, kanji compartido, gramática y katakana, y un máximo de una categoría débil por tablero. Usá el respaldo por noche al final de esa búsqueda y pasá cada candidato por `verifyBoard()`, como ya hace el generador. Conservá el tablero del día si ya fue guardado. En `conexiones-ui.js`, a 360 px ofrecé **Ver significado** como botón que abre un visor fuera de la grilla para la última ficha enfocada o tocada. Cuando se revele una traducción, guardá `assisted: true` en la partida y en el resultado por la ruta de guardado existente. Mostrá **Con ayuda**, **Sin ayuda** o **Ayuda sin registrar** para los resultados anteriores sin ese dato.

3. **Shiritori · Que el récord use palabras vistas.** En `shiritori.js`, validá **Jugar hoy** contra `dict.mine` mediante la misma normalización que usa la cadena. En **Practicar**, conservá el diccionario del curso y el cupo provisional, con la etiqueta **Palabra sin verificar**. Para la apertura, priorizá palabras que dejen al menos una continuación legal entre las vistas. En `shiritori-ui.js`, si una jugada queda fuera del repertorio diario, mostrá «Para el récord, usá una palabra que ya hayas visto». En móvil, dejá la última palabra y el kana requerido arriba del campo, plegá el historial y ofrecé **Escuchar** junto a la jugada del encargado cuando haya audio.

4. **Kanji del día · Pasá a Lectura del día.** Cambiá el nombre visible en la sala y en la pantalla de juego, conservando la clave interna `kanji` para cargar las partidas existentes. En `kanji.js`, validá los intentos nuevos contra las lecturas normalizadas del curso: una cadena ausente del diccionario queda en el campo para corregirla, sin pintar casillas ni consumir un intento. La palabra secreta sigue saliendo de `state.seen`. En `kanji-ui.js`, habilitá **Ver significado** tras el tercer intento fallido y guardá si se usó la pista en la partida diaria. Al cierre, reuní escritura, lectura, significado y **Escuchar** cuando haya grabación.

El siguiente cambio para **Cartel a mano** sería **De memoria** con la plantilla oculta y un botón **Ver modelo** para superponerla sobre el dibujo. Es la variante con mayor acuerdo entre los jueces y encaja con la práctica libre.

Leí los cuatro dictámenes y contrasté los puntos de implementación citados con el código. Las observaciones sobre 360 px provienen de las evaluaciones y quedan pendientes de una prueba táctil. **Archivos cambiados: ninguno. Pruebas de juego y validador: sin ejecutar.** [Brief y evaluaciones anónimas](/C:/Users/Manuel/Desktop/fun/japones/.tribunal/sala-descanso/candidaturas-anonimas.md)
