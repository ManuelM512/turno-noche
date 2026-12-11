import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureContent } from './helpers/fixture.mjs';
import { defaultState } from '../js/core/store.js';
import * as E from '../js/core/engine.js';
import { buildContent } from '../js/core/content.js';
import { review, newCard } from '../js/core/srs.js';
import { dayKey } from '../js/core/dates.js';
import { conjugateAlts } from '../js/core/conjugate.js';

const DAY = 86400000;
const NOW = new Date(2026, 5, 10, 21, 0).getTime();

const metaCalls = [];
const STUB = {
  applyDayStart: (state) => ({ state, events: [] }),
  applyTurn: (state, content, summary) => { metaCalls.push(summary); return { state: { ...state, metaApplied: (state.metaApplied || 0) + 1 }, events: [{ type: 'yen', amount: 1 }] }; },
};
test.beforeEach(() => { E.setMeta(STUB); metaCalls.length = 0; });
test.after(() => E.setMeta(null));

const rt = (s) => JSON.parse(JSON.stringify(s));

/** Play the current turn to the end. answer(task) -> outcome fields. */
function play(st, c, now, answer = () => ({ correct: true })) {
  const tasks = [];
  const events = [];
  let t;
  while ((t = E.currentTask(st))) {
    tasks.push(t);
    const r = E.submit(st, c, { ms: 3000, ...answer(t), n: t.n }, (now += 10000));
    events.push(...r.events);
    st = rt(r.state);
  }
  return { state: st, tasks, events, now };
}

/** Answer everything right until the current task is the first check of `itemId`. */
function toLearn(st, c, itemId, now = NOW) {
  let t = E.currentTask(st);
  while (t && !(t.itemId === itemId && t.phase === 'learn')) {
    st = E.submit(st, c, { correct: true, ms: 3000, n: t.n }, now).state;
    t = E.currentTask(st);
  }
  return st;
}

/** State where the given units are fully learned (cards in review, stable). */
function learned(c, unitIds, { s = 5, now = NOW - 20 * DAY, due = NOW + 5 * DAY } = {}) {
  const st = defaultState(now);
  for (const uid of unitIds) {
    for (const id of c.unitById[uid].order) {
      st.seen[id] = now;
      st.cards[id + '|r'] = { ...review(newCard(), 3, now), s, due, reps: 3, last: now };
      st.cards[id + '|p'] = { ...review(newCard(), 3, now), s, due, reps: 3, last: now };
    }
    st.units[uid] = { episodeDone: true, testedOut: false, completedAt: now };
  }
  return st;
}

test('first turn: intros from 店長, clock 22:00 -> 05:00, ends with no task', async () => {
  const c = await fixtureContent();
  const r = E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' });
  const first = E.currentTask(r.state);
  assert.equal(first.kind, 'intro');
  assert.equal(first.itemId, 'k:あ');
  assert.equal(first.who, 'c:tencho');
  assert.equal(first.hour, '22:00');
  assert.equal(first.n, 1);
  assert.ok(first.of >= 10);
  assert.equal(first.data.romaji, 'a');
  const p = play(r.state, c, NOW);
  assert.equal(p.tasks.at(-1).hour, '05:00');
  assert.equal(E.currentTask(p.state), null);
  assert.ok(p.events.some((e) => e.type === 'turn-complete'));
  // a mini-batch: intros together, one shared pairs board, then one check per item
  const firstScored = p.tasks.findIndex((t) => t.kind !== 'intro');
  assert.ok(firstScored >= 3 && firstScored <= 4, `batch of ${firstScored}`);
  const board = p.tasks[firstScored];
  assert.equal(board.kind, 'pairs');
  assert.equal(board.phase, 'batch');
  assert.equal(board.cardId, null);
  assert.deepEqual(board.items, p.tasks.slice(0, firstScored).map((t) => t.itemId));
  const learnA = p.tasks.find((t) => t.itemId === 'k:あ' && t.phase === 'learn');
  assert.equal(learnA.kind, 'mc-meaning', 'individual recognition check later in the turn');
  assert.equal(learnA.isNew, true);
  // turn size counts scored exercises, intros are extra
  assert.ok(p.tasks.filter((t) => t.kind !== 'intro').length <= 14 + 2);
});

test('intro marks seen (the pilot night is outside the daily count); the learn test is the first FSRS review', async () => {
  const c = await fixtureContent();
  let st = E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state;
  assert.equal(st.turn.pilot, true);
  st = E.submit(st, c, { correct: true, n: 1 }, NOW + 1000).state;
  assert.ok(st.seen['k:あ']);
  assert.deepEqual(st.meta.newToday, { dayKey: dayKey(NOW), count: 0 });
  assert.equal(st.cards['k:あ|r'], undefined);
  st = toLearn(st, c, 'k:あ', NOW + 1500);
  assert.equal(st.cards['k:あ|r'], undefined, 'the shared board never touches FSRS');
  const t = E.currentTask(st);
  assert.equal(t.cardId, 'k:あ|r');
  st = E.submit(st, c, { correct: true, ms: 2000, n: t.n }, NOW + 2000).state;
  assert.equal(st.cards['k:あ|r'].state, 'review');
  assert.equal(st.cards['k:あ|r'].reps, 1);
  assert.equal(st.cards['k:あ|r'].lk, 'mc-meaning');
});

