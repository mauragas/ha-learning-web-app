import assert from 'node:assert/strict';
import test from 'node:test';

import { shouldIncludeBlockForDisplay } from '../display-filters.js';

test('showCompletedNotesOnly keeps only completed note sections', () => {
  const state = { done: { 'done-note': true } };
  const isNoteDone = (studyId) => Boolean(state.done[studyId]);

  assert.equal(
    shouldIncludeBlockForDisplay(
      { kind: 'note', studyId: 'done-note' },
      { showCompletedNotesOnly: true, isNoteDone },
    ),
    true,
  );

  assert.equal(
    shouldIncludeBlockForDisplay(
      { kind: 'note', studyId: 'open-note' },
      { showCompletedNotesOnly: true, isNoteDone },
    ),
    false,
  );

  assert.equal(
    shouldIncludeBlockForDisplay(
      { kind: 'question', studyId: 'q1' },
      { showCompletedNotesOnly: true, isNoteDone },
    ),
    true,
  );
});

test('unansweredOnly still filters questions while leaving notes visible', () => {
  const isAnswered = (studyId) => studyId === 'answered-question';

  assert.equal(
    shouldIncludeBlockForDisplay(
      { kind: 'question', studyId: 'answered-question' },
      { showUnansweredOnly: true, isAnswered },
    ),
    false,
  );

  assert.equal(
    shouldIncludeBlockForDisplay(
      { kind: 'note', studyId: 'note-1' },
      { showUnansweredOnly: true, isAnswered },
    ),
    true,
  );
});
