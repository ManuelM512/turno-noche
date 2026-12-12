# Brief for unit writers — "Turno Noche"

You are writing the teaching content of one or more units ("noches") of a game that teaches Japanese to a Spanish-speaking adult (Río de la Plata Spanish, "vos"). The player works the night shift at ヨルマート, a neighbourhood convenience store in Tokyo; recurring customers bring the topics of life. Your unit is what the learner will actually study, so every Japanese sentence must be correct and natural, every reading right, and every explanation true. A learner cannot tell a wrong example from a right one — they will simply learn it.

## Inputs
- `docs/SPEC.md` §4 — the exact file format. Read it.
- `node content-src/avail.mjs uNN` — prints your unit's syllabus entry (fixed: ids, words, kanji, grammar, episode beat, author notes) and everything taught in earlier units (kana, kanji, grammar, vocabulary). Run it and read all of it before writing.
- `data/units/uNN.json` — currently a skeleton marked `"_stub": true`. You replace it with the finished unit (remove `_stub`).
- `data/characters.json` — the cast. The player is `c:you`.
- `node tools/validate.mjs uNN` — the gate. Your unit must end with **0 errors**; read every warning and fix the ones that point to a real gap.

## What the finished unit contains
1. **Header**: `id, n, level, title, theme, character, intro` copied from the syllabus; `kana` as ids (`"k:あ"`) for units that teach kana — the skeleton already has them, keep them as they are.
2. **vocab**: every word of the syllabus entry, same order, `id = "v:" + jp`, with `jp, kana, es, pos` unchanged. You may add a one-line Spanish `note` where a learner needs it (register, a false friend, when it is used, irregularity). If you are convinced a syllabus reading, meaning or part of speech is wrong, keep the id, fix the field, and say so in your report.
3. **kanji** (if the unit teaches any), for each: `id, ch, es` (1–3 meanings), `on` (katakana) and `kun` (hiragana, okurigana after a dot is not needed) limited to the readings a learner at this level meets, `layout` (`lr` left-right, `tb` top-bottom, `enc` enclosure, `single` indivisible), `parts` in reading order as `{p, es}` (for `single`, one part: the character itself with what it depicts), `mn` — a Spanish mnemonic of one or two sentences that ties the visible parts to the meaning (and to a reading when that comes naturally), and `words`: ids of words taught in this unit or earlier that are written with it. Optional `confuse`: ids of look-alike kanji already taught.
4. **grammar** (if any), for each point: `id, title, pattern` from the syllabus, plus `explain` — 2 to 4 Spanish sentences in the voice of 店長 (warm, concrete, no linguistic jargon): what it does, when you use it, and the typical mistake a Spanish speaker makes — and optionally `contrast`: what it is confused with and how to tell them apart.
5. **sentences** — the core of the unit.
   - N5/N4 units: 14 to 18 sentences. Kana units: 4 to 8 short utterances.
   - Every grammar point of the unit is the focus (`g`) of at least 4 sentences. Every word of the unit appears in at least one sentence where that is at all natural.
   - **i+1 rule**: use only words taught in this unit or earlier, only grammar taught in this unit or earlier, only kana taught so far, and write a word with kanji only if all its kanji have been taught (otherwise use the kana spelling the vocabulary entry uses). Proper names of the cast are allowed. Recycle earlier vocabulary on purpose — the learner needs to meet it again.
   - **One utterance per entry.** A sentence entry is one sentence (two only when the second is a short set phrase, as in 「ゆきです。よろしくおねがいします。」). Never three. No spaces inside `jp` — Japanese is written without them and the game adds its own visual spacing.
   - **Cast.** Only characters who have already appeared may speak or be mentioned: avail.mjs prints the cast available to your unit. The player is `c:you`. Write cast names in kana (たなかさん, もりさん, さとうさん, ゆきさん) unless every kanji of the name has already been taught; names in katakana (ケンくん, ルシアさん, ヨルマート) can only be written once their katakana has been taught — before that, do not name them in Japanese at all (narration can). Name tokens are left unmarked.
   - **Never force a word in.** If the grammar available cannot carry a word naturally, leave that word without a sentence and list it in your report; a marginal sentence is worse than a missing one. The same goes for grammar: if a native speaker would find the sentence odd, write a different one.
   - **Spanish for the player is gender-neutral.** We do not know the player's gender: avoid adjectives that force it ("Mucho gusto" instead of "Encantado", "Te doy la bienvenida" instead of "Bienvenido") and never write forms with a slash such as "empleado/a" — rephrase ("trabajo en la tienda").
   - Real things people say in and around a konbini at night and in these characters' lives. No textbook absurdities. Vary speakers (`who`), sentence types (statement, question, request, reaction) and length. Keep each character's register (see `speech` in characters.json and your author notes).
   - In kana units no grammar has been taught, so sentences are one- or two-word utterances made only of taught words and set phrases (「いいえ。」「ここ？」「あかい！」, or a bare adjective + noun such as 「いいこえ。」) — that is natural Japanese; do not smuggle in particles or です before they are taught. Because every spoken line of the episode must be one of the unit's sentences, kana units may go up to 10 sentences.
   - `es`: a natural Spanish translation (not word-for-word), rioplatense where it shows (vos, acá).
   - `tokens`: split so that concatenating every `t` gives exactly `jp`. Content words carry `v` (the id of the dictionary-form entry, also for inflected forms: 食べます → `{"t":"食べます","r":"たべます","v":"v:食べる"}`), particles `p: true`, punctuation `x: true` (a punctuation token carries nothing else); any token containing kanji carries its hiragana reading `r`; a token that IS the grammar point being practised carries `g` (this is the token the game will blank out, so choose it well: the particle, the ending, the auxiliary). Leave unmarked only names, inflectional endings split off on purpose, and auxiliaries that have no vocabulary entry.
   - `build` on 5 to 8 sentences that have one clearly natural order (3–7 chunks, each chunk a meaningful phrase — noun+particle together; chunks contain no punctuation and concatenate to `jp` minus its punctuation); list in `alts` any other order that is equally natural, and do not offer `build` for sentences whose order is free.