test('a miss returns 3-5 exercises later and near the end; retries never touch the card', async () => {
  const c = await fixtureContent();
  let st = E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state;
  st = toLearn(st, c, 'k:あ');
  const learn = E.currentTask(st);
  st = E.submit(st, c, { correct: false, n: learn.n }, NOW + 1000).state;
  const card = JSON.stringify(st.cards['k:あ|r']);
  assert.equal(st.cards['k:あ|r'].state, 'learning');
  const q = st.turn.queue;
  const idx = q.map((x, i) => (x.cardId === 'k:あ|r' && x.phase !== 'intro' ? i : -1)).filter((i) => i >= 0);
  assert.ok(idx.some((i) => i >= 2 && i <= 4), `early return at ${idx}`);
  assert.ok(idx.some((i) => i >= q.length - 2), 'again near the end');
  // play the rest: the card stays as scored on the first attempt
  const p = play(st, c, NOW + 2000);
  const again = p.tasks.filter((t) => t.cardId === 'k:あ|r');
  assert.ok(again.length >= 2);
  assert.ok(again.every((t) => t.isRetry || t.phase === 'recheck'), 'retries (and pilot rechecks) only');
  assert.equal(JSON.stringify(p.state.cards['k:あ|r']), card);
});

test('near misses: particle/script slips keep firstTry, other near misses grade as hint (2)', async () => {
  const c = await fixtureContent();
  const grades = {};
  for (const nm of ['particle-spelling', 'script', 'synonym', 'long-vowel', null]) {
    let st = toLearn(E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state, c, 'k:あ');
    const t = E.currentTask(st);
    st = E.submit(st, c, { correct: true, ms: 3000, n: t.n, firstTry: false, nearMiss: nm }, NOW + 1000).state;
    grades[nm] = st.turn.log.at(-1).grade;
  }
  assert.equal(grades['particle-spelling'], 3);
  assert.equal(grades.script, 3);
  assert.equal(grades.synonym, 3, 'typing a synonym of the course is not an error');
  assert.equal(grades['long-vowel'], 2);
  assert.equal(grades.null, 2, 'firstTry:false without a near miss is still 2');
});

test('reload safety: stale or double submits are ignored, JSON reload continues', async () => {
  const c = await fixtureContent();
  let st = E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state;
  st = E.submit(st, c, { correct: true, n: 1 }, NOW).state;
  const t = E.currentTask(st);
  const after = E.submit(st, c, { correct: true, n: t.n }, NOW + 1000).state;
  const reloaded = rt(after);
  const dup = E.submit(reloaded, c, { correct: false, n: t.n }, NOW + 2000);
  assert.equal(dup.state, reloaded);
  assert.equal(dup.events[0].type, 'stale-submit');
  assert.deepEqual(E.currentTask(reloaded), E.currentTask(after));
  // a resumed turn (startTurn again shortly after) keeps the same task
  const res = E.startTurn(reloaded, c, NOW + 60000, { seed: 'other' });
  assert.ok(res.events.some((e) => e.type === 'turn-resumed'));
  assert.deepEqual(E.currentTask(res.state), E.currentTask(after));
  // the input state is never mutated
  const frozen = rt(reloaded);
  E.submit(reloaded, c, { correct: true, n: E.currentTask(reloaded).n }, NOW + 3000);
  assert.deepEqual(reloaded, frozen);
});

test('a completed but unclosed turn is finished by the next startTurn', async () => {
  const c = await fixtureContent();
  const p = play(E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state, c, NOW);
  assert.ok(p.state.turn && !E.currentTask(p.state));
  const r = E.startTurn(rt(p.state), c, p.now + 60000, { seed: 'b' });
  const fin = r.events.find((e) => e.type === 'turn-finished');
  assert.ok(fin && fin.summary.total > 0);
  assert.equal(metaCalls.length, 1);
  assert.equal(r.state.turn.seed, 'b');
});

test('a turn older than 12 h is dropped; its scored answers stay', async () => {
  const c = await fixtureContent();
  let st = toLearn(E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state, c, 'k:あ');
  st = E.submit(st, c, { correct: true, n: E.currentTask(st).n }, NOW).state;
  const r = E.startTurn(st, c, NOW + 13 * 3600000, { seed: 'b' });
  assert.ok(r.events.some((e) => e.type === 'turn-abandoned'));
  assert.ok(r.state.cards['k:あ|r']);
  assert.equal(r.state.turn.startedAt, NOW + 13 * 3600000);
});

