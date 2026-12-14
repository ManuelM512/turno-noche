# API de js/core (referencia para agentes)

## Core A

Todos son módulos ES puros (sin DOM). Tiempos en ms epoch.

### js/core/rng.js
- `hashStr(s) -> uint32` — hash FNV-1a.
- `mulberry32(seed) -> () => float[0,1)` — PRNG determinista.
- `rngFrom(...parts) -> { next(), int(n), pick(arr), shuffle(arr), weighted(items, weightFn) }` — semilla = partes unidas con `|`; `shuffle` devuelve copia; `pick([])` y `weighted([])` dan `undefined`; pesos <= 0 nunca salen (salvo todos 0: uniforme).

### js/core/dates.js (día de juego: cambia a las 04:00 locales)
- `DAY_MS`, `ROLLOVER_HOUR = 4`.
- `gameDay(ts) -> int` — días desde 1970 de la fecha local del día de juego; días consecutivos difieren en 1 (incluso con DST).
- `dayKey(ts) -> 'YYYY-MM-DD'`, `weekKey(ts) -> 'YYYY-Www'` (semana ISO, lunes inicio, del día de juego).
- `dayOfWeek(ts) -> 0..6` — 0 = domingo (convención JS), del día de juego.
- `startOfGameDay(ts) -> ts` — las 04:00 locales que abren el día de juego de `ts`.
- `japaneseSeason(ts) -> 'haru'|'tsuyu'|'natsu'|'aki'|'fuyu'` — mar-may / 1-jun a 15-jul / 16-jul a ago / sep-nov / dic-feb.

### js/core/kana.js
- `romajiToKana(str, { script='h'|'k', final=false }) -> string` — IME en vivo; lo incompleto queda en latín (`kan` -> `かn`, `kann` -> `かん`); `final` convierte `n` suelta final en ん; katakana añade fa/fi/ti/di/wi/wo/va/she/je/che/tsa/dyu; `-` -> ー; `x`/`l` + kana = pequeño; kana existente pasa igual. En katakana `wo` = ウォ (no ヲ) y `ti`/`di` = ティ/ディ.
- `toHiragana(str)`, `toKatakana(str) -> string` — conversión de escritura (ヴ<->ゔ); el resto pasa.
- `isKana(ch)`, `isHiragana(ch)`, `isKatakana(ch)`, `isKanji(ch) -> boolean` — un carácter; `ー` cuenta como kana/katakana, no hiragana.
- `hasKanji(str) -> boolean`.
- `kanaToRomaji(str) -> string` — Hepburn ASCII: `ha`/`o` por grafía, `n'` ante vocal/y, `っ` duplica (`tch` ante ch), `ー` repite la vocal (`koohii`), sin macrones.
- `normalizeAnswer(str) -> string` — trim, NFKC, minúsculas, sin espacios ni puntuación/símbolos, katakana -> hiragana.
- `answersMatch(input, { kana, jp, alts=[] }) -> boolean` — igual a lectura, forma escrita o alt tras normalizar; `ー` == vocal doble solo si el objetivo es katakana; nunca fusiona おう/おお ni は/わ.
- `splitKana(str) -> string[]` — fichas por mora: `きゃ` junto, `ー` aparte, `っ` pegada a la ficha siguiente (`きって` -> `き`,`って`), o a la anterior si es final.

### js/core/conjugate.js
- `conjugate(kana, pos, form) -> string|null` — `pos`: `v1 v5 vs vk adj-i adj-na`; `null` si pos/forma/kana no encajan.
- Formas de verbo: `masu masen mashita masendeshita te ta nai nakatta tai potential volitional ba tara passive causative imperative mashou`; adj-i: `neg past pastneg te adv ba`; adj-na: `neg past pastneg te adv ba` (ba = 〜なら).
- Verbos honoríficos godan (くださる いらっしゃる なさる おっしゃる ござる): `potential passive causative volitional` -> `null` (no se usan en japonés estándar moderno); `imperative` se conserva (ください, なさい); ござる solo admite `masu masen mashita masendeshita mashou`.
- `FORMS: [{ id, es, level:'N5'|'N4', appliesTo:[pos], note }]` — etiqueta corta en español por forma; `note`: una línea en español de para qué sirve (se muestra al pedir la forma) (los ids `te` y `ba` se comparten entre verbos y adjetivos).
- `conjugateWritten(jp, kana, pos, form) -> string|null` — conjuga la forma con kanji reemplazando la cola de okurigana común (食べる -> 食べて, 来る -> 来て); si no alinea, devuelve el resultado en kana.

### js/core/srs.js (FSRS-6, SPEC §5)
- `W`, `DESIRED_RETENTION = 0.9`.
- `newCard() -> { s:0, d:0, last:0, due:0, reps:0, lapses:0, state:'new' }`.
- `retrievability(card, now) -> 0..1` — 1 si es nueva.
- `intervalDays(s, retention=0.9) -> number` — sin redondear, sin mínimo.
- `review(card, grade 1..4, now, { retention }) -> card` — pura; nota 1 => vence en 10 min, estado `learning`; éxito => `review`, vence en `max(1, intervalo)` días (si fue el mismo día: no antes del siguiente día de juego); `reps` cuenta G>=2, `lapses` cuenta G=1 en tarjeta no nueva.
- `isDue(card, now) -> boolean` — `card.due <= now` (las nuevas tienen due 0, así que son "due"; filtrar por `state` en el scheduler).
- `seedKnown(now, rng) -> card` — S=10, D=5, `review`, `reps:0`, vence uniforme entre 1 y 14 días; `rng` necesita `.next()`.

### js/core/grading.js
- `gradeOutcome({ correct, ms, hintUsed, firstTry, production }, cardBefore, medianMs) -> 1|2|3|4` — error=1; pista o `firstTry:false`=2; acierto=3; 4 solo si `production` (escrita), `ms < 0.6*medianMs`, `cardBefore.reps >= 2` y hay mediana.
- `updateMedian(prev|undefined, ms) -> { n, median }` — mediana corriente por tipo de ejercicio (paso multiplicativo por signo, `n` acotado a 1000); ignora `ms` no válidos.
- `conjugateAlts(kana, pos, form) -> string[]` — otras respuestas que el juego debe ACEPTAR además de `conjugate` (nunca la incluye; `[]` si no hay o la combinación no es válida): ら抜き (たべれる, これる, もってこれる), na-adj `neg` ではない / `pastneg` ではなかった / `ba` ならば, いらっしゃる `te` いらして / `ta` いらした, causativa corta de godan que no acaban en す (かわす). El imperativo literario en よ (たべよ, せよ) NO se acepta.
- `conjugateWrittenAlts(jp, kana, pos, form) -> string[]` — lo mismo en forma escrita (con kanji), alineado igual que `conjugateWritten`.

## Core C — tools, answers, audio

