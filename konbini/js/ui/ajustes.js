// Ajustes: pace of the shift, sound and voice, furigana, saves (export / import / start over), about.
import { exportSave, importSave, defaultState, VERSION as SAVE_VERSION } from '../core/store.js';
import { unitStatus } from '../core/engine.js';
import { h, clear, storefront, fmt } from './dom.js';
import { plural, fmtDate } from './meta-util.js';

export const APP_VERSION = '1.0';
const CONFIRM_WORD = 'EMPEZAR';

const turnMin = (size) => Math.max(3, Math.round(size * 0.35)); // same estimate the home screen shows

function pace(content) {
  const play = content.units.filter((u) => !u.stub);
  const items = play.reduce((n, u) => n + (u.itemIds || u.order || []).length, 0);
  return { nights: play.length, avg: play.length ? items / play.length : 18 };
}

export const ajustesScreen = {
  id: 'ajustes',
  path: 'ajustes',
  navbar: true, // reachable from the gear in the local's status bar (no bottom-bar slot)
  mount(view, app) {
    const c = app.content;
    const header = storefront({ time: '22:00', label: 'Ajustes' });
    const main = h('main.screen.aj');
    view.root.append(header, main);
    const pc = pace(c);
    let alive = true;

    const set = (patch) => {
      const s = app.state;
      app.commit({ ...s, settings: { ...s.settings, ...patch } });
      applyEffects();
    };
    function applyEffects() {
      const st = app.state.settings;
      try { app.audio.setSfxEnabled(st.sfx !== false); } catch { /* ignore */ }
      document.documentElement.classList.toggle('rm', !!st.reducedMotion);
      try { app.audio.setVoicePackEnabled(st.voicePack !== false); } catch { /* ignore */ }
      app.caps.voice = !!st.voice && !!safe(() => app.audio.canSpeak());
    }
    const safe = (fn) => { try { return fn(); } catch { return false; } };

    // ---- building blocks
    function seg(key, options, label) {
      const group = h('div.seg.seg--block', { role: 'group', 'aria-label': label });
      const draw = () => group.querySelectorAll('button').forEach((b, i) => { const on = options[i].v === app.state.settings[key]; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); });
      for (const o of options) group.append(h('button.seg__btn', { dataset: { key, v: String(o.v) }, on: { click: () => { set({ [key]: o.v }); draw(); helpers.forEach((f) => f()); } } }, o.label));
      draw();
      return group;
    }
    const helpers = [];
    function help(fn) { const p = h('p.aj-help', { 'aria-live': 'polite' }); const f = () => { p.textContent = fn(app.state.settings); }; helpers.push(f); f(); return p; }
    function toggle(key, text, hint) {
      const input = h('input.toggle__input', { type: 'checkbox', dataset: { key }, on: { change: () => { set({ [key]: input.checked }); } } });
      input.checked = !!app.state.settings[key];
      return h('label.toggle', input, h('span.toggle__track', { 'aria-hidden': 'true' }), h('span.toggle__text', text, hint ? h('span.toggle__hint', hint) : null));
    }
    const group = (title, ...kids) => h('section.aj-sec', h('h2.section-title', title), ...kids);

    main.append(h('h1', 'Ajustes'));

    // ---- the shift
    const sizeHelp = (s) => {
      const m = turnMin(s.turnSize);
      return s.turnSize === 8 ? `Turno corto: 8 clientes, unos ${m} minutos. Para un rato libre en el colectivo; el ritmo de aprendizaje baja un poco.`
        : s.turnSize === 14 ? `Turno normal: 14 clientes, unos ${m} minutos. Es el que está pensado el curso.`
          : `Turno largo: 20 clientes, unos ${m} minutos. Avanzás más por visita, pero cansa antes.`;
    };
    const newHelp = (s) => {
      const per = s.newPerDay;
      const days = Math.max(1, Math.round(pc.avg / per));
      return `Hasta ${per} cosas nuevas por día (palabras, kana, kanji o puntos de gramática). Una noche del cuaderno trae unas ${Math.round(pc.avg)}: al máximo del día te lleva ${days === 1 ? 'más o menos un día' : `unos ${days} días`}. ${per <= 6 ? 'Tranquilo: más repaso, menos carga.' : per >= 24 ? 'A todo vapor: se acumulan repasos rápido.' : ''}`.trim();
    };
    const goalHelp = (s) => `${s.dailyGoal} ${plural(s.dailyGoal, 'turno', 'turnos')} por día: unos ${s.dailyGoal * turnMin(s.turnSize)} minutos. Es solo una meta aparte de la racha: la racha se mantiene con un turno.`;
    main.append(group('El turno',
      h('div.aj-field', h('h3.aj-label', 'Meta diaria'), seg('dailyGoal', [{ v: 1, label: '1' }, { v: 2, label: '2' }, { v: 3, label: '3' }], 'Turnos por día'), help(goalHelp)),
      h('div.aj-field', h('h3.aj-label', 'Largo del turno'), seg('turnSize', [{ v: 8, label: 'Corto' }, { v: 14, label: 'Normal' }, { v: 20, label: 'Largo' }], 'Largo del turno'), help(sizeHelp)),
      h('div.aj-field', h('h3.aj-label', 'Cosas nuevas por día'), seg('newPerDay', [{ v: 6, label: '6' }, { v: 12, label: '12' }, { v: 18, label: '18' }, { v: 24, label: '24' }], 'Cosas nuevas por día'), help(newHelp))));

    // ---- reading
    const furiHelp = (s) => (s.furigana === 'auto' ? 'La lectura sobre el kanji se esconde sola cuando ya leés esa palabra con firmeza. Tocá una palabra para espiarla.'
      : s.furigana === 'siempre' ? 'La lectura queda siempre arriba del kanji.' : 'Nunca se muestra la lectura sobre el kanji (solo al tocar la palabra).');
    main.append(group('Lectura',
      h('div.aj-field', h('h3.aj-label', 'Furigana'), seg('furigana', [{ v: 'auto', label: 'Auto' }, { v: 'siempre', label: 'Siempre' }, { v: 'nunca', label: 'Nunca' }], 'Furigana'), help(furiHelp)),
      toggle('romajiHelp', 'Ayuda con romaji', 'Una chuleta con la lectura en letras latinas, solo en las noches de kana y solo para los kana que todavía no dominás.')));

    // ---- sound
    const soundTest = h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'sfx-test' }, on: { click: () => { try { app.audio.unlockAudio(); app.audio.sfx('chime'); } catch { /* ignore */ } } } }, '🔔 Probar el pin-pon');
    main.append(group('Sonido y movimiento',
      toggle('sfx', 'Efectos de sonido', 'El pin-pon de la puerta, la caja, el ticket que se imprime.'), soundTest,
      toggle('reducedMotion', 'Reducir el movimiento', 'Sin confeti ni destellos; las animaciones quedan quietas. (También se respeta la preferencia de tu sistema.)')));

    // ---- Japanese voice
    const voiceBox = h('div.aj-voice');
    const guide = (title, steps, open = false) => h('details.aj-guide', { open }, h('summary', title), h('ol', steps.map((s) => h('li', s))));
    async function drawVoice() {
      try { await app.audio.initVoices({ timeoutMs: 1200 }); } catch { /* ignore */ }
      if (!alive) return;
      const has = !!safe(() => app.audio.hasJapaneseVoice());
      const list = safe(() => app.audio.listJapaneseVoices()) || [];
      applyEffects();
      clear(voiceBox);
      // the recorded voice that ships with the game
      const info = safe(() => app.audio.voicePackInfo()) || null;
      const recorded = !!info && app.state.settings.voicePack !== false;
      if (info) {
        const tg = toggle('voicePack', 'Usar la voz grabada', 'Si la apagás, habla la voz japonesa de tu dispositivo (si tiene una).');
        tg.querySelector('input').addEventListener('change', () => drawVoice());
        voiceBox.append(
          h('p.aj-voice__status.is-ok', h('b', '✓ El juego trae su propia voz. '), `${info.count.toLocaleString('es')} audios grabados: las palabras, las frases de los turnos, los kana y los carteles. Suena igual en cualquier dispositivo.`),
          h('p.small.soft', { dataset: { act: 'voice-ai' } }, 'Es una voz sintética, generada con inteligencia artificial (OpenAI, voz «cedar»): no es una persona. Cada audio se comprobó por máquina contra la lectura del curso, pero la entonación puede no ser perfecta.'),
          tg);
        if (recorded && navigator.serviceWorker && navigator.serviceWorker.controller) {
          const mb = info.bytes ? Math.max(1, Math.round(info.bytes / 1048576)) : 0;
          const keep = h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'voice-keep' }, on: { click: async () => {
            keep.disabled = true;
            const urls = safe(() => app.audio.recordingUrls()) || [];
            const total = urls.length; let done = 0; let failed = 0;
            await Promise.all(Array.from({ length: 6 }, async () => {
              while (urls.length && alive) {
                const u = urls.pop();
                try { const r = await fetch(u); if (r.ok) await r.arrayBuffer(); else failed++; } catch { failed++; }
                if (++done % 20 === 0) keep.textContent = `Guardando… ${Math.round(done * 100 / total)} %`;
              }
            }));
            keep.textContent = failed ? `Faltaron ${failed} audios: probá de nuevo con conexión` : '✓ Toda la voz quedó guardada en este dispositivo';
            keep.disabled = !failed;
          } } }, `Guardar toda la voz para jugar sin conexión${mb ? ` (≈${mb} MB)` : ''}`);
          voiceBox.append(h('div.cluster', keep), h('p.small.soft', 'Si no, cada audio se guarda solo la primera vez que lo escuchás.'));
        }
      }
      voiceBox.append(has
        ? h('p.aj-voice__status.is-ok', h('b', '✓ Este dispositivo tiene voz japonesa. '), recorded ? 'Dice lo que no está grabado (las formas conjugadas). ' : '', list.length ? `Disponible${list.length > 1 ? 's' : ''}: ${list.slice(0, 3).map((v) => v.name || v).join(', ')}${list.length > 3 ? '…' : ''}.` : '')
        : recorded
          ? h('p.aj-voice__status', h('b', 'Este dispositivo no tiene voz japonesa propia. '), 'No hace falta: solo lo que no está grabado (las formas conjugadas) queda sin sonido.')
          : h('p.aj-voice__status', h('b', 'Este dispositivo no tiene voz japonesa. '), 'El juego anda igual: los ejercicios de escuchar se reemplazan por lectura, y las palabras nuevas llevan un golpecito por cada mora para que sientas el ritmo.'));
      const able = has || recorded;
      const test = h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'voice-test' }, disabled: !able, on: { click: async () => {
        const ok = await app.audio.speak('いらっしゃいませ').catch(() => false);
        if (!ok) app.toast('No salió sonido. Revisá el volumen del dispositivo.', { icon: '🔇', soft: true });
      } } }, '🔊 Escuchar «いらっしゃいませ»');
      voiceBox.append(h('div.cluster', test, !able ? h('button.btn.btn--ghost.btn--sm', { on: { click: () => { drawVoice(); app.toast('Volví a buscar voces.', { icon: '🔎', soft: true }); } } }, 'Volver a buscar') : null));
      if (!able) {
        voiceBox.append(h('p.small.soft', 'Cómo instalar una (los nombres de los menús cambian según la versión; si no coincide, buscá «voces» o «texto a voz» en los ajustes):'),
          guide('Windows: lo más rápido, sin instalar nada', ['Abrí el juego en Microsoft Edge: trae voces japonesas «en línea» (hace falta internet).', 'Para llevarte la partida: acá abajo «Exportar a un archivo», y en Edge «Importar».']),
          guide('Windows 10 y 11: instalar una voz', ['Abrí Configuración → Hora e idioma → Idioma y región.', 'Elegí «Agregar un idioma», buscá 日本語 (Japonés) e instalalo con la opción «Texto a voz» tildada (podés destildar «Establecer como idioma de Windows»).', 'Esperá a que termine la descarga, cerrá del todo el navegador y volvé a abrirlo.']),
          guide('Android', ['Abrí Ajustes → Sistema (o Administración general) → Idioma y entrada → Salida de texto a voz.', 'Entrá al motor «Servicios de voz de Google» → Instalar datos de voz → Japonés.', 'Volvé acá y tocá «Volver a buscar».']),
          guide('iPhone y iPad', ['Abrí Ajustes → Accesibilidad → Contenido leído → Voces.', 'Elegí Japonés y descargá una voz (Kyoko u O-ren; las «mejoradas» suenan mejor).', 'Reiniciá el navegador y tocá «Volver a buscar».']),
          h('p.small.soft', 'No puedo comprobar desde acá qué voces trae tu dispositivo; por eso el botón de prueba: si suena, ya está.'));
      }
      voiceBox.append(toggle('voice', 'Usar la voz en los ejercicios', 'Si la apagás, los ejercicios de escuchar se reemplazan por lectura.'));
    }
    main.append(group('Voz japonesa', voiceBox));
    drawVoice();

    // ---- saves
    const fileInput = h('input.visually-hidden', { type: 'file', accept: '.json,application/json', tabindex: '-1', 'aria-hidden': 'true', dataset: { act: 'import-file' } });
    const saveMsg = h('p.aj-msg', { role: 'status', 'aria-live': 'polite' });
    const say = (t, ok = true) => { saveMsg.textContent = t; saveMsg.className = 'aj-msg ' + (ok ? 'is-ok' : 'is-no'); };

    function summary(state) {
      const done = unitStatus(state, c).filter((u) => u.status === 'done').length;
      const best = (state.meta.streak && state.meta.streak.best) || 0;
      return `${done} ${plural(done, 'noche hecha', 'noches hechas')}, ${fmt(Object.keys(state.seen || {}).length)} cosas anotadas, récord de racha ${best}, ¥${fmt(state.meta.yen || 0)}.`;
    }
    function doExport() {
      try {
        const text = exportSave(app.state);
        const d = new Date(app.now());
        const name = `turno-noche-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = h('a', { href: url, download: name });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        say(`Guardé el archivo «${name}». Es tu partida completa: guardalo donde quieras.`);
      } catch (e) { say('No pude armar el archivo: ' + (e.message || e), false); }
    }
    function onFile() {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!f) return;
      const rd = new FileReader();
      rd.onerror = () => say('No pude leer ese archivo.', false);
      rd.onload = () => {
        let next;
        try { next = importSave(String(rd.result)); } catch (e) { say(e.message || 'Ese archivo no es una partida de Turno Noche.', false); return; }
        const ref = app.sheet({
          title: '¿Reemplazar tu partida?',
          body: h('div.stack.stack--3', h('p', 'El archivo trae:'), h('p.aj-sum', summary(next)), h('p', 'Tu partida actual era:'), h('p.aj-sum', summary(app.state)),
            h('p.small.soft', 'Si seguís, la partida del archivo pasa a ser la de este dispositivo. La anterior queda como copia de respaldo de la última vez que se guardó.')),
          actions: [{ id: 'cancel', label: 'Cancelar', kind: 'ghost' }, { id: 'ok', label: 'Sí, usar la del archivo', kind: 'primary', onClick: () => {
            app.commit(next); applyEffects(); app.memo.ticket = null; app.toast('Partida cargada.', { icon: '📥' }); app.go('#/'); } }],
        });
        void ref;
      };
      rd.readAsText(f);
    }
    fileInput.addEventListener('change', onFile);

    function askReset() {
      const input = h('input.aj-confirm', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': `Escribí ${CONFIRM_WORD} para confirmar`, placeholder: CONFIRM_WORD });
      const go = h('button.btn.btn--block.aj-danger', { disabled: true, dataset: { act: 'reset-go' }, on: { click: () => {
        if (input.value.trim().toUpperCase() !== CONFIRM_WORD) return;
        ref.close();
        app.commit(defaultState(app.now()));
        applyEffects(); app.memo.ticket = null;
        app.toast('Empezamos de cero. El delantal sigue colgado.', { icon: '🧺' });
        app.go('#/bienvenida');
      } } }, 'Borrar todo y empezar de cero');
      input.addEventListener('input', () => { go.disabled = input.value.trim().toUpperCase() !== CONFIRM_WORD; });
      const ref = app.sheet({
        title: 'Empezar de cero',
        body: h('div.stack.stack--3',
          h('p', 'Se borran tus noches, tus palabras, tu racha, tus yenes y tus tickets. Esto no se puede deshacer.'),
          h('p.small.soft', 'Si querés poder volver, primero exportá tu partida a un archivo.'),
          h('label.aj-confirm__label', `Para confirmar, escribí ${CONFIRM_WORD}:`, input), go,
          h('button.btn.btn--ghost.btn--block', { dataset: { act: 'reset-cancel' }, on: { click: () => ref.close() } }, 'Mejor no')),
      });
      setTimeout(() => { try { input.focus(); } catch { /* ignore */ } }, 300);
    }

    const st0 = app.state;
    main.append(group('Tu partida',
      h('a.btn.btn--secondary.btn--block', { href: '#/anki' }, 'Repasar e importar con Anki'),
      h('p.small.soft', `Se guarda sola en este dispositivo. Creada el ${fmtDate(st0.createdAt)}. ${summary(st0)}`),
      h('div.stack.stack--3',
        h('button.btn.btn--secondary.btn--block', { dataset: { act: 'export' }, on: { click: doExport } }, '📤 Exportar a un archivo'),
        h('button.btn.btn--secondary.btn--block', { dataset: { act: 'import' }, on: { click: () => fileInput.click() } }, '📥 Cargar desde un archivo'),
        h('button.btn.btn--ghost.btn--block.aj-danger-link', { dataset: { act: 'reset' }, on: { click: askReset } }, 'Empezar de cero…')),
      fileInput, saveMsg));

    // ---- about
    const written = c.units.filter((u) => !u.stub).length;
    main.append(group('Acerca de',
      h('p', h('b', 'Turno Noche'), ' · ヨルマート · versión ', APP_VERSION, h('span.soft', ` · formato de partida ${SAVE_VERSION}`)),
      h('p.small.soft', `${written} noches escritas (de ${c.units.length}), ${fmt((c.itemsByType.vocab || []).length)} palabras, ${fmt((c.itemsByType.kanji || []).length)} kanji y ${fmt((c.itemsByType.grammar || []).length)} puntos de gramática en el curso.`),
      h('h3.aj-label', 'Cómo funcionan los repasos'),
      h('p', 'Cada cosa que aprendés vuelve a aparecer justo antes de que se te olvide: primero a los pocos días, después a las semanas, después a los meses. Si la acertás, el próximo repaso se aleja; si la errás, vuelve más pronto, y esa misma noche te la ponemos otra vez.'),
      h('p', 'Esos repasos son los productos al ', h('span', { lang: 'ja' }, '半額'), ' de la góndola. Un turno mezcla lo que está por vencerse con un poco de material nuevo, y nunca te castiga: lo que sale fácil se espacia solo, y lo que cuesta vuelve más seguido con un post-it de 店長.'),
      h('p.small.soft', 'Trazos: KanjiVG © Ulrich Apel, licencia CC BY-SA 3.0.'),
      h('p.small.soft', 'Voz: sintética, generada con inteligencia artificial (OpenAI, voz «cedar»).'),
      h('p.small.soft', 'La memoria de cada cosa se estima con un modelo de repaso espaciado (FSRS) que guarda tu partida en este dispositivo; nada sale de acá.')));
    return () => { alive = false; };
  },
};

export default ajustesScreen;