test('leech: 5th lapse marks it, pauses 2 days, shows the mnemonic before the next try', async () => {
  const c = await fixtureContent();
  const st0 = learned(c, ['u01'], { due: NOW + 10 * DAY });
  // mature enough (s >= 21) to get its own exercise instead of a shared board
  st0.cards['k:お|r'] = { s: 22, d: 8, last: NOW - 30 * DAY, due: NOW - DAY, reps: 4, lapses: 4, state: 'review' };
  const r = E.startTurn(st0, c, NOW, { seed: 'l', mode: 'review', size: 4 });
  let st = r.state;
  let t = E.currentTask(st);
  while (t.cardId !== 'k:お|r') { st = E.submit(st, c, { correct: true, n: t.n }, NOW).state; t = E.currentTask(st); }
  const res = E.submit(st, c, { correct: false, n: t.n }, NOW + 1000);
  const card = res.state.cards['k:お|r'];
  assert.equal(card.lapses, 5);
  assert.equal(card.leech, true);
  assert.equal(card.pausedUntil, NOW + 1000 + 2 * DAY);
  assert.ok(res.events.some((e) => e.type === 'leech' && e.itemId === 'k:お'));
  // the retry inside this turn shows the note
  const p = play(res.state, c, NOW + 2000);
  const retry = p.tasks.find((x) => x.cardId === 'k:お|r');
  assert.ok(retry.leech && retry.leech.mn, 'post-it with the mnemonic');
  const f = E.finishTurn(p.state, c, NOW + 5000);
  assert.deepEqual(f.summary.leeches, ['k:お']);
  // paused: not due tomorrow, due again after the pause
  const { dueCards } = await import('../js/core/scheduler.js');
  assert.ok(!dueCards(f.state, c, NOW + DAY).some((x) => x.itemId === 'k:お'));
});

test('production card unlocks after 2 successes with stability >= 3', async () => {
  const c = await fixtureContent();
  const st0 = learned(c, ['u01']);
  st0.cards['k:か|r'] = { s: 4, d: 5, last: NOW - 5 * DAY, due: NOW - DAY, reps: 1, lapses: 0, state: 'review' };
  delete st0.cards['k:か|p'];
  const r = E.startTurn(st0, c, NOW, { seed: 'u', mode: 'review', size: 3 });
  const p = play(r.state, c, NOW);
  assert.ok(p.state.cards['k:か|p']);
  assert.equal(p.state.cards['k:か|p'].state, 'new');
  assert.ok(p.events.some((e) => e.type === 'production-unlocked'));
});

test('exercise kinds never run without what they need', async () => {
  const c = await fixtureContent();
  const all = learned(c, ['u01', 'u02', 'u03', 'u04']);
  const noVoice = { voice: false, keyboard: true };
  const voice = { voice: true, keyboard: true };
  const has = (cardId, kind, caps = noVoice, st = all) => E.runnableKinds(st, c, cardId, caps).includes(kind);
  assert.ok(!has('v:水|r', 'listen-pick'));
  assert.ok(has('v:水|r', 'listen-pick', voice));
  assert.ok(!has('v:水|p', 'type-kana', { voice: true, keyboard: false }));
  assert.ok(has('v:水|p', 'type-kana'));
  assert.ok(!has('k:あ|p', 'type-kana'), 'typing a kana for its romaji would be trivial');
  assert.ok(has('k:あ|p', 'type-kana', voice), 'dictation needs a voice');
  assert.ok(has('g:masu|p', 'build'));
  assert.ok(!has('g:ga-sujeto|p', 'build'), 'no sentence with build data');
  assert.ok(has('j:休|p', 'kanji-parts') && has('j:男|p', 'kanji-parts'));
  assert.ok(!has('j:水|p', 'kanji-parts'), 'single-part kanji');
  assert.ok(has('k:あ|r', 'trucha'));
  assert.ok(!has('k:う|r', 'trucha'), 'no confusables');
  assert.ok(has('j:木|r', 'trucha'));
  assert.ok(has('g:te-kudasai|p', 'conjugate'));
  assert.ok(!has('g:wa-tema|p', 'conjugate'));
  assert.ok(!has('v:火|p', 'conjugate'), 'nouns do not conjugate');
  assert.ok(has('v:食べる|p', 'conjugate'));
  // sentence kinds need every word seen
  const partial = learned(c, ['u01', 'u02']);
  partial.seen['g:wo-objeto'] = NOW;
  partial.seen['v:パン'] = NOW;
  assert.ok(has('g:wo-objeto|r', 'cloze', noVoice, partial), 'masu not seen yet, but it is grammar of the same night');
  partial.seen['g:masu'] = NOW;
  assert.ok(has('g:wo-objeto|r', 'cloze', noVoice, partial));
  // trucha needs the look-alike to be seen
  const early = defaultState(NOW);
  early.seen['k:あ'] = NOW;
  for (const k of ['k:い', 'k:う', 'k:え']) early.seen[k] = NOW;
  assert.ok(!has('k:あ|r', 'trucha', noVoice, early));
});

