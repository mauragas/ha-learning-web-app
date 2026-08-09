import test from 'node:test';
import assert from 'node:assert/strict';

import { hashSeed, seededShuffle } from '../seeded-random.js';

function hashSeedByCodePoint(seedInput) {
  const normalizedSeed = String(seedInput || 'ha-learning-web-app');
  let hash = 2166136261;

  for (const character of normalizedSeed) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

test('hashSeed iterates astral symbols by code point', () => {
  const seed = 'exam-🧠-session';

  assert.equal(hashSeed(seed), hashSeedByCodePoint(seed));
});

test('seededShuffle stays deterministic for astral symbol seeds', () => {
  const items = ['A', 'B', 'C', 'D'];

  assert.deepEqual(seededShuffle(items, '🧠-seed'), seededShuffle(items, '🧠-seed'));
});
