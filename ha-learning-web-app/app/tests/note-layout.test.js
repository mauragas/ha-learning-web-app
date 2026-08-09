import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const stylesPath = path.join(__dirname, '..', 'styles.css');
const styles = readFileSync(stylesPath, 'utf8');

test('note section headers keep copy and done action aligned in one row on desktop', () => {
  const ruleMatch = styles.match(/\.note-section-header\s*\{([^}]*)\}/);

  assert.ok(ruleMatch, 'note section header rule should exist');
  assert.match(ruleMatch[1], /display:\s*grid\s*;/, 'note section header should use grid layout');
  assert.match(ruleMatch[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s*;/, 'note section header should reserve a dedicated action column');
  assert.match(ruleMatch[1], /align-items:\s*start\s*;/, 'note section header should align copy and actions at the top');
});

test('done notes hide only note body content instead of every markdown block', () => {
  assert.match(
    styles,
    /\.note-card\.is-done\s+\.note-body\s*\{[^}]*display:\s*none\s*;/,
    'done notes should hide only note bodies',
  );
  assert.doesNotMatch(
    styles,
    /\.note-card\.is-done\s+\.markdown-block\s*\{/,
    'done note rules should not target every markdown block',
  );
});

test('document view uses a shrinkable single-column grid so cards do not overflow on narrow screens', () => {
  const documentViewRule = styles.match(/\.document-view\s*\{([^}]*)\}/);
  const contentCardRule = styles.match(/\.content-card\s*\{([^}]*)\}/);

  assert.ok(documentViewRule, 'document view rule should exist');
  assert.ok(contentCardRule, 'content card rule should exist');
  assert.match(documentViewRule[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/, 'document view should define one shrinkable grid column');
  assert.match(contentCardRule[1], /min-width:\s*0\s*;/, 'content cards should allow shrinking within the grid column');
});
