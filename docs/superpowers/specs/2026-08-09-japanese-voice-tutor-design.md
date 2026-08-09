# Japanese Voice Tutor — Design

**Date:** 2026-08-09
**Status:** Approved design, ready for implementation planning

## Purpose

A terminal tool for spoken Japanese practice with two modes:

- **Partner** — free conversation, errors pass without comment.
- **Professor** — the same conversation, plus corrections.

The learner is a Rioplatense Spanish speaker (Uruguayan) at roughly JLPT N4.
Success means holding a real spoken exchange in Japanese and leaving with a
written record of what went wrong and why.

The L1 is Rioplatense specifically, not Spanish generally. This is not a
cosmetic detail: Rioplatense has phonological features absent from other Spanish
varieties that collide directly with Japanese, and they drive the pronunciation
module's error targeting.

## Scope

In scope:

- Push-to-talk voice conversation in Japanese
- Grammar and particle correction
- Naturalness and word-choice correction
- Pronunciation and pitch-accent feedback (phase 2)
- Written per-session report in Rioplatense Spanish

Out of scope, deliberately:

- Cross-session analytics, progress graphs, spaced repetition
- Production coaching (tracking grammar the learner avoids)
- Hands-free voice activity detection
- Switching mode mid-session
- Any GUI or web interface

The tool is built for Rioplatense speakers for now. Other Spanish varieties are
not a design goal, though the L1 error targeting is isolated to one module so
supporting them later is a contained change.

## Key decisions

### Modes differ only in correction behavior

The conversation prompt is identical in both modes. Corrections come from a
separate LLM call that professor mode makes and partner mode skips. This
prevents prompt drift between modes and keeps the two behaviors from leaking
into each other.

The two calls run concurrently, so analysis adds no latency. The spoken recast
is prepended to the reply rather than woven into it:

> ああ、「行きました」ですね。 …そうですか、それは楽しそうですね。

Slightly mechanical, one round trip instead of two. Accepted.

### Push-to-talk, not open mic

Press SPACE to start recording, press SPACE again to send. A learner composing
an N4 sentence pauses for many seconds mid-utterance; any silence-based turn
detection tuned for native fluency cuts them off constantly. Push-to-talk
removes the entire problem and needs no VAD tuning.

Note this is press/press, not hold/release: a terminal receives no key-up
event, so hold-to-talk is not implementable outside a GUI. Recording state is
shown explicitly (`● grabando…`) since the key alone no longer indicates it.

Because there is no barge-in, native speech-to-speech models lose their main
advantage, which is what makes the cascaded pipeline below the right choice
rather than a compromise.

### Cascaded pipeline: local ASR, cloud brain, local voice

- **ASR:** `faster-whisper`, local
- **Brain:** Gemini Flash (free tier)
- **Voice:** VOICEVOX or AivisSpeech engine, local

Only text leaves the machine. Japanese pitch accent from VOICEVOX is markedly
better than any general-purpose cloud TTS, and the same engine supplies the
reference prosody data that phase 2 needs.

### VOICEVOX serves two purposes

`/audio_query` returns `accent_phrases`, each containing `moras` and `accent`
(the index of the accent nucleus). The engine is already running to produce
speech; the same endpoint is the ground-truth prosody analyzer for pronunciation
scoring. This avoids depending on `pyopenjtalk`, which has known build failures
on Windows.

### Feedback language

Spoken inline recasts stay in Japanese, matching how teachers actually recast.
Written explanations in the report are in Rioplatense Spanish, where nuance
lands at N4 — voseo and Uruguayan register, not neutral or peninsular Spanish.
An explanation written in a dialect the learner does not speak adds a second
translation step to material meant to reduce friction.

## Architecture

```
    [hold SPACE] ──► capture ──► WAV buffer ──┬──► faster-whisper ──► Transcript
                                              │                          │
                                              │         (phase 2)        ├──────────────┐
                                              └──► pronunciation ◄───────┘              │
                                                       │                                 │
                                                       │              ┌──── Gemini: reply (always)
                                                       │              │
                                                       └──────────────┴──── Gemini: analyst (professor only)
                                                                            │
                                          VOICEVOX /audio_query ◄───────────┤
                                                       │                    │
                                          VOICEVOX /synthesis ──► speakers  └──► SessionLog
```

