import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildPathTopicProgressEntries,
  buildTopicProgressMetaText,
  isPathTopicListSectionTitle,
  shouldRenderInlineTopicProgress,
} from '../path-topic-progress.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const stylesPath = path.join(__dirname, '..', 'styles.css');
const styles = readFileSync(stylesPath, 'utf8');

test('buildPathTopicProgressEntries summarizes each document progress for a path landing page', () => {
  const pathEntry = {
    documents: [
      {
        path: 'track-alpha/01-foundations.md',
        title: 'Track Alpha — Foundations',
        noteCount: 0,
        questionStudyIds: ['q1', 'q2', 'q3'],
      },
      {
        path: 'track-alpha/02-applied-patterns.md',
        title: 'Track Alpha — Applied Patterns',
        noteCount: 2,
        questionStudyIds: ['q4', 'q5'],
      },
    ],
  };

  const entries = buildPathTopicProgressEntries(pathEntry, (studyIds) => ({
    answered: studyIds.length - 1,
    total: studyIds.length,
    percent: Math.round(((studyIds.length - 1) / studyIds.length) * 100),
  }), 'track-alpha/02-applied-patterns.md');

  assert.deepEqual(entries, [
    {
      documentPath: 'track-alpha/01-foundations.md',
      title: 'Track Alpha — Foundations',
      noteCount: 0,
      answered: 2,
      total: 3,
      percent: 67,
      isActive: false,
    },
    {
      documentPath: 'track-alpha/02-applied-patterns.md',
      title: 'Track Alpha — Applied Patterns',
      noteCount: 2,
      answered: 1,
      total: 2,
      percent: 50,
      isActive: true,
    },
  ]);
});

test('buildTopicProgressMetaText uses the existing answered and notes wording', () => {
  assert.equal(
    buildTopicProgressMetaText({ answered: 1, total: 7, noteCount: 3 }),
    '1/7 answered · 3 notes',
  );
});

test('isPathTopicListSectionTitle recognizes both Topics and Modules landing sections', () => {
  assert.equal(isPathTopicListSectionTitle('Topics'), true);
  assert.equal(isPathTopicListSectionTitle('Modules'), true);
  assert.equal(isPathTopicListSectionTitle(' modules '), true);
  assert.equal(isPathTopicListSectionTitle('Notes'), false);
});

test('shouldRenderInlineTopicProgress only upgrades simple one-link topic list items in place', () => {
  assert.equal(
    shouldRenderInlineTopicProgress({
      matchedLinkCount: 1,
      listItemText: 'Foundations',
      primaryLinkText: 'Foundations',
    }),
    true,
  );

  assert.equal(
    shouldRenderInlineTopicProgress({
      matchedLinkCount: 2,
      listItemText: 'Sample Practice Exam — split by skill area: Foundations, Applied Patterns',
      primaryLinkText: 'Sample Practice Exam',
    }),
    false,
  );

  assert.equal(
    shouldRenderInlineTopicProgress({
      matchedLinkCount: 1,
      listItemText: 'Compatibility landing page: track-alpha-reference-guide.md',
      primaryLinkText: 'track-alpha-reference-guide.md',
    }),
    false,
  );
});

test('topic progress styles turn README topic links into card-like progress rows', () => {
  const linkRule = styles.match(/(?:^|\n)\.topic-progress-link\s*\{([^}]*)\}/m);
  const metaRule = Array.from(styles.matchAll(/\.topic-progress-link-meta\s*\{([^}]*)\}/g))[0];
  const barRule = Array.from(styles.matchAll(/\.topic-progress-link-bar\s*\{([^}]*)\}/g)).at(-1);
  const fillRule = styles.match(/(?:^|\n)\.topic-progress-link-bar-fill\s*\{([^}]*)\}/m);

  assert.ok(linkRule, 'topic progress link rule should exist');
  assert.ok(metaRule, 'topic progress meta rule should exist');
  assert.ok(barRule, 'topic progress bar rule should exist');
  assert.ok(fillRule, 'topic progress bar fill rule should exist');

  assert.match(linkRule[1], /display:\s*block\s*;/, 'topic progress links should expand into block rows');
  assert.match(linkRule[1], /border-radius:\s*1rem\s*;/, 'topic progress links should use the card radius');
  assert.match(metaRule[1], /color:\s*var\(--muted\)\s*;/, 'topic progress meta should use muted support text');
  assert.match(barRule[1], /height:\s*0\.45rem\s*;/, 'topic progress bar should use a compact height');
  assert.match(fillRule[1], /background:\s*linear-gradient\(90deg,\s*rgba\(52,\s*211,\s*153,\s*0\.92\),\s*rgba\(56,\s*189,\s*248,\s*0\.92\)\)\s*;/, 'topic progress fill should reuse the green-to-blue completion gradient');
});
