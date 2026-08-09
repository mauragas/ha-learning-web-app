import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildBlockAnchorTargets,
  findDocumentPathForHash,
} from '../section-navigation.js';

test('buildBlockAnchorTargets exposes parent and nested section anchors on the first matching block', () => {
  const plans = buildBlockAnchorTargets([
    {
      studyId: 'overview',
      kind: 'note',
      title: 'Overview',
      sectionPath: [],
    },
    {
      studyId: 'general',
      kind: 'note',
      title: 'General Review',
      sectionPath: ['Evaluation Checklist', 'General Review'],
    },
    {
      studyId: 'autonomy-note',
      kind: 'note',
      title: 'Ownership Model',
      sectionPath: ['Evaluation Checklist', 'Ownership Model'],
    },
    {
      studyId: 'autonomy-question',
      kind: 'question',
      question: 'Who owns testing?',
      sectionPath: ['Evaluation Checklist', 'Ownership Model'],
    },
  ]);

  assert.deepEqual(plans, [
    { studyId: 'overview', ids: [], primaryId: null },
    {
      studyId: 'general',
      ids: ['evaluation-checklist', 'general-review'],
      primaryId: 'general-review',
    },
    {
      studyId: 'autonomy-note',
      ids: ['ownership-model'],
      primaryId: 'ownership-model',
    },
    { studyId: 'autonomy-question', ids: [], primaryId: null },
  ]);
});

test('buildBlockAnchorTargets adds qNN anchors for globally numbered question blocks', () => {
  const plans = buildBlockAnchorTargets([
    {
      studyId: 'distribution-q13',
      kind: 'question',
      sourceLabel: '1',
      questionAnchorId: 'q13',
      question: 'What consistency guarantee applies?',
      sectionPath: ['Coordinate distributed updates'],
    },
  ]);

  assert.deepEqual(plans, [
    {
      studyId: 'distribution-q13',
      ids: ['coordinate-distributed-updates', 'q13'],
      primaryId: 'q13',
    },
  ]);
});

test('findDocumentPathForHash locates sections that moved into later modules', () => {
  const documents = [
    {
      path: 'track-beta/01-planning-guide.md',
      title: 'Planning Guide',
      sections: ['Decision Log', 'Portfolio Snapshot'],
    },
    {
      path: 'track-beta/02-deep-dive.md',
      title: 'Deep Dive',
      sections: ['Constraint Mapping', 'System Trade-offs'],
    },
    {
      path: 'track-beta/03-team-practices.md',
      title: 'Team Practices',
      sections: ['Ownership Model', 'Working Agreements'],
    },
  ];

  assert.equal(
    findDocumentPathForHash(documents, 'track-beta/01-planning-guide.md', '#system-trade-offs'),
    'track-beta/02-deep-dive.md',
  );
  assert.equal(
    findDocumentPathForHash(documents, 'track-beta/01-planning-guide.md', '#ownership-model'),
    'track-beta/03-team-practices.md',
  );
  assert.equal(
    findDocumentPathForHash(documents, 'track-beta/01-planning-guide.md', '#decision-log'),
    'track-beta/01-planning-guide.md',
  );
});