### tools/validate.mjs
CLI: `node tools/validate.mjs` (everything; exit 1 on any error) · `node tools/validate.mjs u07 u08` (report only those units, still checked against all earlier ones) · `--summary` (totals per level) · `--write-index` (validates the whole course, writes `data/index.json` only if there are no errors). Needs `data/kana.json` and `data/characters.json`.
- `validateCourse({ units, kana, characters }, { only?: ['u07'] }) -> { errors, warnings, stats }`. Issues are `{ severity, file, id, rule, message }`; `formatIssue(issue) -> string`. `stats = { units, levels: { kana|N5|N4|N3: { units, kana, vocab, kanji, grammar, sentences, readings } }, totals, errors, warnings }`. Units are sorted by file name (`units[i].__file`, else `<id>.json`).
- `buildIndex(units) -> { units: [...] }` — the `data/index.json` content (SPEC §4).
- Errors: schema/types, id formats, unit id/n/file/consecutive numbering, unknown character or kana id, duplicate ids, vocab kana/es/pos/verb and adjective endings, kanji taught before use (vocab and sentences), kanji entries (layout, parts, mn, words), sentence ids, tokens concatenation, token marks, readings (`r` pure hiragana), vocab/grammar i+1 references, `who`, `build` chunks/alts, kana taught before use in `kana` units.
- Warnings: coverage (vocab unused in unit+2 — sentences and readings count —, grammar < 3 sentences, < 8 sentences, kana unit < 3), dialogue (missing, < 4 lines, < 2 questions, missing recap/hook, unknown sentence, answer out of range), duplicate Spanish glosses, unknown fields, level order, `r` on a kana-only token, token `g` not in sentence `g`.
- Optional `reading` (SPEC §4, §11). Errors: `reading-shape` (object, `kind`, `intro`, `title`, non-empty `paras` of non-empty arrays, lines `{jp, es, tokens}`), the sentence token rules on every line (`tokens-concat`, `token-marks`, `token-reading`, `token-vocab`, `grammar-ref`, `sentence-space`), `kanji-untaught`/`kana-untaught` (note tokens exempt), `reading-note` (note without `n`, with kanji and no `r`, or with `v`), `reading-notes` (> 5 distinct), `reading-questions` (< 2, not an array, no `q`), `reading-options` (not exactly 4, two identical `jp`), `reading-answer`, `reading-why`. Warnings: `reading-length` (`READING_CHARS`: N5 100–320, N4 280–520, N3 450–750; Japanese characters of the paragraphs without punctuation/whitespace), `reading-question-count` (`READING_QUESTIONS`: N5 2–3, N4 3–4, N3 4), `reading-answers-same`, `reading-es`. Issue ids look like `reading paras[1][0]`. `--summary` prints a `readings` column.

### js/core/answer.js
- `checkAnswer(input, { kana, jp, alts }) -> { ok, near, message, note? }`. `ok` = `answersMatch`. When not ok, `near` is `particle-spelling | long-vowel | small-tsu | small-kana | dakuten | typo | null` and `message` a one-line Spanish hint (`''` when `near` is null); show it and let the learner retry without penalty. Only kana-only answers are examined; candidates are `kana`, kana-only `jp` and `alts`. When ok and a hiragana answer was typed for a katakana word, `note = 'Se escribe en katakana: コーヒー'`.
- `kanaDistance(a, b) -> int` — Levenshtein per kana after `normalizeAnswer` (script-insensitive).

### js/core/audio.js (browser; every call is a safe no-op in Node)
- Speech: `initVoices() -> Promise<voices[]>` (handles `voiceschanged` + timeout), `hasJapaneseVoice()`, `listJapaneseVoices()`, `speak(text, { rate = 0.9, voiceName }) -> Promise<boolean>` (true = spoken, false = nothing spoken; never rejects; cancels the current utterance), `stopSpeaking()`.
- Recorded voice (`audio/voz/<voiceId>.mp3`, listed in `data/voice.json`; names come from `js/core/voice.js`: `voiceKey(text)` = hiragana without spaces/punctuation, `voiceId(text)` = its 11-char hash): `loadVoicePack(fetchJson) -> Promise<count>`, `setVoicePack(manifest|null)`, `setVoicePackEnabled(on)`, `hasVoicePack()`, `voicePackInfo() -> { count, voice, v, bytes } | null`, `hasRecording(text)`, `recordingUrl(text)`, `recordingUrls()`, `preloadSpeech(texts)`, `canSpeak()` (recordings in use or a device voice), `canSay(text)` (this text is recorded, or there is a device voice). `speak()` plays the recording when there is one and falls back to the device voice when there is none or the file fails; `stopSpeaking()` stops either. The engine asks `content.canSay(text)` (set by `main.js`) before planning a listening exercise.
- Effects: `sfx(name) -> boolean` with `chime correct almost wrong tap place print coin stamp fanfare combo` (`SFX_NAMES`, pure `sfxPlan(name)`); `setSfxEnabled(bool)`, `isSfxEnabled()`. The AudioContext is created on the first pointer/key/touch gesture; before that `sfx` does nothing. `unlockAudio()` forces it from a click handler.
- Rhythm: `moraPattern(kana) -> [{ mora, beats, silent }]` (pure; long vowel/ー merges into the previous mora with `beats: 2`, っ is `{silent:true}`, ん is its own beat; e.g. おばあさん -> お1 ばあ2 さ1 ん1) and `playMoraRhythm(kana, { tempo = 160 /* beats per minute */ }) -> Promise<boolean>` (resolves when finished, false if no audio).

## Core B — motivation

Módulos puros (sin DOM) en `js/core/`. Regla común: nunca mutan la entrada; devuelven estado nuevo (+ `events`). `now` siempre por parámetro. Toda la lógica de día usa el día de juego (04:00) de `now` (se ignora `summary.dayKey`). Se agregan campos a `state.meta` respecto de SPEC §10 (aditivos): `streak.lastPlayDay`, `days[k].{unitTurns, goalMet, franco}`, `quests.bonusPaid`, `affinity[c].pending`, `stats {questsDone, questBonuses, repairs, returnGap, purchases}`, `flags.rankId`. Cualquier `meta` incompleto se normaliza con los valores por defecto.

### js/core/meta.js (punto de entrada del motor)
- `defaultMeta(now) -> meta` — racha 0, **1 franco**, yenes 0, todo vacío.
- `applyDayStart(state, now, content?) -> { state, events }` — al abrir la app / cambiar de día; si pasás `content` también crea los encargos del día.
- `applyTurn(state, content, summary, now) -> { state, events }` — orden: día → yenes → racha/meta → encargos → afinidad → tickets → rango. El motor debe marcar `state.units[id].completedAt` **antes** (el `rank-up` se compara contra `meta.flags.rankId`).

### js/core/progress.js
- `applyDayStart(state, now) -> { state, events }` — cada día perdido consume un franco (`streak-franco`); si no alcanzan, la racha se corta **sin gastar francos** (`streak-broken`), se guardan `brokenAt = now` y `brokenCount`. Idempotente en el mismo día; reloj hacia atrás = no hace nada.
- `recordTurn(state, summary, now) -> { state, events }` — actualiza `days[dayKey]`; primer turno del día suma racha; `goal-met` una vez al día. No toca yenes.
- `repairStreak(state, now) -> { state, ok, reason, cost, events, message }` — razones: `nada-que-reparar | ventana-vencida | faltan-yenes`. Ventana 48 h desde `brokenAt`. Restaura `brokenCount` (+ noches jugadas desde el corte).
- `rankFor(state, content) -> { id, name, nights, total, next: null|{id,name,nightsLeft}, progress 0..1 }` — ids `aprendiz|repositor|cajero|encargado` en 0 / 10 % / 35 % / 70 % de las unidades (mín. 1 noche entre rangos); terminar el curso = cima. Cuentan `completedAt` o `testedOut`. Exporta `RANKS`, `rankThresholds(total)`, `nightsDone`.
- `weekStats(state, now) -> { thisWeek, bestWeek, days:[7 conteos de turnos, lunes=0], todayIndex, isBest }`; semana = `{ key, daysPlayed, turns, correct, newItems, yen }`.
- `streakView(state, now) -> { count, best, francos, atRisk, covered, hoursLeft, playedToday, last7:[{key,turns,played,franco}], goal:{turns,goal,met}, repair:{available,count,cost,hoursLeft} }`.
- `calendar(state, monthsBack, now = Date.now()) -> [{ month, name, offset /*lunes=0 del día 1*/, days:[{key,turns,level 0-4,franco,future}] }]` (más viejo primero; `now` es un tercer parámetro opcional).
- `isMilestone(n)`, `MILESTONES`.

