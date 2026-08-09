import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appScript = readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('app script validates request URLs before fetch is called', () => {
  assert.match(appScript, /function validateClientRequestUrl\(/, 'request URL validator should exist');
  assert.match(appScript, /const safeUrl = validateClientRequestUrl\(url\);/, 'fetchJson should validate request URLs before fetching');
  assert.match(appScript, /function buildLocalAppUrl\(/, 'a dedicated local URL builder should exist for app links and API calls');
  assert.doesNotMatch(appScript, /fetch\(url,\s*\{/, 'raw request URLs should not be passed directly into fetch');
});

test('app script sanitizes rendered markdown before inserting it into the DOM', () => {
  assert.match(appScript, /function createSanitizedHtmlFragment\(/, 'rendered HTML should be sanitized through a dedicated helper');
  assert.match(appScript, /replaceElementContentWithSanitizedHtml\(container, renderMarkdown\(markdown\)\);/, 'block markdown should be sanitized before DOM insertion');
  assert.match(appScript, /replaceElementContentWithSanitizedHtml\(title, renderInlineMarkdown\(block\.question\)\);/, 'inline question markdown should be sanitized before DOM insertion');
  assert.doesNotMatch(appScript, /title\.innerHTML\s*=\s*renderInlineMarkdown\(/, 'question titles should no longer use raw innerHTML assignment');
  assert.doesNotMatch(appScript, /container\.innerHTML\s*=\s*renderMarkdown\(/, 'markdown blocks should no longer use raw innerHTML assignment');
});