test('Task.data shapes for every kind', async () => {
  const c = await fixtureContent();
  const st = learned(c, ['u01', 'u02', 'u03', 'u04']);
  const caps = { voice: true, keyboard: true };
  const b = (cardId, kind, extra = {}) => {
    const t = E.buildExerciseTask(st, c, cardId, kind, { caps, seed: 'shape', ...extra });
    assert.ok(t, `${kind} for ${cardId}`);
    return t.data;
  };
  let d = b('v:水|r', 'mc-meaning');
  assert.equal(d.options.length, 4);
  assert.equal(d.options[d.answer].text, 'agua');
  assert.equal(d.prompt.text, '水'); assert.equal(d.prompt.reading, 'みず'); assert.equal(typeof d.prompt.furigana, 'boolean');
  assert.ok(d.explain && d.speak === 'みず');
  d = b('k:さ|p', 'mc-form');
  assert.deepEqual([d.prompt.text, d.prompt.script], ['sa', 'h']);
  assert.equal(d.options[d.answer].text, 'さ');
  d = b('v:コーヒー|p', 'type-kana');
  assert.deepEqual(d.target, { kana: 'コーヒー', jp: 'コーヒー', alts: [] });
  assert.equal(d.script, 'k');
  d = b('j:男|p', 'type-kana');
  assert.equal(d.mode, 'reading'); assert.equal(d.prompt.text, '男'); assert.equal(d.target.kana, 'おとこ');
  d = b('v:水|r', 'listen-pick');
  assert.equal(d.speak, 'みず'); assert.equal(d.show, 'meaning');
  d = b('k:か|r', 'pairs');
  assert.equal(d.left.length, 5); assert.equal(d.right.length, 5); assert.equal(d.target, 'k:か');
  assert.deepEqual(d.left.map((x) => x.key).sort(), d.right.map((x) => x.key).sort());
  d = b('k:き|p', 'trucha');
  assert.ok(d.lookalikes.includes('k:さ')); assert.equal(d.options[d.answer].text, 'き'); assert.ok(d.contrast);
  d = b('g:wo-objeto|r', 'cloze');
  assert.equal(d.input, 'choice'); assert.equal(d.answerText, 'を'); assert.ok(d.sentence.tokens[d.blank].blank);
  assert.ok(!d.sentence.tokens.some((t) => t.t === 'を'), 'the answer is not leaked in the tokens');
  d = b('g:wa-tema|p', 'cloze');
  assert.equal(d.input, 'type'); assert.deepEqual(d.target, { kana: 'は', jp: 'は', alts: [] });
  d = b('g:masu|r', 'cloze');
  assert.ok(d.options.every((o) => o.text.startsWith(d.answerText.slice(0, 1))), 'other forms of the same verb');
  d = b('g:desu|r', 'translate-pick');
  assert.equal(d.options[d.answer].text, d.sentence.es);
  d = b('g:wo-objeto|p', 'build');
  assert.ok(d.chunks.length >= 2 && d.acceptedText.length >= 1 && d.es);
  assert.notEqual(d.chunks.map((x) => x.text).join(''), d.acceptedText[0], 'chunks start shuffled');
  d = b('g:te-kudasai|p', 'conjugate');
  assert.equal(d.form.id, 'te'); assert.ok(d.form.es && d.form.note);
  assert.ok(d.target.kana.endsWith('て') || d.target.kana.endsWith('で'));
  d = b('j:休|p', 'kanji-parts');
  assert.deepEqual(d.slots, ['left', 'right']);
  assert.deepEqual(d.answer.map((k) => d.parts.find((p) => p.key === k).p), ['亻', '木']);
  d = E.buildExerciseTask(st, c, 'g:te-kudasai|p', 'conjugate', { caps: { keyboard: false } }).data;
  assert.equal(d.input, 'choice'); assert.equal(d.options[d.answer].text, d.answerText);
});

test('conjugate accepts the standard alternates (ら抜き etc.)', () => {
  const c = buildContent({
    kana: [], characters: [],
    units: [{ id: 'u01', n: 1, vocab: [{ id: 'v:食べる', jp: '食べる', kana: 'たべる', es: ['comer'], pos: 'v1' }, { id: 'v:a', jp: 'a', kana: 'あ', es: ['x'], pos: 'n' }],
      grammar: [{ id: 'g:pot', title: 'potencial', pattern: '〜られる', explain: 'Poder hacer.', conj: 'potential' }] }],
  });
  const st = defaultState(NOW);
  st.seen['v:食べる'] = NOW; st.seen['g:pot'] = NOW;
  const t = E.buildExerciseTask(st, c, 'g:pot|p', 'conjugate', { caps: { keyboard: true } });
  assert.equal(t.data.target.jp, '食べられる');
  for (const a of conjugateAlts('たべる', 'v1', 'potential')) assert.ok(t.data.target.alts.includes(a), a);
});

