import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const htmlPath = path.join(__dirname, '..', 'index.html');
const html = readFileSync(htmlPath, 'utf8');

test('sidebar close button is rendered inside the sidebar container', () => {
  const sidebarStart = html.indexOf('<aside class="sidebar" id="app-sidebar">');
  assert.notEqual(sidebarStart, -1, 'sidebar container markup should exist');

  const sidebarEnd = html.indexOf('</aside>', sidebarStart);
  assert.notEqual(sidebarEnd, -1, 'sidebar container should have a closing tag');

  const sidebarMarkup = html.slice(sidebarStart, sidebarEnd);
  assert.match(sidebarMarkup, /id="sidebar-toggle"/, 'sidebar toggle should live inside the sidebar container markup');
});

test('sidebar includes a dedicated back to paths button', () => {
  const sidebarStart = html.indexOf('<aside class="sidebar" id="app-sidebar">');
  assert.notEqual(sidebarStart, -1, 'sidebar container markup should exist');

  const sidebarEnd = html.indexOf('</aside>', sidebarStart);
  assert.notEqual(sidebarEnd, -1, 'sidebar container should have a closing tag');

  const sidebarMarkup = html.slice(sidebarStart, sidebarEnd);
  assert.match(sidebarMarkup, /id="back-to-root-sidebar"/, 'sidebar should expose a dedicated back to paths button');
  assert.match(sidebarMarkup, />Back to paths</, 'sidebar back button should use the expected label');
});

test('toolbar exposes a clear answers button beside the back-to-paths action', () => {
  assert.match(html, /id="clear-current-progress"/, 'toolbar should expose a clear answers button');
  assert.match(html, />Clear answers</, 'clear answers button should use the expected label');
});

test('scroll to top button is rendered with an accessible label', () => {
  assert.match(html, /id="scroll-to-top"/, 'scroll to top button markup should exist');
  assert.match(html, /aria-label="Scroll to top"/, 'scroll to top button should describe its action');
  assert.match(html, /class="scroll-top-button"/, 'scroll to top button should use the floating button class');
});

test('library item template includes a document progress bar under the metadata row', () => {
  const templateMatch = html.match(/<template id="library-item-template">([\s\S]*?)<\/template>/);

  assert.ok(templateMatch, 'library item template markup should exist');
  assert.match(templateMatch[1], /class="library-item-progress"/, 'library item template should include a progress bar shell');
  assert.match(templateMatch[1], /class="library-item-progress-fill"/, 'library item template should include a progress bar fill element');
});

test('root overview includes a dedicated practice exam launcher grid', () => {
  assert.match(html, /id="exam-overview"/, 'root overview should expose a dedicated exam section');
  assert.match(html, /id="exam-overview-grid"/, 'exam section should include a grid for future exam launch cards');
});

test('exam shell includes progress, restart, exit, and next or previous navigation controls', () => {
  assert.match(html, /id="exam-shell"/, 'exam shell markup should exist');
  assert.match(html, /id="exam-progress-bar"/, 'exam shell should expose a progress bar');
  assert.match(html, /id="exam-progress-fill"/, 'exam shell should expose a progress fill element');
  assert.match(html, /id="exam-summary-toggle"/, 'exam shell should expose a summary-toggle control in the toolbar');
  assert.match(html, /id="exam-restart"/, 'exam shell should expose a restart control');
  assert.match(html, /id="exam-exit"/, 'exam shell should expose an exit control');
  assert.match(html, /id="exam-previous"/, 'exam shell should expose a previous-question control');
  assert.match(html, /id="exam-next"/, 'exam shell should expose a next-question control');
  assert.match(html, /id="exam-view"/, 'exam shell should include a dedicated question viewport');
});