6. **dialogue** — the unit's episode of this character's serialized story. `title`; `lines`: 6 to 10 entries mixing spoken lines `{who, s}` (s = a sentence id of THIS unit, so write the episode's lines as sentences of the unit) and short Spanish narration `{narr}` that carries what the Japanese cannot yet say (in early units narration does most of the telling; by late N5 it should be rare); `recap` (one Spanish line on this character's previous episode; omit on their first); `hook` (the open thread for their next episode — take it from the syllabus `episode`, sharpen it if you can); `questions`: 2–3 comprehension questions in Spanish with 3 options and `answer` index, answerable only by having understood the Japanese lines. The episode follows the syllabus `beat`, continues the earlier episodes printed by avail.mjs, and must be small, warm and adult — no melodrama, no jokes at a character's expense.

## Quality checks before you finish
- Re-read every Japanese sentence as a native reader would. Particles, verb forms, counters, readings, long vowels, small っ. Would a real person say this here?
- Readings in tokens match the vocabulary readings (and the right reading in context: 何 なに/なん, 日 ひ/にち/か, 人 ひと/じん/にん, numbers with counters).
- Verbs carry the right class in the vocabulary (godan る-verbs!).
- No Spanish gloss shared by two words of the unit (it would make a multiple-choice question ambiguous) — differentiate them with a parenthesis.
- `node tools/validate.mjs uNN` → 0 errors.

## Rules of the workshop
Write only your own `data/units/uNN.json` files. Do not edit the syllabus, the validator, other units or any other file. No git commands, no npm, no downloads, no network. If the validator seems wrong, do not work around it by distorting the Japanese — report it.

## Report (under 200 words per unit)
Validator result (errors/warnings and why any warning remains), counts (sentences, build, dialogue lines), anything in the syllabus you corrected or doubt, and the three sentences you are least sure are natural, with why.

