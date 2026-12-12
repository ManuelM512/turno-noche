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
