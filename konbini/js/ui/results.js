// End of shift: the thermal receipt prints line by line, then whatever happened (one at a time),
// then what awaits tomorrow. Celebration is specific and restrained.
import { h, clear, avatar, charName, rubyNodes, fmt, wait, confetti, reducedMotion, stripWave } from './dom.js';
import { ART } from './art.js';
import { dayKey } from '../core/dates.js';

const TICKET_TOTAL = 45;

function itemLine(content, id) {
  const it = content.items[id];
  if (!it) return null;
  if (it.type === 'kana') return `${it.ch}・${it.ro}`;
  if (it.type === 'vocab') return `${stripWave(it.jp)}${it.kana !== it.jp ? '・' + stripWave(it.kana) : ''}・${it.es[0]}`;
  if (it.type === 'kanji') return `${it.ch}・${(it.es || [])[0] || ''}`;
  if (it.type === 'grammar') return `${it.title}`;
  return it.form || id;
}

/** Turn an event into a card (or null when it is not worth a beat of its own). */
function eventCard(e, app) {
  const c = app.content;
  switch (e.type) {
    case 'streak-kept':
      return { big: !!e.milestone, el: h('div.ev.ev--streak', { class: e.milestone ? 'is-milestone' : '' }, h('span.ev__icon', { 'aria-hidden': 'true' }, '🔥'),
        h('div', h('p.ev__title', e.milestone ? `¡${e.count} días seguidos!` : `Racha: ${e.count} ${e.count === 1 ? 'día' : 'días'}`), h('p.ev__text', e.text || ''))) };
    case 'streak-franco':
      return { el: h('div.ev', h('span.ev__icon', { 'aria-hidden': 'true' }, '🛋️'), h('div', h('p.ev__title', 'Usaste un franco'), h('p.ev__text', e.text || ''))) };
    case 'streak-broken':
      return { el: h('div.ev.ev--soft', h('span.ev__icon', { 'aria-hidden': 'true' }, '🌙'), h('div', h('p.ev__title', 'Empezamos una racha nueva'), h('p.ev__text', e.text || ''))) };
    case 'streak-repaired':
      return { el: h('div.ev', h('span.ev__icon', { 'aria-hidden': 'true' }, '🧵'), h('div', h('p.ev__title', 'Racha recuperada'), h('p.ev__text', e.text || ''))) };
    case 'goal-met':
      return { el: h('div.ev.ev--ok', h('span.ev__icon', { 'aria-hidden': 'true' }, '✓'), h('div', h('p.ev__title', 'Meta del día cumplida'), h('p.ev__text', e.text || ''))) };
    case 'quest-done': {
      const who = e.from && e.from !== 'tencho' ? e.from : 'c:tencho';
      return { el: h('div.ev', avatar(who, 'sm'), h('div', h('p.ev__title', 'Encargo cumplido'), h('p.ev__text', e.text || '')), e.reward ? h('span.ev__yen', `+¥${fmt(e.reward)}`) : null) };
    }
    case 'quests-all-done':
      return { el: h('div.ev.ev--ok', h('span.ev__icon', { 'aria-hidden': 'true' }, '📋'), h('div', h('p.ev__title', 'Los tres encargos, listos'), h('p.ev__text', e.text || '')), e.bonus ? h('span.ev__yen', `+¥${fmt(e.bonus)}`) : null) };
    case 'unit-done': {
      if (e.testedOut) return null;
      const u = c.unitById[e.unit];
      return { big: true, el: h('div.ev.ev--night', h('span.ev__icon', { 'aria-hidden': 'true' }, '📓'), h('div', h('p.ev__title', 'Noche completa'),
        h('p.ev__text', u ? `«${u.title}» queda en tu cuaderno de turnos.` : 'Una noche más en el cuaderno.'))) };
    }
    case 'ticket':
      return { big: true, stub: true, el: h('div.stub', h('span.stub__tab', { 'aria-hidden': 'true' }, 'N°', h('b', String(e.n || '·'))),
        h('div.stub__main', h('p.stub__eyebrow', 'Ticket raro'), h('p.stub__title', e.title || ''), e.desc ? h('p.stub__desc', e.desc) : null)) };
    case 'note': {
      const ch = c.characters[e.char];
      const s = c.sentences[e.sentence];
      return { big: false, el: h('div.change-note', h('p.change-note__from', 'Nota en el vuelto · ', h('span', { lang: 'ja' }, charName(e.char, { short: true }))),
        h('p.change-note__es', e.es || ''), h('p.change-note__jp', { lang: 'ja' }, s ? s.tokens.map((t) => (t.r ? rubyNodes(t.t, t.r) : t.t)) : e.jp),
        h('p.change-note__sign', { lang: 'ja' }, '― ' + ((ch && ch.name) || '').replace(/さん|くん|（.*?）/g, '')), h('span.coin', { 'aria-hidden': 'true' }, '¥')) };
    }
    case 'rank-up':
      return { big: true, el: h('div.ev.ev--rank', h('span.ev__icon', { 'aria-hidden': 'true' }, '🎖️'), h('div', h('p.ev__title', `Nuevo puesto: ${e.name || ''}`), h('p.ev__text', e.text || ''))) };
    case 'affinity-up':
      return { el: h('div.ev', avatar(e.char, 'sm'), h('div', h('p.ev__title', `${charName(e.char, { short: true })} te tiene más confianza`), h('p.ev__text', e.text || ''))) };
    case 'furigana-off':
      return { el: h('div.ev.ev--read', h('span.ev__icon', { 'aria-hidden': 'true' }, '👓'), h('div', h('p.ev__title', 'Sin furigana'), h('p.ev__text', e.text || ''))) };
    default:
      return null;
  }
}

