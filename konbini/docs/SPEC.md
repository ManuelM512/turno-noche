# Turno Noche (ヨルマート) — especificación (contrato compartido)

Nombre del juego: **Turno Noche**. El local se llama **ヨルマート (YoruMart)**. La carpeta del proyecto sigue siendo `konbini/`.

Juego web de un jugador que enseña japonés a un adulto hispanohablante (rioplatense), de cero (kana) a JLPT N3.
Tres objetivos, en este orden cuando choquen: **que enseñe bien, que dé ganas de volver, que sea entretenido**.

## 1. Fantasía y bucles

Atendés el **turno noche de un konbini de barrio en Tokio**. Cada cliente, etiqueta y ticket es japonés real.
Los **habituales** (personajes fijos) traen los temas de la vida (trabajo, estudio, familia, viajes): el local es el punto de encuentro, no el límite del vocabulario.

- **Bucle de 5 min — el turno:** ~14 interacciones que mezclan repaso vencido y contenido nuevo. Sin vidas, sin castigo: lo errado vuelve más tarde en el mismo turno. **El turno es una noche:** un reloj en el encabezado avanza de 22:00 a 05:00 con cada interacción (el turno de la historia: 22:00–05:00), el fondo pasa de neón nocturno a amanecer, suena un "pin-pon" cuando entra un cliente, y al cerrar se imprime un **ticket térmico** con el resumen.
- **Bucle diario:** el **episodio de hoy** de un habitual (historia serializada con gancho para mañana), racha (se mantiene con 1 turno), 3 encargos del día, productos al 半額 (repasos vencidos), Kanji del día.
- **Bucle de semanas:** **cuaderno de turnos** (las unidades, con nombre de escena: "Noche de lluvia", "Llegó el camión"), arcos de los habituales y afinidad, rango en el local (sale del progreso real), tu semana contra tu mejor semana, libreta de colección.

**Regla de oro de la fantasía:** ningún ejercicio flota en el vacío. Cada tipo vive en un objeto del mostrador (ver §7) y siempre hay alguien que pide, dice o deja algo. Nada de jerga de app de estudio en pantalla (no "tarjeta", "SRS", "leech", "unidad", "N5" como título): el nivel JLPT aparece solo como dato secundario.

Vocabulario del mundo (usar estos nombres en la interfaz):
| Concepto | Nombre en el juego |
|---|---|
| sesión | turno |
| repasos vencidos | productos al 半額 (media rebaja) |
| moneda (única) | yenes (¥) |
| unidad | noche / escena del cuaderno de turnos |
| ítem difícil (sanguijuela) | post-it amarillo de 店長 pegado en la caja |
| pantalla de resultados | ticket del turno |
| protector de racha | franco (día libre) |
| misiones diarias | encargos |
| logros | tickets raros |
| colección / diccionario | libreta |
| personajes | habituales |
| minijuegos opcionales | sala de descanso |
| tutor que explica gramática | 店長 (tenchō, el encargado) |

## 2. Restricciones técnicas (no negociables)

- **Cero dependencias, cero build, cero descargas.** HTML + CSS + JavaScript (módulos ES) servido estático. Nada de npm, CDN, fuentes web ni imágenes externas. Arte: ilustraciones propias en `img/` (generadas para este proyecto y guardadas en el repositorio; ver `docs/ART-DIRECTION.md`), más CSS, SVG inline y tipografía del sistema. El arte es decoración: nada del juego depende de que una imagen cargue.
- Se sirve con `python -m http.server 8140` desde `konbini/`. Debe funcionar en Chrome de escritorio y en celular (ancho 360 px), táctil y teclado.
- Estado en `localStorage` bajo una sola clave `konbini.save.v1`, versionado, con exportar/importar JSON.
- Lógica pura en `js/core/` **sin tocar el DOM**, importable desde Node, con tests `node --test tests/`.
- Interfaz en español rioplatense (vos). Japonés siempre en fuente japonesa del sistema (`lang="ja"`).
- Audio: Web Speech API con voz `ja-*` si existe; si no hay voz, todo ejercicio de audio se reemplaza por su variante de lectura **sin romper nada** (esta PC no tiene voz japonesa). Efectos de sonido con WebAudio sintetizado.
- Accesible: botones reales, foco visible, `prefers-reduced-motion` respetado, objetivos táctiles ≥ 44 px.

