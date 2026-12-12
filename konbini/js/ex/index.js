// Exercise registry: kind id (SPEC §7) -> module { id, canRun, render }.
import intro from './intro.js';
import mcMeaning from './mc-meaning.js';
import mcForm from './mc-form.js';
import typeKana from './type-kana.js';
import listenPick from './listen-pick.js';
import pairs from './pairs.js';
import cloze from './cloze.js';
import build from './build.js';
import conjugate from './conjugate.js';
import kanjiParts from './kanji-parts.js';
import trucha from './trucha.js';
import dialogue from './dialogue.js';
import translatePick from './translate-pick.js';
import reading from './reading.js';

export const EXERCISES = Object.fromEntries([intro, mcMeaning, mcForm, typeKana, listenPick, pairs, cloze, build,
  conjugate, kanjiParts, trucha, dialogue, translatePick].map((m) => [m.id, m]));

// Exercises that never come up in a turn (the engine does not build them): played from their own screen.
// Kept apart so the self-test's "every turn kind was played" report stays about the turn.
export const OUTSIDE_TURN = Object.fromEntries([reading].map((m) => [m.id, m]));

export const exerciseFor = (kind) => EXERCISES[kind] || OUTSIDE_TURN[kind] || null;