const ORDER = ['streak-kept', 'streak-franco', 'streak-repaired', 'streak-broken', 'goal-met', 'unit-done', 'quest-done', 'quests-all-done', 'furigana-off', 'affinity-up', 'note', 'ticket', 'rank-up'];

export const ticketScreen = {
  id: 'ticket',
  path: 'ticket',
  navbar: false,
  mount(view, app) {
    const tk = app.memo.ticket;
    if (!tk || !tk.summary) { setTimeout(() => app.go('#/'), 0); return; }
    let alive = true;
    const s = tk.summary;
    const c = app.content;
    app.setHour('5', '05:00');
    // dawn behind the shop window: the receipt rests in the calm middle of the picture
    const bg = h('div.ticket-bg', { 'aria-hidden': 'true' }, h('img.ticket-bg__img', { src: ART.dawnWindow, alt: '', decoding: 'async', draggable: 'false' }));
    const header = h('header.ticket-bar.on-dark',
      h('div.clock', { role: 'timer', 'aria-label': 'Hora: 05:00' }, h('span.clock__time', h('span', '05'), h('span.clock__colon', ':'), h('span', '00'))),
      h('span.ticket-bar__pill', 'Turno cerrado'));
    const main = h('main.screen.ticket-screen');
    view.root.append(bg, header, main);
    const pace = app.pace;
    const yenTurn = tk.events.filter((e) => e.type === 'yen' && e.reason === 'turn').reduce((a, e) => a + (e.amount || 0), 0);
    const yenQuest = tk.events.filter((e) => e.type === 'yen' && e.reason !== 'turn').reduce((a, e) => a + (e.amount || 0), 0);
    const date = new Date(tk.at || Date.now());
    const code = `0427 ${dayKey(tk.at || Date.now()).replace(/-/g, '').slice(2)} ${String(s.total).padStart(2, '0')}${String(s.correct).padStart(2, '0')}`;
    const streak = app.state.meta.streak || {};

    // hanko stamps: only what the data says (turn closed · the streak · a clean / good turn)
    const stamps = [h('div.stamp.is-pending', h('span', h('span.stamp__big', { lang: 'ja' }, '済'), 'turno', h('br'), 'cerrado'))];
    if (streak.count > 0) {
      stamps.push(h('div.hanko.hanko--streak.is-pending', { role: 'img', 'aria-label': `Racha de ${streak.count} ${streak.count === 1 ? 'día' : 'días'}` },
        h('span.hanko__top', 'Racha'), h('span.hanko__big', `${streak.count} ${streak.count === 1 ? 'día' : 'días'}`), h('span.hanko__jp', { lang: 'ja' }, `連続${streak.count}日`)));
    }
    if (s.total > 0 && s.correct === s.total) stamps.push(h('div.hanko.hanko--rect.is-pending', { role: 'img', 'aria-label': 'Sin errores' }, 'Sin errores ✓'));
    else if (s.total > 0 && s.correct / s.total >= 0.8) stamps.push(h('div.hanko.hanko--rect.is-pending', { role: 'img', 'aria-label': 'Buen turno' }, 'Buen turno ✓'));
    const stampRow = h('div.receipt__stamps', stamps);

    const lines = h('div.receipt__body');
    const coupon = h('div.coupon', { hidden: true });
    const receipt = h('article.receipt.is-printing', { 'aria-label': 'Ticket del turno' },
      h('header.receipt__head', h('h2.receipt__brand', { lang: 'ja' }, 'ヨルマート', h('span.receipt__brand-sub', ' 24H')),
        h('p.receipt__title', 'Turno noche · resumen'),
        h('p.receipt__meta', `22:00 – 05:00 · ${date.toLocaleDateString('es-AR')}`), h('p.receipt__meta', 'YoruMart · Tienda 0427')),
      h('hr.receipt__rule'), lines, stampRow, coupon,
      h('div.receipt__foot', h('div.receipt__barcode', { role: 'img', 'aria-label': 'Código de barras decorativo' }), h('p.receipt__code', code)));
    const events = h('div.ticket-events.stack.stack--3', { 'aria-live': 'polite' });
    const after = h('div.ticket-after.stack.stack--3');
    const skip = h('button.btn.btn--secondary.ticket-skip', { on: { click: () => { fast = true; } } }, 'Saltar animación');
    const dock = h('div.action-bar.ticket-dock', skip);
    main.append(h('h1.visually-hidden', 'Ticket del turno'), h('div.receipt-wrap', receipt), events, after);
    view.root.append(dock);
    let fast = reducedMotion();
    const beat = (ms) => (fast ? Promise.resolve() : wait(ms * pace));

    const row = (k, v, cls = '') => h('div.receipt__row', { class: cls }, h('dt', k), h('span.receipt__dots'), h('dd', v));
    const rows = [
      row('Clientes atendidos', String(s.total)),
      row('Aciertos', `${s.correct} / ${s.total}`),
      s.firstTryCorrect ? row('Al primer intento', String(s.firstTryCorrect), 'receipt__row--sub') : null,
      s.reviews ? row(h('span', 'Productos ', h('span', { lang: 'ja' }, '半額')), String(s.reviews)) : null,
      row('Cosas nuevas', String(s.newItems.length)),
      s.bestCombo >= 3 ? row('Mejor seguidilla', String(s.bestCombo), 'receipt__row--sub') : null,
    ].filter(Boolean);
    const items = s.newItems.slice(0, 6).map((id) => itemLine(c, id)).filter(Boolean);

    // tomorrow, on the tear-off coupon at the foot of the receipt
    const p = tk.preview || {};
    const ep = p.episode;
    clear(coupon).append(
      h('div.coupon__cut', { 'aria-hidden': 'true' }, h('span.coupon__scissors', '✂')),
      h('section.tomorrow', { 'aria-label': 'Mañana en el local' },
        ep ? h('div.tomorrow__ep', avatar(ep.character, 'lg'), h('div.tomorrow__main',
          h('p.tomorrow__eyebrow', `Mañana · Episodio ${ep.n}`),
          h('p.tomorrow__title', `${ep.name ? charName(ep.character, { short: true }) : 'Un habitual'} · ${ep.title}`),
          ep.hook ? h('p.tomorrow__hook', `«${ep.hook}»`) : (ep.recap ? h('p.tomorrow__hook', ep.recap) : null)))
          : h('p.tomorrow__eyebrow', 'Mañana en el local'),
        h('p.tomorrow__line', p.due ? [!p.more && p.shown === 1 ? 'Te espera ' : 'Te esperan ', h('b', p.more ? 'muchos productos' : `${p.shown} ${p.shown === 1 ? 'producto' : 'productos'}`), ' al ', h('span', { lang: 'ja' }, '半額'), '.'] : 'La góndola queda ordenada.',
          p.newItems ? ` Y ${p.newItems} ${p.newItems === 1 ? 'cosa nueva' : 'cosas nuevas'} para aprender.` : '')));

    const press = async (el) => {
      el.classList.remove('is-pending'); el.classList.add('is-stamping');
      try { app.audio.sfx('stamp'); } catch { /* ignore */ }
      await beat(380);
    };

    (async () => {
      try { app.audio.sfx('print'); } catch { /* ignore */ }
      const dl = h('dl.receipt__lines');
      lines.append(dl);
      for (const r of rows) { if (!alive) return; dl.append(r); r.classList.add('is-in'); await beat(160); }
      if (items.length) {
        lines.append(h('hr.receipt__rule'), h('p.receipt__cap', 'Aprendiste'));
        for (const it of items) { if (!alive) return; lines.append(h('p.receipt__item.is-in', { lang: 'ja' }, it)); await beat(120); }
        if (s.newItems.length > items.length) lines.append(h('p.receipt__item.receipt__row--sub', `y ${s.newItems.length - items.length} más`));
      }
      lines.append(h('hr.receipt__rule'));
      lines.append(h('div.receipt__row.receipt__row--total.is-in', h('span', 'Yenes ganados'), h('span.receipt__dots'), h('span.receipt__v', `¥ ${fmt(yenTurn)}`)));
      if (yenQuest) lines.append(h('div.receipt__row.receipt__row--sub.is-in', h('span', 'Encargos'), h('span.receipt__dots'), h('span.receipt__v', `¥ ${fmt(yenQuest)}`)));
      lines.append(h('div.receipt__row.receipt__row--sub.is-in', h('span', 'Racha'), h('span.receipt__dots'), h('span.receipt__v', `${streak.count || 0} ${streak.count === 1 ? 'día' : 'días'}`)));
      lines.append(h('p.receipt__note', 'Gracias por el turno.', h('br'), '¡Hasta mañana!'));
      await beat(250);
      if (!alive) return;
      for (const st of stamps) { if (!alive) return; await press(st); }
      coupon.hidden = false;
      coupon.classList.add('is-in');
      receipt.classList.remove('is-printing');
      await beat(600);

      // what happened, one at a time
      const evs = tk.events.slice().filter((e) => ORDER.includes(e.type));
      if (s.furiganaDropped && s.furiganaDropped.length && !evs.some((e) => e.type === 'furigana-off')) {
        for (const id of s.furiganaDropped) evs.push({ type: 'furigana-off', text: `Leíste ${(c.items[id] && c.items[id].jp) || id} sin ayuda.` });
      }
      const seen = new Set();
      evs.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
      // rare tickets: numbered paper stubs; more than two fold behind one line that opens in place
      const tickets = evs.filter((e) => e.type === 'ticket');
      const owned = Object.keys(app.state.meta.tickets || {}).length;
      tickets.forEach((e, i) => { e.n = owned - tickets.length + i + 1; });
      let stubBox = null;
      if (tickets.length) {
        const list = h('div.stubs__list');
        const label = `Tickets nuevos para tu libreta (${tickets.length})`;
        stubBox = tickets.length > 2
          ? h('details.stubs', h('summary.stubs__sum', h('span', label), h('span.stubs__of', `${owned} / ${TICKET_TOTAL}`)), list)
          : h('section.stubs.is-open', { 'aria-label': label }, h('p.stubs__sum', h('span', label), h('span.stubs__of', `${owned} / ${TICKET_TOTAL}`)), list);
        stubBox.list = list;
      }
      for (const e of evs) {
        if (!alive) return;
        const key = e.type + '|' + (e.unit || e.id || e.text || '');
        if (seen.has(key)) continue;
        seen.add(key);
        const card = eventCard(e, app);
        if (!card) continue;
        if (card.stub) {
          stubBox.list.append(card.el);
          if (stubBox.isConnected) continue;
          card.el = stubBox;
        }
        card.el.classList.add('ev-in');
        events.append(card.el);
        try { app.audio.sfx(card.big ? 'fanfare' : 'coin'); } catch { /* ignore */ }
        if (card.big) { card.el.style.position = 'relative'; confetti(card.el); }
        try { card.el.scrollIntoView({ block: 'nearest', behavior: fast ? 'auto' : 'smooth' }); } catch { /* ignore */ }
        await beat(card.big ? 1100 : 750);
      }

      // the way out: back to the local (another turn stays one tap away)
      clear(dock).append(
        h('button.btn.btn--secondary.ticket-again', { dataset: { act: 'again' }, on: { click: () => app.go('#/turno') } }, 'Otro turno'),
        h('button.btn.btn--primary.btn--lg', { dataset: { act: 'home' }, on: { click: () => app.go('#/') } }, 'Volver al local'));
      if (app.hooks && app.hooks.onTicketDone) app.hooks.onTicketDone(main);
    })().catch((e) => { console.error(e); if (app.hooks && app.hooks.onError) app.hooks.onError(e); });

    return () => { alive = false; dock.remove(); };
  },
};

export default ticketScreen;