### js/core/economy.js
- `yenForTurn(summary, state, now?) -> { total, base, reviewBonus, accuracyBonus, factor }` (lee, no escribe); `awardTurn(state, summary, now) -> { state, events }` (debe ir antes de `recordTurn`).
- `buy(state, id, now) -> { state, ok, reason, events, message?, need? }` — razones `no-existe | usar-reparar | franco-lleno | ya-lo-tenes | faltan-yenes`. Los cosméticos se equipan solos si el slot está vacío. `equip(state, id) -> { state, ok, reason }` (`no-equipable | no-lo-tenes`), `unequip(state, slot)`, `equippedClasses(state) -> string[]`.
- `repairCost(count) = min(800, 150 + 15·count)`; `SHOP`, `shopItem(id)`, `FRANCO_PRICE = 280`, `QUEST_BONUS = 40`, `DIMINISH`, `TURN_CAP = 120`. Item: `{ id, slot, name, desc, price, cssClass, kind?, season? }` (`price: null` en `reparar-racha`: precio dinámico, se paga con `repairStreak`).
- **SHOP ids** (precio): `franco` 280, `reparar-racha` (dinámico); slot `neon`: `neon-rosa neon-celeste neon-verde neon-ambar` 450 (`deco-neon-<color>`); slot `mat`: `felpudo-sakura` 500, `felpudo-tatami` 500, `felpudo-olas` 550 (`deco-mat-*`); slot `cat`: `gato-suerte` 700, `gato-dorado` 1400 (`deco-cat-suerte|dorado`); slot `garland` (600, `deco-guirnalda-<haru|tsuyu|natsu|aki|fuyu>`): `guirnalda-sakura guirnalda-ajisai guirnalda-furin guirnalda-momiji guirnalda-nieve`.

### js/core/quests.js
- `ensureDailyQuests(state, content, now) -> state` (**devuelve solo el estado**; el mismo objeto si ya existen los 3 de hoy). Quest `{ id, type, target, progress, done, reward, from, text }`; `from` = id de personaje o `'tencho'`. Tipos: `turns reviews combo accuracy newItems episode descanso` (`QUEST_TYPES`).
- `progressQuests(state, summaryOrEvent, now) -> { state, events }` — acepta un `TurnSummary` o `{ type:'descanso', game }` (sala de descanso). Paga cada recompensa y `QUEST_BONUS` por los tres.
- `readyEpisodeUnit(state, content)`.

### js/core/tickets.js
- `TICKETS: [{ id, title, desc, emoji, secret }]` (45, 5 secretos marcados con *), `checkTickets(state, content, summary, now) -> { state, events }`. `summary` puede ser `null`.
- ids: primer-turno, primer-encargo, tablero-limpio, primera-compra, meta-cumplida, primera-nota, caja-llena, racha-3, racha-7, racha-14, racha-30, racha-100, turnos-10, turnos-50, turnos-100, semana-completa, fila-kana, hiragana-completo, katakana-completo, primer-kanji, kanji-10, kanji-50, sin-furigana, palabras-100, afianzados-10, afianzados-50, episodio-1, episodio-5, episodio-15, tres-habituales, fan-de-uno, notas-5, amistad-nivel-3, turno-perfecto, combo-10, combo-20, mano-firme, turno-largo, muchos-repasos, tres-turnos-hoy, trasnoche*, delantal-guardado* ("Te guardamos el delantal"), con-las-unas*, ultimo-tren*, coleccion-completa*.

### js/core/affinity.js
- `applyAffinity(state, content, summary, now) -> { state, events }` — +1 por acierto en `summary.byCharacter[c]`, +12 (`EPISODE_POINTS`) por `summary.episode.character`. `LEVEL_AT = [0,20,60,120,200,300,430,600,800,1050]`, `levelFor(points)`, `affinityProgress(entry)`. Cada nivel nuevo debe una nota (`pending`); se entrega una oración de ese `who` con todo su vocabulario (`tokens[].v`) en `state.seen`, sin repetir; si no hay, queda pendiente y sale en un turno posterior. `content.sentences` puede ser `Map` u objeto.

### metabase.js (interno)
Helpers compartidos (`defaultMeta`, `prep`, `blankDay`, fechas). No lo necesita la interfaz.

### Eventos emitidos (todos llevan `type`; `text` = frase lista para mostrar)
- `streak-kept { count, best, milestone, awayDays, text }` · `streak-franco { used, left, count, days:[dayKey], text }` · `streak-broken { lost, best, repairUntil, cost, text }` · `streak-repaired { count, cost, text }`
- `goal-met { turns, goal, text }` · `yen { amount, reason: 'turn'|'quest'|'quests-bonus', breakdown?, id? }` · `purchase { id, price }`
- `quest-done { id, questType, reward, from, text }` · `quests-all-done { bonus, text }`
- `affinity-up { char, level, from, text }` · `note { char, sentence, jp, es, level, text }`
- `ticket { id, title, emoji, desc, secret }` · `rank-up { id, name, text }`

## Core B — engine

Módulos puros (sin DOM). Ninguna función muta su entrada: devuelven estado nuevo + `events`.

### js/core/content.js
- `loadContent(fetchJson) -> Promise<Content>` — `fetchJson(rutaRelativa)` devuelve JSON parseado (o rechaza). Lee `data/index.json` (si falta o está vacío, prueba `data/units/u01.json`, `u02`… hasta el primero que falle), `data/characters.json` (opcional) y `data/kana.json`. Unidades `_stub` cargan igual (`unit.stub = true`).
- `buildContent({ index, characters, kana, units }) -> Content` — lo mismo a partir de datos ya leídos.
- `Content`:
  - `units: Unit[]` (orden por `n`; cada una es el JSON original + `order: [itemId]` orden de presentación, `itemIds`, `sentenceIds`, `stub`), `unitById`, `unitByN`.
  - `items: { [id]: Item }` — forma uniforme `{ id, type:'kana'|'vocab'|'kanji'|'grammar', unit, n, form, reading, meaning, es:[...], order, ...campos originales }`. `form` = lo que se muestra (kana `ch`, vocab `jp`, kanji `ch`, gramática `pattern`); `meaning` = romaji del kana / `es[0]` / título de gramática. Kana: unidad tomada de la lista `kana` de la unidad (`"k:あ"` o `"あ"`); los no enseñados quedan con `unit:null`; `concept:true` para `kind` `small`/`special`. Kanji: `words`, `parts`, `confuse` siempre arrays.
  - `itemsByType: { kana, vocab, kanji, grammar }` (en orden de presentación).
  - `sentences: { [id]: { ...original, unit, n, vocab:[ids], grammar:[ids], req:[ids requeridos], broken } }`, `sentencesByGrammar`, `sentencesByVocab`.
  - `characters`, `characterList`, `kana` (crudo), `particles: [{ t, n, g:[ids] }]`, `conjForms: { [grammarId]: [{ sid, ti, vid, form }] }` (tokens de gramática que son un verbo/adjetivo conjugado; `form` = id de conjugate.js), `glosses`, `glossIndex`, `warnings: [string]` (referencias rotas, duplicados).
