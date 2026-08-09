import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildExamReviewStatusText,
  buildExamSummary,
  buildFinishedExamResponses,
  buildExamSession,
  reconcileExamSession,
} from '../exam-session.js';

function createQuestion(studyId, documentPath) {
  return {
    studyId,
    documentPath,
  };
}

test('exam session builds a mixed unanswered question set across source documents', () => {
  const questionEntries = [
    createQuestion('q-a1', '22a.md'),
    createQuestion('q-a2', '22a.md'),
    createQuestion('q-b1', '22b.md'),
    createQuestion('q-b2', '22b.md'),
    createQuestion('q-c1', '22c.md'),
    createQuestion('q-c2', '22c.md'),
  ];
  const sourceByStudyId = Object.fromEntries(questionEntries.map((entry) => [entry.studyId, entry.documentPath]));

  const session = buildExamSession({
    examId: 'sample-exam',
    sessionSeed: 'seed-123',
    questionLimit: 4,
    questionEntries,
    isAnswered: (studyId) => studyId === 'q-b2',
  });

  assert.equal(session.examId, 'sample-exam');
  assert.equal(session.sessionSeed, 'seed-123');
  assert.equal(session.isFinished, false);
  assert.equal(session.currentIndex, 0);
  assert.equal(session.questionStudyIds.length, 4);
  assert.equal(session.questionStudyIds.includes('q-b2'), false, 'already answered questions should be excluded');
  assert.equal(new Set(session.questionStudyIds).size, 4, 'questions should not be duplicated inside one exam session');

  const firstRoundSourceDocuments = session.questionStudyIds
    .slice(0, 3)
    .map((studyId) => sourceByStudyId[studyId]);

  assert.equal(new Set(firstRoundSourceDocuments).size, 3, 'the first pass should mix across different source topics/documents');
  assert.deepEqual(
    buildExamSession({
      examId: 'sample-exam',
      sessionSeed: 'seed-123',
      questionLimit: 4,
      questionEntries,
      isAnswered: (studyId) => studyId === 'q-b2',
    }).questionStudyIds,
    session.questionStudyIds,
    'the same seed should rebuild the same session ordering',
  );
});

test('reconcileExamSession removes missing questions, de-duplicates ids, and clamps the current index', () => {
  const reconciled = reconcileExamSession({
    examId: 'sample-exam',
    questionEntries: [
      createQuestion('q-a1', 'module-a.md'),
      createQuestion('q-b1', 'module-b.md'),
    ],
    session: {
      examId: 'sample-exam',
      sessionSeed: 'seed-9',
      questionStudyIds: ['q-b1', 'missing', 'q-a1', 'q-b1'],
      currentIndex: 99,
      isFinished: true,
    },
  });

  assert.deepEqual(reconciled, {
    examId: 'sample-exam',
    sessionSeed: 'seed-9',
    questionStudyIds: ['q-b1', 'q-a1'],
    currentIndex: 1,
    isFinished: true,
  });
  assert.equal(
    reconcileExamSession({
      examId: 'sample-exam',
      questionEntries: [createQuestion('q-a1', 'module-a.md')],
      session: {
        examId: 'other-exam',
        sessionSeed: 'seed-9',
        questionStudyIds: ['q-a1'],
        currentIndex: 0,
      },
    }),
    null,
    'a stored session for a different exam should not be restored',
  );
});