test('exercise kind varies between reviews of the same card', async () => {
  const c = await fixtureContent();
  let st = learned(c, ['u01', 'u02', 'u03', 'u04'], { s: 30 });
  let now = NOW;
  const kinds = [];
  const sids = [];
  for (let i = 0; i < 8; i++) {
    st.cards['g:wo-objeto|r'] = { ...st.cards['g:wo-objeto|r'], due: now - 1, last: now - 30 * DAY };
    for (const id of Object.keys(st.cards)) if (id !== 'g:wo-objeto|r') st.cards[id].due = now + 50 * DAY;
    const r = E.startTurn(st, c, now, { seed: 'v' + i, mode: 'review', size: 1, caps: { voice: true } });
    const t = E.currentTask(r.state);
    assert.equal(t.cardId, 'g:wo-objeto|r');
    kinds.push(t.kind);
    if (t.sentenceId) sids.push(t.sentenceId);
    st = E.finishTurn(E.submit(r.state, c, { correct: true, n: t.n }, now).state, c, now).state;
    now += 40 * DAY;
  }
  for (let i = 1; i < kinds.length; i++) assert.notEqual(kinds[i], kinds[i - 1], kinds.join(','));
  for (let i = 1; i < sids.length; i++) assert.notEqual(sids[i], sids[i - 1], 'a different sentence each time');
});

test('furigana hides once the word is known (event once), follows the setting', async () => {
  const c = await fixtureContent();
  const st = learned(c, ['u01', 'u02', 'u03', 'u04']);
  st.cards['v:水|r'].s = 10;
  st.cards['v:飲む|r'].s = 2;
  const ev = [];
  const r = E.startTurn(st, c, NOW, { seed: 'f', mode: 'review', size: 1 });
  void r;
  const t = E.buildExerciseTask(st, c, 'g:wo-objeto|r', 'translate-pick', { seed: 'f2' });
  const tok = (d, text) => d.sentence.tokens.find((x) => x.t === text);
  // translate-pick on a sentence with 水 and 飲みます
  let d = t.data;
  for (let i = 0; !tok(d, '水') && i < 20; i++) d = E.buildExerciseTask(st, c, 'g:wo-objeto|r', 'translate-pick', { seed: 'f' + i }).data;
  assert.equal(tok(d, '水').furigana, false);
  assert.equal(tok(d, '飲みます').furigana, true);
  assert.equal(tok(d, '水').r, 'みず', 'reading is still there to peek');
  // inside a turn the event fires once
  let s2 = { ...st, cards: { ...st.cards } };
  for (const id of Object.keys(s2.cards)) s2.cards[id] = { ...s2.cards[id], due: NOW + 99 * DAY };
  s2.cards['v:水|r'] = { ...s2.cards['v:水|r'], due: NOW - 1, last: NOW - 20 * DAY, s: 10 };
  let tries = 0;
  let r2;
  do {
    r2 = E.startTurn(s2, c, NOW, { seed: 'ff' + tries++, mode: 'review', size: 1 });
  } while (!(E.currentTask(r2.state).data.prompt && E.currentTask(r2.state).data.prompt.text === '水') && tries < 30);
  ev.push(...r2.events);
  assert.ok(ev.some((e) => e.type === 'furigana-off' && e.itemId === 'v:水'));
  assert.deepEqual(r2.state.meta.flags.furiganaSeen, ['v:水']);
  const again = E.buildExerciseTask(r2.state, c, 'v:水|r', 'mc-meaning');
  assert.equal(again.data.prompt.furigana, false);
  st.settings = { ...st.settings, furigana: 'siempre' };
  assert.equal(E.buildExerciseTask(st, c, 'v:水|r', 'mc-meaning').data.prompt.furigana, true);
});

test('romaji help only on kana nights and only for kana not yet mastered', () => {
  const kana = [
    { id: 'k:あ', ch: 'あ', ro: 'a', script: 'h', kind: 'base', confuse: [] },
    { id: 'k:い', ch: 'い', ro: 'i', script: 'h', kind: 'base', confuse: [] },
    { id: 'k:え', ch: 'え', ro: 'e', script: 'h', kind: 'base', confuse: [] },
  ];
  const c = buildContent({
    kana, characters: [],
    units: [{ id: 'u01', n: 1, level: 'kana', kana: ['k:あ', 'k:い', 'k:え'],
      vocab: [{ id: 'v:あい', jp: 'あい', kana: 'あい', es: ['amor'], pos: 'n' }, { id: 'v:いえ', jp: 'いえ', kana: 'いえ', es: ['casa'], pos: 'n' }, { id: 'v:え', jp: 'え', kana: 'え', es: ['dibujo'], pos: 'n' }] }],
  });
  let st = defaultState(NOW);
  for (const id of ['k:あ', 'k:い', 'k:え', 'v:あい', 'v:いえ', 'v:え']) { st.seen[id] = NOW; st.cards[id + '|r'] = { ...review(newCard(), 3, NOW - DAY), due: NOW + DAY }; }
  st.cards['k:あ|r'].s = 20;
  st.cards['v:あい|r'].due = NOW - 1;
  const r = E.startTurn(st, c, NOW, { seed: 'r', size: 1 });
  const t = E.currentTask(r.state);
  assert.equal(t.itemId, 'v:あい');
  assert.deepEqual(t.data.romaji, { い: 'i' });
  st.settings.romajiHelp = false;
  assert.equal(E.currentTask(E.startTurn(st, c, NOW, { seed: 'r', size: 1 }).state).data.romaji, null);
});

