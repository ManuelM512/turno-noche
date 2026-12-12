# Reviewing nights of season 3 (N3) — how to proceed

You are the independent reviewer of finished units ("noches") of "Turno Noche", a game that teaches Japanese to a Spanish-speaking adult (Río de la Plata Spanish). Another author wrote the nights assigned to you. Learners memorise what these files say, so your job is to find what is wrong and fix it — not to confirm that it looks fine.

## Read first
1. `content-src/REVIEWER-BRIEF.md` — all of it, including the additional points for the second and third seasons. One change for this season: **you do review and fix the `kanji` entries** (the instruction to leave them to another editor does not apply).
2. `content-src/WRITER-BRIEF.md` — the rules the author worked under, including "Lessons from the review…", "Nights at N4 level" and "Nights at N3 level".
3. `content-src/STORY-BIBLE.md`, section `# Temporada 3 (noches 65–99)`, and what the earlier sections say about the characters of your nights.
4. For each night: `node content-src/avail.mjs uNN` (redirect it to a file in the scratch folder named in your task and search it whenever you need to know whether a word, kanji or grammar point has been taught), and then the unit file itself, whole.

## Method (per night)
Go through the file from top to bottom and judge every item on its own; do not skim.
- **Sentences and dialogue**: for each one ask, separately: Is it grammatical? Would a native say it here, in this register, as this character? Does it use only what has been taught by this night? Does the Spanish say exactly that? Are the tokens' readings right in context, does every content word point to the right entry, is `g` on the token that carries the grammar point? Does the sentence really need the grammar point it is tagged with (see the season-3 points of the brief)? Is every `build` order — and every `alts` order — natural, and is any other natural order missing?
- **Grammar**: formation correct for every part of speech named; nuance stated truthfully; `contrast` true of the other pattern too; nothing a learner could over-generalise into an error.
- **Kanji**: meanings; on/kun readings (only real ones, the ones the listed words use, right script); `parts` really visible in the printed character and named as earlier nights named the same component (search `data/units/*.json`); `layout`; the mnemonic states nothing false (no invented readings or etymology presented as fact); `words` are real entries that contain the kanji.
- **Vocabulary**: readings, part of speech, first gloss = the meaning the night uses; notes true.
- **Episode**: follows the syllabus beat and the bible; recap retells the previous episode of this night's character; hook sets up what comes next; each question has exactly one right option answerable from the dialogue; Spanish is rioplatense, warm, never gendered about the player.

Fix directly in the file with the smallest change that makes it right; replace a doubtful sentence with a simpler, certainly natural one. Keep ids, order and formatting. After editing: `node tools/validate.mjs uNN` → 0 errors.

## Rules of the workshop
Edit only the unit files assigned to you (and scratch files in your scratch folder, which you delete at the end). No git, no npm, no network, no downloads. Other agents read these files while you work: write each file in one go.

## Report (under 400 words)
Per night: number of changes and the important ones as `id: before → after (why)`. Then what you believe is wrong but could not fix within the rules, sentences you remain unsure about, and any recurring mistake worth checking in other nights. If a night needed no change in some area, say so plainly — do not invent changes.

## Recurring mistakes found so far in this season (look for them)
- Missing linker after な-adjectives and nouns before わけ／はず／のに／ので／せい／おかげ／くせに／うえに／わりに (だめわけ → だめなわけ).
- A `pattern`/`explain` that does not cover the forms its own examples use.
- A taught verb used in a meaning that was never taught (かかる for cost, 売る for ringing up).
- この／その／あの tagged as particles; auxiliaries (〜てみる) pointing to the full verb.
- みおさん's casual lines to the player or customers left uncorrected in the scene (she speaks です／ます, fast and dry; a slip is allowed only where the night is about it and someone corrects her).
- Empty or false remarks in notes and mnemonics.
- あなた said by みおさん to the player (she says せんぱい); そうたくん where the season writes そうた君.
- A word not written as its vocabulary entry spells it (思った for the entry おもう; こない for 来る): run `node tools/check-spelling.mjs uNN` and fix what it lists, except auxiliaries after て (〜てみる, 〜てくる, 〜ていく), which stay in kana and should carry no `v`, and tokens of a grammar pattern.
- Untaught grammar smuggled in through unmarked tokens (ものだ before u74, なんて before u92…): check each night's patterns against the avail list.
- on/kun readings listed for a kanji that none of its `words` uses; wrong readings of number + counter tokens; 〜てあげる said about an elder.
