// Shared loader for the miniature fixture course (tests/fixtures/data + the real data/kana.json).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadContent } from '../../js/core/content.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const fixtureFetch = async (p) => {
  const file = p === 'data/kana.json' ? join(root, p) : join(root, 'tests', 'fixtures', p);
  return JSON.parse(readFileSync(file, 'utf8'));
};
let cached = null;
export async function fixtureContent() {
  if (!cached) cached = await loadContent(fixtureFetch);
  return cached;
}