## Lessons from the review of the first 39 nights (read these; every one was a real mistake)
- **Recap** must retell the *previous episode of this unit's character* (avail.mjs prints it), not some other night. **Hook** must set up what the syllabus says comes next.
- **Facts stay fixed across nights.** If `content-src/STORY-BIBLE.md` exists, read it and obey it (names, ages, places, times, who knows what). Tanaka's last train leaves at 0:15; Yuki works Saturdays; the daughter is ミカ, the grandson ハルト, the tea-house owner ハナ (names in katakana, as unmarked tokens).
- **Spanish register:** characters address the player with *vos*; the player as clerk addresses customers with *usted*; children and friends use *vos*. "El onigiri" (masculine), "la birome". No slashes, no gendered forms about the player.
- **The Spanish says what the Japanese says** — nothing added ("entre otras cosas", "tan", "todo"), nothing dropped. すき is "gustar", not "encantar".
- **The first gloss of a word is the meaning this unit uses**, and it must not be identical to the first gloss of a different word already in the course (add a short parenthetical to tell them apart: "mañana (el día siguiente)").
- **Do not use a form before it is taught** because it "sounds natural": no て-connective, no plain form before と思う/でしょう, no んです, no adjective + です, until avail.mjs shows that grammar. Reword or pick another sentence.
- **No word that was never taught may carry meaning** — an unmarked token is only for names and inflection endings.
- **Counters:** bottles and long things 本, flat things まい, small things こ, people 人, general つ; check the reading in context.
- **Particles of time/place:** に for a point in time, から/まで for spans (はたらく, べんきょうする take から…まで or で, not a bare に); ぜんぶで for totals.
- **Photos on the counter are この人**, not あの人; do not call your own relatives おじいさん/おにいさん when identifying them (あに, あね, そふ if taught).
- **A customer does not order the clerk around or insult the shop; the manager does not call the employee あなた.** Drop the pronoun.
- **Contrast with が/けど needs an actual contrast** between the two clauses; tenses in the two clauses must agree with the story.
- **Kanji `parts`** must be pieces really visible in the printed character (電 = 雨 over 申-with-a-hook, not 田). When unsure, use `layout: "single"`.
- **Mnemonics and explanations never state false facts** (no invented readings, no "sounds identical" when it does not).
- When the player reads something aloud (a card, a label, a page), a narration line says so first.
- Files use 1-space JSON indentation with a trailing newline; keep it.

## Nights at N4 level (u40 onward)
- The learner now reads all kana and about a hundred kanji. Write every word with the kanji the course has taught so far (the vocabulary `jp` field is authoritative: use exactly that spelling in sentences); never use a kanji that has not been taught — write that word in kana.
- Sentences may be a little longer (up to about 20–25 characters, two clauses) and the dialogue may be richer (8–12 lines), but i+1 still holds: one new thing per sentence.
- Registers now matter: polite (です／ます) between clerk and customers, plain between friends and from adults to the child, humble/honorific only where the unit teaches it. タオ (c:tao, the new part-timer, a Vietnamese student) speaks careful, slightly over-polite Japanese and makes the kind of mistakes a good learner makes only when the unit's grammar point is about that mistake — and then someone corrects her kindly.
- This is the second season: each regular's arc continues from where the first ended (avail.mjs prints the earlier episodes). The player is now the trusted night clerk, not the newcomer.

## Nights at N3 level (u65 onward — third season)
- The learner reads all kana and about 280 kanji, and each night adds 9–10 more. As before, the vocabulary `jp` field is authoritative: use exactly that spelling, and never a kanji the course has not taught by your night (write that word in kana).
- **Size.** 18 to 22 sentences. Every grammar point is the focus (`g`) of at least 4 sentences; every word of the night appears in at least one sentence where that is natural (several words per sentence is normal now). Sentences may run to about 30–35 characters and two or three clauses, but i+1 still holds: one new thing per sentence, the rest recycled. `build` on 6 to 8 sentences. Dialogue 8 to 12 lines, with narration rare.
- **Recycle on purpose.** Use kanji and words from the earlier nights of this season in every unit, and bring back N4 grammar constantly: this season is where it becomes automatic.
- **Registers are the subject now.** Polite between clerk and customers; plain between friends and to the child; workplace keigo (尊敬語 for the other person, 謙譲語 for oneself, 丁寧語) when the night teaches it or has taught it. みおさん (c:mio, 22, the new trainee) speaks too casually and too fast, with dry humour; when she gets a register wrong it is because the night's grammar is about that, and the player corrects her kindly, in private. The player is now the one who teaches: explanations (`explain`) may be voiced as what you would tell Mio, still warm and concrete, without linguistic jargon.
- **N3 grammar is about nuance, so say the nuance.** For each point, `explain` must state what it adds that the nearest earlier point does not (e.g. ようになる vs なる, わけだ vs はずだ, せいで vs おかげで vs ために, ばかり vs だけ, うちに vs あいだに), and `contrast` is expected, not optional. Example sentences must make the nuance visible: a sentence that would be equally fine with the older, simpler form is a weak example.
- **Two regulars may share an episode** when the syllabus says so: keep each one's register towards the other (an elder to a student, a student to an elder, either to the clerk).
- **Sensitive topics** (illness, a child who stops going to school, visas, money, ageing) are told plainly and kindly, from the counter: no diagnoses invented beyond what the syllabus beat says, no advice presented as medical or legal fact, no pity.
- Kanji entries: with more complex characters, `parts` must still be pieces a learner can see in the printed form; prefer components already taught as kanji, and reuse the same Spanish name for a component every time it appears (check how earlier units named it). When a character does not split cleanly, use `layout: "single"`.
