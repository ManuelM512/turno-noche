# Writing a night of season 3 (N3) — how to proceed

You write finished teaching units ("noches") for "Turno Noche", a game that teaches Japanese to a Spanish-speaking adult (Río de la Plata Spanish). Everything a learner memorises comes from your file, so a wrong reading, an unnatural sentence or a false explanation is learnt as truth. Accuracy and naturalness matter more than speed.

## Read, in this order
1. `content-src/WRITER-BRIEF.md` — all of it, including "Lessons from the review…", "Nights at N4 level" and **"Nights at N3 level"** (the rules for your nights).
2. `docs/SPEC.md` §4 — the exact file format.
3. `content-src/STORY-BIBLE.md` — the section `# Temporada 3 (noches 65–99)` in full, and from the earlier sections whatever concerns the characters of your nights. Facts are fixed.
4. `node content-src/avail.mjs uNN` for each of your nights — your syllabus entry (fixed ids, words, kanji, grammar, episode beat, author notes) and everything taught before. It is long: redirect it to a file under the folder named in your task and read it in parts; search it rather than guess whenever you need to know whether a word or a grammar point has been taught.
5. One finished night as a model of format and tone: `data/units/u62.json` (read it whole once).

## Then, one night at a time
- Replace the skeleton `data/units/uNN.json` (remove `_stub`). Write the file in pieces if that is easier (a small node script that assembles vocab + kanji + grammar + sentences + dialogue is fine; delete your scripts at the end), but the result is one JSON file.
- `vocab`: copy the syllabus entries as they are (ids `v:` + jp). Correct a reading, gloss or part of speech only if you are sure it is wrong, and say so in your report.
- `kanji`: 10 new characters. For each: meanings, the on/kun readings a learner at this level meets, `layout`, `parts` that are really visible in the printed character (reuse the Spanish names earlier nights gave to the same component: search `data/units/*.json` for the component), a mnemonic in Spanish that links the parts to the meaning without stating anything false, and `words` (ids of vocabulary that use it, from this or earlier nights).
- `grammar`: for each point, `explain` (what it adds, when it is used, the typical mistake of a Spanish speaker) and `contrast` with the nearest earlier point (name it; the author notes cite the night).
- `sentences`: 18 to 22. Every grammar point is the focus of at least 4; every word of the night appears in a sentence where that is natural; N4 and earlier N3 material comes back constantly. Only words, kanji and grammar already taught (search your avail file!). Tokens must concatenate exactly to `jp`.
- `dialogue`: the night's episode, built from sentences of this night, following the syllabus beat; `recap` retells the previous episode of this night's character (the bible lists each thread night by night; for a first appearance this season, the character's last episode of season 2); `hook` sets up what the syllabus says comes next; 2 to 3 comprehension questions.
- `node tools/validate.mjs uNN` must end with **0 errors**. Read every warning: fix those that point to a real gap (a word with no sentence that could naturally have one, a grammar point with fewer than 4 sentences).
- Before you finish each night, re-read every Japanese sentence as a native speaker would and every Spanish line as a rioplatense reader would.

## Rules of the workshop
Write only your own `data/units/uNN.json` files (and scratch files under the folder named in your task, which you delete at the end). Do not edit the syllabus, the validator, other nights or any other file. No git, no npm, no network, no downloads. If the validator seems wrong, do not distort the Japanese to satisfy it — report it.

## Report (under 200 words per night)
Validator result (errors/warnings and why any warning remains); counts (sentences, build, dialogue lines); syllabus corrections or doubts; the three sentences you are least sure are natural, and why.

## Mistakes found in the review of the first nights of this season (do not repeat them)
- **Connection forms**: a な-adjective or noun needs its linker before わけ, はず, のに, ので, せい, おかげ, くせに, うえに, わりに… (だめ**な**わけではない, not だめわけではない). Re-check every such join.
- **A pattern must cover its own examples**: if the examples use plain だ (何番だっけ), the `pattern` and `explain` cannot say "past only".
- **Use a verb only in a meaning that was taught** (かかる was taught as "tardar": do not use it for cost; 売る is "vender", not "cobrar en la caja"). When no taught word says it, say something else that is true and natural.
- **この／その／あの** are words (`v:この`…), never particles; an auxiliary (〜てみる, 〜ておく) does not point to the full verb's entry (follow how earlier nights tokenised it).
- **みおさん** speaks です／ます to the player and to customers, fast and dry; her slips into ため口 happen only where the night's grammar or beat is about it, and someone corrects her. 〜っす and マジ are not taught: do not use them.
- **Notes and mnemonics state nothing false or empty** ("sin rendaku" on a syllable that cannot voice; "lectura especial" on a regular reading).
- A phrase taught only as part of a grammar pattern (〜てもらえるとたすかります) is tagged as one token of that pattern, not as an untaught free word.
- **みおさん calls the player せんぱい**, never あなた (nobody at work calls a senior あなた). Ken's friend is written そうた君 (name in kana, suffix 君 once it is taught in u67), like ケン君.
- **Spell every word as its vocabulary entry spells it** — also when you would normally write the kanji (おもう, しる, つかう are entries in kana: おもった, しって) and the other way round (来る, 見る, 行く are entries with kanji: 来ない, 見た, 行きません). `node tools/check-spelling.mjs uNN` lists the mismatches; auxiliaries after て (〜てみる, 〜てくる, 〜ていく) stay in kana and carry no `v`.
- Readings of number + counter in a token are the real ones (一ページ目 いっページめ, 二十日 はつか, 一年 いちねん).
- 〜てあげる about a favour done to an elder or a customer sounds self-congratulatory: avoid it.
