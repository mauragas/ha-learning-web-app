import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appScript = readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('renderCurrentDocument handles enhancement failures before running post-enhancement focus restoration', () => {
  assert.match(
    appScript,
    /const enhancementPromise = enhanceRenderedContent\(elements\.documentView\);/,
    'document rendering should keep the enhancement promise around for post-render work',
  );
  assert.match(
    appScript,
    /enhancementPromise\s*\.catch\(\(error\)\s*=>\s*\{[\s\S]*?console\.warn\(/,
    'post-enhancement focus restoration should catch and log enhancement failures',
  );
  assert.match(
    appScript,
    /queuePostEnhancementDocumentFocus\(renderRunId,\s*\{[\s\S]*?restoreHighlightedStudyFocus[\s\S]*?\}\);/,
    'post-enhancement focus restoration should still run after the enhancement promise settles',
  );
});