test('buildExamSummary returns score totals and an ordered question review list', () => {
  const session = {
    examId: 'sample-exam',
    sessionSeed: 'seed-summary',
    questionStudyIds: ['q-1', 'q-2', 'q-3'],
    currentIndex: 2,
    isFinished: true,
  };
  const questionEntries = [
    {
      studyId: 'q-1',
      documentPath: 'module-a.md',
      documentTitle: 'Module A',
      block: {
        sourceLabel: '1',
        question: 'First question?',
        choices: [
          { key: 'A', markdown: 'Wrong' },
          { key: 'B', markdown: 'Correct' },
        ],
        correctAnswer: 'B',
      },
    },
    {
      studyId: 'q-2',
      documentPath: 'module-b.md',
      documentTitle: 'Module B',
      block: {
        sourceLabel: '2',
        question: 'Second question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
    {
      studyId: 'q-3',
      documentPath: 'module-c.md',
      documentTitle: 'Module C',
      block: {
        sourceLabel: '3',
        question: 'Third question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
  ];
  const questionResponses = {
    'q-1': { selectedChoice: 'A', checked: true, isCorrect: false },
    'q-2': { selectedChoice: 'A', checked: true, isCorrect: true },
  };

  const summary = buildExamSummary({
    session,
    questionEntries,
    questionResponses,
  });

  assert.deepEqual(summary, {
    totalQuestions: 3,
    answeredCount: 2,
    correctCount: 1,
    incorrectCount: 1,
    unansweredCount: 1,
    accuracyPercent: 33,
    reviewEntries: [
      {
        studyId: 'q-1',
        sourceLabel: '1',
        question: 'First question?',
        documentTitle: 'Module A',
        status: 'incorrect',
        selectedDisplayKey: 'B',
        correctDisplayKey: 'A',
      },
      {
        studyId: 'q-2',
        sourceLabel: '2',
        question: 'Second question?',
        documentTitle: 'Module B',
        status: 'correct',
        selectedDisplayKey: 'B',
        correctDisplayKey: 'B',
      },
      {
        studyId: 'q-3',
        sourceLabel: '3',
        question: 'Third question?',
        documentTitle: 'Module C',
        status: 'unanswered',
        selectedDisplayKey: null,
        correctDisplayKey: 'B',
      },
    ],
  });
});

test('buildFinishedExamResponses auto-grades selected but unchecked answers when finishing an exam', () => {
  const session = {
    examId: 'sample-exam',
    sessionSeed: 'seed-finish',
    questionStudyIds: ['q-1', 'q-2'],
    currentIndex: 1,
    isFinished: false,
  };
  const questionEntries = [
    {
      studyId: 'q-1',
      documentPath: 'module-a.md',
      block: {
        question: 'First question?',
        choices: [
          { key: 'A', markdown: 'Wrong' },
          { key: 'B', markdown: 'Correct' },
        ],
        correctAnswer: 'B',
      },
    },
    {
      studyId: 'q-2',
      documentPath: 'module-b.md',
      block: {
        question: 'Second question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
  ];
  const questionResponses = {
    'q-1': { selectedChoice: 'A', checked: false, isCorrect: null },
    'q-2': { selectedChoice: 'A', checked: true, isCorrect: true },
    'outside-session': { selectedChoice: 'B', checked: false, isCorrect: null },
  };

  const finalizedResponses = buildFinishedExamResponses({
    session,
    questionEntries,
    questionResponses,
  });

  assert.deepEqual(finalizedResponses, {
    'q-1': { selectedChoice: 'A', checked: true, isCorrect: false },
    'q-2': { selectedChoice: 'A', checked: true, isCorrect: true },
    'outside-session': { selectedChoice: 'B', checked: false, isCorrect: null },
  });
});

test('buildExamSummary treats selected but unchecked answers as graded when the session is finished', () => {
  const session = {
    examId: 'sample-exam',
    sessionSeed: 'seed-summary-finish',
    questionStudyIds: ['q-1', 'q-2', 'q-3'],
    currentIndex: 2,
    isFinished: true,
  };
  const questionEntries = [
    {
      studyId: 'q-1',
      documentPath: 'module-a.md',
      documentTitle: 'Module A',
      block: {
        sourceLabel: '1',
        question: 'First question?',
        choices: [
          { key: 'A', markdown: 'Wrong' },
          { key: 'B', markdown: 'Correct' },
        ],
        correctAnswer: 'B',
      },
    },
    {
      studyId: 'q-2',
      documentPath: 'module-b.md',
      documentTitle: 'Module B',
      block: {
        sourceLabel: '2',
        question: 'Second question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
    {
      studyId: 'q-3',
      documentPath: 'module-c.md',
      documentTitle: 'Module C',
      block: {
        sourceLabel: '3',
        question: 'Third question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
  ];
  const questionResponses = {
    'q-1': { selectedChoice: 'A', checked: false, isCorrect: null },
    'q-2': { selectedChoice: 'A', checked: false, isCorrect: null },
  };

  const summary = buildExamSummary({
    session,
    questionEntries,
    questionResponses,
  });

  assert.equal(summary.answeredCount, 2);
  assert.equal(summary.correctCount, 1);
  assert.equal(summary.incorrectCount, 1);
  assert.equal(summary.unansweredCount, 1);
  assert.deepEqual(
    summary.reviewEntries.map((entry) => ({ studyId: entry.studyId, status: entry.status })),
    [
      { studyId: 'q-1', status: 'incorrect' },
      { studyId: 'q-2', status: 'correct' },
      { studyId: 'q-3', status: 'unanswered' },
    ],
  );
});

test('buildExamSummary treats selected but unchecked answers as graded even before finishing the exam', () => {
  const session = {
    examId: 'sample-exam',
    sessionSeed: 'seed-summary-preview',
    questionStudyIds: ['q-1', 'q-2', 'q-3'],
    currentIndex: 1,
    isFinished: false,
  };
  const questionEntries = [
    {
      studyId: 'q-1',
      documentPath: 'module-a.md',
      documentTitle: 'Module A',
      block: {
        sourceLabel: '1',
        question: 'First question?',
        choices: [
          { key: 'A', markdown: 'Wrong' },
          { key: 'B', markdown: 'Correct' },
        ],
        correctAnswer: 'B',
      },
    },
    {
      studyId: 'q-2',
      documentPath: 'module-b.md',
      documentTitle: 'Module B',
      block: {
        sourceLabel: '2',
        question: 'Second question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
    {
      studyId: 'q-3',
      documentPath: 'module-c.md',
      documentTitle: 'Module C',
      block: {
        sourceLabel: '3',
        question: 'Third question?',
        choices: [
          { key: 'A', markdown: 'Correct' },
          { key: 'B', markdown: 'Wrong' },
        ],
        correctAnswer: 'A',
      },
    },
  ];
  const questionResponses = {
    'q-1': { selectedChoice: 'A', checked: false, isCorrect: null },
    'q-2': { selectedChoice: 'A', checked: false, isCorrect: null },
  };

  const summary = buildExamSummary({
    session,
    questionEntries,
    questionResponses,
  });

  assert.equal(summary.answeredCount, 2);
  assert.equal(summary.correctCount, 1);
  assert.equal(summary.incorrectCount, 1);
  assert.equal(summary.unansweredCount, 1);
  assert.deepEqual(
    summary.reviewEntries.map((entry) => ({ studyId: entry.studyId, status: entry.status })),
    [
      { studyId: 'q-1', status: 'incorrect' },
      { studyId: 'q-2', status: 'correct' },
      { studyId: 'q-3', status: 'unanswered' },
    ],
  );
});

test('buildExamReviewStatusText hides the correct answer for unanswered summary rows', () => {
  assert.equal(
    buildExamReviewStatusText({
      status: 'correct',
      selectedDisplayKey: 'C',
      correctDisplayKey: 'C',
    }),
    'Correct · picked C · correct answer C',
  );

  assert.equal(
    buildExamReviewStatusText({
      status: 'unanswered',
      selectedDisplayKey: null,
      correctDisplayKey: 'A',
    }),
    'Unanswered',
  );

  assert.equal(
    buildExamReviewStatusText({
      status: 'incorrect',
      selectedDisplayKey: 'C',
      correctDisplayKey: 'A',
    }),
    'Incorrect · picked C · correct answer A',
  );
});
