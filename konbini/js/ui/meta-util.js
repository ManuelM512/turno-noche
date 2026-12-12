// Small helpers shared by the notebook / libreta / shop / settings screens.
import { h, append } from './dom.js';

/** el.append that skips null / false children (Node.append would print them as text). */
export const put = (el, ...kids) => append(el, kids);

/** Query string inside the hash: '#/cuaderno?noche=5' -> URLSearchParams. */
export function hashQuery() {
  const i = location.hash.indexOf('?');
  return new URLSearchParams(i >= 0 ? location.hash.slice(i + 1) : '');
}

/** Replace the hash query without remounting the screen. */
export function setHashQuery(path, params) {
  const q = params.toString();
  history.replaceState(null, '', `#/${path}${q ? '?' + q : ''}`);
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** 1795305600000 -> '3 nov 2026' */
export function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Plural helper: plural(3, 'noche', 'noches'). */
export const plural = (n, one, many) => (n === 1 ? one : many);

/** The three sections of the notebook: the first nights (learning to read), first season, second season. */
export const SECTIONS = [
  { id: 'leer', title: 'Primeras noches', sub: 'Aprender a leer: hiragana y las primeras palabras' },
  { id: 'temp1', title: 'Primera temporada', sub: 'El japonés de todos los días' },
  { id: 'temp2', title: 'Segunda temporada', sub: 'Más gramática y más conversación' },
  { id: 'temp3', title: 'Tercera temporada', sub: 'Trabajo, trámites y el mundo más allá del barrio' },
];
export function sectionOf(unit, content) {
  const firstN5 = content.units.findIndex((u) => u.level !== 'kana');
  const firstN4 = content.units.findIndex((u) => u.level === 'N4');
  const firstN3 = content.units.findIndex((u) => u.level === 'N3');
  const i = content.units.indexOf(unit);
  if (firstN3 >= 0 && i >= firstN3) return 'temp3';
  if (firstN4 >= 0 && i >= firstN4) return 'temp2';
  if (firstN5 >= 0 && i >= firstN5) return 'temp1';
  return 'leer';
}

/** A back link used at the top of sub-pages. */
export const backLink = (href, text) => h('a.back-link', { href }, h('span', { 'aria-hidden': 'true' }, '‹ '), text);