## 3. Estructura de archivos

```
konbini/
  index.html  manifest.webmanifest  sw.js  jugar.cmd
  css/        base.css, components.css, screens.css
  js/main.js  (arranque + router por hash)
  js/core/    rng.js dates.js kana.js conjugate.js srs.js grading.js content.js store.js
              scheduler.js engine.js progress.js economy.js quests.js audio.js reading.js
  js/ex/      un módulo por tipo de ejercicio (ver §7)
  js/ui/      home.js session.js results.js path.js libreta.js stats.js ajustes.js
              onboarding.js placement.js tienda.js descanso/*.js
  data/       kana.json characters.json index.json units/uNN.json
  tools/      validate.mjs (valida todo data/)
  tests/      *.test.mjs
  docs/       SPEC.md API.md CHECKLIST.md
```

## 4. Datos

IDs deterministas: kana `k:あ`, vocabulario `v:<forma escrita>` (p. ej. `v:食べる`, `v:コーヒー`), kanji `j:食`, gramática `g:<slug-ascii>`, oración `s:uNN-MM`, personaje `c:<slug>`.
Un ítem se define **una sola vez**, en la unidad donde se enseña.

### data/kana.json
`[{ "id":"k:あ","ch":"あ","ro":"a","script":"h|k","kind":"base|dakuten|handakuten|yoon|special","mn":"mnemotecnia en español" }]`
`ro` = Hepburn (shi, chi, tsu, fu, ji, n). Para yōon `kya`, etc.

