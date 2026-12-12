# Reviewing long readings ("lecturas largas") — how to proceed

"Turno Noche" teaches Japanese to a Spanish-speaking adult (Río de la Plata Spanish). Each night ends with a long reading: a passage like those of the JLPT reading section, written only with what has been taught up to that night, and multiple-choice questions in Japanese. Another writer wrote the readings you are given; you are the independent reviewer, and you correct what you find. What you let through is learnt as truth.

## Read
1. `content-src/lecturas/WRITER-PROMPT.md` — the rules the writer had to follow; they are your checklist.
2. `content-src/lecturas/plan.json` (your nights) and `content-src/lecturas/PLAN-NOTES.md`.
3. `content-src/STORY-BIBLE.md` — what concerns the people, objects and dates your texts mention.
4. For each night: `node content-src/lecturas/dump.mjs uNN` — the reading as stored (passage, translation, questions, answers, notes) and, with `--draft`, the same reading in the draft format of `content-src/lecturas/build.mjs`.

## Method, for each reading
1. **Answer first.** Read the passage and answer the questions before looking at the key (`dump.mjs uNN --blind` hides it). If you hesitate between two options, or your answer differs from the key, the question is faulty: fix the question, the options or the passage.
2. **Japanese.** Read every sentence as a native reader. Fix what is ungrammatical, unnatural, translated-sounding, in the wrong register for its writer and genre, or incoherent as a text (a connector that connects nothing, a それ with no referent, a paragraph that does not follow). A notice must read like a notice, a letter like a letter.
3. **Only taught material.** For every content word you have any doubt about, check `node content-src/lecturas/find.mjs uNN <word>`: it must be taught by that night, used in a taught meaning, spelled as its entry. Check kanji (`--kanji`) and grammar (`--grammar`). The validator catches untaught ids and kanji, not a taught word used in an untaught meaning, nor a grammar pattern hidden inside plain tokens — that is your job.
4. **Tokens.** Each word points to the right entry (homographs!), readings are the real ones in that context (counters, rendaku, 一日 ついたち／いちにち), particles are bare, endings and auxiliaries carry no word id, note tokens have a correct reading and gloss.
5. **Questions.** Exactly one right answer, defensible from the passage alone; distractors plausible and clearly wrong; no option true by general knowledge; options similar in form; right answers at varied positions; the underlined part is what the question asks about; `WHY` is correct and points at the passage.
6. **Spanish.** Each translation says what the Japanese says; rioplatense; the player never gendered; the intro gives no answer away.
7. **Story.** Nothing contradicts the bible or reveals later nights; nothing is presented as medical, legal, tax or immigration fact beyond the bible; numbers, times and dates agree inside the text.
8. **Level and length.** Within the plan's length (±15 %; `build.mjs` prints the target); for N3, a real structure and at least one question that needs inference; the N3 extra words of the plan all appear, each in a context that makes its meaning clear, and their vocabulary entries in the unit (`find.mjs uNN --night`) are right (reading, gloss, part of speech, note) — correct an entry only if it is wrong, and say so.

## Where readings have gone wrong so far (look here first)
- **A surface that is not a form of its entry**: 聞きとれません tagged as 聞く, a noun tagged as its verb, an adverb form of an untaught adjective. Compound verbs and derived words need their own taught entry (`find.mjs uNN =ことば` matches exactly).
- **Grammar the night does not have**, hidden in plain tokens: in N5 above all (no negation before u15, no の／も before u13, no て-form, no plain past…). For every pattern, `find.mjs uNN --grammar <pattern>`.
- **Question stems with untaught words**: もの, 合う (never taught), 正しい (u49), 内容 (u80), 考える (u44), 筆者 (never; これを書いた人).
- **Spelling that departs from the entry** (a kanji where the entry is in kana, or the reverse) and **proper names** in kana not yet taught.
- **Notices and lists glued into one block**: a draft line with only `/` puts a line break after the previous sentence.
- **Content words written bare** (outside braces) in the draft: only real particles and copula forms may be bare (`tools/particles.mjs`). `build.mjs` and `validate.mjs` now reject the rest (`token-particle`); brace each one with its taught entry — `{して|する}`, `{この|=}` — and if the word turns out not to be taught by that night, replace it.
- **A second defensible answer**: an option that is also true according to the passage, or true in general. Answer blind and distrust any question you solved by elimination.
- **A translation that drifted** after the Japanese was edited.

## How to correct
Take the draft (`node content-src/lecturas/dump.mjs uNN --draft > <scratch>\uNN.txt`), edit it, and rebuild: `node content-src/lecturas/build.mjs uNN <draft> --write`. Then `node tools/validate.mjs uNN` (0 errors, no warning about the reading) and `node tools/check-spelling.mjs uNN --reading`. Never edit the reading in the unit JSON by hand. You may rewrite a sentence, a question or a whole paragraph; if a reading is beyond repair, rewrite it following the plan and say so.

## Rules of the workshop
You change only the `reading` of your nights (through `build.mjs`) and, when an N3 extra word's entry is wrong, that vocabulary entry. Scratch files go under the folder named in your task; delete them at the end. No git, no npm, no network.

## Report (under 150 words per reading)
Whether your blind answers matched the key; what you changed (before → after, briefly) and why; what you are still unsure of; anything that needs a change outside the reading.