- Orden de presentación de una noche: kana → vocabulario en orden de archivo; cada kanji justo cuando todas sus `words` fueron presentadas; cada punto gramatical apenas una de sus oraciones es usable (nunca dos gramáticas seguidas); lo que no se pudo ubicar va al final.
- `sentenceUsable(sentence, seen, except?)`, `usableSentences(content, seen, { grammar?, vocab?, except?, build? })` — `seen` = objeto `{id: ts}` o `Set`. Una oración con referencias rotas nunca es usable.
- `pickDistractors(content, item, { n=3, field:'meaning'|'form'|'romaji'|'reading', seen, rng, exclude, maxN, pool })` — mismo tipo; prefiere vistos, misma categoría (pos de vocabulario, escritura/tipo de kana) y unidades cercanas; **nunca** misma forma visible, sinónimo (glosa compartida tras normalizar: minúsculas, sin acentos ni paréntesis), homófono de vocabulario, kana con el mismo `ro`. Kana `small/special` solo compiten entre sí y con su gemelo de `confuse`; los kana comunes nunca reciben uno de esos.
- `optionsConflict(content, a, b, field)`, `itemText(item, field)`, `glossKey(str)`, `detectForm(vocabItem, surface)`, `particlePool(content, maxN)`, `isConceptKana(item)`, `getItem`, `unitItems`, `glossOf`.
- Extensiones opcionales de datos que el motor entiende: `kanji.confuse: [ids]` (habilita `trucha`), `vocab.alts: [string]` (respuestas escritas extra), `grammar.conj: 'formId' | ['formId']` (habilita `conjugate` aunque ninguna oración lo muestre).

### js/core/store.js
- `SAVE_KEY = 'konbini.save.v1'`, `BACKUP_KEY = 'konbini.save.v1.bak'`, `DEFAULT_SETTINGS`.
- `defaultState(now)` — forma de SPEC §10 (`meta` = `defaultMeta` de metabase.js).
- `load(storage, now?)` — clave principal → backup → estado nuevo. Nunca lanza (JSON roto, storage que lanza, `null`).
- `save(storage, state) -> { ok, error? }` — copia el guardado anterior válido a `BACKUP_KEY` antes de escribir; si el storage está lleno devuelve `{ ok:false, error }` en español.
- `migrate(raw, now?)` — completa campos, sanea ajustes, descarta tarjetas inválidas; lanza `Error` en español si no es una partida o es de una versión más nueva.
- `exportSave(state) -> string` (`{ app:'turno-noche', v, exportedAt, state }`), `importSave(string) -> state` — acepta el envoltorio o un estado pelado; lanza `Error` con mensaje en español legible para el usuario; descarta el turno en curso.
- Campos de tarjeta propios del motor (además de SPEC): `lk` último tipo de ejercicio, `ls` última oración, `lw` última palabra conjugada, `leech`, `leechAt`, `pausedUntil`.

### js/core/reading.js (lectura larga, SPEC §11)
Puro, sin DOM. Práctica fuera del turno: no toca tarjetas ni `state.turn`.
- `readingData(content, unit|unitId, state) -> null | { unit, n, level, kind, title: Line, intro, paras: [[Line]], questions: [{ q: Line, options: [Line], answer, why }], notes: [{ t, r, n }], chars, minutes }` — `Line = { jp, es, tokens: [Token] }`; `Token` como en `SentenceView` (`gloss` = `items[v].meaning`, `furigana` con `furiganaShown` de engine.js) más `n` (token nota: `gloss = n`, `furigana: true` siempre) y `u` (subrayado). `notes`: cada nota distinta (misma `t`) una vez, en orden de aparición (título, texto, preguntas). `chars` = caracteres japoneses de los párrafos sin puntuación; `minutes = suggestedMinutes(chars)`. `null` si la unidad no tiene lectura.
- `readingStatus(state, content, unitId) -> { has, open, done, right, of, best, tries, ms, at }` — `open` = la noche está `done` según `unitStatus`; `done` = la lectura se completó alguna vez (`right/best/tries/ms/at` salen del registro; sin registro: 0 y `of` = cantidad de preguntas, `at: null`).
- `pendingReading(state, content) -> null | { unit, n, title: { jp, es }, kind }` — la noche hecha más alta cuya lectura nunca se completó.
- `recordReading(state, unitId, { right, of, ms, lookups? }, now) -> { state, firstTime, reward }` — guarda `state.readings[unitId] = { right, of, best /* mejor right */, tries, ms, at: now }`; la primera vez paga `READING_YEN` (25, como el encargo de leer un episodio) con `addYen` (suma en `yen`, `yenTotal` y el día). No muta la entrada.
- `hasReading(unit)`, `readingChars(reading)`, `readingNotes(reading)`, `suggestedMinutes(chars)` (≈ 1 min cada `CHARS_PER_MINUTE = 100`, redondeado, mínimo `MIN_MINUTES = 2`).
- engine.js exporta `furiganaShown(state, vocabId) -> boolean`: la regla de furigana de §7 fuera del turno (silenciosa: sin evento `furigana-off`).
- store.js: `state.readings` (por defecto `{}`; `migrate` descarta registros inválidos e ids que no son de unidad; exportar/importar lo conserva).
- Tarea del ejercicio `reading` (js/ex/reading.js, fuera del registro del turno: `OUTSIDE_TURN` en js/ex/index.js): `task.kind = 'reading'`, `task.data = readingData(...)`; ganchos opcionales `task.onResult({ right, of, ms, lookups }) -> { firstTime, reward }` (antes de la tarjeta final), `task.examMode` / `task.onExamMode(on)`. Resuelve `{ correct, ms, right, of, lookups, action: 'back'|'again' }`.

### js/core/scheduler.js (composición pura, SPEC §6)
- `composeTurn(state, content, now, { size, mode:'normal'|'review'|'unit:<id>', seed }) -> { slots, reserve, episode, newItems, dueTotal, unit, mode, size }`. `slot = { cardId, itemId, phase }`, `phase`: `intro` (presentación) · `learn` (reconocimiento inmediato, primer intento FSRS) · `recheck` (≥ 3 ejercicios después, no puntúa) · `review`. Vencidos primero (menor retrievability primero), máx. 60 % si hay nuevos; nuevos en mini-tandas de 3–4; un ítem por turno solo con una de sus dos tarjetas; kana confundibles contiguos; sin nuevos si vencidos > 2× tamaño, en modo `review`, o al llegar al tope diario; turno corto se completa con práctica (no vencidas, las del día al final). `unit:<id>` bloqueada → turno normal.
- `unitStates(state, content)`, `frontierUnit`, `pendingItems(state, content, unitId)`, `newAllowance(state, now)`, `dueCards(state, content, now, { unit })`, `practiceCards`, `arrange(reviewGroups, newIds)`, `facetOf(cardId)`, `itemOfCard(cardId)`.

