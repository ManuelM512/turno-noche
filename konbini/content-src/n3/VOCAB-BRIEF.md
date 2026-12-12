# Brief for vocabulary writers — season 3 (N3) of "Turno Noche"

The season plan (`content-src/n3/spine.json`) lists, for each night, the written forms of the words it teaches (`words`). You turn those lists into dictionary entries that a Spanish-speaking adult (Río de la Plata Spanish) will learn from. A wrong reading or a sloppy gloss is learnt as if it were right, so precision matters more than speed.

## What you write
For each of your nights, one file `content-src/n3/vocab/uNN.json`: a JSON array, in the same order as the spine's `words`, of
```
{ "jp": "経験", "kana": "けいけん", "es": ["experiencia"], "pos": "vs", "note": "optional, one Spanish line" }
```
- `jp`: exactly the written form of the plan.
- `kana`: the reading in kana (hiragana; katakana words keep katakana). Check every compound: on/kun mixes, rendaku, small っ, long vowels, irregular readings. If a word has two common readings, give the one that matches the meaning you gloss and mention the other in `note`.
- `es`: 1 to 3 Spanish glosses, the first being the meaning the night uses. Rioplatense where it shows, lower case, no final period, never gendered about the player. **The first gloss must not be identical to the first gloss of any other word of the course** (earlier nights or this season): tell near-synonyms apart with a short parenthesis, as the earlier seasons do — "mañana (el día siguiente)". Glosses must distinguish the word from its neighbours (気分／気持ち／機嫌, 経験／体験, 準備／用意…), not just translate it.
- `pos`: one of `v1` (ichidan), `v5` (godan — careful with godan verbs ending in る), `vs` (noun that takes する: write the noun), `vk` (来る compounds), `adj-i`, `adj-na` (without な), `n`, `adv`, `prt`, `exp` (set expression), `ctr` (counter), `num`, `pn` (pronoun), `conj`, `int`.
- `note` (optional, use it when a learner needs it): register, a false friend, the transitive/intransitive partner (and which is which), an irregular reading, when people actually say it, a typical collocation. One line, Spanish.

## Replacing a word
Keep the plan unless a word is wrong for the night: not really N3 or not in real use, a duplicate of something already taught under another spelling, unwritable with the kanji taught by that night, or impossible to use naturally. Then replace it with a better word that obeys the same rules (see `content-src/n3/DESIGN-NOTES.md`): written only with kanji taught by that night (the earlier seasons' kanji + this season's up to and including that night; otherwise in kana), not already in the course, useful for the night's topic and episode, and — if it replaces the only word of a new kanji — still using that kanji. Say every replacement in your report.

## Tools
- `node content-src/taught.mjs --words` — every word, kanji and grammar point of the earlier seasons.
- `node content-src/n3/merge.mjs uNN uMM …` — checks your files against the plan and the whole course (duplicates, kanji not yet taught, readings, parts of speech, first glosses). It must report no errors for your nights; read its warnings. Other writers are working on other nights at the same time, so a first-gloss clash with one of their words can appear late: rerun the check before you finish.

## Rules of the workshop
Write only your own `content-src/n3/vocab/uNN.json` files. Do not edit the spine, the syllabus, the validator or anything else. No git, no npm, no network, no downloads.

## Report (under 250 words)
Checker result; replacements (old → new, why); readings or parts of speech you are not fully sure of; any kanji in the plan that ends up with too few words; anything in the plan that looks wrong (a grammar point, a kanji allocation) — you do not fix those, you report them.

## Working readings
`content-src/n3/words.mjs` holds the designer's working reading for each word (`written|reading`). It is a draft made for a collision check: verify every reading yourself, do not copy blindly. Do not edit that file. Read also the night's `author_notes`, `theme` and `episode.beat` in the spine: the gloss you choose must be the meaning the night will use.