### data/units/uNN.json
```jsonc
{
  "id":"u07", "n":7, "level":"kana|N5|N4|N3",
  "title":"Título corto", "theme":"tema", "character":"c:yuki",
  "intro":"1–2 frases que sitúan la escena en el local.",
  "kana":["k:あ"],                        // solo unidades que enseñan kana
  "vocab":[{ "id":"v:水","jp":"水","kana":"みず","es":["agua"],
             "pos":"n|v1|v5|vs|vk|adj-i|adj-na|adv|prt|exp|ctr|num|pn|conj|int",
             "note":"opcional, 1 línea" }],
  "kanji":[{ "id":"j:水","ch":"水","es":["agua"],"on":["スイ"],"kun":["みず"],
             "layout":"lr|tb|enc|single",   // cómo se ubican las partes
             "parts":[{"p":"氵","es":"agua (tres gotas)"}],   // en orden de lectura; "single" = 1 parte
             "mn":"mnemotecnia en español que ata forma + significado",
             "words":["v:水"] }],           // ≥1 palabra ya enseñada que lo usa
  "grammar":[{ "id":"g:wo-objeto","title":"を — objeto directo","pattern":"[cosa] を [verbo]",
               "explain":"2–4 frases en español: qué hace, cuándo, y el error típico del hispanohablante.",
               "contrast":"opcional: con qué se confunde y cómo distinguirlo" }],
  "sentences":[{
     "id":"s:u07-01","jp":"水をください。","es":"Agua, por favor.","who":"c:tanaka",
     "tokens":[ {"t":"水","r":"みず","v":"v:水"}, {"t":"を","p":true,"g":"g:wo-objeto"},
                {"t":"ください","v":"v:ください"}, {"t":"。","x":true} ],
     "g":["g:wo-objeto"],
     "build":{ "chunks":["水を","ください"], "alts":[] }   // opcional
  }],
  "dialogue":{ "title":"…", "lines":[{"narr":"Narración breve en español (acción, gesto)."},{"who":"c:tanaka","s":"s:u07-05"}],
               "questions":[{"q":"pregunta en español","options":["a","b","c"],"answer":0}],
               "recap":"1 línea en español: qué pasó en el episodio anterior de este habitual",
               "hook":"1 línea en español: el gancho que queda abierto para su próximo episodio" },
  "reading":{ "kind":"carta",            // opcional (desde N5): la lectura larga de la noche (§11); etiqueta corta en español
              "title":{ "jp":"…","es":"…","tokens":[…] },
              "intro":"1 línea en español: qué es el texto y quién lo escribió",
              "paras":[ [ { "jp":"…","es":"…","tokens":[…] } ] ],     // párrafos → oraciones
              "questions":[{ "q":{ "jp","es","tokens" }, "options":[{ "jp","es","tokens" } ×4],
                             "answer":0, "why":"en español: por qué, señalando el texto" }] }
}
```
Reglas de tokens: `t` superficie; `r` lectura en hiragana si `t` tiene kanji; `v` id del lema si es palabra de contenido; `p:true` partícula; `g` id de gramática si ese token **es** el punto gramatical (candidato a hueco); `x:true` puntuación. La concatenación de todos los `t` debe ser exactamente `jp`.
**Regla i+1:** cada oración usa solo vocabulario, kanji y gramática de su unidad o anteriores. Un kanji aún no enseñado se escribe en kana.
Líneas de diálogo: `{who, s}` (una oración de la unidad dicha por un personaje; el jugador es `c:you`) o `{narr}` (narración en español; lleva la historia cuando el japonés disponible todavía no alcanza). **Regla de kana:** ninguna palabra u oración usa un kana que todavía no fue enseñado (el katakana se enseña intercalado con las primeras noches de N5).
`build` solo en oraciones con un orden natural claro (3–7 trozos); `alts` lista otros órdenes igual de correctos.
**Lectura (`reading`).** Cada línea `{jp, es, tokens}` (título, oraciones, pregunta, opciones) sigue las reglas de tokens de arriba y la regla i+1 (solo lo enseñado en esta noche o antes), con dos agregados válidos solo acá: **token nota** `{"t":"筆者","r":"ひっしゃ","n":"quien escribe el texto"}` — una palabra no enseñada, glosada como los （注） del examen: queda fuera de la regla i+1 (sus kanji también), siempre muestra furigana, lleva `r` si tiene kanji y `n` no vacío, no lleva `v`; máximo 5 notas distintas (misma `t`) por lectura — y **subrayado** `"u":true` en los tokens del 下線部 por el que pregunta una pregunta. Una oración del texto puede llevar `"br":true`: salto de línea después de ella (avisos, listas, encabezado de carta). Preguntas: al menos 2, exactamente 4 opciones distintas, `answer` en rango, `why` no vacío. Avisos del validador: largo del texto (caracteres japoneses de los párrafos, sin puntuación ni espacios) fuera de N5 100–320 · N4 280–520 · N3 450–750; preguntas fuera de N5 2–3 · N4 3–4 · N3 4; todas las respuestas en la misma posición; una línea sin `es`. Las palabras de una lectura cuentan para la cobertura de vocabulario.

### data/index.json
`{ "units":[{"id","n","level","title","theme","character","counts":{kana,vocab,kanji,grammar,sentences}}] }` — lo genera `tools/validate.mjs --write-index`.

### data/characters.json
`[{ "id":"c:tanaka","name":"田中さん","kana":"たなかさん","emoji":"👔","color":"#…","bio":"1 línea","speech":"registro: formal|casual|keigo" }]`

## 5. Tarjetas y repaso espaciado

