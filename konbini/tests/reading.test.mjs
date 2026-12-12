// Lectura larga (js/core/reading.js): data for the exercise, status, the home nudge and the record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildContent } from '../js/core/content.js';
import { defaultState, migrate, exportSave, importSave } from '../js/core/store.js';
import {
  readingData, readingStatus, pendingReading, recordReading, readingChars, readingNotes, suggestedMinutes, READING_YEN,
} from '../js/core/reading.js';
import { deepFreeze } from './_fixtures.mjs';

const NOW = new Date(2026, 5, 10, 21, 0).getTime();
const DAY = 86400000;

const line = (tokens, es = 'x') => ({ jp: tokens.map((t) => t.t).join(''), es, tokens });
const q = (answer, why = 'Lo dice el primer párrafo.') => ({
  q: line([{ t: '水', r: 'みず', v: 'v:水' }, { t: 'は', p: true }, { t: '？', x: true }], '¿El agua?'),
  options: ['あ', 'い', 'う', 'え'].map((k) => line([{ t: k }], `opción ${k}`)),
  answer, why,
});
function reading() {
  return {
    kind: 'carta',
    title: line([{ t: '水', r: 'みず', v: 'v:水' }, { t: 'の', p: true }, { t: '手紙', r: 'てがみ', n: 'carta' }], 'La carta del agua'),
    intro: 'Una carta que dejó un cliente.',
    paras: [
      [line([{ t: '筆者', r: 'ひっしゃ', n: 'quien escribe el texto' }, { t: 'は', p: true }, { t: '水', r: 'みず', v: 'v:水', u: true }, { t: 'を', p: true }, { t: 'ください', v: 'v:ください' }, { t: '。', x: true }], 'Quien escribe pide agua.')],
      [line([{ t: '水', r: 'みず', v: 'v:水' }, { t: '、', x: true }, { t: '手紙', r: 'てがみ', n: 'carta' }, { t: '。', x: true }], 'Agua, carta.'),
        line([{ t: 'ください', v: 'v:ください' }, { t: '。', x: true }], 'Por favor.')],
    ],
    questions: [q(1), q(2)],
  };
}
function course() {
  const unit = (n, extra = {}) => ({
    id: `u0${n}`, n, level: 'N5', title: `Noche ${n}`, character: 'c:tanaka', kana: [], kanji: [], grammar: [], sentences: [],
    vocab: [], dialogue: { title: 'Ep', lines: [{ narr: 'x' }], questions: [] }, ...extra,
  });
  const units = [
    unit(1, { vocab: [{ id: 'v:水', jp: '水', kana: 'みず', es: ['agua'], pos: 'n' }, { id: 'v:ください', jp: 'ください', kana: 'ください', es: ['por favor'], pos: 'exp' }], reading: reading() }),
    unit(2),
    unit(3, { reading: reading() }),
  ];
  return buildContent({ index: null, characters: [{ id: 'c:tanaka', name: '田中さん' }], kana: [], units });
}
const done = (st, ...ids) => ({ ...st, units: Object.fromEntries(ids.map((id) => [id, { episodeDone: true, testedOut: false, completedAt: NOW }])) });

test('readingData: lines, notes, length and the exam time', () => {
  const c = course();
  const st = defaultState(NOW);
  const d = readingData(c, c.unitById.u01, st);
  assert.equal(d.unit, 'u01');
  assert.equal(d.n, 1);
  assert.equal(d.kind, 'carta');
  assert.equal(d.intro, 'Una carta que dejó un cliente.');
  assert.equal(d.title.jp, '水の手紙');
  assert.equal(d.paras.length, 2);
  assert.equal(d.paras[1].length, 2);
  assert.equal(d.questions.length, 2);
  assert.equal(d.questions[0].options.length, 4);
  assert.equal(d.questions[1].answer, 2);
  assert.equal(d.questions[0].why, 'Lo dice el primer párrafo.');
  // notes: each once, in order of first appearance (title first)
  assert.deepEqual(d.notes, [{ t: '手紙', r: 'てがみ', n: 'carta' }, { t: '筆者', r: 'ひっしゃ', n: 'quien escribe el texto' }]);
  // 筆者は水をください + 水手紙 + ください = 9 + 3 + 4 (punctuation not counted)
  assert.equal(d.chars, 16);
  assert.equal(d.chars, readingChars(c.unitById.u01.reading));
  assert.equal(d.minutes, 2);
  assert.equal(readingData(c, c.unitById.u02, st), null, 'no reading -> null');
  assert.equal(readingData(c, 'u03', st).unit, 'u03', 'unit id works too');
});