### js/core/engine.js
```js
unitStatus(state, content) -> [{ unit, n, status:'locked'|'available'|'progress'|'done', introduced, total, episodeReady }]
startTurn(state, content, now, { size?, mode?, caps:{ voice, keyboard }, seed? }) -> { state, events }
currentTask(state) -> Task | null
submit(state, content, outcome, now) -> { state, events }
finishTurn(state, content, now) -> { state, summary, events }   // summary = TurnSummary (SPEC §10) + kinds, complete
```
- `startTurn` llama primero a `meta.applyDayStart(state, now, content)`. Si hay un turno sin terminar de < 12 h lo **reanuda** (`turn-resumed`); si está completo pero no cerrado lo cierra con `finishTurn` (`turn-finished` con `summary`); si tiene > 12 h lo descarta (`turn-abandoned`; lo ya puntuado queda en las tarjetas). Sin nada para hacer: `turn-empty`, `state.turn` sigue en `null`. `caps.keyboard` por defecto `true`, `caps.voice` por defecto `false`.
- `Outcome = { correct, ms, hintUsed?, firstTry?, nearMiss?, n? }`. **Pasá siempre `n: task.n`**: un `submit` con otro `n` (doble toque, pestaña vieja) se ignora (`stale-submit`) y no puntúa dos veces. `production` lo decide el motor (`task.production`), no el outcome.
  - `nearMiss` (`string` o `{ kind }` con el `near` de `answer.js`): con `correct:true`, `particle-spelling` y `script` cuentan como primer intento sin penalidad (nota 3/4); cualquier otro near miss corregido = acierto con pista (nota 2).
- Solo el **primer intento** de cada tarjeta en el turno (fases `learn`/`review`) alimenta FSRS; `recheck` y reintentos nunca tocan la tarjeta. Un error agenda la tarjeta 3–5 ejercicios después y otra vez cerca del final (antes del episodio); máx. 3 reintentos por tarjeta y turno.
- Precisión móvil (últimos 8, mín. 4) < 70 % → no se presentan más nuevos ese turno (`new-paused`), se reemplazan por repasos de reserva.
- Sanguijuela: al 5.º olvido → `leech:true`, `pausedUntil = now + 2 días`, evento `leech`; el siguiente intento lleva `task.leech = { mn, explain, contrast }` (mostrar el post-it antes).
- `|p` se crea (estado `new`, cuenta como vencida) cuando `|r` tiene ≥ 2 aciertos y S ≥ 3 días (`production-unlocked`). Kana `small/special` nunca tienen `|p`.
- Helpers: `dueCount(state, now, cap=12) -> { count, shown, more }` · `nextEpisode(state, content) -> { unit, n, title, character, name, emoji, recap, hook /* gancho pendiente del último episodio leído (del mismo habitual si hay) */, ready, left } | null` · `previewTomorrow(state, content, now) -> { due, shown, more, newItems, episode }` · `applyPlacement(state, content, unitNumber, now, rng?)` y `testOutUnit(state, content, unitId, now, rng?)` (marca `testedOut`, presenta los ítems y siembra `|r` con `seedKnown`) · `dayStart(state, now, content)` (= `meta.applyDayStart`) · `turnSummary(state, now)` · `hourOf(min)` (0 → `'22:00'`, 420 → `'05:00'`; `SHIFT_START_MINUTES = 1320`, `SHIFT_MINUTES = 420`) · `buildExerciseTask(state, content, cardId, kind, { caps, seed, kanaNight })` (arma un tipo concreto fuera de un turno; útil para una galería de prueba) · `runnableKinds(...)` · `setMeta(impl|null)` (tests) · `medianKey(task)`.
- Eventos propios: `turn-start {planned}`, `turn-resumed`, `turn-abandoned`, `turn-finished {summary}`, `turn-empty`, `turn-complete` (no queda tarea: mostrar ticket y llamar `finishTurn`), `stale-submit`, `no-task`, `new-paused`, `furigana-off {itemId, text}`, `leech {itemId, cardId}`, `leech-note {itemId}`, `production-unlocked {itemId}`, `episode-ready {unit, character}`, `unit-done {unit, character?, episode?, testedOut?}`. `finishTurn` agrega los de meta.js.

### Task
```js
Task = { n, of, hour /* '22:00'..'05:00', nunca retrocede */, kind, phase /* intro|learn|recheck|review|retry|dialogue */,
         cardId, itemId, facet /* 'r'|'p' */, unit, isNew, isRetry, who /* charId; nunca 'c:you' */,
         production /* escrito: habilita nota 4 */, sentenceId, leech /* null | { mn, explain, contrast } */, data }
```
`of` puede crecer cuando se agregan reintentos. `who` en `intro` es `c:tencho`.

Piezas comunes de `data`:
- `SentenceView = { id, jp, es, who, tokens: [Token] }`. `Token = { t, r?, furigana:boolean, v?, gloss? /* significado de v */, p?, g?, x? }`; el hueco de `cloze` es `{ blank:true, t:'＿＿', p:boolean }` (la respuesta **no** está en los tokens). `furigana` ya aplica la regla de §7 (ajuste `furigana` + estabilidad > 7 días de la tarjeta `|r` de la palabra); `r` siempre viene para poder espiar al tocar. Las oraciones no tienen espacios: separá los tokens visualmente.
- Opción múltiple: `options: [{ text, itemId?, reading?, furigana? }]` ya mezcladas, `answer` = índice de la única correcta, `answerText` = su texto.
- Escrita: `target = { kana, jp, alts }` (forma exacta para `answer.js checkAnswer(input, target)`), `script: 'h'|'k'` (modo del IME romaji→kana).
- Siempre: `reveal` (respuesta correcta para el feedback), `explain` (una línea: mnemotecnia, nota o 1.ª frase de la explicación gramatical), `speak` (texto a decir si hay voz, en kana; puede ser `null`). Opcionales: `contrast`, `romaji` (`{ kana: romaji }` ayudas para kana no dominados, solo en noches de kana; nunca en tareas de kana), `hint` (para el botón de pista → `hintUsed`).

