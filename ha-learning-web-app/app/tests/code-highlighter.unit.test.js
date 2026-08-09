import assert from 'node:assert/strict';
import test from 'node:test';

import '../code-highlighter.js';

const highlighter = globalThis.learningAppCodeHighlighter;

test('normalizeLanguage maps common aliases to canonical highlighter languages', () => {
  assert.equal(highlighter.normalizeLanguage('cs'), 'csharp');
  assert.equal(highlighter.normalizeLanguage('zsh'), 'bash');
  assert.equal(highlighter.normalizeLanguage('ts'), 'typescript');
  assert.equal(highlighter.normalizeLanguage('kql'), 'kusto');
  assert.equal(highlighter.normalizeLanguage('cshtml'), 'razor');
  assert.equal(highlighter.normalizeLanguage('razor'), 'razor');
  assert.equal(highlighter.normalizeLanguage(''), 'text');
});

test('highlightCode colors C# keywords, strings, and comments', () => {
  const highlighted = highlighter.highlightCode(
    'public class Demo { return "hello"; // note }',
    'csharp'
  );

  assert.match(highlighted, /token keyword">public<\/span>/);
  assert.match(highlighted, /token keyword">class<\/span>/);
  assert.match(highlighted, /token string">&quot;hello&quot;<\/span>/);
  assert.match(highlighted, /token comment">\/\/ note \}<\/span>/);
});

test('highlightCode colors JSON properties and values distinctly', () => {
  const highlighted = highlighter.highlightCode(
    '{"name":"Azure","enabled":true,"count":2}',
    'json'
  );

  assert.match(highlighted, /token property">&quot;name&quot;<\/span>/);
  assert.match(highlighted, /token string">&quot;Azure&quot;<\/span>/);
  assert.match(highlighted, /token boolean">true<\/span>/);
  assert.match(highlighted, /token number">2<\/span>/);
});

test('highlightCode colors hex and exponent numeric literals without overlapping duplicate matches', () => {
  const highlighted = highlighter.highlightCode(
    'const total = 0x2A + 3.5e2;',
    'javascript'
  );

  assert.match(highlighted, /token number">0x2A<\/span>/);
  assert.match(highlighted, /token number">3\.5e2<\/span>/);
  assert.equal((highlighted.match(/token number">/g) ?? []).length, 2);
});

test('highlightCode colors bash variables and keywords', () => {
  const highlighted = highlighter.highlightCode(
    'if [[ -n $HOME ]]; then\n  echo $HOME\nfi',
    'bash'
  );

  assert.match(highlighted, /token keyword">if<\/span>/);
  assert.match(highlighted, /token keyword">then<\/span>/);
  assert.match(highlighted, /token variable">\$HOME<\/span>/);
});

test('highlightCode colors Razor markup and C# directives distinctly', () => {
  const highlighted = highlighter.highlightCode(
    '@page "./index"\n@model Demo\n@if (show) { <h1>Hello</h1> }',
    'razor'
  );

  assert.match(highlighted, /token directive">@page<\/span>/);
  assert.match(highlighted, /token keyword">if<\/span>/);
  assert.match(highlighted, /token tag">&lt;h1&gt;<\/span>/);
});

test('highlightCode escapes unsupported languages safely', () => {
  const highlighted = highlighter.highlightCode('<tag>unsafe</tag>', 'unknown-language');
  assert.equal(highlighted, '&lt;tag&gt;unsafe&lt;/tag&gt;');
});
