// Loader: imports the app and, if a module file fails to arrive (a busy local server can refuse
// connections), reloads the page a few times before giving up with a readable message.
const KEY = 'konbini.bootRetry';
import('./main.js').then(() => { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } }).catch((e) => {
  let n = 0;
  try { n = Number(sessionStorage.getItem(KEY)) || 0; sessionStorage.setItem(KEY, String(n + 1)); } catch { n = 9; }
  if (n < 3) { setTimeout(() => location.reload(), 400 * (n + 1)); return; }
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  const p = document.querySelector('.boot__text');
  if (p) p.textContent = 'No pude abrir el local. Recargá la página. ' + (e && e.message ? '· ' + e.message : '');
});
