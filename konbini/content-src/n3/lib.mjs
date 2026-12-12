// Helpers for planning the N3 spine. Loads everything taught in u01–u64.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(join(here, '..', f), 'utf8')).units;
export const prior = [...load('syllabus-kana.json'), ...load('syllabus-n5.json'), ...load('syllabus-n4.json')].sort((a, b) => a.n - b.n);
export const taughtKanji = new Set(prior.flatMap((u) => u.kanji || []));
export const priorWords = prior.flatMap((u) => (u.vocab || []).map((v) => ({ ...v, unit: u.id })));
export const priorJp = new Map(priorWords.map((v) => [v.jp, v]));
export const priorKana = new Map(priorWords.map((v) => [v.kana, v]));
export const priorGrammar = prior.flatMap((u) => (u.grammar || []).map((g) => ({ ...g, unit: u.id })));
export const isKanji = (c) => /\p{Script=Han}/u.test(c);