Cada ítem genera hasta dos **tarjetas** FSRS independientes: `<id>|r` (reconocimiento) y `<id>|p` (producción).
- `|p` se desbloquea cuando `|r` tiene ≥ 2 aciertos y estabilidad ≥ 3 días.
- Gramática: la tarjeta es el **punto gramatical**; cada repaso usa una oración distinta al azar entre las disponibles (evita memorizar la frase).
- Estado por tarjeta: `{ s, d, last, due, reps, lapses, state:"new|learning|review" }` (tiempos en ms epoch).

**FSRS-6**, retención deseada 0.90, pesos por defecto:
`[0.212,1.2931,2.3065,8.2956,6.4133,0.8334,3.0194,0.001,1.8722,0.1666,0.796,1.4835,0.0614,0.2629,1.6483,0.6014,1.8729,0.5425,0.0912,0.0658,0.1542]`
- S0 = W[G−1]; D0(G) = W4 − exp(W5·(G−1)) + 1, acotado a [1,10].
- R(t,S) = (1 + F·t/S)^(−W20), F = 0.9^(−1/W20) − 1. Intervalo = (S/F)·(r^(−1/W20) − 1), mínimo 1 día.
- Acierto (G≥2): S' = S·(1 + e^W8·(11−D)·S^(−W9)·(e^(W10·(1−R)) − 1)·h·e), h=W15 si G=2, e=W16 si G=4.
- Olvido (G=1): S' = min(S/e^(W17·W18), W11·D^(−W12)·((S+1)^W13 − 1)·e^(W14·(1−R))).
- Dificultad: ΔD = −W6·(G−3); D' = D + ΔD·(10−D)/9; D'' = W7·D0(4) + (1−W7)·D'; acotar [1,10].
- Mismo día (t < 1 día): S' = S·e^(W17·(G−3+W18))·S^(−W19); si G≥3 el multiplicador no baja de 1.
- S acotada a [0.001, 36500].
- **Tarjetas maduras** (S ≥ 21 días antes del repaso): retención deseada 0.87 para el próximo intervalo (≈ 1.5× más largo); las jóvenes siguen en 0.90.
- **Facetas acopladas:** un acierto de producción (`|p`) cuenta también como repaso exitoso (nota 3) de reconocimiento (`|r`) del mismo ítem, si `|r` no se repasó en el último día.
- **Reparto de carga:** un acierto con intervalo ≥ 3 días cae en el día de juego menos cargado de un rango corto alrededor del intervalo (de −15 %…+7 % en intervalos de menos de una semana a −8 %…+4 % desde 20 días), desde las 04:00 de ese día; así lo aprendido junto no vuelve todo junto.

**Nota sin autoevaluación** (`grading.js`): error o tiempo agotado → 1; acierto con pista o tras un primer error → 2; acierto → 3; acierto rápido → 4 **solo si** el ejercicio fue de producción escrita, la latencia < 0.6× la mediana propia de ese tipo, y la tarjeta ya tenía ≥ 2 aciertos. Opción múltiple nunca da 4. Solo el **primer intento** del turno alimenta a FSRS; los reintentos no.

**Sanguijuelas:** tarjeta con ≥ 5 olvidos → se marca `leech`, se muestra su mnemotecnia y contraste antes del siguiente intento, y se pausa 2 días.

## 6. Composición del turno (`scheduler.js`)