### Dependencies

Phase 1: `sounddevice` (capture and playback), `faster-whisper`, `requests`
(VOICEVOX HTTP), `google-genai`. VOICEVOX or AivisSpeech runs as a separate
local process, not a Python dependency.

Phase 2 adds `torch`, `transformers`, `librosa`, `soundfile`, `numpy`.

### Modules

```
jvoice/
  audio/     capture.py    push-to-talk, returns AudioTurn
             playback.py   plays WAV bytes
  asr/       whisper.py    AudioTurn -> Transcript
  brain/     gemini.py     thin client
             reply.py      conversation turn
             analyst.py    Transcript -> list[Correction]   (professor only)
  speech/    voicevox.py   text -> ReferenceProsody + WAV
  coach/     pronunciation.py   phase 2; AudioTurn + ReferenceProsody -> list[Correction]
             report.py     SessionLog -> written report
  session.py conversation state, mode flag
  cli.py     the loop
```

### The correction seam

Every correction source produces the same shape:

```python
@dataclass
class Correction:
    kind: str          # "grammar" | "naturalness" | "pronunciation"
    original: str      # what the learner said
    corrected: str     # what they should have said
    explanation: str   # why, in Rioplatense Spanish
    severity: int      # 1-10; at or above the recast threshold, spoken inline
    recast: str | None # short spoken Japanese fix, if above threshold
```

`report.py` and `cli.py` consume `list[Correction]` without knowing its origin.
In phase 1 `pronunciation.py` returns `[]` and the system works end to end;
phase 2 fills it in without modifying another module.

Severity runs 1–10 and is the inline-versus-report split. Corrections at or
above the recast threshold interrupt with a spoken recast; everything below
flows silently into the end-of-session report.

The threshold is a single configurable value (`--recast-threshold`, default 8),
not a hardcoded constant. A 1–10 scale exists so this can be tuned in real use:
too low and the tutor interrupts constantly, too high and it never corrects
anything aloud. Expect to move it after the first few sessions.

The analyst is prompted with anchored severity bands rather than a bare numeric
range, since an unanchored 1–10 scale drifts badly between calls:

- **1–3** minor: slightly unnatural phrasing, a better word existed
- **4–7** real errors that did not block comprehension: wrong particle,
  wrong tense, register slip
- **8–10** meaning-changing or comprehension-blocking: wrong verb, negation
  errors, a mispronunciation that produces a different word

## Conversation behavior

Mode is chosen once at session start — a `--mode partner|professor` flag, or a
prompt at launch if omitted — and is fixed for the session. It gates only
whether `analyst.py` is called.

Fixing the mode at startup means a session has one consistent character
throughout, and the report is unambiguous: a professor session covers every
turn, rather than whatever fraction the mode happened to be on for.

The conversation prompt pins four things that otherwise drift:

- **Turn length capped at 2–3 sentences.** An AI that monologues gives the
  learner nothing to practice against. It must always hand the turn back.
- **N4 vocabulary ceiling**, expressed with concrete boundary examples rather
  than the bare label, which gets ignored within a few turns.
- **です・ます register** by default, configurable to タメ口.
- **Always ask something back**, so the learner need not invent every topic.

The analyst call receives the learner's transcript plus recent turns for
context and returns `list[Correction]` through Gemini's structured-output
schema, so the result is parsed JSON rather than text requiring extraction.

### Terminal display

```
  あなた ▸ 昨日、友達と映画を見に行きます
  せんせい ▸ ああ、「行きました」ですね。
            どんな映画（えいが）を見（み）ましたか？
  [T] traducción   [R] repetir   [Q] salir
```

Readings appear inline as 漢字（かんじ）; real furigana is the only casualty of
running in a terminal, and parenthetical readings are standard in learning
material anyway.

