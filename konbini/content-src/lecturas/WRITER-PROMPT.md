# Writing a night's long reading ("lectura larga") — how to proceed

"Turno Noche" teaches Japanese to a Spanish-speaking adult (Río de la Plata Spanish) through night shifts in a Tokyo convenience store, ヨルマート. When a night is finished, its **long reading** opens: a passage like those of the JLPT reading section, written only with what the course has taught up to that night, followed by multiple-choice questions **in Japanese**. It is where the learner practises reading a whole text without help, so it must read like real Japanese written by a real person or institution — not like a list of example sentences — and every question must have exactly one defensible answer.

## Read, in this order
1. `content-src/lecturas/plan.json` — your nights' entries: genre (`kind`), who wrote the text in the story's world, register, topic, target length, question types, the extra words it must use (N3 nights), and what to avoid. `content-src/lecturas/PLAN-NOTES.md` — the in-universe sources (newsletter, manual, leaflets…) and how they are named, so all writers describe them alike.
2. `content-src/STORY-BIBLE.md` — whatever concerns the people and objects your texts mention. Facts are fixed; a reading never reveals what later nights reveal and never advances anybody's story.
3. The night itself: `node content-src/lecturas/find.mjs uNN --night` (its words, kanji and grammar), and its episode: `node content-src/n3/story-dump.mjs NN NN`.
4. This file to the end, and the header of `content-src/lecturas/build.mjs` (the draft format).

## What you produce
One draft per night, in your scratch folder, in the plain-text format of `build.mjs`; you build it into the unit with
`node content-src/lecturas/build.mjs uNN <draft> --write`, then `node tools/validate.mjs uNN` must end with **0 errors** and no warning about the reading (length band, question count, answer positions). Never edit the unit JSON by hand.

