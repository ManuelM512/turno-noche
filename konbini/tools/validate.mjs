#!/usr/bin/env node
// Content validator for Turno Noche (SPEC §4). Checking logic is importable:
//   import { validateCourse } from './tools/validate.mjs'
//   const { errors, warnings, stats } = validateCourse({ units, kana, characters })
// The CLI at the bottom is a thin wrapper.
//
// Every issue is { severity, file, id, rule, message }; formatIssue() renders it as
// "u07.json  s:u07-03  [rule]  what is wrong (expected …)".

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isKana, isHiragana, isKanji, hasKanji, toHiragana } from '../js/core/kana.js';
import { mayBeMarkedParticle } from './particles.mjs';

export const POS = ['n', 'v1', 'v5', 'vs', 'vk', 'adj-i', 'adj-na', 'adv', 'prt', 'exp', 'ctr', 'num', 'pn', 'conj', 'int'];
export const LEVELS = ['kana', 'N5', 'N4', 'N3'];
export const LAYOUTS = ['lr', 'tb', 'enc', 'single'];

const U_ROW = 'うくぐすずつづぬふぶぷむゆるゔ';
const IE_ROW = 'いきぎしじちぢにひびぴみりぃえけげせぜてでねへべぺめれぇ';
const IGNORED_KANA = 'ゝゞヽヾ';
const SENTENCE_END = /[。！？]/gu;
const PUNCT_ONLY = /^[\p{P}\p{S}\s]+$/u;
const PUNCT_ALL = /[\p{P}\p{S}\s]/gu;

const KEYS = {
  unit: ['id', 'n', 'level', 'title', 'theme', 'character', 'intro', 'kana', 'vocab', 'kanji', 'grammar', 'sentences', 'dialogue', 'reading', '__file'],
  vocab: ['id', 'jp', 'kana', 'es', 'pos', 'note'],
  kanji: ['id', 'ch', 'es', 'on', 'kun', 'layout', 'parts', 'mn', 'words', 'confuse'],
  grammar: ['id', 'title', 'pattern', 'explain', 'contrast'],
  sentence: ['id', 'jp', 'es', 'who', 'tokens', 'g', 'build'],
  token: ['t', 'r', 'v', 'p', 'g', 'x'],
  build: ['chunks', 'alts'],
  dialogue: ['title', 'lines', 'questions', 'recap', 'hook'],
  // lectura larga (optional): lines are {jp, es, tokens}; tokens add n (note) and u (underlined)
  reading: ['kind', 'title', 'intro', 'paras', 'questions'],
  readingLine: ['jp', 'es', 'tokens', 'br'],
  readingQuestion: ['q', 'options', 'answer', 'why'],
  readingToken: ['t', 'r', 'v', 'p', 'g', 'x', 'n', 'u'],
};

// Lectura larga bands per level: passage characters (no punctuation/whitespace) and question count.
export const READING_CHARS = { N5: [100, 320], N4: [280, 520], N3: [450, 750] };
export const READING_QUESTIONS = { N5: [2, 3], N4: [3, 4], N3: [4, 4] };
export const READING_MAX_NOTES = 5;

/** Every {jp, es, tokens} line of a reading: title, passage sentences, questions and options. */
function readingLines(r) {
  const out = [];
  if (!isObj(r)) return out;
  out.push(r.title);
  for (const p of Array.isArray(r.paras) ? r.paras : []) for (const s of Array.isArray(p) ? p : []) out.push(s);
  for (const q of Array.isArray(r.questions) ? r.questions : []) {
    if (!isObj(q)) continue;
    out.push(q.q);
    for (const o of Array.isArray(q.options) ? q.options : []) out.push(o);
  }
  return out.filter(isObj);
}

const isStr = (x) => typeof x === 'string';
const nonEmpty = (x) => isStr(x) && x.trim() !== '';
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const chars = (s) => Array.from(String(s));
const show = (v) => JSON.stringify(v);

export function formatIssue(i) {
  return `${i.file}  ${i.id ? i.id + '  ' : ''}[${i.rule}]  ${i.message}`;
}

/**
 * @param {{units:object[], kana:object[], characters:object[]}} course
 * @param {{only?: string[]}} [opts] only report issues of these unit ids (all units still feed the context)
 */
