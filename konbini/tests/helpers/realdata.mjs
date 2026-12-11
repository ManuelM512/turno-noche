// Loads the real data/ folder through loadContent (works with or without data/index.json).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadContent } from '../../js/core/content.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const realFetch = async (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
export const realContent = () => loadContent(realFetch);
