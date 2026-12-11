// Install and keep the save: service worker, durable storage, the "Fichá en la puerta" sheet after the
// first finished turn, the daily reminder (.ics, built on the device) and the soft backup nudge.
import { buildIcs, icsHref, parseTime } from '../core/ics.js';
import { h } from './dom.js';

const q = new URLSearchParams(location.search);
const isTestMode = () => q.has('selftest') || q.has('store');

/** Register the service worker (never in selftest / test-storage mode, never throws). */
export function registerServiceWorker() {
  try {
    if (isTestMode() || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    // first visit: hand the worker what this page already loaded, so the game opens offline from day one
    navigator.serviceWorker.ready.then((reg) => {
      const urls = [location.pathname, ...performance.getEntriesByType('resource').map((e) => e.name)];
      if (reg.active) reg.active.postMessage({ type: 'warm', urls });
    }).catch(() => {});
  } catch { /* ignore */ }
}

export const isStandalone = () => {
  try { return !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch { return false; }
};

/** Turns finished so far (sum of the per-day counters in the save). */
export function totalTurns(state) {
  const days = (state.meta && state.meta.days) || {};
  let n = 0;
  for (const d of Object.values(days)) n += (d && d.turns) || 0;
  return n;
}

const gameUrl = () => location.origin + location.pathname;

/** The "Agendar mi turno" block: pick an hour, tap the link, the calendar app takes the file. */
export function agendaBlock({ open = false } = {}) {
  let time = '21:30';
  const link = h('a.btn.btn--secondary.btn--block.agenda__link', { download: 'turno-noche.ics', dataset: { act: 'ics' } }, '📅 Bajar el recordatorio');
  const refresh = () => {
    const { hour, minute } = parseTime(time);
    link.href = icsHref(buildIcs({ hour, minute, url: gameUrl() }));
  };
  const input = h('input.agenda__time', { type: 'time', value: time, id: 'agenda-time', 'aria-label': 'Hora de tu turno',
    on: { input: () => { if (input.value) { time = input.value; refresh(); } } } });
  refresh();
  const body = h('div.agenda__body',
    h('p.small.soft', 'Elegí a qué hora fichás y bajá un aviso diario de 5 minutos para tu calendario. Funciona sin cuenta ni servidor.'),
    h('label.agenda__row', { for: 'agenda-time' }, h('span', 'A las'), input),
    link);
  // open: shown as is (its own sheet already says "Agendar mi turno"); closed: a collapsible row inside the install sheet
  const el = open ? h('div.agenda.agenda--open', body) : h('details.agenda', h('summary.agenda__sum', 'Agendar mi turno'), body);
  return el;
}

/** Small link for the Cuaderno footer. */
export function agendaLink(app) {
  return h('button.btn.btn--ghost.btn--sm.agenda-link', { type: 'button', dataset: { act: 'agenda' },
    on: { click: () => app.sheet({ title: 'Agendar mi turno', body: agendaBlock({ open: true }), actions: [{ id: 'close', label: 'Listo', kind: 'ghost' }] }) } },
  '📅 Agendar mi turno');
}

const mergeFlags = (app, extra) => app.commit({ ...app.state, meta: { ...app.state.meta, flags: { ...app.state.meta.flags, ...extra } } });

/**
 * Wire the browser side once. Returns { landing() }: call it when the player lands on the local.
 * landing() runs the quiet storage request, the one-time install sheet and the backup nudge; it returns
 * true when it showed a sheet.
 */
export function setupInstall(app) {
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
  window.addEventListener('appinstalled', () => { deferred = null; });
  let asked = false;

  function showInstall() {
    const canPrompt = !!deferred;
    const body = h('div.stack.stack--3',
      h('p', 'Dejá ', h('span', { lang: 'ja' }, 'ヨルマート'), ' en tu pantalla de inicio: mañana el local te espera a un toque.'),
      canPrompt ? null : h('p.small.soft', 'En el menú del navegador: "Agregar a pantalla de inicio".'),
      agendaBlock());
    app.sheet({
      title: 'Fichá en la puerta',
      body,
      actions: canPrompt
        ? [{ id: 'install', label: 'Agregar a mi pantalla', kind: 'primary', onClick: () => { const e = deferred; deferred = null; try { e.prompt(); } catch { /* ignore */ } } },
          { id: 'later', label: 'Ahora no', kind: 'ghost' }]
        : [{ id: 'later', label: 'Entendido', kind: 'primary' }],
    });
    mergeFlags(app, { installOffered: true });
  }

  return {
    landing() {
      if (app.selftest) return false;
      const turns = totalTurns(app.state);
      if (turns < 1) return false;
      if (!asked) {
        asked = true;
        try { const p = navigator.storage && navigator.storage.persist && navigator.storage.persist(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
      }
      const flags = app.state.meta.flags || {};
      if (!flags.installOffered && !isStandalone()) {
        setTimeout(() => { const r = app.route(); if (r && r.screen.id === 'home' && !document.querySelector('.sheet-backdrop')) showInstall(); }, 900);
        return true;
      }
      if (turns % 7 === 0 && flags.backupNudgeAt !== turns) {
        app.toast('Guardá una copia de tu partida en Ajustes → Exportar (el navegador puede borrar datos si pasás mucho sin entrar).', { icon: '💾', soft: true, ms: 6500 });
        mergeFlags(app, { backupNudgeAt: turns });
      }
      return false;
    },
  };
}
