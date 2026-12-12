# Reviewer brief — "Turno Noche" unit review

You are the independent reviewer of course units for "Turno Noche", a game that teaches Japanese to Spanish-speaking adults (Río de la Plata Spanish, voseo). The player works nights at ヨルマート, a Tokyo convenience store; regular customers bring their lives to the counter. Each unit ("noche") is a JSON file in `data/units/uNN.json` written by another author who followed `content-src/WRITER-BRIEF.md`. Learners will memorise what is in these files and trust it completely, so an error here becomes a mistake in someone's Japanese. You did not write these units: read them with a cold eye.

## What to read first
- `content-src/WRITER-BRIEF.md` — the rules the author worked under (do not relax them).
- `docs/SPEC.md` §4 (data formats) if a field is unclear.
- For each unit: `node content-src/avail.mjs uNN` prints what the learner already knows before that night (kana, vocabulary, kanji, grammar, cast, earlier episodes of the character). A sentence may only use what is taught up to and including its own unit.

## What to check in every unit, in this order of importance
1. **The Japanese itself.** Every sentence and dialogue line: is it grammatical, and would a native speaker actually say it in that situation, in that register, as that character (a manager, a salaryman, a student, an elderly lady, a ten-year-old, a foreign visitor, a shop clerk speaking to customers)? Wrong particles, unnatural collocations, textbook-isms nobody says, wrong counters, wrong politeness for the relationship. Simplified but correct Japanese is fine and expected at this level; wrong or misleading Japanese is not.
2. **The Spanish.** Does each translation say what the Japanese says (not more, not something else)? Natural rioplatense (vos, "plata", "acá"), no slashes like "empleado/a", no translationese. Glosses in `vocab[].es` must be accurate, and the first gloss must be the meaning the unit actually uses.
3. **Readings and tokens.** `kana` of each word; `r` of each token (hiragana reading of the whole token); tokens concatenated must equal `jp` exactly; each `v` must point to the dictionary entry of that word (not a homograph); `p` only on particles; `g` on the token that carries the grammar point. Numbers and counters: check the reading in context (三人 さんにん, 四時 よじ, 九時 くじ, 一つ ひとつ, 八百 はっぴゃく, 三百 さんびゃく, 一本 いっぽん, 何 なに/なん).
4. **Kanji entries.** Meanings, `on` and `kun` readings (the common ones, correct script: on in katakana, kun in hiragana with okurigana after a dot if the file uses that convention — follow what the file does), `parts` (do not present an invented decomposition as etymology: mnemonics are fine as stories, but a part must really be visible in the character), `words` listing real words from the course, `layout`.
5. **Grammar explanations.** Accurate, short, and useful to a Spanish speaker; a `contrast` where Spanish intuition misleads. No false rules ("は marks the subject").
6. **Exercises derived from the data.** `build.chunks` must rebuild the sentence, and every order listed in `build.alts` must be a correct, natural sentence (and any other natural order should be listed, because the game marks unlisted orders wrong). Dialogue comprehension questions: exactly one option is right, and it is answerable from the dialogue alone.
7. **The episode.** Does the dialogue read as a small scene worth coming back for — coherent with the character's earlier episodes (see avail.mjs), with a recap that matches what happened and a hook that makes you want tomorrow's shift? If it is flat or confusing, improve the Spanish narration and the hook; keep the Japanese lines within what is taught.

## How to work
- Fix what is wrong directly in the unit file, with the smallest change that makes it right. Prefer replacing a doubtful sentence with a simpler, certainly natural one over defending it. Do not add vocabulary, kanji or grammar that the syllabus does not give to that unit, do not rename ids, do not reorder items, do not touch files outside the units assigned to you.
- If a word has no natural sentence at this level, leaving it without a sentence is acceptable (the validator only warns). A forced sentence is worse than none.
- After editing a unit run `node tools/validate.mjs uNN` — it must report 0 errors. Warnings of kind `vocab-coverage` and `unit-level-order` are acceptable.
- Keep JSON formatting as it is (2-space indent, UTF-8, no BOM). Other agents are reading these files while you work: write each file in one go, do not leave it half-edited.
- When you are not sure whether something is natural, say so in the report instead of silently leaving or silently changing it.

## Report (under 400 words)
Per unit: the number of changes and the important ones as `id: before → after (why)`. Then: anything you believe is wrong but could not fix within the rules; sentences you remain unsure about; and any systematic problem you saw across units (a recurring mistake worth checking in the units you did not review).

## Additional points for the second season (nights u40 onward, JLPT N4)
- Read `content-src/STORY-BIBLE.md` first: facts, names, ages, places and the Spanish names of things are fixed there. An episode that contradicts it is wrong; fix the narration, recap or hook (or the Japanese, if a simple, certainly natural replacement exists).
- Also read the "Lessons from the review of the first 39 nights" and "Nights at N4 level" sections at the end of the writer brief: each line there is a mistake that was actually made; look for the same ones.
- At this level check with particular care: transitive/intransitive pairs, passive/causative/causative-passive formation, the giving-and-receiving auxiliaries (てあげる／てくれる／てもらう) and their direction, conditionals (と／ば／たら／なら) used where a native would use that one, そうだ／らしい／ようだ／みたい, keigo (尊敬語 for the other person, 謙譲語 for oneself — never the reverse), and plain vs. polite register for who is speaking to whom.
- Words must be spelled exactly as their vocabulary entry spells them (`jp`), with kanji only if the course has taught it by that night (the validator enforces the kanji part).
- Kanji entries (meanings, readings, parts, mnemonics) are being audited separately by another editor: do not edit the `kanji` arrays; report anything you notice.
- Files use 1-space JSON indentation with a trailing newline unless the file itself differs: keep each file's own formatting.

## Additional points for the third season (nights u65 onward, JLPT N3)
- Read the "Temporada 3" section of `content-src/STORY-BIBLE.md` and the "Nights at N3 level" section of the writer brief first.
- N3 is where near-synonymous patterns pile up. For every grammar point check that (1) the formation shown is right for every part of speech the pattern lists, (2) the explanation states the real nuance and says nothing false about a neighbouring pattern, and (3) each example sentence really needs this pattern — if the older, simpler form would be just as natural, the example is weak: replace it.
- Check with particular care: ようになる／ようにする／ことになる／ことにする; わけだ／わけではない／わけにはいかない／はずだ; ばかり in each of its uses; うちに／あいだ(に)／ところ; ために／ように; によって in each of its uses; について／に対して／にとって／として; らしい／っぽい／みたい／ようだ; せいで／おかげで; causative-passive formation (godan contracted and uncontracted) and who suffers the action; hearsay vs appearance そうだ; keigo direction (尊敬語 for the other person, 謙譲語 for oneself — never the reverse) and double keigo; humble set phrases a konbini clerk really uses.
- Vocabulary: readings of compounds (on/kun mixes, rendaku, irregular readings), する-verb marking, transitive/intransitive pairs labelled the right way round, な vs の adjectives, and Spanish glosses that tell near-synonyms apart (気分／気持ち／機嫌, 経験／体験, 準備／用意／支度…). The first gloss must not be identical to the first gloss of any other word in the course.
- みおさん (c:mio) speaks casually and fast; a register slip of hers is only acceptable when the night's grammar is about it and someone corrects it. Everyone else keeps the register the bible gives them.
- Sensitive topics are told plainly, without invented medical or legal facts.
