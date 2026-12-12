// Self-test: ?selftest=N plays N full turns through the real UI with a scripted player, in a
// throwaway save (key prefix "selftest."), then fills any exercise kind the turns did not reach
// with a gallery pass (same counter code, tasks built by engine.buildExerciseTask) and writes a
// JSON report into <pre id="selftest">.
// Options: &unit=u13 (earlier nights done, cards matured, some due) · &ep=1 (frontier night almost
// done so its episode shows up) · &voice=1 (pretend there is a voice: enables listen-pick)
// · &days=K (clock +K days) · &show=<kind>[&answer=1|manual] (render one task and stop: for screenshots; manual = whoever drives the page answers)
// · &due=N (cards due now in unit mode, default 11) · &stay=1 (stay on the last ticket instead of going home) · &gallery=0 (skip the gallery pass)
import { applyPlacement, buildExerciseTask, currentTask } from '../core/engine.js';
import { newCard, review } from '../core/srs.js';
import { rngFrom } from '../core/rng.js';
import { checkAnswer } from '../core/answer.js';
import { kanaToRomaji, isKana } from '../core/kana.js';
import { DAY_MS, dayKey } from '../core/dates.js';
import { registerScreen } from './app.js';
import { createCounter } from './session.js';
import { h, wait, storefront, rubySelfCheck } from './dom.js';
import { EXERCISES } from '../ex/index.js';

const ALL_KINDS = Object.keys(EXERCISES);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

async function until(fn, ms = 4000, step = 15) {
  const t0 = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - t0 > ms) return null;
    await wait(step);
  }
}

// ------------------------------------------------------------------ state preparation
function prepState(app, opts) {
  const c = app.content;
  const now = app.now();
  let s = app.state;
  s = { ...s, settings: { ...s.settings, newPerDay: 20 }, meta: { ...s.meta, flags: { ...s.meta.flags, onboarded: true, firstRunAt: now } } };
  if (opts.unit && c.unitById[opts.unit]) {
    const n = c.unitById[opts.unit].n;
    s = applyPlacement(s, c, n, now, rngFrom('selftest', n)).state;
    // mature the seeded cards so the review mix (typing, conjugation, parts, build...) can run
    const rng = rngFrom('selftest-mature', n);
    const cards = { ...s.cards };
    const ids = Object.keys(cards).filter((k) => k.endsWith('|r'));
    for (const cid of ids) {
      const item = c.items[cid.slice(0, -2)];
      const stab = 4 + rng.int(40);
      cards[cid] = { ...cards[cid], s: stab, d: 5, reps: 3, state: 'review', last: now - 3 * DAY_MS, due: now + (2 + rng.int(10)) * DAY_MS };
      const concept = item && item.type === 'kana' && ['small', 'special'].includes(item.kind);
      if (item && !concept && item.unit !== 'u01') cards[cid.slice(0, -2) + '|p'] = { ...newCard(), s: 4 + rng.int(30), d: 5, reps: 3, state: 'review', last: now - 3 * DAY_MS, due: now + (2 + rng.int(10)) * DAY_MS };
    }
    // a handful due now, spread over types, so the turn is a real review turn
    const byType = {};
    for (const cid of Object.keys(cards)) { const it = c.items[cid.slice(0, -2)]; if (it) (byType[it.type + cid.slice(-2)] ||= []).push(cid); }
    const due = [];
    for (const list of Object.values(byType)) for (const cid of rng.shuffle(list).slice(0, Math.max(2, Math.ceil((opts.due || 11) / 4)))) due.push(cid);
    // due recognition cards stay young (s < 21) so the engine can pack them into shared review boards
    for (const cid of rng.shuffle(due).slice(0, opts.due || (opts.ep ? 6 : 11))) cards[cid] = { ...cards[cid], due: now - 3600000, ...(cid.endsWith('|r') ? { s: 3 + rng.int(15) } : {}) };
    s = { ...s, cards };
  }
  if (opts.ep) {
    // the frontier night: everything seen but the last two items, so its episode comes up
    const done = new Set(Object.entries(s.units || {}).filter(([, u]) => u && (u.completedAt || u.testedOut)).map(([k]) => k));
    const f = c.units.find((u) => !done.has(u.id) && !u.stub && u.dialogue);
    if (f) {
      const seen = { ...s.seen };
      const cards = { ...s.cards };
      for (const id of f.order.slice(0, -2)) {
        seen[id] = now - DAY_MS;
        if (!cards[id + '|r']) cards[id + '|r'] = { ...review(newCard(), 3, now - 2 * DAY_MS), due: now + 3 * DAY_MS };
      }
      s = { ...s, seen, cards };
    }
  }
  app.commit(s);
}