## The passage
- **Only taught material.** Every word must be a vocabulary entry taught in this night or earlier (`node content-src/lecturas/find.mjs uNN <word or Spanish gloss>` — search before you use a word; do not trust your memory of what a level "should" know), used in a meaning that entry teaches, spelled as the entry spells it (おもう is an entry in kana: おもった; 見る has kanji: 見た). Every kanji must be taught by this night (`find.mjs uNN --kanji 字…`); a word whose kanji are not taught has a kana entry. Every grammar pattern must be taught (`find.mjs uNN --grammar <term>`): in the early N5 nights that means very little — honest short sentences are fine; a text that needs a pattern the learner has not met is a wrong text.
- **Notes (注).** A word that is not taught but that the text really needs (a proper name aside) can be a note token, glossed in Spanish like the exam's footnotes: at most 3 per reading in N5/N4 and 5 in N3, and never a word the questions hinge on. Names of people and places from the bible are written as earlier nights write them (look at how the night's sentences tokenise them: `data/units/uNN.json`).
- **Length and shape.** The plan gives the target length (Japanese characters, punctuation not counted; `build.mjs` prints the count): stay within ±10 %. Two to five paragraphs; N3 texts have a real structure (situation → development → turn → the writer's point), with connectors and reference words (それ, このこと, そのため…) doing real work, because the questions ask about them. Sentence length grows with the level: N5 short and plain; N3 mixes long sentences with relative clauses and short ones.
- **Register.** As the plan says. A notice is written like a notice (headline, date, bullet-like short lines are fine: one line per item), a letter has an opening and a closing, an essay has a voice. Characters keep their voice (the bible says how each speaks and what they know at that point).
- **The night's material comes back.** Use this night's grammar points and words where they fit naturally (they are what the learner has just studied), and plenty of earlier material. On N3 nights, every extra word listed in the plan must appear at least once, in a sentence that makes its meaning clear from context.
- **True and harmless.** Nothing presented as medical, legal, tax or immigration fact beyond what the bible states; no real brands or real people; prices, times and dates consistent inside the text (the information-retrieval questions depend on it) and with the bible's calendar.
- **Spanish.** Every sentence has its translation (rioplatense, natural, saying what the Japanese says — no more, no less). The player is never gendered. `INTRO` is one line telling what the text is and who wrote it, without giving away any answer. `TITLE` is in Japanese, with its translation.

## The questions
- In Japanese, with four options in Japanese, all written with taught material (same rules as the passage). Count and types as the plan says. Phrase them as the exam does, using taught words: 「〜のはなぜですか。」「〜とありますが、それは何ですか。」「この文の内容と合っているものはどれですか。」→ if 合う is not taught by that night, use 「正しいものはどれですか。」; 「これを書いた人がいちばん言いたいことは何ですか。」 The word 筆者 is not taught: say これを書いた人, or the writer's name.
- **Exactly one right answer**, and it must require understanding the passage: not answerable from general knowledge, not answerable by spotting the only option that repeats words of the text. Wrong options are plausible: each one is something the text mentions but about another thing, a reversal, an over-generalisation, or a reasonable guess that the text contradicts. No option is a trick of wording, and no two options say the same.
- A reference question underlines the word in the passage (`^` before the token) and asks what it points to. A meaning-in-context question underlines the expression.
- Options are of similar length and form. Put the right answers at different positions across the questions of a reading.
- `WHY`: one or two Spanish sentences that point to where the passage settles it, and (when useful) why the most tempting wrong option fails.

## Before you finish each reading
Read the printed passage (the output of `build.mjs`) once as a native reader: does anything sound translated, childish for its writer, or stitched together? Read it again as the learner: is every word really taught? Then answer your own questions without looking at your answer key. Run `node tools/check-spelling.mjs uNN --reading` and fix what it lists for the reading.

## Rules of the workshop
You write only the `reading` of your own nights (through `build.mjs`) and scratch files under the folder named in your task, which you delete at the end — keep the final drafts until your report is sent, then delete them too. Do not edit vocabulary, sentences, dialogue, the plan, the validator or any other file. No git, no npm, no network. If the validator seems wrong, do not distort the Japanese to satisfy it — report it.

## Report (under 150 words per reading)
Title; character count and question count; validator result; the note tokens you used and why; where each extra word appears (N3); anything in the plan you changed or could not follow, and why; the two sentences you are least sure are natural.

## Lessons from the pilot (u11, u40, u65) — read them before you start
- **Models.** `node content-src/lecturas/dump.mjs u11` (N5), `u40` (N4), `u65` (N3) show three finished readings; add `--draft` to see how they were written in the draft format.
- **The plan may assume more than your night has**, above all in u11–u19 (a few particles and です; no negation before u15, no の／も before u13). The taught-only rule always wins: write the closest honest text with what the night has, and say in your report what you changed.
- **Question stems that the course can actually say.** もの (thing) and 合う are never taught, 正しい arrives in u49, 内容 in u80, 考える in u44: check each stem with `find.mjs`. What works — early N5: 「〜はだれ／どこ／何／何時ですか。」「「…」これはだれですか。」; before u49: 「どれがほんとうですか。」 (only once ほんとう is taught); from u49: 「正しいのはどれですか。」 (の, not もの); N3: 「これを書いた人がいちばん言いたいことは何ですか。」「〜と考えられますか。」「「それ」はどんなことですか。」「〜のはどうしてですか。」
- **コンビニ is never taught**: the shop is 店 or ヨルマート (once its katakana is taught). Check even "obvious" words.
- **Proper names** that are not vocabulary entries (ハノイ, a person's name) are plain tokens: `{ハノイ}`; write them as earlier nights and the bible do, and only with kana already taught.
- **A token's surface must be a form of the entry it points to**: 聞きとれません is not a form of 聞く (聞きとる is another, untaught verb). Compound verbs, nominalised forms and derived adjectives need their own taught entry.
- **Follow the entry's spelling even when it looks odd** (よる, すき, まち are entries in kana although their kanji are taught later): the learner must find the word they studied.
- **Line breaks**: a draft line containing only `/` breaks the line after the previous sentence — use it for notices, lists, timetables and the heading or sign-off of a letter, instead of gluing items into one block.
- `build.mjs` now checks every word id, grammar id and kanji against what the night has, and prints the plan's target length and the widest range allowed (±15 %; aim for ±10 %); `find.mjs uNN =ことば` matches a word exactly and `find.mjs uNN --kanji` lists every kanji taught so far.
- **Bare text is for particles only.** Outside braces you may write only real particles (は, が, を, に, には, から, まで, ので, のに, けど, よ, ね…; the list is `tools/particles.mjs`), copula forms (です, でした, だ, だった, でしょう, だろう, じゃ, んです…) and punctuation. Every other word goes in braces: `{して|する}`, `{この|=}`, `{とても|=}`, `{こと|=}` when it is a form of a taught entry; plain `{ください}`／`{います}` only for an ending or auxiliary that has no entry of its own. `build.mjs` and `validate.mjs` reject a bare word that is not a particle (`token-particle`), because a content word left bare escaped every taught-only check and could not be tapped for its gloss.