test('readingData tokens are enriched like episode sentences; notes keep furigana and gloss', () => {
  const c = course();
  const st = defaultState(NOW);
  const [first] = readingData(c, c.unitById.u01, st).paras[0];
  const [note, wa, mizu, , kudasai, maru] = first.tokens;
  assert.deepEqual(note, { t: '筆者', n: 'quien escribe el texto', gloss: 'quien escribe el texto', r: 'ひっしゃ', furigana: true });
  assert.deepEqual(wa, { t: 'は', p: true, furigana: false });
  assert.deepEqual(mizu, { t: '水', v: 'v:水', gloss: 'agua', r: 'みず', furigana: true, u: true });
  assert.equal(kudasai.furigana, false, 'kana-only word: no furigana');
  assert.equal(kudasai.gloss, 'por favor');
  assert.deepEqual(maru, { t: '。', x: true });

  // mastered word (|r stability > 7 days): furigana goes away, as in the turn; the note keeps it
  const mastered = { ...st, cards: { 'v:水|r': { s: 30, d: 5, last: NOW, due: NOW + 30 * DAY, reps: 4, lapses: 0, state: 'review' } } };
  const [first2] = readingData(c, c.unitById.u01, mastered).paras[0];
  assert.equal(first2.tokens[2].furigana, false);
  assert.equal(first2.tokens[2].r, 'みず', 'the reading is still there to peek');
  assert.equal(first2.tokens[0].furigana, true);
  // the furigana setting is honoured
  const nunca = { ...st, settings: { ...st.settings, furigana: 'nunca' } };
  const [first3] = readingData(c, c.unitById.u01, nunca).paras[0];
  assert.equal(first3.tokens[2].furigana, false);
  assert.equal(first3.tokens[0].furigana, true, 'notes always show their reading');
});

test('suggestedMinutes: about a minute per 100 characters, at least 2', () => {
  assert.equal(suggestedMinutes(0), 2);
  assert.equal(suggestedMinutes(140), 2);
  assert.equal(suggestedMinutes(260), 3);
  assert.equal(suggestedMinutes(550), 6);
  assert.equal(suggestedMinutes(740), 7);
});

test('readingNotes dedupes by surface across passage and questions', () => {
  const r = reading();
  r.questions[0].options[3] = line([{ t: '封筒', r: 'ふうとう', n: 'sobre' }]);
  assert.deepEqual(readingNotes(r).map((n) => n.t), ['手紙', '筆者', '封筒']);
});

test('readingStatus: locked until the night is done, then nueva, then leída', () => {
  const c = course();
  let st = defaultState(NOW);
  assert.deepEqual(readingStatus(st, c, 'u01'), { has: true, open: false, done: false, right: 0, of: 2, best: 0, tries: 0, ms: 0, at: null });
  assert.equal(readingStatus(st, c, 'u02').has, false);
  st = done(st, 'u01');
  assert.equal(readingStatus(st, c, 'u01').open, true);
  assert.equal(readingStatus(st, c, 'u01').done, false);
  st = recordReading(st, 'u01', { right: 1, of: 2, ms: 90000, lookups: 3 }, NOW).state;
  assert.deepEqual(readingStatus(st, c, 'u01'), { has: true, open: true, done: true, right: 1, of: 2, best: 1, tries: 1, ms: 90000, at: NOW });
});