test('night complete: the last intros end with the episode; then the next night unlocks', async () => {
  const c = await fixtureContent();
  const st = learned(c, ['u01', 'u02'], { due: NOW + 9 * DAY });
  const r = E.startTurn(st, c, NOW, { seed: 'e', size: 20 });
  assert.equal(r.state.turn.planned.episode, 'u03');
  const p = play(r.state, c, NOW);
  const last = p.tasks.at(-1);
  assert.equal(last.kind, 'dialogue');
  assert.equal(last.data.unit, 'u03');
  assert.equal(last.who, 'c:yuki');
  assert.ok(last.data.lines.length === 2 && last.data.questions.length === 1 && last.data.hook);
  assert.ok(last.data.lines[0].sentence.tokens.find((x) => x.v === 'v:パン').gloss === 'pan');
  assert.ok(p.events.some((e) => e.type === 'episode-ready' && e.unit === 'u03'));
  assert.ok(p.events.some((e) => e.type === 'unit-done' && e.unit === 'u03'));
  assert.ok(p.state.units.u03.episodeDone && p.state.units.u03.completedAt);
  const status = E.unitStatus(p.state, c);
  assert.deepEqual(status.map((x) => x.status), ['done', 'done', 'done', 'available']);
  const f = E.finishTurn(p.state, c, p.now);
  assert.deepEqual(f.summary.episode, { unit: 'u03', character: 'c:yuki' });
});

test('a night without an episode completes on its last intro', async () => {
  const c = await fixtureContent();
  const st = defaultState(NOW);
  for (const id of c.unitById.u01.order.slice(0, 11)) { st.seen[id] = NOW - DAY; st.cards[id + '|r'] = { ...review(newCard(), 3, NOW - DAY) }; }
  const p = play(E.startTurn(st, c, NOW, { seed: 'k' }).state, c, NOW);
  assert.ok(p.events.some((e) => e.type === 'unit-done' && e.unit === 'u01'));
  assert.ok(p.state.units.u01.completedAt);
  assert.ok(!p.tasks.some((t) => t.kind === 'dialogue'));
});

test('finishTurn: summary for the motivation systems, turn cleared', async () => {
  const c = await fixtureContent();
  const p = play(E.startTurn(defaultState(NOW), c, NOW, { seed: 'a' }).state, c, NOW, (t) => ({ correct: t.n !== 4 }));
  const f = E.finishTurn(p.state, c, p.now);
  assert.equal(f.state.turn, null);
  assert.equal(f.state.metaApplied, 1);
  assert.equal(metaCalls.length, 1);
  const s = f.summary;
  for (const k of ['day', 'dayKey', 'startedAt', 'endedAt', 'mode', 'total', 'correct', 'firstTryCorrect', 'accuracy', 'reviews', 'newItems', 'units', 'production', 'bestCombo', 'byCharacter', 'leeches', 'furiganaDropped', 'episode']) assert.ok(k in s, k);
  assert.ok(s.total > 0 && s.correct < s.total);
  assert.equal(s.accuracy, s.correct / s.total);
  assert.deepEqual(s.units, ['u01']);
  assert.ok(s.newItems.length >= 3);
  assert.deepEqual(f.events, [{ type: 'yen', amount: 1 }]);
  assert.deepEqual(E.finishTurn(f.state, c, p.now), { state: f.state, summary: null, events: [] });
});

test('rolling accuracy under 70 % stops new items for the rest of the turn', async () => {
  const c = await fixtureContent();
  const st = learned(c, ['u01'], { due: NOW + 9 * DAY });
  const r = E.startTurn(st, c, NOW, { seed: 'acc', size: 20 });
  const planned = r.state.turn.planned.newItems.length;
  const p = play(r.state, c, NOW, (t) => ({ correct: t.kind === 'intro' }));
  assert.ok(p.events.some((e) => e.type === 'new-paused'));
  const intros = p.tasks.filter((t) => t.kind === 'intro').length;
  assert.ok(intros < planned, `${intros} of ${planned}`);
});

test('clock jumps forward and backward never corrupt state', async () => {
  const c = await fixtureContent();
  let st = defaultState(NOW);
  let now = NOW;
  for (const jump of [0, 30 * DAY, -5 * DAY, 400 * DAY, -400 * DAY, DAY]) {
    now += jump;
    const r = E.startTurn(st, c, now, { seed: 'j' + jump });
    const p = play(r.state, c, now, (t) => ({ correct: t.n % 3 !== 0 }));
    st = E.finishTurn(p.state, c, p.now).state;
    for (const card of Object.values(st.cards)) {
      if (card.state === 'new') continue;
      for (const k of ['s', 'd', 'last', 'due', 'reps', 'lapses']) assert.ok(Number.isFinite(card[k]), `${k} finite`);
      assert.ok(card.s > 0 && card.d >= 1 && card.d <= 10);
    }
    assert.ok(st.meta.newToday.count <= st.settings.newPerDay);
  }
});