- Objetivo ~14 ejercicios (ajustable 8/14/20). Primero se reservan los vencidos (más vencidos primero), tope 60 % del turno si hay contenido nuevo disponible.
- Nuevos: tope diario configurable (6/12/18/24, por defecto 12). **Sin pared:** ya no existe la regla "si los vencidos superan 2× el turno, nada nuevo". Los nuevos por turno salen de la carga prevista de repasos para los próximos 7 días frente a lo que el ritmo reciente del jugador (turnos por día de las últimas dos semanas) puede absorber: hasta ~36 % del turno con poca carga, bajando suavemente hasta **1 ítem nuevo por turno, siempre**, mientras la noche tenga ítems pendientes (salvo el tope diario o el modo repaso). Los últimos ítems de una noche entran juntos para que llegue el episodio.
- Con muchos vencidos el turno toma hasta 6 ejercicios de repaso extra (nunca nuevos); los reintentos dejan de agregarse cuando el turno llega a tamaño + 8 ejercicios.
- Desborde amable: lo que no entra espera, lo más olvidable primero; las tarjetas maduras que pueden esperar sin bajar de 80 % de recuerdo se corren 1–5 días (repartidas). Nunca se muestra como deuda.
- Un ítem nuevo entra en mini-tanda de 3–4: tarjeta de presentación (con intento de adivinar previo cuando tenga sentido) → reconocimiento inmediato → reaparece ≥ 3 ejercicios después. La primera mini-tanda va al principio del turno (tras un repaso de calentamiento).
- Intercalado: no más de 2 ejercicios seguidos del mismo tipo; los pares confundibles (し/つ, シ/ツ, は/が…) se programan cerca.
- Error → el ítem vuelve 3–5 ejercicios después y otra vez cerca del final.
- Si la precisión móvil del turno cae bajo 70 %, se dejan de introducir nuevos.
- El backlog nunca se muestra como número que asuste: se muestra como estante con etiquetas 半額, con tope visual.
- Determinista dada una semilla (para tests).

## 7. Tipos de ejercicio (`js/ex/`)

Cada módulo exporta `{ id, canRun(ctx), render(el, task, api) → Promise<Outcome> }`,
`Outcome = { correct, ms, hintUsed, firstTry, production }`.
Cada tipo tiene su **disfraz** dentro del local (objeto del mostrador + quién habla):

| id | mecánica | disfraz |
|---|---|---|
| `intro` | presenta un ítem nuevo (forma, lectura, significado, mnemotecnia, audio/ritmo, oración). No puntúa. Antes, cuando tenga sentido, deja adivinar. | 店長 pega un **sticker** nuevo en la heladera y te lo explica; lo guardás en el delantal. |
| `mc-meaning` | japonés → significado, 4 opciones | Un cliente **pide** algo (globo de diálogo); elegís qué darle entre 4 productos/tarjetas del mostrador. |
| `mc-form` | significado → japonés, 4 opciones | Elegís qué **etiqueta/sello** poner entre 4. |
| `type-kana` | escribir la lectura o la palabra; romaji→kana en vivo; acepta kanji y diferencias hiragana/katakana | El **LCD verde de la caja registradora**: tipeás para cobrar. |
| `listen-pick` | escuchar → elegir (solo con voz) | El cliente habla desde la puerta / el **intercomunicador**. |
| `pairs` | unir 5 pares | **Reponer la góndola**: 5 cajas y 5 etiquetas. |
| `cloze` | oración con hueco (partícula o palabra); opción múltiple o escrito según madurez | Una **nota manchada de café** o un pedido a medio decir. |
| `build` | ordenar trozos para decir una oración dada en español | Armás lo que **vos** le respondés al cliente, con fichas. |
| `conjugate` | forma de diccionario + forma pedida → escribir | La **máquina de etiquetas**: entra el verbo, sale la forma. |
| `kanji-parts` | armar el kanji ubicando sus partes **en su lugar** (izquierda/derecha, arriba/abajo, envolvente) | **Pizarra de imanes** de la vidriera. |
| `trucha` | distinguir el correcto entre parecidos (シ/ツ, 右/石, ぬ/め) | "**Etiqueta trucha**": una de las etiquetas está mal impresa. |
| `dialogue` | episodio de cierre: diálogo con glosa al tocar cada palabra + preguntas de comprensión | **El episodio del habitual.** |
| `translate-pick` | oración japonesa → elegir la traducción | ¿Qué te acaba de decir? |

Datos extra de kanji para `kanji-parts`: cada kanji puede traer `"layout":"lr|tb|enc|single"` y `"parts":[{"p":"亻","es":"persona"},{"p":"木","es":"árbol"}]` en orden de lectura.

