import assert from 'node:assert/strict';
import test from 'node:test';

import {
  resolveLearningMarkdownLink,
  sanitizeRenderedHtmlUrl,
} from '../rendered-link-url.js';

test('sanitizeRenderedHtmlUrl preserves fragment-only links so current document routes are retained', () => {
  assert.equal(
    sanitizeRenderedHtmlUrl('#decision-log', 'http://127.0.0.1:8765/'),
    '#decision-log',
  );
});

test('sanitizeRenderedHtmlUrl keeps same-origin app links relative to the current host', () => {
  assert.equal(
    sanitizeRenderedHtmlUrl('/source?path=track-beta%2F01-planning-guide.md', 'http://127.0.0.1:8765/'),
    '/source?path=track-beta%2F01-planning-guide.md',
  );
});

test('sanitizeRenderedHtmlUrl blocks javascript URLs', () => {
  assert.equal(
    sanitizeRenderedHtmlUrl('javascript:alert(1)', 'http://127.0.0.1:8765/'),
    '#',
  );
});

test('resolveLearningMarkdownLink resolves related-learning markdown links relative to the current document path', () => {
  assert.deepEqual(
    resolveLearningMarkdownLink(
      '05-reference-notes.md',
      'track-alpha/22-practice-overview.md',
      'http://127.0.0.1:8765/?pathId=track-alpha&doc=track-alpha%2F22-practice-overview.md',
    ),
    {
      documentPath: 'track-alpha/05-reference-notes.md',
      hash: '',
    },
  );
});

test('resolveLearningMarkdownLink keeps cross-document section hashes when resolving relative markdown links', () => {
  assert.deepEqual(
    resolveLearningMarkdownLink(
      '../shared/05-reference-notes.md#policy-checks',
      'track-alpha/22-practice-overview.md',
      'http://127.0.0.1:8765/?pathId=track-alpha&doc=track-alpha%2F22-practice-overview.md',
    ),
    {
      documentPath: 'shared/05-reference-notes.md',
      hash: '#policy-checks',
    },
  );
});
