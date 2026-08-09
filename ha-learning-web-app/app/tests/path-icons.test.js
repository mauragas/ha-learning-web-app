import test from 'node:test';
import assert from 'node:assert/strict';
import { getPathIconDataUri, PATH_ICON_IDS } from '../path-icons.js';

test('generated icons work without predefined path IDs', () => {
  assert.deepEqual(PATH_ICON_IDS, []);

  const iconUri = getPathIconDataUri('distributed-systems', {
    title: 'Distributed Systems',
  });

  assert.match(iconUri, /^data:image\/svg\+xml;charset=UTF-8,/);
  assert.match(decodeURIComponent(iconUri), /<svg[\s>]/);
  assert.match(decodeURIComponent(iconUri), /DS/);
});

test('path icon generation is deterministic for the same path id', () => {
  const firstIconUri = getPathIconDataUri('security-topics', { title: 'Security Topics' });
  const secondIconUri = getPathIconDataUri('security-topics', { title: 'Security Topics' });

  assert.equal(firstIconUri, secondIconUri);
});

test('path icon generation accepts optional color and label overrides', () => {
  const iconUri = getPathIconDataUri('custom-learning-path', {
    title: 'Custom Learning Path',
    icon: {
      label: 'CLP',
      start: '#123456',
      end: '#654321',
      accent: '#abcdef',
    },
  });
  const svg = decodeURIComponent(iconUri);

  assert.match(svg, /aria-hidden="true"/);
  assert.match(svg, /viewBox="0 0 128 128"/);
  assert.match(svg, /CLP/);
  assert.match(svg, /#123456/);
  assert.match(svg, /#654321/);
  assert.match(svg, /#abcdef/);
});
