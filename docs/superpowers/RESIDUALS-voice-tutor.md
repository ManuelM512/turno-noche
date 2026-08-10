# SDD ledger — plan: docs/superpowers/plans/2026-08-09-japanese-voice-tutor.md

Branch: feat/voice-tutor
Started: 2026-08-09

Task 1: complete (commits c2f3420..d485dc8, review clean)
Task 1: minor (deferred): unused `Transcript` import in tests/test_models.py:3
Task 1: minor (deferred): no [build-system] table in pyproject.toml; only matters if `pip install -e .` is used
Task 1: minor (deferred): bare string after AccentPhrase.accent is not a real docstring
Task 1: no direct tests for Transcript/Turn/SessionLog (trivial dataclasses; exercised via later tasks)
Task 1: resolved warn-item: all phase-1 deps (sounddevice, numpy, requests, google-genai, faster-whisper) install + import on Windows, no compiler needed
Task 2: complete (commits d485dc8..eb79a58, review clean)
Task 2: minor (deferred): unused `Config` import in tests/test_config.py:2
Task 2: minor (deferred): recast-threshold test covers only the upper bound (11); lower bound 0 and valid edges 1/10 untested
Task 2: minor (deferred): no test asserts Config is actually frozen
Task 2: minor (deferred): most argparse flags have no help= text (brief omits it too; not a dialect violation, just sparse --help)
Task 3: complete (commits eb79a58..ce5ef2e, review clean)
Task 3: minor (deferred): jvoice/text.py:21 comment says "non-greedy" but the quantifier is greedy; behaviour is correct either way because the negated class stops at the first close paren
Task 4: complete (commits ce5ef2e..5eed750, review clean)
Task 4: minor (deferred, WORTH FIXING AT FINAL REVIEW): test_synthesize_posts_query_and_returns_wav_bytes never asserts the audio_query body is forwarded; it would pass even if synthesize() posted json={}. Code is correct, test does not prove it.
Task 4: minor (deferred): unused `import pytest` in tests/test_voicevox.py:1
Task 4: minor (deferred): no test for an accent phrase whose moras are all "pau" (the `if moras:` drop)
Task 4: minor (deferred): is_available() hardcodes timeout=5 rather than module TIMEOUT=30; deliberate (fast preflight) but uncommented
Task 5: review found 2 Important findings, both conflicting with plan text -> escalated to user; ruling: fix both
Task 5: fix round 1/5 dispatched (busy-wait needs time.sleep(0.01); tests never enter the poll loop, need iteration + concurrent-callback coverage)
Task 5: fix round 1/5 (2 addressed, 0 open; commits 6fe0ff0..a1616cc)
Task 5: complete (commits 5eed750..a1616cc, review clean)
Task 5: NOTE - both findings were defects in the PLAN's own code, not implementer error. Plan amended in spirit; if the plan text is ever re-run, capture.py must keep time.sleep(0.01).
Task 6: complete (commits a1616cc..d6702f4, review clean)
Task 6: minor (deferred): whisper.py transcribe() leaves an orphaned temp .wav if f.write() itself raises (write is inside the `with`, outside the try/finally)
Task 7: implementer died mid-run on a network error (not a task failure). Files written + 41 tests passing, but uncommitted and no report. Agent resumed to finish report + commit.
Task 7: review clean on spec, 1 Important finding (_is_rate_limit substring matching vs google-genai putting the whole JSON body in str(exc)) -> plan-mandated, escalated, user ruling: fix via structured code/status check with substring fallback
Task 7: fix round 1/5 dispatched
Task 7: minor (deferred): test_backoff_grows_between_attempts only proves monotonic growth, not exponential (linear backoff would also pass)
Task 7: minor (deferred): `raise AssertionError("unreachable")` in generate() is reachable if max_retries=0 is ever passed
Task 7: resolved warn-item: FakeGemini does NOT need list_models(); Task 9's preflight tests define their own FakeGeminiModels inline
Task 7: fix round 1/5 (1 addressed, 0 open; commits e404d0a..1bf4a53)
Task 7: complete (commits d6702f4..1bf4a53, review clean)
Task 7: minor (deferred): _is_rate_limit checks code then status sequentially; a code=403 + status=RESOURCE_EXHAUSTED pairing would return False. Does not occur in the real SDK.

POLICY (user ruling, from Task 8 onward): standing approval to fix plan-mandated findings WITHOUT escalating, when the fix is a strict improvement with no design tradeoff (weak assertions, unsafe defaults). Anything involving a real tradeoff or design change still gets escalated. Every such fix is recorded here.

