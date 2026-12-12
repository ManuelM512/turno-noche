// The single table of illustrations (docs/ART-DIRECTION.md). Art is decoration: every caller
// shows a matching background colour and works the same when a file is missing or slow.
// Adding a regular's illustration = drop the file in img/ and add ONE line to CAST.

const IMG = 'img/';

/** characterId -> { scene: shop interior with that regular on the left, avatar: 192 px portrait, seal: hanko glyph } */
const CAST = {
  'c:tencho': { seal: '森', scene: 'mori.webp', avatar: 'avatar-mori.webp' },
  'c:sato':   { seal: '佐', scene: 'sato.webp', avatar: 'avatar-sato.webp' },
  'c:tanaka': { seal: '田', scene: 'tanaka.webp', avatar: 'avatar-tanaka.webp' },
  'c:yuki':   { seal: '雪', scene: 'yuki.webp', avatar: 'avatar-yuki.webp' },
  'c:ken':    { seal: 'ケ', scene: 'ken.webp', avatar: 'avatar-ken.webp' },
  'c:lucia':  { seal: 'ル', scene: 'lucia.webp', avatar: 'avatar-lucia.webp' },
  'c:tao':    { seal: 'タ', scene: 'tao.webp', avatar: 'avatar-tao.webp' },
  'c:mio':    { seal: 'み', scene: 'mio.webp', avatar: 'avatar-mio.webp' },
  'c:you':    { seal: '私' },
};

const EMPTY_SCENE = 'mostrador.webp';

/** Shop scene for whoever is at the counter (the empty counter when there is no illustration). */
export function sceneFor(characterId) {
  const c = CAST[characterId];
  return IMG + ((c && c.scene) || EMPTY_SCENE);
}

/** True when sceneFor() shows that character (not the empty counter). */
export function hasScene(characterId) {
  return !!(CAST[characterId] && CAST[characterId].scene);
}

/** Portrait URL or null (then the UI draws the hanko seal). */
export function avatarFor(characterId) {
  const c = CAST[characterId];
  return c && c.avatar ? IMG + c.avatar : null;
}

/** One character for the round hanko seal used when there is no portrait. */
export function sealFor(characterId, name = '') {
  const c = CAST[characterId];
  if (c && c.seal) return c.seal;
  const n = String(name || '').replace(/[（(].*?[)）]/g, '').trim();
  return n ? Array.from(n)[0] : '客';
}

/**
 * Storefront for a time: hour number, 'HH:MM' or a Date/ms timestamp.
 * 22:00–01:59 noche · 02:00–04:29 madrugada · 04:30–07:59 amanecer · daytime (no shift) noche.
 */
export function facadeFor(hour) {
  let hh = 22;
  let mm = 0;
  if (typeof hour === 'string' && hour.includes(':')) { [hh, mm] = hour.split(':').map((x) => parseInt(x, 10) || 0); }
  else if (typeof hour === 'number' && hour > 48) { const d = new Date(hour); hh = d.getHours(); mm = d.getMinutes(); }
  else if (hour instanceof Date) { hh = hour.getHours(); mm = hour.getMinutes(); }
  else if (hour != null && hour !== '') hh = Number(hour) || 0;
  const t = hh * 60 + mm;
  let name = 'noche';
  if (t >= 2 * 60 && t < 4 * 60 + 30) name = 'madrugada';
  else if (t >= 4 * 60 + 30 && t < 8 * 60) name = 'amanecer';
  return `${IMG}fachada-${name}.webp`;
}

export const ART = {
  dawnWindow: IMG + 'amanecer-ventana.webp',
  breakRoom: IMG + 'sala-descanso.webp',
};