**Feedback:** inmediato; siempre muestra la respuesta correcta; una línea de porqué (mnemotecnia, explicación gramatical o contraste). Un acierto lento o con pista también muestra la respuesta. El cliente reacciona; nunca se "pierde" nada.
**Furigana:** visible hasta que la tarjeta `|r` de la palabra supera 7 días de estabilidad; después se oculta **sin avisar** (tocar para espiar). La primera vez que leés una así: aviso de celebración ("leíste 水 sin ayuda").
**Romaji:** solo durante las noches de kana y solo para los kana aún no dominados.
**Sin voz japonesa:** los ejercicios de audio no aparecen; en su lugar (a) **ritmo de moras** con WebAudio (un pulso por mora, más largo en vocales largas, silencio en っ) al presentar palabras, y (b) **diálogo efímero**: el texto aparece y se borra al ritmo del habla para entrenar comprensión en tiempo real. Ajustes muestra una guía de 3 pasos para instalar una voz japonesa.

## 8. Motivación y retención

Todo se evalúa con **día de juego** que cambia a las **04:00** hora local.
- **Racha:** cuenta días con ≥ 1 turno completado. **Francos** (máx. 2, se empieza con 1) se consumen solos al faltar un día. Si no alcanzan: la racha se corta pero el **récord** se conserva y se puede **recuperar** con yenes durante 48 h. Nunca mensajes de culpa.
- **Meta diaria:** 1 / 2 / 3 turnos (por defecto 1), mostrada aparte de la racha.
- **Episodios serializados (la razón principal para volver):** cada noche del cuaderno cierra con un episodio del arco de un habitual, escrito solo con japonés que ya sabés, que termina en un gancho ("mañana te cuento cómo me fue"). La pantalla de inicio muestra quién viene hoy y el gancho pendiente.
- **Yenes (moneda única):** se ganan por turno (según aciertos; los repasos rinden más que repetir lo fácil; repetir lo mismo rinde menos cada vez en el día) y por encargos. Se gastan en francos, recuperar racha y decoración del local. Se registra el total histórico.
- **Rango (puesto):** Aprendiz → Reposición → Caja → A cargo del turno (nombres sin género). Sale del **progreso real** (noches completadas), no de puntos.
- **Encargos del día:** 3, sembrados por fecha, variados (turnos, repasos, precisión, sala de descanso). Los dejan los habituales o 店長.
- **Tu semana vs. tu mejor semana:** comparación contra vos mismo (días jugados, ítems afianzados). Sin rivales falsos.
- **Habituales:** afinidad por personaje; al subir dejan una "nota en el vuelto" coleccionable escrita con palabras que ya sabés (la sorpresa variable del juego, con contenido real).
- **Tickets raros:** logros coleccionables en la libreta, con aspecto de recibo térmico.
- **Post-its de 店長:** los ítems que más cuestan aparecen como post-it amarillo en la caja, con su mnemotecnia.
- **Progreso visible y honesto:** barras segmentadas, "te faltan 2" al acercarse a una meta; nada de barras infladas.
- **Sala de descanso** (opcional, usa solo lo ya aprendido, recompensa diaria con tope): Kanji del día (por fecha), Hora pico (contrarreloj), Conexiones, Shiritori.
- **Entrada sin fricción:** primera pantalla = jugar. Dos botones: "Empiezo de cero" / "Ya sé algo" (prueba de nivel adaptativa). Lo salteado entra a FSRS como "supuesto sabido" y se verifica de a poco.
- **Estacionalidad:** paleta y detalles según la estación japonesa por fecha.

## 9. Criterios de aceptación globales

- Sin errores en consola en el recorrido completo: primera visita → turno → resultados → segundo día.
- `node --test tests/` en verde; `node tools/validate.mjs` sin errores sobre todo `data/`.
- Un turno se puede completar solo con teclado y solo con el pulgar a 360 px.
- Recargar a mitad de turno no pierde el progreso ya puntuado.
- Con el reloj adelantado N días el juego se comporta bien (racha, francos, vencidos).

