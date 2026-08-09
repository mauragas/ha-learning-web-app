import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const html = readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styles = readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const appScript = readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('index markup includes a fullscreen mermaid viewer shell with zoom controls', () => {
  assert.match(html, /id="mermaid-viewer"/, 'viewer container should exist in the page markup');
  assert.match(html, /id="mermaid-viewer-canvas"/, 'viewer canvas should exist in the page markup');
  assert.match(html, /id="mermaid-zoom-in"/, 'zoom in control should exist in the page markup');
  assert.match(html, /id="mermaid-zoom-out"/, 'zoom out control should exist in the page markup');
  assert.match(html, /id="mermaid-zoom-reset"/, 'zoom reset control should exist in the page markup');
  assert.match(html, /id="mermaid-viewer-close"/, 'viewer close control should exist in the page markup');
});

test('styles include a full-viewport mermaid viewer and interactive mermaid block affordance', () => {
  const viewerRule = styles.match(/\.mermaid-viewer\s*\{([^}]*)\}/);
  const interactiveRule = styles.match(/\.mermaid-block\.is-interactive\s*\{([^}]*)\}/);
  const canvasRule = styles.match(/\.mermaid-viewer-canvas\s*\{([^}]*)\}/);

  assert.ok(viewerRule, 'fullscreen mermaid viewer rule should exist');
  assert.ok(interactiveRule, 'interactive mermaid block rule should exist');
  assert.ok(canvasRule, 'viewer canvas rule should exist');
  assert.match(viewerRule[1], /position:\s*fixed\s*;/, 'viewer should be fixed to the viewport');
  assert.match(viewerRule[1], /inset:\s*0\s*;/, 'viewer should cover the viewport');
  assert.match(interactiveRule[1], /cursor:\s*zoom-in\s*;/, 'interactive diagrams should indicate zoom behavior');
  assert.match(canvasRule[1], /overflow:\s*auto\s*;/, 'viewer canvas should support panning/scrolling while zoomed');
  assert.match(canvasRule[1], /touch-action:\s*pan-x\s+pan-y\s*;/, 'viewer canvas should allow one-finger panning while custom pinch zoom handles two-finger gestures');
});

test('app script wires rendered mermaid diagrams into the viewer and supports zoom actions', () => {
  assert.match(appScript, /function openMermaidViewer\(/, 'viewer open helper should exist');
  assert.match(appScript, /function applyMermaidViewerScale\(/, 'viewer scale helper should exist');
  assert.match(appScript, /classList\.add\('is-interactive'\)/, 'rendered diagrams should be marked interactive');
  assert.match(appScript, /mermaid-viewer-canvas/, 'app should target the viewer canvas element');
});

test('app script supports two-finger pinch zoom for the mermaid viewer on touch devices', () => {
  assert.match(appScript, /function handleMermaidViewerTouchStart\(/, 'touch start handler should exist');
  assert.match(appScript, /function handleMermaidViewerTouchMove\(/, 'touch move handler should exist');
  assert.match(appScript, /function getTouchDistance\(/, 'touch distance helper should exist');
  assert.match(appScript, /addEventListener\('touchstart',\s*handleMermaidViewerTouchStart/, 'viewer canvas should listen for touchstart');
  assert.match(appScript, /addEventListener\('touchmove',\s*handleMermaidViewerTouchMove/, 'viewer canvas should listen for touchmove');
  assert.match(appScript, /touches\.length\s*===\s*2/, 'two-finger gesture detection should exist');
  assert.match(appScript, /event\.preventDefault\(\)/, 'custom pinch zoom should suppress the browser default pinch behavior');
});
