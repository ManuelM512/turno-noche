// Equipped shop cosmetics -> classes on the stage (the CSS lives in css/meta.css).
// app.js calls applyDecor on every render, so it is applied at start-up and after any purchase.
import { equippedClasses } from '../core/economy.js';

export function applyDecor(stage, state) {
  if (!stage) return;
  for (const c of Array.from(stage.classList)) if (c.startsWith('deco-')) stage.classList.remove(c);
  for (const c of equippedClasses(state)) stage.classList.add(c);
}