test('pendingReading: the latest done night with an unread reading', () => {
  const c = course();
  let st = defaultState(NOW);
  assert.equal(pendingReading(st, c), null, 'nothing done yet');
  st = done(st, 'u01');
  assert.equal(pendingReading(st, c).unit, 'u01');
  st = done(st, 'u01', 'u02', 'u03');
  const p = pendingReading(st, c);
  assert.equal(p.unit, 'u03');
  assert.equal(p.n, 3);
  assert.deepEqual(p.title, { jp: '水の手紙', es: 'La carta del agua' });
  assert.equal(p.kind, 'carta');
  st = recordReading(st, 'u03', { right: 2, of: 2, ms: 1 }, NOW).state;
  assert.equal(pendingReading(st, c).unit, 'u01', 'u02 has no reading');
  st = recordReading(st, 'u01', { right: 0, of: 2, ms: 1 }, NOW).state;
  assert.equal(pendingReading(st, c), null, 'a completed reading never nags again, whatever the score');
});

test('recordReading: pays once, keeps the best, counts tries, never mutates', () => {
  const st = deepFreeze(defaultState(NOW));
  const a = recordReading(st, 'u01', { right: 1, of: 2, ms: 120000, lookups: 4 }, NOW);
  assert.equal(a.firstTime, true);
  assert.equal(a.reward, READING_YEN);
  assert.equal(a.state.meta.yen, READING_YEN);
  assert.equal(a.state.meta.yenTotal, READING_YEN);
  assert.deepEqual(a.state.readings.u01, { right: 1, of: 2, best: 1, tries: 1, ms: 120000, at: NOW });
  assert.equal(st.readings.u01, undefined);
  assert.equal(st.meta.yen, 0);
  const b = recordReading(deepFreeze(a.state), 'u01', { right: 2, of: 2, ms: 60000 }, NOW + DAY);
  assert.equal(b.firstTime, false);
  assert.equal(b.reward, 0);
  assert.equal(b.state.meta.yen, READING_YEN);
  assert.deepEqual(b.state.readings.u01, { right: 2, of: 2, best: 2, tries: 2, ms: 60000, at: NOW + DAY });
  const c = recordReading(b.state, 'u01', { right: 0, of: 2, ms: 1000 }, NOW + 2 * DAY);
  assert.equal(c.state.readings.u01.best, 2, 'best never goes down');
  assert.equal(c.state.readings.u01.right, 0);
  // garbage in -> sane numbers
  const d = recordReading(defaultState(NOW), 'u05', { right: 9, of: 4, ms: -5 }, NOW);
  assert.deepEqual(d.state.readings.u05, { right: 4, of: 4, best: 4, tries: 1, ms: 0, at: NOW });
  // a state with no readings field (older save shape) works
  const old = { ...defaultState(NOW) };
  delete old.readings;
  assert.equal(recordReading(old, 'u01', { right: 1, of: 2, ms: 5 }, NOW).firstTime, true);
});

test('saves: no readings loads as {}, readings survive save/export/import, junk is dropped', () => {
  const raw = JSON.parse(JSON.stringify(defaultState(NOW)));
  delete raw.readings;
  assert.deepEqual(migrate(raw, NOW).readings, {});
  const st = recordReading(defaultState(NOW), 'u07', { right: 3, of: 4, ms: 300000 }, NOW).state;
  const back = importSave(exportSave(st));
  assert.deepEqual(back.readings, { u07: { right: 3, of: 4, best: 3, tries: 1, ms: 300000, at: NOW } });
  assert.equal(back.meta.yen, READING_YEN);
  const junk = migrate({ ...raw, readings: { u01: 'x', nope: { right: 1, of: 1 }, u02: { right: '2', of: 3, best: 9, tries: 0, at: 'ayer' } } }, NOW);
  assert.deepEqual(junk.readings, { u02: { right: 0, of: 3, best: 3, tries: 1, ms: 0, at: null } });
  assert.deepEqual(migrate({ ...raw, readings: [1, 2] }, NOW).readings, {});
});

test('readingData keeps the line break ("br") of a passage sentence, and only when it is true', () => {
  const c = course();
  const u = structuredClone(c.unitById.u01);
  u.reading.paras[1][0].br = true;
  u.reading.paras[1][1].br = 'x';
  const d = readingData(c, u, defaultState(NOW));
  assert.equal(d.paras[1][0].br, true);
  assert.equal('br' in d.paras[1][1], false);
  assert.equal('br' in d.paras[0][0], false);
});
