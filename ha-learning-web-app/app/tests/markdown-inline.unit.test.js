import assert from 'node:assert/strict';
import test from 'node:test';

import '../markdown-inline.js';

const markdownInline = globalThis.learningAppMarkdownInline;

test('renderInlineMarkdown formats inline code spans', () => {
  const html = markdownInline.renderInlineMarkdown('Use `ConfigureAwait(false)` carefully.');

  assert.match(html, /<code>ConfigureAwait\(false\)<\/code>/);
  assert.doesNotMatch(html, /`ConfigureAwait/);
});

test('renderInlineMarkdown formats explicit bold emphasis without making all text bold', () => {
  const html = markdownInline.renderInlineMarkdown('Compare **readonly** and `const`.');

  assert.match(html, /Compare <strong>readonly<\/strong> and <code>const<\/code>\./);
  assert.doesNotMatch(html, /^<strong>/);
});

test('renderInlineMarkdown escapes dangerous markup while keeping safe links', () => {
  const html = markdownInline.renderInlineMarkdown('[docs](https://example.com) <script>alert(1)</script>');

  assert.match(html, /<a href="https:\/\/example\.com" target="_blank" rel="noreferrer">docs<\/a>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('renderInlineMarkdown keeps internal links in the same tab so app routes can be followed', () => {
  const html = markdownInline.renderInlineMarkdown('[Message Brokers](#message-brokers)');

  assert.match(html, /<a href="#message-brokers"[^>]*>Message Brokers<\/a>/);
  assert.doesNotMatch(html, /target="_blank"/);
});
