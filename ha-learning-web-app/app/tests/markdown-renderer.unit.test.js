import assert from 'node:assert/strict';
import test from 'node:test';

import '../markdown-renderer.js';

const markdownRenderer = globalThis.learningAppMarkdownRenderer;

test('renderTableHtml wraps tables in a styled container and preserves cells', () => {
  const html = markdownRenderer.renderTableHtml(
    ['| Name | Score |', '| --- | --- |', '| Ada | 10 |'],
    (cell) => cell.toUpperCase(),
  );

  assert.match(html, /<div class="table-wrapper">/);
  assert.match(html, /<thead><tr><th>NAME<\/th><th>SCORE<\/th><\/tr><\/thead>/);
  assert.match(html, /<tbody><tr><td>ADA<\/td><td>10<\/td><\/tr><\/tbody>/);
});

test('renderTableHtmlFromTokens wraps marked table output in the same container', () => {
  const html = markdownRenderer.renderTableHtmlFromTokens(
    '<tr><th>Plan</th></tr>',
    '<tr><td>Pro</td></tr>',
  );

  assert.match(html, /<div class="table-wrapper">/);
  assert.match(html, /<thead><tr><th>Plan<\/th><\/tr><\/thead>/);
  assert.match(html, /<tbody><tr><td>Pro<\/td><\/tr><\/tbody>/);
});