Two deliberate choices:

- **The learner's own transcript is displayed.** When Whisper writes something
  they did not intend, that is pronunciation feedback available before any
  scoring module exists.
- **Translation is on demand via `[T]`, never automatic.** Automatic translation
  removes the comprehension work; no escape hatch at all leaves the learner
  stuck.

Sessions start from a `--topic` flag or a tutor-proposed topic, and end with
`[Q]`, which triggers the report.

## Pronunciation module (phase 2)

Pronunciation analysis runs in professor mode only, consistent with modes
differing solely in correction behavior.

The reference text it scores against is the analyst's corrected sentence when
the learner made an error, and the learner's own transcript when they did not.
Scoring pronunciation against a sentence they did not attempt would produce
meaningless results, so the analyst must run before the pronunciation module.

Two independent signals, because wrong sounds and wrong melody are different
failures requiring different machinery.

### Signal 1: segmental accuracy

Whisper's internal language model silently repairs おばさん into おばあさん
because the sentence makes more sense that way. It erases exactly the errors
worth catching.

The second pass is deliberately dumber: a wav2vec2 Japanese CTC model with
greedy decoding, no beam search, no language model. It transcribes literally.

```
reference kana ← VOICEVOX /audio_query moras   (what should have been said)
actual kana    ← wav2vec2 CTC, greedy          (what was actually said)
                        ↓
              mora-level edit-distance alignment
                        ↓
                 candidate mispronunciations
```

Detection is weighted toward the errors a **Rioplatense** speaker actually
makes. Two of these are specific to this dialect and would be missed by generic
Spanish-speaker targeting.

**Dialect-specific, highest priority:**