Por tipo:
| kind | data |
|---|---|
| `intro` | `{ type, id, form, reading, es, explain, speak, example: SentenceView\|null, guess: null\|{ prompt, options, answer }, morae: string[]\|null }` + kana `{ ch, romaji, script, kind, mn, confuse:[{ch,ro}] }` · vocab `{ jp, kana, romaji, pos, note, romajiHints }` · kanji `{ ch, on, kun, layout, parts:[{p,es}], mn, words:[{id,jp,kana,es}] }` · gramática `{ title, pattern, explainFull, contrast }`. `guess` (adivinar antes de ver: préstamos en katakana, kanji con partes) no puntúa. `submit` con cualquier outcome. |
| `mc-meaning` | `{ prompt, options, answer, answerText, reveal, explain, speak, romaji }`. `prompt`: vocab `{ text, reading, furigana, lang:'ja', kind:'word' }` · kana/kanji `{ text, lang:'ja', kind }` · gramática sin oración usable `{ text: pattern, kind:'pattern' }`. Opciones: significados (kana: romaji). |
| `mc-form` | `{ prompt: { text, kind:'romaji'\|'meaning', script? /* kana: 'h'\|'k' */, lang:'es' }, options /* formas japonesas; vocab con reading/furigana */, answer, answerText, reveal, explain, speak, romaji }` |
| `type-kana` | `{ mode:'word'\|'reading'\|'audio', prompt, script, target, reveal, explain, speak }` · `word`: `prompt = { kind:'meaning', text, pos }` · `reading` (kanji `|p`): `prompt = { kind:'reading', text: palabra, highlight: kanji, es }`, `target.jp = target.kana` · `audio` (kana, solo con voz): `prompt = { kind:'audio' }`, se dicta `speak`. |
| `listen-pick` | `{ prompt:{kind:'audio'}, speak, show:'meaning'\|'kana', options, answer, answerText, reveal, explain }` — solo con `caps.voice` y si ese texto se puede decir (`content.canSay`). |
| `pairs` | `{ left:[{ key, text, reading?, furigana? }], right:[{ key, text }], target, rightKind:'meaning'\|'romaji', reveal, explain }` — 5 pares; par correcto = mismo `key` (= itemId). Solo puntúa `target`; los otros 4 son material ya visto. |
| `trucha` | `{ prompt, options, answer, answerText, lookalikes:[itemId], reveal, explain, contrast, speak }` — opciones = la correcta + sus parecidos vistos (`confuse`). Kana `|r`: `prompt` el kana, opciones romaji; kana `|p`: `prompt = { text: romaji, script }`, opciones kana. Una sola correcta: el disfraz es "¿cuál es la etiqueta buena?". |
| `cloze` | `{ sentence: SentenceView, blank, es, input:'choice'\|'type', hint, answerText, reveal, explain, contrast, speak, romaji }` + choice `{ options, answer }` (partículas: otras partículas; verbo conjugado: otras formas del mismo verbo) · type `{ target, script }` (conjugados incluyen alternativas estándar en `alts`). Gramática `|r` siempre choice; `|p` escrito si hay teclado. |
| `translate-pick` | `{ sentence: SentenceView, options /* traducciones */, answer, answerText, reveal, explain, speak, romaji }` |
| `build` | `{ es, chunks:[{ key, text }] /* mezclados */, answer:[keys en orden canónico], accepted:[[texto,...]], acceptedText:[string], sentence: SentenceView, reveal, explain, contrast, speak }` — correcto si `orden.map(text).join('')` está en `acceptedText` (los `alts` de los datos ya incluidos). |
| `conjugate` | `{ word:{ id, jp, kana, pos, es, furigana }, form:{ id, es, note }, input:'type'\|'choice', answerText, reveal, explain, example: SentenceView\|null, speak }` + type `{ target:{ kana, jp, alts /* conjugateAlts + conjugateWrittenAlts */ }, script }` · choice `{ options, answer }`. Nunca se genera si `conjugate()` da `null`. |
| `kanji-parts` | `{ kanji, es, layout:'lr'\|'tb'\|'enc', slots:['left','right']\|['left','middle','right']\|['top','bottom']\|['top','middle','bottom']\|['outer','inner'], parts:[{ key, p, es }] /* mezcladas, incluye hasta 2 partes ajenas */, answer:[key por slot], reveal, explain }` |
| `dialogue` | `{ unit, n, title, character, name, recap, hook, lines:[ { who, name, sentence: SentenceView, speak } \| { narr } ] /* en orden */, questions:[{ q, options, answer }], romaji }` — no toca FSRS; al enviarlo la noche queda completa. |

### Política de selección de ejercicio
Por tarjeta: tabla `tipo|faceta × madurez` (`early`: sin repaso exitoso o S < 4 d; `mid`: S < 21 d; `mature`) con pesos; el motor descarta lo que no puede correr (sin voz → sin audio; sin teclado → sin escritura, `cloze`/`conjugate` pasan a opciones; oraciones solo con todo visto; `build` solo con datos `build`; `kanji-parts` solo con `layout` lr/tb/enc y 2–3 partes; `trucha` solo con parecidos ya vistos; `conjugate` solo si la forma existe), evita repetir el tipo del repaso anterior de esa tarjeta (`card.lk`) y los ya usados en el turno, y evita un tercer ejercicio seguido del mismo tipo. Las tempranas se apoyan en reconocimiento (`mc-meaning`, `mc-form`, `cloze` con opciones, `build`); las maduras pasan a producción (`type-kana`, `cloze` escrito, `conjugate`, `translate-pick`, audio). Inmediatamente después de un `intro` siempre va el reconocimiento básico (`mc-meaning`; gramática: `cloze` con opciones). Gramática: cada repaso usa una oración usable distinta de la última (`card.ls`) y de las ya usadas en el turno.