export function validateCourse({ units, kana, characters }, opts = {}) {
  const issues = [];
  const fileOf = (u) => (isObj(u) && (u.__file || (isStr(u.id) ? `${u.id}.json` : '?.json'))) || '?.json';
  const only = opts.only ? new Set(opts.only) : null;

  const push = (severity, u, id, rule, message) => issues.push({ severity, file: fileOf(u), id: id || '', rule, message });
  const mk = (u) => ({
    err: (id, rule, msg) => push('error', u, id, rule, msg),
    warn: (id, rule, msg) => push('warning', u, id, rule, msg),
  });

  // ---- context
  const kanaList = Array.isArray(kana) ? kana : [];
  const kanaById = new Map(kanaList.map((k) => [k.id, k]));
  const charIds = new Set((Array.isArray(characters) ? characters : []).map((c) => c.id));

  const list = (Array.isArray(units) ? units : []).filter(isObj)
    .slice().sort((a, b) => fileOf(a).localeCompare(fileOf(b)));

  // ---- phase 1: definitions (first definition wins, later ones are duplicates)
  const vocabDef = new Map();   // id -> { idx, jp }
  const kanjiDef = new Map();   // id -> { idx, ch }
  const kanjiByCh = new Map();  // ch -> idx
  const grammarDef = new Map(); // id -> idx
  const sentDef = new Map();    // id -> idx
  const kanaDef = new Map();    // kana id -> idx
  const dupMsg = (kind, id, first, here) => `${kind} ${id} already defined in ${fileOf(list[first])}; each item is defined once, in the unit that teaches it (found again in ${fileOf(list[here])})`;
  const arr = (x) => (Array.isArray(x) ? x : []);

  list.forEach((u, idx) => {
    const { err } = mk(u);
    for (const v of arr(u.vocab)) {
      if (!isObj(v) || !isStr(v.id)) continue;
      if (vocabDef.has(v.id)) err(v.id, 'dup-vocab', dupMsg('vocab', v.id, vocabDef.get(v.id).idx, idx));
      else vocabDef.set(v.id, { idx, jp: v.jp });
    }
    for (const k of arr(u.kanji)) {
      if (!isObj(k) || !isStr(k.id)) continue;
      if (kanjiDef.has(k.id)) err(k.id, 'dup-kanji', dupMsg('kanji', k.id, kanjiDef.get(k.id).idx, idx));
      else {
        kanjiDef.set(k.id, { idx, ch: k.ch });
        if (isStr(k.ch) && !kanjiByCh.has(k.ch)) kanjiByCh.set(k.ch, idx);
      }
    }
    for (const g of arr(u.grammar)) {
      if (!isObj(g) || !isStr(g.id)) continue;
      if (grammarDef.has(g.id)) err(g.id, 'dup-grammar', dupMsg('grammar', g.id, grammarDef.get(g.id), idx));
      else grammarDef.set(g.id, idx);
    }
    for (const s of arr(u.sentences)) {
      if (!isObj(s) || !isStr(s.id)) continue;
      if (sentDef.has(s.id)) err(s.id, 'dup-sentence', dupMsg('sentence', s.id, sentDef.get(s.id), idx));
      else sentDef.set(s.id, idx);
    }
    for (const k of arr(u.kana)) {
      if (!isStr(k)) continue;
      if (kanaDef.has(k)) err(k, 'dup-kana', dupMsg('kana', k, kanaDef.get(k), idx));
      else kanaDef.set(k, idx);
    }
  });

  // Taught kana CHARACTERS at unit idx = characters of every kana.json entry listed in the
  // "kana" arrays of units 0..idx (so k:きゃ teaches both き and ゃ).
  const taughtAt = [];
  {
    const acc = new Set();
    list.forEach((u, idx) => {
      for (const k of arr(u.kana)) { const e = isStr(k) ? kanaById.get(k) : null; if (e && isStr(e.ch)) for (const c of chars(e.ch)) acc.add(c); }
      taughtAt[idx] = new Set(acc);
    });
  }

  // usage counts for coverage
  const vocabUse = list.map(() => new Set());   // per unit: vocab ids used in its sentences
  const grammarUse = new Map();                 // gid -> Set(sentence ids)
  const noteGrammar = (gid, sid) => {
    if (!grammarUse.has(gid)) grammarUse.set(gid, new Set());
    grammarUse.get(gid).add(sid);
  };
  list.forEach((u, idx) => {
    for (const s of arr(u.sentences)) {
      if (!isObj(s)) continue;
      for (const t of arr(s.tokens)) if (isObj(t) && isStr(t.v)) vocabUse[idx].add(t.v);
      for (const g of arr(s.g)) if (isStr(g)) noteGrammar(g, s.id);
      for (const t of arr(s.tokens)) if (isObj(t) && isStr(t.g)) noteGrammar(t.g, s.id);
    }
    // words read in the night's long reading count as used too (note tokens are not taught words)
    for (const line of readingLines(u.reading)) {
      for (const t of arr(line.tokens)) if (isObj(t) && isStr(t.v) && t.n === undefined) vocabUse[idx].add(t.v);
    }
  });

  const firstEpisodeOf = new Map(); // character -> first unit idx
  list.forEach((u, idx) => { if (isStr(u.character) && !firstEpisodeOf.has(u.character)) firstEpisodeOf.set(u.character, idx); });

  // ---- phase 2: per unit
  const unknownKeys = (w, obj, allowed, where, id) => {
    for (const k of Object.keys(obj)) if (!allowed.includes(k)) w(id, 'unknown-field', `unexpected field "${k}" in ${where} (allowed: ${allowed.filter((a) => a !== '__file').join(', ')})`);
  };

  let prevLevelRank = -1;
  list.forEach((u, idx) => {
    const { err, warn } = mk(u);
    const uid = isStr(u.id) ? u.id : '';
    unknownKeys(warn, u, KEYS.unit, 'unit', uid);

    // unit header
    if (!/^u\d{2}$/.test(uid)) err(uid, 'unit-id', `unit id ${show(u.id)} must look like "u07" (u + two digits)`);
    else if (u.__file && u.__file !== `${uid}.json`) err(uid, 'unit-file', `file name ${u.__file} does not match unit id ${uid} (expected ${uid}.json)`);
    if (!Number.isInteger(u.n)) err(uid, 'unit-n', `"n" must be an integer, got ${show(u.n)}`);
    else {
      if (/^u\d{2}$/.test(uid) && u.n !== Number(uid.slice(1))) err(uid, 'unit-n', `"n" is ${u.n} but the id ${uid} implies ${Number(uid.slice(1))}`);
      if (u.n !== idx + 1) err(uid, 'unit-sequence', `units must be numbered consecutively from 1: this is position ${idx + 1} in the course but "n" is ${u.n}${idx > 0 ? ` (previous unit is ${list[idx - 1].id})` : ''}`);
    }
    if (!LEVELS.includes(u.level)) err(uid, 'unit-level', `"level" is ${show(u.level)}, expected one of ${LEVELS.join('|')}`);
    else {
      const r = LEVELS.indexOf(u.level);
      if (r < prevLevelRank) warn(uid, 'unit-level-order', `level ${u.level} comes after a higher level; levels should not go backwards (kana, N5, N4, N3)`);
      prevLevelRank = Math.max(prevLevelRank, r);
    }
    for (const f of ['title', 'theme', 'intro']) if (!nonEmpty(u[f])) err(uid, 'unit-field', `"${f}" must be a non-empty string`);
    if (!nonEmpty(u.character)) err(uid, 'unit-character', '"character" is required (e.g. "c:yuki")');
    else if (!charIds.has(u.character)) err(uid, 'unit-character', `character ${show(u.character)} is not in data/characters.json`);
    for (const f of ['vocab', 'kanji', 'grammar', 'sentences']) if (!Array.isArray(u[f])) err(uid, 'unit-field', `"${f}" must be an array (use [] when empty)`);
    if (u.kana !== undefined && !Array.isArray(u.kana)) err(uid, 'unit-field', '"kana" must be an array of kana ids when present');

    // kana taught list
    for (const k of arr(u.kana)) {
      if (!isStr(k) || !/^k:./u.test(k)) err(uid, 'kana-id', `kana entry ${show(k)} must look like "k:あ"`);
      else if (!kanaById.has(k)) err(uid, 'kana-id', `kana id ${k} is not in data/kana.json`);
    }
    const isKanaUnit = u.level === 'kana';
    const kanaProblems = (text) => {
      const missing = [];
      for (const ch of chars(text)) if (isKana(ch) && !IGNORED_KANA.includes(ch) && !taughtAt[idx].has(ch)) missing.push(ch);
      return [...new Set(missing)];
    };
    const kanjiProblems = (text) => {
      const bad = [];
      for (const ch of chars(text)) {
        if (!isKanji(ch) || ch === '々') continue;
        if (!(kanjiByCh.has(ch) && kanjiByCh.get(ch) <= idx)) bad.push(ch);
      }
      return [...new Set(bad)];
    };
    const kanjiMsg = (bad, where) => `kanji ${bad.join(' ')} in ${where} not taught in ${uid} or earlier (teach it in a "kanji" entry, or write it in kana)`;

    // grammar reference taught by this unit or earlier
    const gOkFor = (id, gid, where) => {
      if (!grammarDef.has(gid)) err(id, 'grammar-ref', `${where} ${show(gid)} is not defined as grammar anywhere in the course`);
      else if (grammarDef.get(gid) > idx) err(id, 'grammar-ref', `${where} ${gid} is taught later (${fileOf(list[grammarDef.get(gid)])}); sentences may only use grammar from ${uid} or earlier`);
    };

    /**
     * Token rules shared by unit sentences and reading lines. sentG: the sentence's "g" array (or
     * undefined). reading: allows note tokens (n, exempt from the taught-vocabulary rule) and u.
     */
    const checkTokens = (id, tokens, jp, sentG, { reading = false } = {}) => {
      if (!Array.isArray(tokens) || tokens.length === 0) { err(id, 'tokens', '"tokens" must be a non-empty array'); return; }
      let concat = '';
      tokens.forEach((t, ti) => {
        if (!isObj(t) || !isStr(t.t) || t.t === '') return err(id, 'tokens', `tokens[${ti}] must be an object with a non-empty "t"`);
        concat += t.t;
        const tid = `${id} token ${ti} ${show(t.t)}`;
        unknownKeys(warn, t, reading ? KEYS.readingToken : KEYS.token, `token ${ti}`, id);
        const note = reading && t.n !== undefined;
        const marks = ['v', 'p', 'x'].filter((m) => t[m] !== undefined && t[m] !== false);
        if (marks.length > 1) err(id, 'token-marks', `token ${ti} ${show(t.t)} is marked as ${marks.join(' and ')}; it must be exactly one of v (content word), p (particle), x (punctuation) or unmarked`);
        if (t.p !== undefined && t.p !== true && t.p !== false) err(id, 'token-marks', `token ${ti} "p" must be true when present, got ${show(t.p)}`);
        if (t.x !== undefined && t.x !== true && t.x !== false) err(id, 'token-marks', `token ${ti} "x" must be true when present, got ${show(t.x)}`);
        if (reading && t.u !== undefined && t.u !== true && t.u !== false) err(id, 'token-marks', `token ${ti} "u" (underlined) must be true when present, got ${show(t.u)}`);
        if (note) {
          if (!nonEmpty(t.n)) err(id, 'reading-note', `${tid}: note "n" must be a non-empty Spanish gloss (shown as （注）)`);
          if (t.v !== undefined) err(id, 'reading-note', `${tid} is a note token (n): it glosses a word the course does not teach, so it cannot also have "v"`);
          if (t.x === true || t.p === true) err(id, 'reading-note', `${tid} is a note token (n): it cannot be punctuation or a particle`);
        } else if (t.v !== undefined) {
          if (!isStr(t.v) || !vocabDef.has(t.v)) err(id, 'token-vocab', `${tid}: v ${show(t.v)} is not a vocab id defined in the course`);
          else if (vocabDef.get(t.v).idx > idx) err(id, 'token-vocab', `${tid}: v ${t.v} is taught later (${fileOf(list[vocabDef.get(t.v).idx])}); the i+1 rule allows only vocabulary from ${uid} or earlier`);
        }
        if (t.x === true && !PUNCT_ONLY.test(t.t)) err(id, 'token-marks', `${tid} is marked x (punctuation) but contains letters`);
        if (t.x !== true && PUNCT_ONLY.test(t.t)) err(id, 'token-marks', `${tid} is punctuation and must be marked "x":true`);
        if (t.p === true && hasKanji(t.t)) err(id, 'token-marks', `${tid} is marked as particle but contains kanji`);
        else if (t.p === true && !mayBeMarkedParticle(t.t)) err(id, 'token-particle', `${tid} is marked as particle ("p") but is not one: a content word needs its "v" id, an ending or auxiliary stays unmarked (tools/particles.mjs lists what counts as a particle)`);
        if (t.g !== undefined) {
          if (!isStr(t.g)) err(id, 'grammar-ref', `${tid}: "g" must be a grammar id`);
          else {
            gOkFor(id, t.g, `token ${ti} g`);
            if (Array.isArray(sentG) && !sentG.includes(t.g)) warn(id, 'token-g-not-in-sentence', `${tid}: g ${t.g} is not listed in the sentence's "g" array`);
          }
        }
        if (hasKanji(t.t)) {
          if (!isStr(t.r) || t.r === '') {
            if (note) err(id, 'reading-note', `${tid} is a note token with kanji, so "r" (its reading, always shown as furigana) is required`);
            else err(id, 'token-reading', `${tid} has kanji, so "r" (reading in hiragana) is required`);
          } else if (!chars(t.r).every(isHiragana)) err(id, 'token-reading', `${tid}: "r" ${show(t.r)} must be pure hiragana`);
        } else if (t.r !== undefined) warn(id, 'token-reading', `${tid} has no kanji; "r" is unnecessary`);
      });
      if (isStr(jp) && concat !== jp) err(id, 'tokens-concat', `tokens concatenate to ${show(concat)} but jp is ${show(jp)} (they must be identical)`);
    };
    const checkReading = (r) => checkReadingFor({ uid, err, warn, checkTokens, kanjiProblems, kanjiMsg, kanaProblems, level: u.level }, r);

    // vocab
    const esSeen = new Map();
    arr(u.vocab).forEach((v, i) => {
      if (!isObj(v)) return err(uid, 'vocab-shape', `vocab[${i}] must be an object`);
      const id = isStr(v.id) ? v.id : `vocab[${i}]`;
      unknownKeys(warn, v, KEYS.vocab, 'vocab', id);
      if (!nonEmpty(v.jp)) err(id, 'vocab-jp', '"jp" must be a non-empty string');
      else if (v.id !== `v:${v.jp}`) err(id, 'vocab-id', `id must be "v:" + jp exactly: expected ${show('v:' + v.jp)}, got ${show(v.id)}`);
      if (!POS.includes(v.pos)) err(id, 'vocab-pos', `"pos" is ${show(v.pos)}, expected one of ${POS.join('|')}`);
      if (!Array.isArray(v.es) || v.es.length === 0) err(id, 'vocab-es', '"es" must be a non-empty array of strings');
      else {
        v.es.forEach((g, gi) => {
          if (!nonEmpty(g)) err(id, 'vocab-es', `es[${gi}] must be a non-empty string, got ${show(g)}`);
          else if (g !== g.trim()) err(id, 'vocab-es', `es[${gi}] ${show(g)} has leading/trailing spaces`);
        });
        for (const g of v.es) {
          if (!isStr(g)) continue;
          const key = g.trim().toLowerCase();
          if (esSeen.has(key) && esSeen.get(key) !== v.id) warn(id, 'dup-gloss', `Spanish gloss ${show(g)} is also used by ${esSeen.get(key)} in this unit (ambiguous in multiple choice)`);
          else esSeen.set(key, v.id);
        }
      }
      if (v.note !== undefined && !isStr(v.note)) err(id, 'vocab-note', '"note" must be a string when present');
      const jpKanji = isStr(v.jp) && hasKanji(v.jp);
      if (v.kana === undefined || v.kana === '') {
        if (jpKanji) err(id, 'vocab-kana', `jp ${show(v.jp)} contains kanji, so "kana" (reading) is required`);
        else err(id, 'vocab-kana', '"kana" is required (use the same text as jp for kana-only words)');
      } else if (!isStr(v.kana)) err(id, 'vocab-kana', `"kana" must be a string, got ${show(v.kana)}`);
      else {
        const bad = chars(v.kana).filter((c) => !isKana(c));
        if (bad.length) err(id, 'vocab-kana', `"kana" ${show(v.kana)} must contain only kana (and ー), found: ${[...new Set(bad)].join(' ')}`);
        else {
          if (!jpKanji && isStr(v.jp) && toHiragana(v.jp.replace(/^[〜～]/, '')) !== toHiragana(v.kana)) warn(id, 'vocab-kana-mismatch', `jp ${show(v.jp)} has no kanji but "kana" ${show(v.kana)} differs (expected the same word)`);
          const last = chars(v.kana).at(-1);
          const prev = chars(v.kana).at(-2);
          if (['v1', 'v5', 'vk'].includes(v.pos) && !U_ROW.includes(last)) err(id, 'vocab-verb-ending', `verb (${v.pos}) dictionary form ${show(v.kana)} must end in a う-row kana (う く ぐ す ず つ ぬ ふ ぶ む ゆ る), ends in ${last}`);
          if (v.pos === 'v1' && !(last === 'る' && prev && IE_ROW.includes(prev))) err(id, 'vocab-verb-ending', `ichidan verb (v1) ${show(v.kana)} must end in an い/え-row kana + る (e.g. たべる), ends in ${prev ?? ''}${last}`);
          // vs: either a full する verb or a する-noun (べんきょう); the game appends する to conjugate the noun.
          if (v.pos === 'vk' && !v.kana.endsWith('くる')) err(id, 'vocab-verb-ending', `kuru verb (vk) ${show(v.kana)} must end in くる`);
          if (v.pos === 'adj-i' && last !== 'い') err(id, 'vocab-adj-ending', `i-adjective ${show(v.kana)} must end in い, ends in ${last}`);
        }
      }
      // kanji rule + kana-level rule
      if (isStr(v.jp)) {
        const bad = kanjiProblems(v.jp);
        if (bad.length) err(id, 'kanji-untaught', kanjiMsg(bad, `jp ${show(v.jp)}`));
        {
          const m = kanaProblems(v.jp + (isStr(v.kana) ? v.kana : ''));
          if (m.length) err(id, 'kana-untaught', `kana ${m.join(' ')} used in vocab but not taught by ${uid} or earlier (list an entry containing them in "kana" of this or an earlier unit)`);
        }
      }
    });

    // kanji
    arr(u.kanji).forEach((k, i) => {
      if (!isObj(k)) return err(uid, 'kanji-shape', `kanji[${i}] must be an object`);
      const id = isStr(k.id) ? k.id : `kanji[${i}]`;
      unknownKeys(warn, k, KEYS.kanji, 'kanji', id);
      if (!isStr(k.ch) || chars(k.ch).length !== 1) err(id, 'kanji-ch', `"ch" must be exactly one character, got ${show(k.ch)}`);
      else {
        if (!isKanji(k.ch)) err(id, 'kanji-ch', `"ch" ${show(k.ch)} is not a kanji character`);
        if (k.id !== `j:${k.ch}`) err(id, 'kanji-id', `id must be "j:" + ch exactly: expected ${show('j:' + k.ch)}, got ${show(k.id)}`);
      }
      for (const f of ['es']) if (!Array.isArray(k[f]) || k[f].length === 0 || !k[f].every(nonEmpty)) err(id, 'kanji-es', '"es" must be a non-empty array of non-empty strings');
      for (const f of ['on', 'kun']) if (!Array.isArray(k[f]) || !k[f].every(nonEmpty)) err(id, 'kanji-readings', `"${f}" must be an array of non-empty strings (use [] when the kanji has none)`);
      if (!nonEmpty(k.mn)) err(id, 'kanji-mn', '"mn" (mnemonic) must be a non-empty string');
      if (!LAYOUTS.includes(k.layout)) err(id, 'kanji-layout', `"layout" is ${show(k.layout)}, expected one of ${LAYOUTS.join('|')}`);
      if (!Array.isArray(k.parts) || k.parts.length === 0) err(id, 'kanji-parts', '"parts" must be a non-empty array of {p, es}');
      else {
        k.parts.forEach((p, pi) => {
          if (!isObj(p) || !nonEmpty(p.p) || !nonEmpty(p.es)) err(id, 'kanji-parts', `parts[${pi}] must be {p, es} with both non-empty strings, got ${show(p)}`);
        });
        if (k.layout === 'single' && k.parts.length !== 1) err(id, 'kanji-parts', `layout "single" needs exactly 1 part, found ${k.parts.length}`);
        if (LAYOUTS.includes(k.layout) && k.layout !== 'single' && k.parts.length < 2) warn(id, 'kanji-parts', `layout "${k.layout}" normally has 2 or more parts, found ${k.parts.length}`);
      }
      if (!Array.isArray(k.words) || k.words.length === 0) err(id, 'kanji-words', '"words" must list at least one vocab id that uses this kanji');
      else {
        for (const w of k.words) {
          const d = vocabDef.get(w);
          if (!d) err(id, 'kanji-words', `word ${show(w)} does not exist as vocab in the course`);
          else if (d.idx > idx) err(id, 'kanji-words', `word ${w} is taught later (${fileOf(list[d.idx])}); a kanji's words must be taught in ${uid} or earlier`);
          else if (isStr(k.ch) && !String(d.jp).includes(k.ch)) err(id, 'kanji-words', `word ${w} does not contain the kanji ${k.ch}`);
        }
      }
    });

    // grammar
    arr(u.grammar).forEach((g, i) => {
      if (!isObj(g)) return err(uid, 'grammar-shape', `grammar[${i}] must be an object`);
      const id = isStr(g.id) ? g.id : `grammar[${i}]`;
      unknownKeys(warn, g, KEYS.grammar, 'grammar', id);
      if (!isStr(g.id) || !/^g:[a-z0-9]+(-[a-z0-9]+)*$/.test(g.id)) err(id, 'grammar-id', `id must be "g:" + lowercase ASCII slug (letters, digits, hyphens), e.g. "g:wo-objeto"; got ${show(g.id)}`);
      for (const f of ['title', 'pattern', 'explain']) if (!nonEmpty(g[f])) err(id, 'grammar-field', `"${f}" must be a non-empty string`);
      if (g.contrast !== undefined && !nonEmpty(g.contrast)) err(id, 'grammar-field', '"contrast" must be a non-empty string when present');
      const uses = grammarUse.get(g.id)?.size ?? 0;
      if (grammarDef.get(g.id) === idx && uses < 3) warn(id, 'grammar-coverage', `only ${uses} sentence(s) reference this grammar point in the whole course (aim for at least 3)`);
    });

    // sentences
    const sents = arr(u.sentences);
    const sentIdRe = new RegExp(`^s:${uid}-\\d{2,3}$`);
    sents.forEach((s, i) => {
      if (!isObj(s)) return err(uid, 'sentence-shape', `sentences[${i}] must be an object`);
      const id = isStr(s.id) ? s.id : `sentences[${i}]`;
      unknownKeys(warn, s, KEYS.sentence, 'sentence', id);
      if (!isStr(s.id) || !sentIdRe.test(s.id)) err(id, 'sentence-id', `id must look like "s:${uid}-MM" (two digits) and match its unit; got ${show(s.id)}`);
      if (!nonEmpty(s.jp)) err(id, 'sentence-jp', '"jp" must be a non-empty string');
      if (isStr(s.jp)) {
        if (/[ \u3000]/.test(s.jp)) err(id, 'sentence-space', 'sentence "jp" must not contain spaces (ASCII or full-width); Japanese is written without them and the game adds its own spacing');
        const ends = (s.jp.match(SENTENCE_END) || []).length;
        if (ends > 2) warn(id, 'sentence-long', `sentence has ${ends} sentence-final marks (。！？); write one utterance per entry`);
      }
      if (!nonEmpty(s.es)) err(id, 'sentence-es', '"es" (Spanish translation) must be a non-empty string');
      if (s.who !== undefined && !charIds.has(s.who)) err(id, 'sentence-who', `"who" ${show(s.who)} is not a known character (omit it or use an id from data/characters.json)`);
      if (isStr(s.jp)) {
        const bad = kanjiProblems(s.jp);
        if (bad.length) err(id, 'kanji-untaught', kanjiMsg(bad, 'jp'));
        {
          const m = kanaProblems(s.jp);
          if (m.length) err(id, 'kana-untaught', `kana ${m.join(' ')} used in the sentence but not taught by ${uid} or earlier`);
        }
      }
      // grammar refs
      if (s.g !== undefined && !Array.isArray(s.g)) err(id, 'sentence-g', '"g" must be an array of grammar ids');
      for (const gid of arr(s.g)) gOkFor(id, gid, 'g');

      // tokens
      checkTokens(id, s.tokens, s.jp, s.g);

      // build
      if (s.build !== undefined) {
        const b = s.build;
        if (!isObj(b)) err(id, 'build', '"build" must be an object {chunks, alts}');
        else {
          unknownKeys(warn, b, KEYS.build, 'build', id);
          if (!Array.isArray(b.chunks) || !b.chunks.every(nonEmpty)) err(id, 'build', '"build.chunks" must be an array of non-empty strings');
          else {
            if (b.chunks.length < 3 || b.chunks.length > 7) err(id, 'build', `build needs 3 to 7 chunks, found ${b.chunks.length}`);
            const want = isStr(s.jp) ? s.jp.replace(PUNCT_ALL, '') : null;
            if (want !== null && b.chunks.join('') !== want) err(id, 'build', `chunks concatenate to ${show(b.chunks.join(''))} but must equal jp without punctuation ${show(want)}`);
            if (b.alts !== undefined && !Array.isArray(b.alts)) err(id, 'build', '"build.alts" must be an array of chunk orders');
            const sig = (a) => [...a].sort().join('\u0000');
            arr(b.alts).forEach((a, ai) => {
              if (!Array.isArray(a) || sig(a) !== sig(b.chunks)) err(id, 'build', `alts[${ai}] ${show(a)} must be a permutation of the same chunks ${show(b.chunks)}`);
            });
          }
        }
      }
    });

    // coverage: vocab used within this unit or the next two
    arr(u.vocab).forEach((v) => {
      if (!isObj(v) || !isStr(v.id)) return;
      if (vocabDef.get(v.id)?.idx !== idx) return;
      let used = false;
      for (let j = idx; j <= idx + 2 && j < list.length; j++) if (vocabUse[j].has(v.id)) used = true;
      if (!used) warn(v.id, 'vocab-coverage', `vocab ${v.id} appears in no sentence of ${uid} or the next two units`);
    });
    if (isKanaUnit) {
      if (arr(u.vocab).length > 0 && sents.length < 3) warn(uid, 'unit-sentences', `kana unit with vocabulary has ${sents.length} sentence(s); aim for at least 3`);
    } else if (sents.length < 8) warn(uid, 'unit-sentences', `unit has ${sents.length} sentence(s); aim for at least 8`);

    // dialogue
    const d = u.dialogue;
    if (d === undefined || d === null) warn(uid, 'dialogue-missing', 'unit has no dialogue (the closing episode)');
    else if (!isObj(d)) err(uid, 'dialogue-shape', '"dialogue" must be an object {title, lines, questions, recap, hook}');
    else {
      unknownKeys(warn, d, KEYS.dialogue, 'dialogue', uid);
      if (!nonEmpty(d.title)) err(uid, 'dialogue-title', 'dialogue "title" must be a non-empty string');
      if (!Array.isArray(d.lines)) err(uid, 'dialogue-lines', 'dialogue "lines" must be an array');
      else {
        const spoken = d.lines.filter((l) => isObj(l) && l.narr === undefined).length;
        if (d.lines.length < 4) warn(uid, 'dialogue-short', `dialogue has ${d.lines.length} line(s); aim for at least 4`);
        if (spoken < 2) warn(uid, 'dialogue-short', `dialogue has ${spoken} spoken Japanese line(s); aim for at least 2 (narration alone teaches nothing)`);
        d.lines.forEach((l, li) => {
          if (!isObj(l)) return err(uid, 'dialogue-lines', `dialogue.lines[${li}] must be {who, s} or {narr}`);
          if (l.narr !== undefined) {
            if (!nonEmpty(l.narr)) err(uid, 'dialogue-lines', `dialogue.lines[${li}].narr must be a non-empty Spanish string`);
            if (l.s !== undefined || l.who !== undefined) err(uid, 'dialogue-lines', `dialogue.lines[${li}] is a narration line: it cannot also have "who" or "s"`);
            return;
          }
          if (!charIds.has(l.who)) err(uid, 'dialogue-who', `dialogue.lines[${li}].who ${show(l.who)} is not a known character`);
          if (!sentDef.has(l.s)) warn(uid, 'dialogue-sentence', `dialogue.lines[${li}].s ${show(l.s)} does not match any sentence`);
          else if (sentDef.get(l.s) > idx) warn(uid, 'dialogue-sentence', `dialogue.lines[${li}].s ${l.s} belongs to a later unit (${fileOf(list[sentDef.get(l.s)])})`);
        });
      }
      if (!Array.isArray(d.questions)) err(uid, 'dialogue-questions', 'dialogue "questions" must be an array');
      else {
        if (d.questions.length < 2) warn(uid, 'dialogue-questions', `dialogue has ${d.questions.length} question(s); aim for at least 2`);
        d.questions.forEach((q, qi) => {
          if (!isObj(q) || !nonEmpty(q.q)) return err(uid, 'dialogue-questions', `dialogue.questions[${qi}] needs a non-empty "q"`);
          if (!Array.isArray(q.options) || q.options.length < 2 || !q.options.every(nonEmpty)) err(uid, 'dialogue-questions', `questions[${qi}].options must be an array of at least 2 non-empty strings`);
          else if (new Set(q.options).size !== q.options.length) warn(uid, 'dialogue-questions', `questions[${qi}] has duplicate options`);
          const n = arr(q.options).length;
          if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= n) warn(uid, 'dialogue-answer', `questions[${qi}].answer ${show(q.answer)} is out of range (expected 0..${n - 1})`);
        });
      }
      const first = firstEpisodeOf.get(u.character) === idx;
      if (!nonEmpty(d.recap) && !first) warn(uid, 'dialogue-recap', `dialogue has no "recap" (only a character's first episode may omit it; ${u.character} appeared before)`);
      if (!nonEmpty(d.hook)) warn(uid, 'dialogue-hook', 'dialogue has no "hook" (the open thread for the next episode)');
    }

    // lectura larga (optional)
    if (u.reading !== undefined) checkReading(u.reading);
  });

  // ---- lectura larga checks (called per unit above; uses that unit's closures through `ctx`)
  function checkReadingFor(ctx, r) {
    const { uid, err, warn, checkTokens, kanjiProblems, kanjiMsg, kanaProblems, level } = ctx;
    const RID = 'reading';
    if (!isObj(r)) { err(RID, 'reading-shape', '"reading" must be an object {kind, title, intro, paras, questions}'); return; }
    unknownKeys(warn, r, KEYS.reading, 'reading', RID);
    if (!nonEmpty(r.kind)) err(RID, 'reading-shape', '"kind" must be a non-empty Spanish label (carta, aviso, ensayo, diario…)');
    if (!nonEmpty(r.intro)) err(RID, 'reading-shape', '"intro" must be a non-empty Spanish line (what this text is and who wrote it)');
    const notes = [];
    const line = (where, l) => {
      const id = `${RID} ${where}`;
      if (!isObj(l)) { err(id, 'reading-shape', `${where} must be an object {jp, es, tokens}`); return; }
      unknownKeys(warn, l, KEYS.readingLine, where, id);
      if (!nonEmpty(l.jp)) err(id, 'reading-shape', `${where}.jp must be a non-empty string`);
      else if (/[ 　]/.test(l.jp)) err(id, 'sentence-space', `${where}.jp must not contain spaces (ASCII or full-width)`);
      if (l.br !== undefined && (l.br !== true || !/^paras\[/.test(where))) err(id, 'reading-shape', `${where}.br (line break after the sentence) must be true, and only on a sentence of the passage`);
      if (!nonEmpty(l.es)) warn(id, 'reading-es', `${where} has no Spanish "es" (the player sees it at the end, or with "ver en español")`);
      checkTokens(id, l.tokens, l.jp, undefined, { reading: true });
      // taught kanji/kana: everything but the note tokens (a kanji inside a note token is exempt)
      const toks = arr(l.tokens).filter((t) => isObj(t) && isStr(t.t));
      const plain = toks.filter((t) => t.n === undefined).map((t) => t.t).join('');
      const badK = kanjiProblems(plain);
      if (badK.length) err(id, 'kanji-untaught', kanjiMsg(badK, `${where} (gloss it as a note token "n" or write it in kana)`));
      const badKana = kanaProblems(plain);
      if (badKana.length) err(id, 'kana-untaught', `kana ${badKana.join(' ')} used in ${where} but not taught by ${uid} or earlier`);
      for (const t of toks) if (t.n !== undefined && !notes.includes(t.t)) notes.push(t.t);
    };
    if (r.title === undefined) err(RID, 'reading-shape', '"title" is required ({jp, es, tokens})');
    else line('title', r.title);
    let passage = 0;
    if (!Array.isArray(r.paras) || r.paras.length === 0) err(RID, 'reading-shape', '"paras" must be a non-empty array of paragraphs (each an array of {jp, es, tokens})');
    else {
      r.paras.forEach((p, pi) => {
        if (!Array.isArray(p) || p.length === 0) { err(RID, 'reading-shape', `paras[${pi}] must be a non-empty array of sentences {jp, es, tokens}`); return; }
        p.forEach((s, si) => {
          line(`paras[${pi}][${si}]`, s);
          if (isObj(s) && isStr(s.jp)) passage += chars(s.jp.replace(PUNCT_ALL, '')).length;
        });
      });
    }
    const qs = r.questions;
    if (!Array.isArray(qs)) err(RID, 'reading-questions', '"questions" must be an array');
    else {
      if (qs.length < 2) err(RID, 'reading-questions', `a reading needs at least 2 questions, found ${qs.length}`);
      qs.forEach((q, qi) => {
        const where = `questions[${qi}]`;
        const id = `${RID} ${where}`;
        if (!isObj(q)) { err(id, 'reading-questions', `${where} must be an object {q, options, answer, why}`); return; }
        unknownKeys(warn, q, KEYS.readingQuestion, where, id);
        if (q.q === undefined) err(id, 'reading-questions', `${where} needs "q" ({jp, es, tokens}, the question in Japanese)`);
        else line(`${where}.q`, q.q);
        if (!Array.isArray(q.options) || q.options.length !== 4) err(id, 'reading-options', `${where}.options must have exactly 4 options, found ${Array.isArray(q.options) ? q.options.length : show(q.options)}`);
        arr(q.options).forEach((o, oi) => line(`${where}.options[${oi}]`, o));
        const jps = arr(q.options).map((o) => (isObj(o) && isStr(o.jp) ? o.jp : null)).filter((x) => x !== null);
        if (new Set(jps).size !== jps.length) err(id, 'reading-options', `${where} has two identical options`);
        const n = arr(q.options).length;
        if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= n) err(id, 'reading-answer', `${where}.answer ${show(q.answer)} is out of range (expected 0..${Math.max(0, n - 1)})`);
        if (!nonEmpty(q.why)) err(id, 'reading-why', `${where}.why must be a non-empty Spanish line (why that is the answer, pointing at the passage)`);
      });
      const answers = qs.filter(isObj).map((q) => q.answer);
      if (answers.length >= 2 && answers.every((a) => a === answers[0])) warn(RID, 'reading-answers-same', `every right answer is option ${show(answers[0])}; vary the position`);
      const qb = READING_QUESTIONS[level];
      if (qb && (qs.length < qb[0] || qs.length > qb[1])) warn(RID, 'reading-question-count', `${level} readings have ${qb[0] === qb[1] ? qb[0] : `${qb[0]}–${qb[1]}`} questions, found ${qs.length}`);
    }
    if (notes.length > READING_MAX_NOTES) err(RID, 'reading-notes', `${notes.length} distinct note tokens (${notes.join(' ')}); at most ${READING_MAX_NOTES} per reading`);
    const cb = READING_CHARS[level];
    if (cb && Array.isArray(r.paras) && (passage < cb[0] || passage > cb[1])) warn(RID, 'reading-length', `passage has ${passage} characters; ${level} readings run ${cb[0]}–${cb[1]} (punctuation not counted)`);
    return passage;
  }

  // ---- results
  const keep = (i) => !only || only.has(i.file.replace(/\.json$/, ''));
  const kept = issues.filter(keep);
  const errors = kept.filter((i) => i.severity === 'error');
  const warnings = kept.filter((i) => i.severity === 'warning');

  const stats = { units: 0, levels: {}, totals: { kana: 0, vocab: 0, kanji: 0, grammar: 0, sentences: 0, readings: 0 } };
  for (const u of list) {
    if (only && !only.has(isStr(u.id) ? u.id : '')) continue;
    stats.units++;
    const lv = (stats.levels[u.level] ??= { units: 0, kana: 0, vocab: 0, kanji: 0, grammar: 0, sentences: 0, readings: 0 });
    lv.units++;
    for (const f of ['kana', 'vocab', 'kanji', 'grammar', 'sentences']) {
      const c = arr(u[f]).length;
      lv[f] += c; stats.totals[f] += c;
    }
    if (isObj(u.reading)) { lv.readings++; stats.totals.readings++; }
  }
  stats.errors = errors.length;
  stats.warnings = warnings.length;
  return { errors, warnings, stats };
}

