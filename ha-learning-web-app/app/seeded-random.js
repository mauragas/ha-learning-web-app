function hashSeedInput(seedInput) {
  const normalizedSeed = String(seedInput || 'ha-learning-web-app');
  let hash = 2166136261;

  for (const character of normalizedSeed) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function createSeededRandom(seedInput) {
  let seed = hashSeedInput(seedInput) || 1;

  return function nextRandom() {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(items, seedInput) {
  const result = Array.isArray(items) ? [...items] : [];
  const random = createSeededRandom(seedInput);

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }

  return result;
}

export function hashSeed(seedInput) {
  return hashSeedInput(seedInput);
}