- **や・ゆ・よ and the palatal glide /j/.** Rioplatense yeísmo rehilado
  (*sheísmo*/*žeísmo*) realizes ⟨y⟩ and ⟨ll⟩ as [ʃ] or [ʒ]. Transferred to
  Japanese this turns 「やま」 into something like シャマ and 「ゆき」 into シュキ.
  This is the signature feature of the dialect and it lands squarely on a
  Japanese phoneme, making it the single most important pattern to detect.
  Check every mora in the や row plus palatalized きゃ・しゃ・ちゃ contexts.
- **Coda /s/ aspiration.** Rioplatense aspirates syllable-final /s/ to [h].
  In Japanese this attacks the devoiced /u/ in です and ます, yielding *deh*
  and *mah* — which lands on the most frequent word endings in polite speech,
  so the error repeats constantly.

**General Spanish transfer:**

- **Vowel length** (おばさん / おばあさん) — Spanish has no phonemic length, so
  the contrast is inaudible until explicitly trained
- **っ (sokuon)** — no Spanish equivalent, routinely dropped
- **ん before differing consonants** — assimilates unlike Spanish /n/

**Two genuine advantages worth not flagging as errors:**

- Spanish's five vowels map cleanly onto Japanese's five. Vowel *quality*
  is a strength here; only length is a problem.
- The ら-row is close to a Spanish single *r* (tap), so the common
  English-speaker difficulty does not apply.

The analyzer should not spend confidence budget on categories where the L1
transfers correctly. Targeting means suppressing false alarms on the easy
categories as much as catching the hard ones.

### Signal 2: pitch accent

Reference comes from `/audio_query`: each accent phrase carries its `moras` and
`accent`, the index of the downstep.

The learner's F0 is extracted with `librosa.pyin`, which installs cleanly on
Windows without a compiler. Mora time boundaries come from the CTC model's
frame alignment. The largest realized pitch drop is compared against the
reference nucleus position.

```
  はし  reference: accent=2 (橋, LHL)
        actual:    accent=1 (箸, HLL)
        ▸ 「はし」の下がり目が違います
```

Spanish is stress-timed with lexical stress, making pitch accent genuinely
foreign territory. This is likely the highest-value feedback in the tool.

Rioplatense adds a specific complication. Its intonation carries a distinctive
rising-falling phrase contour, widely attributed to Italian immigration
influence, which is far more marked than in other Spanish varieties. A
Rioplatense speaker is therefore likely to impose a strong L1 *phrase melody*
over Japanese utterances, and that contour can mask or mimic a lexical
downstep.

The practical consequence: pitch-accent judgements must be made per accent
phrase against the *local* pitch movement, not against a whole-utterance F0
contour, or the L1 phrase melody will produce systematic false positives.

### Confidence discipline

False positives destroy a tutor's credibility faster than missed errors. Every
finding must clear a CTC confidence threshold, an audio energy floor, and a
minimum voiced-F0 frame count for the mora in question. Anything ambiguous is
dropped silently.

Catching 60% of real errors is better than flagging 20% phantom ones.

### Calibration test

VOICEVOX's own synthesized audio is fed back through the analyzer. It should
score near-perfect, being the reference speaker by definition. If the analyzer
flags errors on synthetically-correct speech, the analyzer is wrong, not the
speaker.

This is an automatic regression test requiring no recorded data, and it is what
makes the confidence thresholds trustworthy rather than guessed.

### Dependencies added in phase 2

`torch`, `transformers`, `librosa`, `soundfile`, `numpy` — all pip-installable
on Windows.

### Risk

Segmental detection is low risk. Pitch accent detection on short, hesitant
learner utterances is harder, because F0 becomes unreliable when the speaker
pauses mid-word or trails off, which happens constantly at N4. The confidence
gates contain this: the failure mode is silence rather than nonsense.

## Report and persistence

The terminal prints a short summary at `[Q]`. The full report is written to
`sessions/<timestamp>.md`.

Report contents, ordered by usefulness:

1. **Recurring errors first.** Four missed に/で in one session is the
   diagnosis; the twelve one-off slips are not. Grouping corrections by pattern
   costs almost nothing and is the difference between a list and a diagnosis.
2. Corrections by severity (descending): what was said, what should have been
   said, why — explanations in Rioplatense Spanish with voseo
3. New vocabulary the tutor used
4. Stats: duration, turns, learner's share of speaking time

Persistence is `sessions/<timestamp>.json` (raw log: transcripts, corrections,
audio paths) and `sessions/<timestamp>.md` (the report). Nothing else. The JSON
logs mean cross-session features can be added later from data already on disk.

## Failure handling

Three external dependencies make startup preflight load-bearing. Mic, VOICEVOX
reachability, Gemini key, and model availability are all checked before the
first turn, with actionable messages rather than a stack trace mid-conversation.

| Failure | Behavior |
|---|---|
| VOICEVOX not running | Degrade, do not die. Warn once, continue text-only. |
| Gemini rate limit | Exponential backoff, then a clear message. The learner's turn is preserved. |
| Whisper returns silence or noise | Never send an empty turn. Re-prompt with 「すみません、もう一度」 |
| No mic or wrong device | Fail fast at startup, print the device list |
| Network down | Honest message. Nothing works without the brain. |
| Long session context growth | Last N turns verbatim plus a rolling summary. Free-tier token limits make this load-bearing, not an optimization. |

## Testing

- **Calibration test** — synthesized-correct audio must score clean. Automatic,
  no fixtures.
- **Golden corrections** — a fixed set of erroneous Japanese sentences with
  known errors. Assertions check that the error was *caught* (does any
  correction touch the particle?), never exact strings, because LLM phrasing
  varies and exact-match suites break on harmless rewording.
- **Fake providers** — `FakeGemini` and `FakeVoicevox` make the conversation
  loop testable with no network and no engine running.
- `capture.py` stays deliberately thin, since audio I/O is the hardest thing to
  test automatically.

## Build order

1. Audio capture, push-to-talk, playback
2. Whisper transcription, VOICEVOX synthesis, preflight checks
3. Conversation loop with Gemini — partner mode works end to end
4. Analyst call, `Correction` type, professor mode, inline recasts
5. Session log and Markdown report
6. Phase 2: pronunciation module behind the existing interface