/** data/index.json content, SPEC §4. */
export function buildIndex(units) {
  return {
    units: units.map((u) => ({
      id: u.id, n: u.n, level: u.level, title: u.title, theme: u.theme, character: u.character,
      counts: {
        kana: (u.kana || []).length, vocab: (u.vocab || []).length, kanji: (u.kanji || []).length,
        grammar: (u.grammar || []).length, sentences: (u.sentences || []).length,
      },
    })),
  };
}

// ------------------------------------------------------------------ CLI
function cli(argv) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const flags = argv.filter((a) => a.startsWith('--'));
  const wanted = argv.filter((a) => !a.startsWith('--'));
  const known = ['--write-index', '--summary'];
  for (const f of flags) if (!known.includes(f)) { console.error(`Unknown option ${f}. Usage: node tools/validate.mjs [u07 u08 ...] [--write-index] [--summary]`); return 2; }
  const writeIndex = flags.includes('--write-index');

  const readJson = (rel) => {
    const p = join(root, rel);
    if (!existsSync(p)) throw new Error(`missing ${rel}`);
    try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { throw new Error(`${rel} is not valid JSON: ${e.message}`); }
  };
  let kana, characters;
  try { kana = readJson('data/kana.json'); characters = readJson('data/characters.json'); } catch (e) { console.error(`error: ${e.message}`); return 1; }

  const dir = join(root, 'data', 'units');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.json$/.test(f)).sort() : [];
  const units = [];
  let parseErrors = 0;
  for (const f of files) {
    try {
      const u = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (u && typeof u === 'object' && !Array.isArray(u)) { u.__file = f; units.push(u); } else { console.error(`${f}  [json]  top level must be an object`); parseErrors++; }
    } catch (e) { console.error(`${f}  [json]  invalid JSON: ${e.message}`); parseErrors++; }
  }
  for (const w of wanted) if (!files.includes(`${w}.json`)) { console.error(`error: no such unit file data/units/${w}.json`); return 1; }

  const only = wanted.length && !writeIndex ? wanted : undefined;
  if (writeIndex && wanted.length) console.log('--write-index validates the whole course; ignoring the unit filter.');
  const { errors, warnings, stats } = validateCourse({ units, kana, characters }, { only });

  const printGroup = (label, list) => {
    let lastFile = '';
    for (const i of list) {
      if (i.file !== lastFile) { console.log(`\n${i.file}`); lastFile = i.file; }
      console.log(`  ${label} ${i.id ? i.id + '  ' : ''}[${i.rule}]  ${i.message}`);
    }
  };
  printGroup('ERROR', errors);
  printGroup('warn ', warnings);

  if (flags.includes('--summary')) {
    console.log('\nLevel    units  kana  vocab  kanji  grammar  sentences  readings');
    const row = (n, o) => console.log(`${n.padEnd(8)} ${String(o.units ?? '').padStart(5)} ${String(o.kana).padStart(5)} ${String(o.vocab).padStart(6)} ${String(o.kanji).padStart(6)} ${String(o.grammar).padStart(8)} ${String(o.sentences).padStart(10)} ${String(o.readings ?? 0).padStart(9)}`);
    for (const lv of LEVELS) if (stats.levels[lv]) row(lv, stats.levels[lv]);
    row('total', { units: stats.units, ...stats.totals });
  }

  const nErr = errors.length + parseErrors;
  console.log(`\n${stats.units} unit(s) checked: ${nErr} error(s), ${warnings.length} warning(s).`);
  if (writeIndex) {
    if (nErr === 0) {
      writeFileSync(join(root, 'data', 'index.json'), JSON.stringify(buildIndex(units), null, 1) + '\n');
      console.log('Wrote data/index.json');
    } else console.log('data/index.json NOT written because of errors.');
  }
  return nErr > 0 ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = cli(process.argv.slice(2));
}
