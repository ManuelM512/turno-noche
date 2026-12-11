// Self-assessment-free grading (SPEC section 5). Pure.

/**
 * outcome: { correct, ms, hintUsed, firstTry, production }.
 * Wrong/timeout -> 1; hint or after a first error -> 2; correct -> 3;
 * fast (< 0.6x own median) typed production with >= 2 prior successes -> 4.
 * `production` must be true only for written production (never multiple choice).
 */
export function gradeOutcome(outcome, cardBefore, medianMs) {
  if (!outcome || !outcome.correct) return 1;
  if (outcome.hintUsed || outcome.firstTry === false) return 2;
  const reps = cardBefore && cardBefore.reps ? cardBefore.reps : 0;
  if (outcome.production === true && reps >= 2 && medianMs > 0 && outcome.ms < 0.6 * medianMs) return 4;
  return 3;
}

const MAX_N = 1000;

/**
 * Running median estimate per exercise type: { n, median }. Sign-step estimator with a
 * multiplicative step that shrinks from 30%/n down to 3%, so single outliers move it <= 3-15%.
 */
export function updateMedian(prev, ms) {
  if (!Number.isFinite(ms) || ms <= 0) return prev ? { n: prev.n, median: prev.median } : { n: 0, median: 0 };
  if (!prev || !(prev.n > 0) || !(prev.median > 0)) return { n: 1, median: ms };
  const rate = Math.max(0.03, 0.3 / (prev.n + 1));
  const median = ms > prev.median ? prev.median * (1 + rate) : ms < prev.median ? prev.median / (1 + rate) : prev.median;
  return { n: Math.min(prev.n + 1, MAX_N), median };
}