### Ajuste de ritmo y sinónimos (aditivo; donde contradice lo anterior, manda esto)
**Turno.** `size` (ajuste `turnSize`, 14) cuenta ejercicios puntuados: los `intro` van aparte. Con material nuevo disponible: repasos ≤ 50 % (`DUE_SHARE`), nuevos ≤ `round(size × 0.43)` (`NEW_PER_TURN_SHARE`, ≈ 6) y nunca relleno con tarjetas no vencidas; sin nuevos, el turno se completa con práctica. Tope diario por defecto **12**; `NEW_PER_DAY_OPTIONS = [6, 12, 18, 24]` (store.js; 5/10/15/20 siguen siendo válidos). Siguen: precisión < 70 % corta nuevos (cada intro cortado se reemplaza por 1 repaso de reserva) y regla de atraso, ahora medida en **ejercicios** (`backlog` = vencidos agrupados en tableros) > 2× `size`.
**Fases nuevas** (`Task.phase`, `slot.phase`); `recheck` ya no se agenda.
- `batch`: tras los `intro` de una mini-tanda (3–4), un tablero `pairs` compartido con esos ítems. `Task.cardId = itemId = null`, `Task.items = [itemId]`. Cuenta en el turno (aciertos/racha), nunca en FSRS, sin reintentos. Después, cada ítem tiene su chequeo individual (`learn`, primer repaso FSRS) más adelante en el turno.
- `review-pairs`: 3–5 tarjetas `|r` vencidas y jóvenes (S < 21 d, sin sanguijuela; kana con kana, palabras/kanji con palabras/kanji) en un solo tablero `pairs` (máx. 2 tableros por grupo y turno). `Task.cardId = itemId = null`, `Task.items = [itemId]`, `Task.cards = [cardId]` (mismo orden). **Enviá `outcome.missed = [itemId]`** (pares que el jugador erró al menos una vez): cada tarjeta recibe nota 1 si está en `missed`, si no 3 (sin `missed`: `correct` → 3 a todas, si no 2); las erradas vuelven como reintento. Si el tablero no se puede armar, sus tarjetas se repasan una por una. `turnSummary.reviews` cuenta cada tarjeta.
- `pairs` (ambas fases) agrega `data.targets: [itemId]` (todos los pares que puntúan) y tiene 3–5 pares; ningún par del tablero comparte glosa con otro.
**Tarjetas.** Campo nuevo `seeded:true` (ubicación/test-out): vencen repartidas en 1–60 días (`SEED_SPREAD_DAYS`), máx. 4 por turno (`SEEDED_PER_TURN`), no cuentan para el atraso; se borra al primer repaso. `|p` recién desbloqueada vence desde el día de juego siguiente; máx. 3 sin repasar por turno con nuevos (`FRESH_PER_TURN`), tampoco cuenta para el atraso. `dueCount(...)` agrega `seeded` (las sembradas no entran en `count`). `composeTurn` agrega `seededDue`, `freshDue`, `backlog`, `reviewed`. scheduler.js exporta también `planBatches(newIds, content) -> [{ ids, pairs, cost }]`, `packReviews(state, content, list, budget)`, `backlogSlots`, `DUE_SHARE`, `NEW_PER_TURN_SHARE`, `SEEDED_PER_TURN`, `FRESH_PER_TURN`, `REVIEW_PAIRS_MIN/MAX/MAX_S`.
**Convenciones de datos.** content.js exporta:
- `stripDeco(jp)`: quita el `〜`/`～` inicial. Nunca se escribe el guion: `target.jp` y `alts` vienen sin él.
- `conjBase(item) -> { jp, kana, pos, suru, label, labelKana } | null`: sustantivos `pos:"vs"` se conjugan con する agregado. En `conjugate`, `data.word.jp/kana` son la etiqueta para mostrar (「べんきょう（する）」) y `data.word.base = { jp, kana }` la forma de diccionario real.
- Tokens partidos (raíz `v` + terminación `g`, p. ej. 行き + ます): `conjForms` agrega `stem: índice del token raíz`; el `cloze` deja la raíz a la vista y blanquea solo la terminación (opciones y `alts` = terminaciones). La escritura en un solo token sigue igual.
- `particleConflict(a, b)`: grupos que nunca se ofrecen juntos en un cloze de partícula (は/が/も, に/へ, から/ので, が/けど, と/や, ね/よ). Con menos de 2 distractores el motor elige otro tipo.
- `sentenceUsable(s, seen, except, sameNight?)`, `usableSentences(..., { sameNight })`: para probar la gramática X, otra gramática aún no presentada vale si es de la misma noche que X (se prefieren oraciones con todo presentado). `sentence.gramUnits = { grammarId: unitId }`.
**Sinónimos.** `glossesOverlap(a, b)` (glosas normalizadas iguales o una contenida en la otra como palabras enteras) y `sharesGloss(content, a, b)`. Ningún distractor (formas japonesas para un prompt en español, significados para un prompt japonés, kanji, tablero `pairs`) comparte glosa con la respuesta; `translate-pick` descarta opciones que solo difieren en orden o puntuación. `Content.synonyms = { itemId: [itemId] }` (vocab/kanji del curso con glosa compartida) y `Content.cues = { itemId: { text, needed, level } }`.
- Todo prompt en español de una palabra/kanji (`mc-form`, `type-kana` modo `word`, `conjugate`, `trucha` de kanji) trae en `data.prompt`: `cue` (**texto listo para mostrar**: todas las glosas y, si otra palabra del curso comparte glosa, la `note` corta, la categoría — "adjetivo", "partícula"… — o «lo de la noche "título"», lo mínimo que la distingue) y `disambiguated: boolean`. Mostrá `cue` en vez de `text`. El `hint` del `cloze` de vocabulario también usa `cue`.
- Producción escrita (`type-kana` modo `word`, `cloze` escrito de vocabulario): `data.synonyms = [{ id, kana, jp, alts }]` y `data.synonymHint`. Cuando `checkAnswer` diga que está mal, llamá `checkSynonym(task, input) -> null | { near:'synonym', itemId, message }` (engine.js). Si devuelve algo, tratalo como un near miss: mostrá `message` ("También significa eso; acá busco otra palabra: … empieza con «…»"), dejá reintentar sin penalidad y, al acertar, enviá `submit` con `nearMiss: 'synonym'` (cuenta como primer intento, igual que `particle-spelling`/`script`).
**Kanji.** `kanji.lookalikes = [{ ch, id|null }]` sale de `confuse` (acepta `"j:犬"` o `"犬"`; `id` es `null` si el glifo no es del curso). `trucha` de kanji: prompt en español (`cue`), opciones = el kanji + sus parecidos (glifos sueltos sirven; `options[i].itemId` puede ser `null`), `lookalikes: [id o glifo]`. `mc-form` de kanji pone primero hasta 2 parecidos; `mc-meaning` prefiere parecidos del curso ya vistos. `kanji-parts` solo con ≥ 2 partes (los `layout:"single"` nunca). `Content.kanjiWords = { kanjiId: [{ id, jp, kana, es, unit }] }`: todas las palabras del curso cuyo `jp` contiene el kanji, en orden de curso; filtrá por `state.seen` para "también en: …".
**Otros.** Los `intro` no cuentan para la regla de "no tres seguidos del mismo tipo". El primer reintento vuelve 3–5 ejercicios después.

### Dosificación sin pared (aditivo; donde contradice lo anterior, manda esto)
**Qué cambió.** Se fue la regla binaria "atraso > 2× `size` ⇒ ningún nuevo" (`BACKLOG_FACTOR` se sigue exportando pero ya no se usa). Los nuevos por turno salen de un ritmo que mira la carga de repasos prevista contra el ritmo real del jugador: quien juega un turno por día recibe algo nuevo prácticamente en cada turno, para siempre; quien juega 2–3 avanza proporcionalmente más rápido; nadie se encuentra con semanas de solo repaso. La forma del guardado **no** cambió (no hay migración): `due` de las tarjetas simplemente cae en otros días.

**scheduler.js**
- `PACING` (objeto sellado; valores ajustables en tests/experimentos, claves fijas): `{ horizonDays: 7, windowDays: 14, backlogWeight: 0.3, low: 0.5, high: 1.35, maxNewShare: 0.36, minNew: 1, finishBonus: 2, flexMax: 6, flexStep: 3 }`.
- `turnsPerDay(state, now) -> number` — turnos por día de juego en los últimos `windowDays` días (desde el primero jugado; lee `meta.days[k].turns`), acotado a 0.5–4; sin historial = 1.
- `pacing(state, content, now, size?, { backlog }?) -> { perTurn, load, forecast, backlog, capacity, turnsPerDay, flex }`:
  `forecast` = ejercicios que vencen en los próximos 7 días, vencidos incluidos (uno por ítem; `|r` joven que entra en tablero cuenta 1/5); `backlog` = ejercicios vencidos ya (tableros = 1);
  `load = (forecast + backlog) / (7 × turnsPerDay × size) + 0.3 × backlog / (turnsPerDay × size)`;
  `perTurn` = `round(size × 0.36)` (14 → 5, 8 → 3, 20 → 7) con `load ≤ 0.5`, bajando lineal hasta **1** con `load ≥ 1.35`; nunca menos de 1;
  `flex = clamp(round((backlog − size/2) / 3), 0, 6)` ejercicios de repaso extra para este turno.