test('placement and test-out seed earlier nights as known', async () => {
  const c = await fixtureContent();
  const r = E.applyPlacement(defaultState(NOW), c, 3, NOW);
  const st = r.state;
  assert.ok(st.units.u01.testedOut && st.units.u02.testedOut && !st.units.u03);
  assert.equal(st.cards['v:水|r'].s, 10);
  assert.equal(st.cards['v:水|p'], undefined, 'production unlocks after verifying');
  assert.ok(st.seen['j:休']);
  assert.ok(st.meta.flags.placed);
  assert.deepEqual(E.unitStatus(st, c).map((x) => x.status), ['done', 'done', 'available', 'locked']);
  const t = E.testOutUnit(st, c, 'u03', NOW);
  assert.equal(E.unitStatus(t.state, c)[2].status, 'done');
  assert.equal(E.testOutUnit(st, c, 'u04', NOW).state, st, 'locked night cannot be tested out');
  const nt = E.currentTask(E.startTurn(st, c, NOW, { seed: 'p' }).state);
  assert.equal(nt.itemId, 'v:私');
});

test('home helpers: dueCount (capped), nextEpisode, previewTomorrow', async () => {
  const c = await fixtureContent();
  const st = learned(c, ['u01', 'u02'], { due: NOW - DAY });
  const dc = E.dueCount(st, NOW);
  assert.ok(dc.count > 12 && dc.shown === 12 && dc.more);
  const ep = E.nextEpisode(st, c);
  assert.equal(ep.unit, 'u03');
  assert.equal(ep.character, 'c:yuki');
  assert.equal(ep.hook, 'Tanaka se olvidó el paraguas. ¿Volverá a buscarlo?', 'pending hook from the last episode read');
  assert.equal(ep.recap, 'Yuki vino a ayudar con el camión.');
  assert.equal(ep.ready, false);
  assert.equal(ep.left, 6);
  const pv = E.previewTomorrow(st, c, NOW);
  assert.equal(pv.newItems, 6);
  assert.ok(pv.due >= dc.count);
  assert.equal(pv.episode.unit, 'u03');
});

test('hour helper', () => {
  assert.equal(E.hourOf(0), '22:00');
  assert.equal(E.hourOf(60), '23:00');
  assert.equal(E.hourOf(120), '00:00');
  assert.equal(E.hourOf(420), '05:00');
  assert.equal(E.SHIFT_MINUTES, 420);
  assert.equal(E.hourOf(999), '05:00');
});

// ---------------------------------------------------------------- performance
function bigCourse() {
  const H = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ';
  const units = [];
  let w = 0;
  const allVocab = [];
  for (let n = 1; n <= 60; n++) {
    const id = `u${String(n).padStart(2, '0')}`;
    const vocab = [];
    for (let i = 0; i < 20; i++) {
      const kana = H[(w * 7) % H.length] + H[(w * 13 + 5) % H.length] + H[(w * 3 + 1) % H.length] + String(w);
      const v = { id: `v:w${w}`, jp: `語${w}`, kana, es: [`palabra ${w}`], pos: ['n', 'v1', 'v5', 'adj-i'][w % 4] };
      if (v.pos === 'v1') { v.kana = kana.replace(/\d+$/, '') + 'える'; v.jp = `語${w}える`; }
      if (v.pos === 'v5') { v.kana = kana.replace(/\d+$/, '') + 'く'; v.jp = `語${w}く`; }
      if (v.pos === 'adj-i') { v.kana = kana.replace(/\d+$/, '') + 'い'; v.jp = `語${w}い`; }
      vocab.push(v); allVocab.push(v); w++;
    }
    const grammar = [0, 1, 2, 3, 4].map((g) => ({ id: `g:${n}-${g}`, title: `gramática ${n}.${g}`, pattern: `〜${n}${g}`, explain: 'Explicación.' }));
    const sentences = [];
    for (let s = 0; s < 17; s++) {
      const a = allVocab[(n * 31 + s * 7) % allVocab.length];
      const b = vocab[s % vocab.length];
      const g = grammar[s % 5];
      const tokens = [{ t: a.jp, r: a.kana, v: a.id }, { t: 'を', p: true, g: g.id }, { t: b.jp, r: b.kana, v: b.id }, { t: '。', x: true }];
      sentences.push({ id: `s:${id}-${s}`, jp: tokens.map((t) => t.t).join(''), es: `frase ${n}-${s}`, tokens, g: [g.id],
        build: { chunks: [a.jp + 'を', b.jp, '。'], alts: [] } });
    }
    units.push({ id, n, level: 'N5', character: 'c:x', vocab, grammar, sentences,
      dialogue: { title: 't', lines: [{ who: 'c:x', s: sentences[0].id }], questions: [{ q: '?', options: ['a', 'b'], answer: 0 }], hook: 'h' } });
  }
  return buildContent({ kana: [], characters: [{ id: 'c:x', name: 'X' }], units });
}

