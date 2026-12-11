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

export const EXERCISES = Object.fromEntries([intro, mcMeaning, mcForm, typeKana, listenPick, pairs, cloze, build,
  conjugate, kanjiParts, trucha, dialogue, translatePick].map((m) => [m.id, m]));

export const exerciseFor = (kind) => EXERCISES[kind] || null;