## 10. Contrato de estado y motor (para `js/core/`)

Test: `node --test` desde `konbini/` (descubre `tests/*.test.mjs`). API de lo ya hecho: `docs/API.md`.
Todas las funciones del núcleo son **puras**: reciben estado y devuelven estado nuevo (sin mutar la entrada) más una lista de eventos. `now` siempre entra por parámetro.

### Estado guardado (`konbini.save.v1`)
```js
state = {
  v: 1, createdAt,
  settings: { turnSize: 14, newPerDay: 10, dailyGoal: 1, sfx: true, voice: true, voicePack: true,
              furigana: 'auto' /* auto|siempre|nunca */, romajiHelp: true, reducedMotion: false },
  cards:   { [cardId]: { s, d, last, due, reps, lapses, state, leech?, pausedUntil? } },
  seen:    { [itemId]: ts },                 // ítems ya presentados
  units:   { [unitId]: { episodeDone, testedOut, completedAt } },
  medians: { [exerciseKind]: { n, median } },
  readings:{ [unitId]: { right, of, best, tries, ms, at } },   // lectura larga (§11); falta en guardados viejos = {}
  turn:    null | Turn,                      // turno en curso (sobrevive a recargar)
  meta: {
    streak:  { count, best, lastDay /* gameDay */, francos, brokenAt, brokenCount },
    yen, yenTotal,
    days:    { [dayKey]: { turns, correct, total, newItems, reviews, yen } },
    newToday:{ dayKey, count },
    quests:  { dayKey, list: [{ id, type, target, progress, done, reward, from /* charId */, text }] },
    tickets: { [ticketId]: ts },
    affinity:{ [charId]: { points, level, notes: [sentenceId] } },
    shop:    { owned: [id], equipped: { [slot]: id } },
    flags:   { onboarded, placed, furiganaSeen: [itemId], firstRunAt }
  }
}
```

### Resumen de turno (lo que el motor entrega a los sistemas de motivación)
```js
TurnSummary = { day, dayKey, startedAt, endedAt, mode, total, correct, firstTryCorrect, accuracy,
                reviews, newItems: [itemId], units: [unitId], production, bestCombo,
                byCharacter: { [charId]: correctCount }, leeches: [itemId],
                furiganaDropped: [itemId], episode: null | { unit, character } }
```

### Motor (`engine.js`) — lo que consume la interfaz
```js
unitStatus(state, content) -> [{ unit, status:'locked|available|progress|done', introduced, total, episodeReady }]
startTurn(state, content, now, { size, mode: 'normal'|'review'|'unit:<id>', caps: { voice, keyboard } }) -> { state, events }
currentTask(state) -> Task | null
submit(state, content, outcome, now) -> { state, events }     // puntúa la tarea actual y avanza
finishTurn(state, content, now) -> { state, summary, events } // aplica racha, yenes, encargos, tickets, afinidad
Task = { n, of, hour /* '23:40' */, kind /* id de ejercicio §7 */, cardId, itemId, isNew, isRetry,
         who /* charId */, data /* todo lo que el ejercicio necesita ya resuelto: enunciado, opciones, respuesta, tokens… */ }
```
El motor decide **qué ejercicio** toca según tarjeta, madurez y capacidades, y arma `Task.data` completo: los módulos de `js/ex/` solo dibujan y devuelven `Outcome`.

Eventos (lista abierta, cada uno `{ type, ... }`): `furigana-off`, `leech`, `unit-done`, `episode-ready`, `streak-kept`, `streak-franco`, `streak-broken`, `goal-met`, `quest-done`, `rank-up`, `ticket`, `note`, `yen`.