- `composeTurn` agrega `pace` (lo anterior) y `postpone: [{ cardId, due }]`. Nuevos del turno = `min(tope diario restante, round(size × 0.43), pace.perTurn, pendientes)`; si a la noche le quedan ≤ `perTurn + 2` ítems entran todos (tope 0.43) para que el episodio llegue en ese turno. Con nuevos disponibles, **al menos 1 por turno** (salvo tope diario, modo `review` o noche sin pendientes). Los repasos ocupan hasta `size + flex` ejercicios puntuados (el `flex` nunca agrega nuevos). La primera mini-tanda de nuevos va al principio (tras un repaso de calentamiento) para que la regla de precisión < 70 % no la corte antes de empezar.
- Desborde amable: `postponeOverflow(state, content, now, itemIds) -> [{ cardId, due }]` (puro). Para los ítems vencidos que no entraron en el turno (solo modo `normal`), las tarjetas maduras (`s ≥ POSTPONE_MIN_S = 21`, no sanguijuela) cuyo recuerdo sigue ≥ `POSTPONE_MIN_R = 0.8` al menos un día más pasan a vencer 1–`POSTPONE_MAX_DAYS = 5` días de juego después (repartidas por hash de tarjeta y día). `startTurn` lo aplica (solo cambia `due`). El resto sigue vencido y entra lo más olvidable primero.
- `backlogSlots` da el mismo número que antes, sin armar los tableros (más rápido).

**srs.js**
- `MATURE_S = 21`, `MATURE_RETENTION = 0.87`, `retentionFor(card) -> 0.87 | 0.9` — retención deseada del próximo intervalo: 0.87 si la tarjeta ya era madura (`state:'review'`, `s ≥ 21`) antes del repaso.
- `balanceRange(days) -> [lo, hi] | null` — días enteros donde puede caer un intervalo para repartir la carga: `< 3` días → `null`; `< 7` → −15 %…+7.5 %; `< 20` → −10 %…+5 %; resto −8 %…+4 %.

**engine.js**
- Cada éxito (nota ≥ 2) con intervalo ≥ 3 días vence a las 04:00 del día de juego menos cargado de `balanceRange` (empate: el más cercano al intervalo FSRS).
- Facetas acopladas: un acierto de `|p` aplica además un repaso nota 3 (con `retentionFor`) a la `|r` del ítem si ésta no se repasó hace menos de `COUPLE_MIN_DAYS = 1` día, no se puntuó en el turno y no es sanguijuela/pausada; su `due` nunca se adelanta. No cuenta en `turnSummary.reviews`.
- Turnos de ~5 minutos: no se agregan reintentos cuando los ejercicios puntuados hechos + pendientes llegan a `size + TURN_TASK_ROOM` (`TURN_TASK_ROOM = 8`; con 14 → 22). Un turno de vuelta tras días sin jugar tiene el tamaño de siempre.
- `previewTomorrow(...)` agrega `newPerTurn` (lo que traerá un turno mañana al ritmo actual; ≥ 1 si quedan ítems y tope); `newItems` sigue siendo el máximo del tope diario.
- Reloj del turno: 22:00 → 05:00 (`SHIFT_START_MINUTES = 1320`, `SHIFT_MINUTES = 420`; `hourOf(0) = '22:00'`, `hourOf(420) = '05:00'`), avanza con cada tarea y termina a las 05:00.

**Para la interfaz.** No hace falta nada para que funcione. Sugerencias: mostrar `previewTomorrow().newPerTurn` ("mañana: 2 palabras nuevas y el episodio de …") en vez de `newItems`; seguir sin mostrar el atraso como número (`dueCount` ya tope 12; las maduras que esperan no aparecen como vencidas). Los textos con 23:00 de la UI (p. ej. `docs/UI-KIT.md`, `docs/ART-DIRECTION.md`) pasan a 22:00.

**Medido** (curso real, aprendiz con memoria oculta de `tests/helpers/sim.mjs`, 120 días; ver `tests/pacing.test.mjs` y `tests/pacing-2.test.mjs`): ningún turno sin nuevos tras la primera semana; tareas por turno promedio 19–21, máx. 24; atraso máx. 22–31 ejercicios con un turno por día; recuerdo en repasos reales a ≤ 2.2 puntos del motor anterior.

#### Noche piloto, palabras legibles primero y alivio del piso (aditivo)
- **Noche piloto** (`scheduler.js`): mientras ninguna noche está terminada y la frontera es la noche 1, `composeTurn` la presenta en **dos turnos como máximo**: la mitad redondeada hacia arriba ahora (15 → 8), el resto y el episodio en el turno siguiente (si quedan ≤ `PILOT_SECOND_MAX = 9`, entran todos). Ignora el tope diario y el ritmo; las presentaciones piloto **no** suman en `meta.newToday` (un tercer turno el mismo día sigue recibiendo nuevos). Un turno piloto se completa hasta `PILOT_MIN_TASKS = 14` ejercicios puntuados con chequeos del mismo turno de sus ítems nuevos (fase `'recheck'`, `isNew: true`, no tocan FSRS); sus reintentos paran en `size + PILOT_TASK_ROOM` (`engine.js`, 6). `composeTurn` agrega `pilot: boolean`; `state.turn.pilot` igual. La regla de precisión < 70 % sigue pudiendo cortar nuevos también aquí (lo cortado y el episodio llegan un turno después).
- **Palabras legibles primero** (`content.js`, solo noches que enseñan kana): los kana van en el orden del archivo en grupos `kanaGroups(n)` (≤ 3, parejos, mayores primero: 7 → 3 2 2, que coinciden con las mini-tandas de 4 del primer turno); después de cada grupo entran, en orden de archivo, las palabras de la noche cuya lectura ya se puede leer con los kana vistos (noches anteriores + los recién presentados); las demás esperan. `readingKana(items, reading) -> [kanaId]` (exportada) cuenta ー, kana pequeños, っ, dakuten y los yōon enseñados como ítems propios. Kanji y gramática se ubican como antes. El orden se deriva al cargar (el guardado guarda ids): una partida a mitad de noche con el orden viejo sigue con lo que falta, sin repetir ni saltear (test en `tests/pilot.test.mjs`).
- **Alivio del piso**: `PACING.reliefOn = 2`, `PACING.reliefOff = 1.5` (días de juego propio: `backlog / (turnsPerDay × size)`). Por encima de `reliefOn` el piso pasa a **un nuevo cada dos turnos** (alterna por la paridad de los turnos jugados en `meta.days`: par → 1, impar → 0) hasta que la pila baja de `reliefOff`. `pacing()` agrega `relief: boolean` y `pileDays`; `perTurn` puede ser 0 en un turno de alivio. El motor guarda la histéresis en `state.meta.paceRelief` (booleano, opcional; guardados viejos sin el campo = sin alivio). El episodio de una noche con todos sus ítems presentados nunca se demora. `state.turn.pace = { perTurn, relief, flex }` queda disponible por si la UI quiere decir "hoy repasamos" sin mostrar números.
- **Medido** (mismas corridas de 120 días): primeros turnos 8 nuevos/14 tareas → 7/15 + episodio → 5/7; noches a día 60: bueno 8 (1/día) y 15 (2/día), mixto 7 y 12; atraso máx. 22 / 38 (1/día), 47 / 75 (2/día). Pila a 600 días con 1 turno/día, sin → con alivio: mixto 88 → 28 (máx. 106 → 47), débil (0.55–0.75) 590 → 276, a cambio de 742 → 637 y 685 → 374 ítems presentados.