test('performance: startTurn on a 60-night course stays under 50 ms', () => {
  const c = bigCourse();
  assert.ok(Object.keys(c.items).length >= 1500 && Object.keys(c.sentences).length >= 1000);
  const st = defaultState(NOW);
  for (const u of c.units.slice(0, 50)) {
    for (const id of u.order) {
      st.seen[id] = NOW - 30 * DAY;
      st.cards[id + '|r'] = { s: 5 + (id.length % 20), d: 5, last: NOW - 20 * DAY, due: NOW - (id.length % 5) * DAY, reps: 3, lapses: 0, state: 'review' };
      st.cards[id + '|p'] = { s: 3, d: 6, last: NOW - 10 * DAY, due: NOW + DAY, reps: 2, lapses: 0, state: 'review' };
    }
    st.units[u.id] = { episodeDone: true, completedAt: NOW - DAY };
  }
  const times = [];
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now();
    const r = E.startTurn(st, c, NOW + i, { seed: 'perf' + i, caps: { voice: true } });
    times.push(performance.now() - t0);
    assert.ok(E.currentTask(r.state));
  }
  times.sort((a, b) => a - b);
  const median = times[3];
  assert.ok(median < 50, `startTurn median ${median.toFixed(1)} ms`);
  // a submit is cheap too
  let s = E.startTurn(st, c, NOW, { seed: 'perf' }).state;
  const t0 = performance.now();
  for (let i = 0; i < 10 && E.currentTask(s); i++) s = E.submit(s, c, { correct: true, n: E.currentTask(s).n }, NOW + i).state;
  assert.ok((performance.now() - t0) / 10 < 50);
});

// ---------------------------------------------------------------- real data/ folder
test('real data: plays turns through the first kana night and its narrated episode', async () => {
  E.setMeta(null); // the real motivation systems
  const { realContent } = await import('./helpers/realdata.mjs');
  const { checkTask } = await import('./helpers/sim.mjs');
  const c = await realContent();
  assert.ok(c.units.length >= 2 && c.unitById.u01, 'units load without data/index.json');
  let st = defaultState(NOW);
  let now = NOW;
  const kinds = new Set();
  let dialogue = null;
  const rep = { kinds: {} };
  for (let day = 0; day < 10 && !(st.units.u01 && st.units.u01.completedAt); day++) {
    for (let k = 0; k < 2; k++) {
      const caps = { voice: day % 2 === 0, keyboard: true };
      const r = E.startTurn(st, c, now, { seed: 'real' + day + k, caps });
      st = r.state;
      let t;
      while ((t = E.currentTask(st))) {
        checkTask(t, st, c, caps, rep);
        kinds.add(t.kind);
        if (t.kind === 'dialogue') dialogue = t;
        if (t.who) assert.notEqual(t.who, 'c:you', 'the player never asks the player');
        st = rt(E.submit(st, c, { correct: t.n % 6 !== 0, ms: 2500, n: t.n }, (now += 15000)).state);
      }
      st = rt(E.finishTurn(st, c, now).state);
      now += 3 * 3600000;
    }
    now = NOW + (day + 1) * DAY;
  }
  assert.ok(st.units.u01 && st.units.u01.episodeDone, 'u01 episode read');
  if (c.unitById.u01.dialogue.lines.some((l) => l.narr)) {
    assert.ok(dialogue.data.lines.some((l) => l.narr), 'narration kept');
    const order = c.unitById.u01.dialogue.lines.map((l) => (l.narr ? 'n' : 's')).join('');
    assert.equal(dialogue.data.lines.map((l) => (l.narr ? 'n' : 's')).join(''), order, 'lines in order');
  }
  assert.ok(st.meta.streak.count >= 1, 'meta.applyTurn ran');
});

test('real data: small/special kana are recognition-only, multiple choice only', async () => {
  const { realContent } = await import('./helpers/realdata.mjs');
  const c = await realContent();
  const concept = Object.values(c.items).filter((it) => it.concept && it.unit);
  if (!concept.length) return; // not taught yet in the current data
  const st = defaultState(NOW);
  for (const it of Object.values(c.items)) if (it.unit && it.n <= concept[0].n) { st.seen[it.id] = NOW; st.cards[it.id + '|r'] = { ...review(newCard(), 3, NOW - DAY), s: 30 }; }
  for (const it of concept.filter((x) => st.seen[x.id])) {
    const kinds = E.runnableKinds(st, c, it.id + '|r', { voice: true, keyboard: true });
    assert.ok(kinds.includes('mc-meaning'));
    const d = E.buildExerciseTask(st, c, it.id + '|r', 'mc-meaning', { seed: 'c' }).data;
    for (const o of d.options) {
      const oi = c.items[o.itemId];
      assert.ok(oi.concept || it.confuse.includes(oi.id), `${o.text} as distractor for ${it.ch}`);
    }
    assert.equal(d.explain, it.mn);
  }
  // an ordinary kana never gets a concept kana as distractor
  const d = E.buildExerciseTask(st, c, 'k:あ|r', 'mc-meaning', { seed: 'x' }).data;
  assert.ok(d.options.every((o) => !c.items[o.itemId].concept));
});