Task 8: review clean on spec, 1 Important finding (test asserted "2" and "3" in prompt; satisfiable by the numbered-rule markers, so deleting the 2〜3文 cap would not fail it) -> fixed under standing approval
Task 8: fix round 1/5 dispatched (assert on 2〜3文 specifically; sweep both test files for similarly generic assertions; deliberate-break check required as evidence)
Task 8: fix round 1/5 (1 addressed, 0 open; commits ec9514d..c686d1f). Deliberate-break check confirmed the assertion fails when 2〜3文 is removed.
Task 8: complete (commits 1bf4a53..c686d1f, review clean)
Task 9: review clean on spec, fatal/non-fatal semantics all correct, Spanish confirmed genuine voseo. 1 Important: the except-branch of the model check is untested (flipping its fatal flag fails no test) -> fixed under standing approval (test-only, no behaviour change)
Task 9: fix round 1/5 dispatched (add raising-list_models test asserting ok=False + fatal=True + no propagation; tighten test_no_input_device_is_fatal; deliberate-break check required)
Task 9: minor (deferred): preflight.py "flash" in m is case-sensitive; degrades gracefully to showing the full model list
Task 9: minor (deferred): test_all_checks_pass_in_the_happy_path asserts ok only, not fatal
Task 9: fix round 1/5 (2 addressed, 0 open; commits 4d06271..a464324). Deliberate-break check confirmed.
Task 9: complete (commits c686d1f..a464324, review clean)
Task 10: complete (commits a464324..ea1eeab, review clean, 2 parked)
Task 10: PARKED - ThreadPoolExecutor.__exit__ waits on the analyst future when the reply raises. Reviewer framed this as "up to 30s frozen"; that is overstated - both futures start together and back off identically, so the extra wait is the gap between two concurrent timers, a few seconds. Cannot bite while main() passes analyst=None. RULING (user): defer, and flag explicitly to Task 11's reviewer since Task 11 makes it live.
Task 10: PARKED - Step 6 manual smoke test never run. I instructed the implementer not to (no mic, would block). MILESTONE IS UNVERIFIED: partner mode is proven only against fakes; nothing has spoken Japanese aloud. Requires the human to run it.
Task 10: minor (deferred): the 12 tests cannot distinguish concurrent from sequential execution - a sequential run_turn with no executor would pass all of them. Inherited from the plan's test design.
Task 10: minor (deferred): a 2-worker pool is created/torn down every turn even in partner mode where only one worker is used.
Task 11: review NOT APPROVED - 1 CRITICAL + 1 Important + 1 Minor. Critical independently verified by me against the code: recast is the only string field not str()-coerced in _parse; Correction does not type-check it; " ".join(recasts) in cli.py sits outside both the with-block and the analyst try/except, so a non-string recast crashes the whole session via TypeError that main() does not catch.
Task 11: fix round 1/5 dispatched (coerce+strip recast to str|None; scope kind check to ANALYST_KINDS={grammar,naturalness} so pronunciation cannot slip in; isinstance(str) guard before frozenset membership so an unhashable kind drops one item rather than aborting the response; add lower-bound clamp test; deliberate-break check required)
Task 11: reviewer re-assessed the carried-forward Task 10 threading issue and agreed it is low severity in practice (both futures back off on identical schedules and fail in a similar window) - stays parked
Task 11: fix round 1/5 (3 addressed, 0 open; commits 0082b12..7904136). Deliberate-break confirmed the recast test fails when coercion is reverted.
Task 11: complete (commits ea1eeab..7904136, review clean)
Task 11: minor (deferred): a non-string truthy recast is now stringified to its repr (e.g. "['a', 'b']") rather than dropped to None. No crash, but it would surface as garbage text in the spoken prefix. Consider dropping non-str recasts to None instead.
Task 12: review clean on spec, approved. 1 Important (raw English kind labels - "grammar" - printed in the Spanish learner-facing report) + 1 Minor taken (filename stem lacked seconds, so same-minute restarts silently overwrite a session's json+md). Both fixed under standing approval.
Task 12: fix round 1/5 dispatched (Spanish kind labels with defensive fallback; %H%M -> %H%M%S; deliberate-break check required)
Task 12: minor (deferred): recurring_errors groups by `corrected` only, ignoring `kind`; two different-kind corrections sharing a corrected form would be conflated
Task 12: fix round 1/5 (2 addressed, 0 open; commits ad5fbf5..fcc1a7a). Deliberate-break confirmed.
Task 12: complete (commits 7904136..fcc1a7a, review clean)
ALL 12 TASKS COMPLETE. Proceeding to final whole-branch review.

FINAL WHOLE-BRANCH REVIEW: 2 Critical, 7 Important, 10 Minor. Fix wave base = fcc1a7a.
FINAL FIX WAVE: all 2 Critical + 7 Important + 8 smaller items ADDRESSED (commits fcc1a7a..fd9df01, 8 commits, 143 passed / 5 deselected, +42 tests). Both Criticals deliberate-break verified.

RESIDUALS PARKED (no second fix wave permitted by process; all surfaced to the human):
1. REGRESSION introduced by the wave: the opening tutor turn defeats finish_session's empty-session guard. Launch + [Q] without speaking now writes a .json/.md containing only the greeting; every report's "Turnos: N" is one higher than the learner's turn count. RULING: real, clutter not data loss, one-line fix. Parked for the human.
2. finish_session guards the write but not the summary prints; a UnicodeEncodeError on a redirected non-UTF-8 stdout could mask the captured failure. RULING: narrow, parked.
3. A save failure on a normal [Q] exit still returns 0. RULING: parked; scripts would see success with nothing on disk.
4. pool.shutdown(wait=False): cannot lose a correction, does not leak unboundedly, but quitting inside the window pauses ~14s at interpreter exit. RULING: cosmetic, accepted, disclosed.
5. Ctrl+C during finish_session can leave a half-written report. RULING: parked.
6. Pending [E] transcript is in-memory only; quitting loses it. RULING: parked.
7. Whisper cache detection is a filesystem heuristic; errs toward an ignorable warning. RULING: accepted given the no-network constraint.

DEFERRED FEATURES (never in scope for this branch): duration/speaking-time stats, --register flag for タメ口, rolling context summary, writing learner audio to disk, real pronunciation analysis.
STILL UNVERIFIED: no manual end-to-end run. Nothing has spoken Japanese aloud. Requires the human, a running VOICEVOX, and GEMINI_API_KEY.