// ------------------------------------------------------------------ scripted player
function nearVariant(target) {
  const base = String(target.kana || '');
  const chars = Array.from(base);
  const small = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ッ: 'ツ' };
  const cands = [];
  for (let i = 0; i < chars.length; i++) {
    const del = chars.slice(0, i).concat(chars.slice(i + 1)).join('');
    if (del) cands.push(del);
    const ch = chars[i];
    const plain = ch.normalize('NFD').replace(/[゙゚]/g, '');
    if (plain !== ch) cands.push(chars.slice(0, i).concat(plain.normalize('NFC'), chars.slice(i + 1)).join(''));
    const voiced = (ch + '゙').normalize('NFC');
    if (voiced.length === 1 && voiced !== ch) cands.push(chars.slice(0, i).concat(voiced, chars.slice(i + 1)).join(''));
    if (small[ch]) cands.push(chars.slice(0, i).concat(small[ch], chars.slice(i + 1)).join(''));
  }
  return cands.find((v) => { const r = checkAnswer(v, target); return !r.ok && r.near; }) || null;
}

async function typeInto(input, text, { romaji = true } = {}) {
  input.focus();
  input.value = '';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  const seq = romaji ? kanaToRomaji(text) : text;
  for (const ch of seq) {
    input.value += ch;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
  }
  await wait(5);
}
const pressEnter = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
const pressKey = (key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const clickPrimary = () => { const b = $('[data-act="primary"]'); if (b && !b.disabled) { b.click(); return true; } return false; };

function createBot(app, report) {
  let k = 0;
  let hintDone = false;
  let nearDone = false;
  let keyboardChoice = 0;

  async function typed(task, root) {
    const input = await until(() => $('.kana-input', root));
    const target = task.data.target;
    const right = report._wantCorrect;
    const syn = right && Array.isArray(task.data.synonyms) ? task.data.synonyms.find((x) => x && x.kana && x.kana !== target.kana) : null;
    if (syn && !report.synonymTried) {
      await typeInto(input, syn.kana, { romaji: false });
      pressEnter(input);
      await wait(30);
      const msg = $('.register__msg, .is-hint, .printer__note', root);
      report.synonymTried = { kind: task.kind, typed: syn.kana, target: target.kana, retryAllowed: !input.readOnly, shown: msg ? msg.textContent.slice(0, 120) : null };
    }
    if (!nearDone && right && !input.readOnly) {
      const nv = nearVariant(target);
      if (nv) {
        await typeInto(input, nv, { romaji: false });
        pressEnter(input);
        await wait(20);
        if (!input.readOnly) { nearDone = true; report.nearMiss.push({ kind: task.kind, typed: nv, target: target.kana }); }
      }
    }
    if (input.readOnly) return;
    if (right) {
      await typeInto(input, target.kana, { romaji: true });
      if (!checkAnswer(romajiValue(input), target).ok) {
        report.notes.push(`romaji path did not match for ${target.kana} (typed ${kanaToRomaji(target.kana)} -> ${input.value}); retyped in kana`);
        await typeInto(input, target.kana, { romaji: false });
      }
    } else {
      await typeInto(input, Array.from(target.kana).every(isKana) ? 'ぬぬぬ' : 'ぬぬ', { romaji: false });
    }
    pressEnter(input);
  }
  const romajiValue = (input) => input.value;

  async function choice(task, root, sel, answer, n) {
    const idx = report._wantCorrect ? answer : (answer + 1) % n;
    await until(() => $$(sel, root).length >= n);
    if (keyboardChoice++ % 3 === 1) {
      pressKey(String(idx + 1));
      await wait(10);
      pressKey('Enter');
    } else {
      $$(sel, root)[idx].click();
      await wait(10);
      clickPrimary();
    }
  }

  async function play(task, root) {
    const d = task.data;
    const scored = task.kind !== 'intro' && task.kind !== 'dialogue';
    if (scored) k++;
    report._wantCorrect = !(scored && k % 6 === 4);
    if (scored && !report._wantCorrect) report.wrongOnPurpose++;
    await wait(15);
    // use a hint once, where the exercise offers one
    if (scored && !hintDone && report._wantCorrect) {
      const hb = $('[data-act="hint"]');
      if (hb && !hb.disabled) { hb.click(); hintDone = true; report.hintsUsed.push(task.kind); await wait(20); }
    }
    // tap a word for its gloss now and then
    const w = $('.w', root);
    if (w && k % 3 === 0) { w.click(); await wait(10); report.glossTaps++; document.body.click(); }
    switch (task.kind) {
      case 'intro': {
        const g = $('[data-guess]', root);
        if (g) { $$('[data-guess]', root)[0].click(); await until(() => !$('[data-guess]', root), 3000); }
        await until(() => { const b = $('[data-act="primary"]'); return b && !b.disabled && /delantal/i.test(b.textContent); }, 3000);
        clickPrimary();
        break;
      }
      case 'mc-meaning': case 'mc-form': case 'listen-pick': case 'translate-pick':
        await choice(task, root, '.choice[data-idx]', d.answer, d.options.length); break;
      case 'trucha':
        await choice(task, root, '.plabel[data-idx]', d.answer, d.options.length); break;
      case 'cloze': case 'conjugate':
        if (d.input === 'type') await typed(task, root);
        else await choice(task, root, '.opt[data-idx]', d.answer, d.options.length);
        break;
      case 'type-kana':
        await typed(task, root); break;
      case 'pairs': {
        const keys = d.left.map((x) => x.key);
        if (!report._wantCorrect) {
          const tgt = (d.targets && d.targets[0]) || d.target || keys[0];
          const wrong = d.right.find((x) => x.key !== tgt);
          $(`.box[data-key="${CSS.escape(tgt)}"]`, root).click(); await wait(5);
          $(`.tag[data-key="${CSS.escape(wrong.key)}"]`, root).click(); await wait(40);
        }
        for (const key of keys) {
          const b = $(`.box[data-key="${CSS.escape(key)}"]`, root);
          const t = $(`.tag[data-key="${CSS.escape(key)}"]`, root);
          if (b.disabled) continue;
          b.click(); await wait(5); t.click(); await wait(5);
        }
        break;
      }
      case 'build': {
        let order = d.answer.slice();
        if (!report._wantCorrect) { order = order.slice().reverse(); if (d.acceptedText.includes(order.map((x) => d.chunks.find((c) => c.key === x).text).join(''))) order = [order[1], order[0], ...order.slice(2)]; }
        for (const key of order) {
          const t = $(`.tray__pool .tile[data-key="${key}"]:not(.is-ghost)`, root);
          if (t) { t.click(); await wait(5); }
        }
        await wait(10);
        clickPrimary();
        break;
      }
      case 'kanji-parts': {
        if ($('.magnet-board--single', root)) {
          const ms = $$('.magnet', root);
          const m = ms.find((x) => (x.textContent === d.kanji) === report._wantCorrect) || ms[0];
          m.click(); await wait(5); $('.zone[data-slot="0"]', root).click(); await wait(5);
          clickPrimary();
          report.notes.push(`kanji-parts ${d.kanji}: single-mode board`);
          break;
        }
        let order = d.answer.slice();
        if (!report._wantCorrect && order.length > 1) order = [order[1], order[0], ...order.slice(2)];
        for (let i = 0; i < order.length; i++) {
          const z = $(`.zone[data-slot="${i}"]`, root);
          if (z.classList.contains('is-locked')) continue;
          const m = $(`.magnet[data-key="${order[i]}"]`, root);
          m.click(); await wait(5); z.click(); await wait(5);
        }
        clickPrimary();
        break;
      }
      case 'dialogue': {
        let guard = 200;
        const nQ = (d.questions || []).length;
        let answered = 0;
        while (guard-- > 0 && !report._taskDone) {
          const q = $$('.ep-q', root).find((x) => !x.dataset.done);
          if (q) {
            const qi = Number($('.choice', q).dataset.q);
            const ans = d.questions[qi].answer;
            const pickIdx = answered === 1 ? (ans + 1) % d.questions[qi].options.length : ans;
            $$('.choice', q)[pickIdx].click();
            q.dataset.done = '1';
            answered++;
            await wait(10);
          }
          if (answered === 0 && $('.ep-line .w', root) && !report._dlgGloss) { $('.ep-line .w', root).click(); report._dlgGloss = true; await wait(5); document.body.click(); }
          clickPrimary();
          await wait(25);
        }
        report.dialogueQuestions += Math.min(answered, nQ);
        break;
      }
      default:
        report.notes.push('bot: unknown kind ' + task.kind);
    }
  }
  return { play };
}

// ------------------------------------------------------------------ gallery (kinds the turns missed)
function galleryTasks(app, kinds) {
  const st = app.state;
  const c = app.content;
  const out = [];
  const cardIds = rngFrom('gallery', Object.keys(st.cards).length).shuffle(Object.keys(st.cards));
  for (const kind of kinds) {
    if (kind === 'intro' || kind === 'dialogue') continue;
    const caps = { voice: kind === 'listen-pick' ? true : app.caps.voice, keyboard: true };
    let t = null;
    for (const cid of cardIds) {
      try { t = buildExerciseTask(st, c, cid, kind, { caps, seed: 'gallery', now: app.now() }); } catch (e) { t = null; }
      if (t) break;
    }
    if (!t) continue;
    const item = c.items[t.itemId];
    const u = item && item.unit && c.unitById[item.unit];
    out.push({ ...t, n: out.length + 1, of: kinds.length, hour: ['22:30', '23:50', '01:10', '02:40', '04:10'][out.length % 5], phase: 'review',
      who: (u && u.character) || 'c:tencho', isNew: false, isRetry: false, voice: caps.voice });
  }
  return out;
}

registerScreen({
  id: 'galeria', path: 'galeria', navbar: false,
  mount(view, app) {
    const header = storefront({ seg: { n: 1, of: 1 } });
    const main = h('main.screen.turn-screen');
    view.root.append(header, main);
    const counter = createCounter(app, view, { header, main });
    app.memo.gallery = { counter, main };
    return () => counter.destroy();
  },
});

// ------------------------------------------------------------------ main
export async function runSelftest(app, { turns, unit, errors, params }) {
  const pre = document.getElementById('selftest');
  const report = {
    url: location.href, startedAt: new Date().toISOString(), turnsPlanned: turns, turnsPlayed: 0, tasks: 0,
    byKind: Object.fromEntries(ALL_KINDS.map((k) => [k, { rendered: 0, completed: 0, correct: 0, wrong: 0, source: [] }])),
    turnSummaries: [], hintsUsed: [], nearMiss: [], wrongOnPurpose: 0, glossTaps: 0, dialogueQuestions: 0,
    resumeTested: null, pauseTested: null, rubyCheck: rubySelfCheck().filter((x) => !x.ok), notes: [], errors,
  };
  const write = (final) => {
    const out = { ...report };
    for (const k of Object.keys(out)) if (k.startsWith('_')) delete out[k];
    out.done = !!final;
    pre.textContent = JSON.stringify(out, null, 2);
  };
  const finishAll = async () => {
    const st = app.state;
    report.finalState = {
      streak: st.meta.streak, yen: st.meta.yen, yenTotal: st.meta.yenTotal, seen: Object.keys(st.seen).length,
      cards: Object.keys(st.cards).length, unitsDone: Object.entries(st.units).filter(([, u]) => u.completedAt).map(([id, u]) => id + (u.episodeDone ? '+ep' : '')),
      quests: (st.meta.quests.list || []).map((q) => `${q.type} ${q.progress}/${q.target}${q.done ? ' ✓' : ''}`),
      tickets: Object.keys(st.meta.tickets || {}), turnOpen: !!st.turn, today: st.meta.days[dayKey(app.now())] || null,
    };
    report.kindsMissing = ALL_KINDS.filter((k) => !report.byKind[k].completed);
    report.finishedAt = new Date().toISOString();
    write(true);
    pre.hidden = false;
    document.title = 'SELFTEST DONE';
  };
  window.__selftest = report;
  prepState(app, { unit, ep: params.get("ep") === "1", due: Number(params.get("due")) || 0 });

  const bot = createBot(app, report);
  let curTask = null;
  app.hooks = {
    onTask: (task, root) => {
      curTask = task;
      report._taskDone = false;
      const bk = report.byKind[task.kind];
      if (bk) bk.rendered++;
      report.tasks++;
      report._task = task; // show mode: lets a screenshot script read the task it is looking at
      // show=KIND: nobody plays; &answer=1: the scripted player answers; &answer=manual: whoever drives the page answers, feedback is shown
      if (params.get('show') && (!params.get('answer') || params.get('answer') === 'manual')) return;
      if (params.get('show')) { bot.play(task, root).catch((e) => report.errors.push({ type: 'bot', kind: task.kind, message: e.message, stack: e.stack })); return; }
      // once: re-mount mid-turn (same as a reload) and check the turn resumes on the same task
      if (report.turnsPlayed === 1 && task.n === 3 && report.resumeTested === null && !task.gallery) {
        report.resumeTested = { atTask: task.n, kind: task.kind };
        setTimeout(() => app.render(), 20);
        return;
      }
      if (report.resumeTested && report.resumeTested.ok === undefined && report.turnsPlayed === 1) {
        report.resumeTested.ok = task.n === report.resumeTested.atTask;
      }
      // once: pause with Escape and resume
      if (report.turnsPlayed === 0 && task.n === 4 && report.pauseTested === null) {
        report.pauseTested = false;
        (async () => {
          pressKey('Escape');
          const sheet = await until(() => $('.sheet-backdrop.is-open [data-act="resume"]'), 2000);
          if (sheet) { sheet.click(); report.pauseTested = true; }
          await wait(300);
          bot.play(task, root).catch((e) => report.errors.push({ type: 'bot', kind: task.kind, message: e.message, stack: e.stack }));
        })();
        return;
      }
      bot.play(task, root).catch((e) => report.errors.push({ type: 'bot', kind: task.kind, message: e.message, stack: e.stack }));
    },
    onSubmit: (task, clean) => {
      report._taskDone = true;
      report.phases = report.phases || {};
      report.phases[task.phase || '?'] = (report.phases[task.phase || '?'] || 0) + 1;
      if (task.phase === 'review-pairs' || task.phase === 'batch') {
        (report.boards = report.boards || []).push({ phase: task.phase, items: (task.items || []).length, missed: clean.missed || null, correct: clean.correct });
      }
      if (clean.nearMiss) (report.nearMisses = report.nearMisses || []).push({ kind: task.kind, near: clean.nearMiss });
      const bk = report.byKind[task.kind];
      if (bk) { bk.completed++; if (clean.correct) bk.correct++; else bk.wrong++; if (!bk.source.includes('turno')) bk.source.push('turno'); }
      write(false);
    },
    onFeedback: (task, outcome, fb) => {
      if (task.gallery) return;
      if (params.get('show')) return;
      setTimeout(() => { const b = fb.querySelector('[data-act="continue"]'); if (b) b.click(); }, 25);
    },
    onError: (e, task) => report.errors.push({ type: 'exception', kind: task && task.kind, message: e && e.message, stack: e && e.stack }),
    onTurnEnd: (tk) => {
      const s = tk.summary || {};
      report.turnSummaries.push({ total: s.total, correct: s.correct, firstTryCorrect: s.firstTryCorrect, newItems: (s.newItems || []).length, reviews: s.reviews, kinds: s.kinds, episode: s.episode, events: tk.events.map((e) => e.type) });
    },
    onTicketDone: async () => {
      report.turnsPlayed++;
      write(false);
      if (report.turnsPlayed < turns) { await wait(30); const b = $('[data-act="again"]'); if (b) b.click(); return; }
      await gallery();
      if (params.get('stay') !== '1') app.go('#/');
      await wait(300);
      await finishAll();
    },
  };

  async function gallery() {
    if (params.get('gallery') === '0') return;
    const missing = ALL_KINDS.filter((k) => !report.byKind[k].completed);
    const tasks = galleryTasks(app, missing);
    if (!tasks.length) return;
    app.go('#/galeria');
    await until(() => app.memo.gallery, 2000);
    const { counter } = app.memo.gallery;
    for (const t of tasks) {
      t.gallery = true;
      const prevVoice = app.caps.voice;
      app.caps.voice = t.voice;
      const outcome = await counter.runTask(t);
      app.caps.voice = prevVoice;
      const bk = report.byKind[t.kind];
      bk.completed++; if (outcome.correct) bk.correct++; else bk.wrong++;
      if (!bk.source.includes('galería')) bk.source.push('galería');
      const fbDone = counter.showFeedback(t, outcome);
      await wait(30);
      const b = $('[data-act="continue"]'); if (b) b.click();
      await fbDone;
    }
  }

  // show mode: render one task of a kind and stop (for screenshots)
  const show = params.get('show');
  if (show) {
    if (show === 'home' || show === 'ticket-none') { app.go('#/'); app.render(); setTimeout(finishAll, 400); return; }
    if (show === 'turn') { app.go('#/turno'); setTimeout(finishAll, 400); return; }
    app.go('#/galeria');
    await until(() => app.memo.gallery, 2000);
    const t = galleryTasks(app, [show])[0];
    if (!t) { report.notes.push('show: could not build ' + show); await finishAll(); return; }
    t.gallery = true; t.n = 5; t.of = 14; t.hour = '01:10';
    app.caps.voice = t.voice;
    const { counter } = app.memo.gallery;
    const outcome = await counter.runTask(t);
    if (params.get('answer')) counter.showFeedback(t, outcome);
    await finishAll();
    return;
  }

  write(false);
  if (turns <= 0) { app.go('#/'); app.render(); await finishAll(); return; }
  app.go('#/turno');
  void currentTask;
}