### Reglas de avance
- Orden de presentación dentro de una noche: los kana en grupos de hasta 3 y, después de cada grupo, las palabras de la noche que ya se pueden leer enteras con los kana vistos (así se lee una palabra real desde el primer minuto); luego el resto del vocabulario en el orden del archivo → kanji (cuando sus palabras ya fueron presentadas) → gramática (espaciada entre el vocabulario). Una oración solo se usa cuando todo su vocabulario ya fue presentado.
- **Noche piloto:** mientras no haya ninguna noche terminada, la noche 1 se completa en dos turnos (≈8 ítems + el resto con el episodio), sin que el tope diario la frene.
- Una noche está **completa** cuando todos sus ítems fueron presentados y su episodio fue leído. La siguiente se habilita cuando la anterior está completa o salteada por prueba.
- Tarjetas por tipo: kana `|r` ver→leer, `|p` sonido/romaji→elegir o escribir el kana; vocabulario `|r` japonés→significado, `|p` significado→escribir; kanji `|r` kanji→significado, `|p` lectura en palabra / partes; gramática `|r` hueco con opciones, `|p` hueco escrito / ordenar / conjugar.

## 11. Lectura larga (`reading`)

Al terminar una noche (desde N5), su **lectura larga**: un texto de varios párrafos (carta, aviso, diario, artículo…) escrito solo con lo enseñado hasta esa noche, seguido de preguntas de comprensión **en japonés**, como la sección de lectura del JLPT. Es práctica fuera del turno: no toca tarjetas ni el motor, no frena la noche siguiente y se puede repetir.

- **Dónde:** `#/lectura?noche=N` (`js/ui/lectura.js`, ejercicio `js/ex/reading.js`, núcleo `js/core/reading.js`). En el cuaderno, la página de la noche muestra "Lectura larga" (cerrada / nueva / leída X de Y) junto a "Releer el episodio", y la lista marca "lectura ✓" en las noches con la lectura hecha. En el local, si hay una noche hecha con la lectura nunca leída, una tarjeta compacta "Lectura pendiente · noche N — «título»" junto a la sala de descanso.
- **Cómo:** encabezado (`Lectura · noche N · tipo`, título tocable, la línea de intro, "≈ 550 caracteres · en el examen, unos 6 minutos": 1 minuto cada 100 caracteres, redondeado, mínimo 2), el texto entero por párrafos con glosa al tocar y furigana con la regla de §7, botón **Modo examen** (oculta todo el furigana salvo el de las notas; dura la sesión), los （注） debajo del texto. Después, las preguntas de a una debajo del texto (se puede volver a leer): "問い 1 / 4", la pregunta y 4 opciones en japonés (tocar una palabra glosa; elegir es con el botón numerado de la opción o las teclas 1–4); al elegir: correcta/incorrecta, el `why` y "ver en español". Al final: "Entendiste X de Y", tiempo contra el tiempo sugerido, palabras buscadas, traducción por párrafo (oculta hasta el final), los yenes de la primera vez, "Volver al cuaderno" y, si X < Y, "Leerla otra vez".
- **Premio:** la primera vez que se completa la lectura de una noche, ¥25 (lo mismo que el encargo de leer un episodio); las repeticiones solo actualizan el registro (`readings[unitId]`: último resultado, mejor, intentos, tiempo, fecha).

Criterios de aceptación:
- Una noche sin `reading` no muestra nada; con `reading` y sin terminar, la entrada aparece cerrada y `#/lectura?noche=N` vuelve al cuaderno.
- La lectura se completa solo con teclado (Tab/Enter, 1–4) y con el pulgar a 360 px sin scroll horizontal; respeta movimiento reducido.
- Completarla guarda el registro y paga una sola vez; repetirla nunca vuelve a pagar ni toca tarjetas, turno, racha ni el avance de la noche.
- Un guardado sin `readings` carga igual; exportar/importar lo conserva.
- `node tools/validate.mjs` valida las lecturas (reglas de §4) y `--summary` cuenta `readings` por nivel.
