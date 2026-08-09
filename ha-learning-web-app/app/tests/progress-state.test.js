import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildEmptyProgressState,
  clearActiveExamSessionInState,
  clearProgressForStudyIds,
  isProgressStateAtLeastAsRecent,
  isNoteDone,
  normalizeProgressState,
  setActiveExamSessionFinishedInState,
  setActiveExamSessionCurrentIndexInState,
  setActiveExamSessionInState,
  toggleNoteDoneInState,
} from '../progress-state.js';

test('toggleNoteDoneInState tracks note completion in the shared progress state', () => {
  const initialState = buildEmptyProgressState();
  const toggledState = toggleNoteDoneInState(initialState, 'note-1');

  assert.equal(toggledState.done['note-1'], true);
  assert.equal(toggledState.done['note-2'], undefined);

  const normalizedState = normalizeProgressState({
    ...toggledState,
    done: { 'note-1': true, 'note-2': false },
  });

  assert.deepEqual(normalizedState.done, { 'note-1': true, 'note-2': false });
  assert.equal(isNoteDone(toggledState, 'note-1'), true);
});

test('toggleNoteDoneInState removes note completion entries when toggled off again', () => {
  const initialState = buildEmptyProgressState();
  const markedDoneState = toggleNoteDoneInState(initialState, 'note-1');
  const toggledOffState = toggleNoteDoneInState(markedDoneState, 'note-1');

  assert.deepEqual(toggledOffState.done, {});
  assert.equal(isNoteDone(toggledOffState, 'note-1'), false);
});

test('clearProgressForStudyIds removes answered, revealed, response, and done entries for the selected study ids', () => {
  const initialState = normalizeProgressState({
    answered: { 'q-1': true, 'q-2': true },
    revealed: { 'q-1': true, 'q-2': true },
    responses: {
      'q-1': { selectedChoice: 'A', checked: true, isCorrect: true },
      'q-2': { selectedChoice: 'B', checked: true, isCorrect: false },
    },
    done: { 'note-1': true, 'note-2': true },
  });

  const nextState = clearProgressForStudyIds(initialState, ['q-1', 'note-2']);

  assert.deepEqual(nextState.answered, { 'q-2': true });
  assert.deepEqual(nextState.revealed, { 'q-2': true });
  assert.deepEqual(nextState.responses, {
    'q-2': { selectedChoice: 'B', checked: true, isCorrect: false },
  });
  assert.deepEqual(nextState.done, { 'note-1': true });
});

test('normalizeProgressState keeps a valid persisted exam session and clamps its current index', () => {
  const normalizedState = normalizeProgressState({
    activeExamSession: {
      examId: 'sample-exam',
      sessionSeed: 'seed-42',
      questionStudyIds: ['q-1', 'q-2', 'q-1', '', 'q-3'],
      currentIndex: 99,
      isFinished: true,
    },
  });

  assert.deepEqual(normalizedState.activeExamSession, {
    examId: 'sample-exam',
    sessionSeed: 'seed-42',
    questionStudyIds: ['q-1', 'q-2', 'q-3'],
    currentIndex: 2,
    isFinished: true,
  });
});

test('exam session helpers persist, update, and clear the active exam session', () => {
  const withSession = setActiveExamSessionInState(buildEmptyProgressState(), {
    examId: 'sample-exam',
    sessionSeed: 'seed-7',
    questionStudyIds: ['q-1', 'q-2', 'q-3'],
    currentIndex: 0,
  });

  assert.deepEqual(withSession.activeExamSession, {
    examId: 'sample-exam',
    sessionSeed: 'seed-7',
    questionStudyIds: ['q-1', 'q-2', 'q-3'],
    currentIndex: 0,
    isFinished: false,
  });

  const updatedIndexState = setActiveExamSessionCurrentIndexInState(withSession, 10);
  assert.equal(updatedIndexState.activeExamSession.currentIndex, 2, 'the current exam question should clamp to the available session range');

  const finishedState = setActiveExamSessionFinishedInState(updatedIndexState, true);
  assert.equal(finishedState.activeExamSession.isFinished, true, 'finishing an exam should persist the summary view state');

  const cleared = clearActiveExamSessionInState(finishedState);
  assert.equal(cleared.activeExamSession, null);
});

test('isProgressStateAtLeastAsRecent prefers newer local state over stale remote echoes', () => {
  const staleState = normalizeProgressState({ updatedAt: '2026-08-01T09:00:00Z' });
  const freshState = normalizeProgressState({ updatedAt: '2026-08-01T09:00:05Z' });

  assert.equal(isProgressStateAtLeastAsRecent(freshState, staleState), true);
  assert.equal(isProgressStateAtLeastAsRecent(staleState, freshState), false);
});

test('isProgressStateAtLeastAsRecent prefers a finished exam summary when timestamps tie', () => {
  const unfinishedState = normalizeProgressState({
    updatedAt: '2026-08-01T09:00:05.000Z',
    activeExamSession: {
      examId: 'sample-exam',
      sessionSeed: 'seed-race',
      questionStudyIds: ['q-1', 'q-2'],
      currentIndex: 1,
      isFinished: false,
    },
  });
  const finishedState = normalizeProgressState({
    updatedAt: '2026-08-01T09:00:05.000Z',
    activeExamSession: {
      examId: 'sample-exam',
      sessionSeed: 'seed-race',
      questionStudyIds: ['q-1', 'q-2'],
      currentIndex: 1,
      isFinished: true,
    },
  });

  assert.equal(isProgressStateAtLeastAsRecent(finishedState, unfinishedState), true);
  assert.equal(isProgressStateAtLeastAsRecent(unfinishedState, finishedState), false);
});
