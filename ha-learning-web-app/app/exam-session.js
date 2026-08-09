import { buildChoicePresentation } from './choice-randomization.js';
import { seededShuffle } from './seeded-random.js';

function normalizeOptionalString(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalizedValue = String(value).trim();
  return normalizedValue || null;
}

function normalizeQuestionEntry(entry) {
  if (!entry || typeof entry !== 'object') {
    return null;
  }

  const studyId = normalizeOptionalString(entry.studyId);
  if (!studyId) {
    return null;
  }

  return {
    ...entry,
    studyId,
    groupKey: normalizeOptionalString(entry.groupKey)
      || normalizeOptionalString(entry.documentPath)
      || normalizeOptionalString(entry.pathId)
      || 'default',
  };
}

function normalizeQuestionEntries(questionEntries = []) {
  const normalizedEntries = [];
  const seenStudyIds = new Set();

  (Array.isArray(questionEntries) ? questionEntries : []).forEach((entry) => {
    const normalizedEntry = normalizeQuestionEntry(entry);
    if (!normalizedEntry || seenStudyIds.has(normalizedEntry.studyId)) {
      return;
    }

    seenStudyIds.add(normalizedEntry.studyId);
    normalizedEntries.push(normalizedEntry);
  });

  return normalizedEntries;
}

function normalizeQuestionLimit(value) {
  const parsedValue = Number.parseInt(String(value ?? 30), 10);
  if (Number.isNaN(parsedValue)) {
    return 30;
  }

  return Math.max(1, parsedValue);
}

function buildGroupedQuestionPools(questionEntries, seedInput) {
  const groups = new Map();

  questionEntries.forEach((entry) => {
    const groupEntries = groups.get(entry.groupKey) || [];
    groupEntries.push(entry);
    groups.set(entry.groupKey, groupEntries);
  });

  const shuffledGroups = seededShuffle(
    Array.from(groups.entries()).map(([groupKey, entries]) => ({
      groupKey,
      entries: seededShuffle(entries, `${seedInput}::${groupKey}::questions`),
      cursor: 0,
    })),
    `${seedInput}::groups`,
  );

  return shuffledGroups;
}

export function countAvailableExamQuestions(questionEntries = [], isAnswered = () => false) {
  return normalizeQuestionEntries(questionEntries)
    .filter((entry) => !isAnswered(entry.studyId))
    .length;
}

export function buildExamSession(options = {}) {
  const {
    examId,
    sessionSeed,
    questionLimit = 30,
    questionEntries = [],
    isAnswered = () => false,
  } = options;

  const normalizedExamId = normalizeOptionalString(examId);
  const normalizedSessionSeed = normalizeOptionalString(sessionSeed);
  if (!normalizedExamId) {
    throw new Error('An exam ID must be provided.');
  }
  if (!normalizedSessionSeed) {
    throw new Error('A session seed must be provided.');
  }

  const availableQuestionEntries = normalizeQuestionEntries(questionEntries)
    .filter((entry) => !isAnswered(entry.studyId));
  const groupedPools = buildGroupedQuestionPools(
    availableQuestionEntries,
    `${normalizedExamId}::${normalizedSessionSeed}`,
  );
  const selectedStudyIds = [];
  const maxQuestionCount = normalizeQuestionLimit(questionLimit);

  while (selectedStudyIds.length < maxQuestionCount) {
    let selectedInRound = false;

    groupedPools.forEach((group) => {
      if (selectedStudyIds.length >= maxQuestionCount) {
        return;
      }

      const nextEntry = group.entries[group.cursor];
      if (!nextEntry) {
        return;
      }

      selectedStudyIds.push(nextEntry.studyId);
      group.cursor += 1;
      selectedInRound = true;
    });

    if (!selectedInRound) {
      break;
    }
  }

  return {
    examId: normalizedExamId,
    sessionSeed: normalizedSessionSeed,
    questionStudyIds: selectedStudyIds,
    currentIndex: 0,
    isFinished: false,
  };
}

export function reconcileExamSession(options = {}) {
  const {
    examId,
    questionEntries = [],
    session,
  } = options;

  const normalizedExamId = normalizeOptionalString(examId);
  const normalizedSessionExamId = normalizeOptionalString(session?.examId);
  const normalizedSessionSeed = normalizeOptionalString(session?.sessionSeed);
  if (!normalizedExamId || normalizedExamId !== normalizedSessionExamId || !normalizedSessionSeed) {
    return null;
  }

  const availableStudyIds = new Set(
    normalizeQuestionEntries(questionEntries).map((entry) => entry.studyId),
  );
  const reconciledStudyIds = [];
  const seenStudyIds = new Set();

  (Array.isArray(session?.questionStudyIds) ? session.questionStudyIds : []).forEach((studyId) => {
    const normalizedStudyId = normalizeOptionalString(studyId);
    if (!normalizedStudyId || seenStudyIds.has(normalizedStudyId) || !availableStudyIds.has(normalizedStudyId)) {
      return;
    }

    seenStudyIds.add(normalizedStudyId);
    reconciledStudyIds.push(normalizedStudyId);
  });

  if (!reconciledStudyIds.length) {
    return null;
  }

  const parsedCurrentIndex = Number.parseInt(String(session?.currentIndex ?? 0), 10);
  const currentIndex = Number.isNaN(parsedCurrentIndex)
    ? 0
    : Math.min(Math.max(parsedCurrentIndex, 0), reconciledStudyIds.length - 1);

  return {
    examId: normalizedExamId,
    sessionSeed: normalizedSessionSeed,
    questionStudyIds: reconciledStudyIds,
    currentIndex,
    isFinished: Boolean(session?.isFinished),
  };
}

function normalizeSelectedChoice(response) {
  return normalizeOptionalString(response?.selectedChoice);
}

function buildEvaluatedQuestionResponse(block, response, options = {}) {
  const { forceCheck = false } = options;
  const selectedChoice = normalizeSelectedChoice(response);
  if (!selectedChoice) {
    return null;
  }

  const correctAnswer = normalizeOptionalString(block?.correctAnswer);
  const shouldCheck = forceCheck || response?.checked === true;
  return {
    selectedChoice,
    checked: shouldCheck,
    isCorrect: shouldCheck && correctAnswer
      ? selectedChoice === correctAnswer
      : null,
  };
}

function normalizeQuestionResponsesMap(questionResponses) {
  return questionResponses && typeof questionResponses === 'object'
    ? { ...questionResponses }
    : {};
}

function buildQuestionReviewStatus(evaluatedResponse) {
  if (evaluatedResponse?.checked !== true) {
    return 'unanswered';
  }

  return evaluatedResponse.isCorrect ? 'correct' : 'incorrect';
}

export function buildFinishedExamResponses(options = {}) {
  const {
    session,
    questionEntries = [],
    questionResponses = {},
  } = options;
  const safeQuestionResponses = normalizeQuestionResponsesMap(questionResponses);

  const normalizedSession = reconcileExamSession({
    examId: session?.examId,
    questionEntries,
    session,
  });
  if (!normalizedSession) {
    return safeQuestionResponses;
  }

  const questionByStudyId = new Map(
    normalizeQuestionEntries(questionEntries).map((entry) => [entry.studyId, entry]),
  );
  const nextResponses = { ...safeQuestionResponses };

  normalizedSession.questionStudyIds.forEach((studyId) => {
    const questionEntry = questionByStudyId.get(studyId);
    const block = questionEntry?.block;
    if (!block) {
      return;
    }

    const nextResponse = buildEvaluatedQuestionResponse(block, nextResponses[studyId], { forceCheck: true });
    if (!nextResponse) {
      return;
    }

    nextResponses[studyId] = nextResponse;
  });

  return nextResponses;
}

function buildQuestionReviewEntry(studyId, sessionSeed, questionEntry, questionResponses, options = {}) {
  const { treatPendingSelectionsAsChecked = false } = options;
  const block = questionEntry?.block;
  if (!block) {
    return null;
  }

  const response = questionResponses?.[studyId] && typeof questionResponses[studyId] === 'object'
    ? questionResponses[studyId]
    : null;
  const evaluatedResponse = buildEvaluatedQuestionResponse(block, response, {
    forceCheck: treatPendingSelectionsAsChecked,
  });
  const choicePresentation = Array.isArray(block.choices) && block.choices.length > 0 && block.correctAnswer
    ? buildChoicePresentation({
      studyId,
      seed: sessionSeed,
      choices: block.choices,
      correctAnswer: block.correctAnswer,
      answerMarkdown: '',
    })
    : null;
  const status = buildQuestionReviewStatus(evaluatedResponse);
  const documentTitle = normalizeOptionalString(questionEntry?.documentTitle)
    || normalizeOptionalString(questionEntry?.documentPath)
    || 'Question';
  const selectedDisplayKey = evaluatedResponse?.selectedChoice
    ? choicePresentation?.canonicalToDisplay?.[evaluatedResponse.selectedChoice] || evaluatedResponse.selectedChoice
    : null;

  return {
    studyId,
    sourceLabel: String(block.sourceLabel || '').trim() || null,
    question: String(block.question || '').trim(),
    documentTitle,
    status,
    selectedDisplayKey,
    correctDisplayKey: choicePresentation?.correctDisplayKey || normalizeOptionalString(block.correctAnswer),
  };
}

export function buildExamSummary(options = {}) {
  const {
    session,
    questionEntries = [],
    questionResponses = {},
  } = options;

  const normalizedSession = reconcileExamSession({
    examId: session?.examId,
    questionEntries,
    session,
  });
  if (!normalizedSession) {
    return {
      totalQuestions: 0,
      answeredCount: 0,
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: 0,
      accuracyPercent: 0,
      reviewEntries: [],
    };
  }

  const effectiveResponses = buildFinishedExamResponses({
    session: normalizedSession,
    questionEntries,
    questionResponses,
  });
  const questionByStudyId = new Map(
    normalizeQuestionEntries(questionEntries).map((entry) => [entry.studyId, entry]),
  );
  const reviewEntries = normalizedSession.questionStudyIds
    .map((studyId) => buildQuestionReviewEntry(
      studyId,
      normalizedSession.sessionSeed,
      questionByStudyId.get(studyId),
      effectiveResponses,
      { treatPendingSelectionsAsChecked: true },
    ))
    .filter(Boolean);
  const totalQuestions = reviewEntries.length;
  const correctCount = reviewEntries.filter((entry) => entry.status === 'correct').length;
  const incorrectCount = reviewEntries.filter((entry) => entry.status === 'incorrect').length;
  const answeredCount = correctCount + incorrectCount;
  const unansweredCount = totalQuestions - answeredCount;

  return {
    totalQuestions,
    answeredCount,
    correctCount,
    incorrectCount,
    unansweredCount,
    accuracyPercent: totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0,
    reviewEntries,
  };
}

export function buildExamReviewStatusText(entry) {
  const reviewEntry = entry && typeof entry === 'object' ? entry : null;

  if (reviewEntry?.status === 'correct') {
    const segments = ['Correct'];
    if (reviewEntry.selectedDisplayKey) {
      segments.push(`picked ${reviewEntry.selectedDisplayKey}`);
    }
    if (reviewEntry.correctDisplayKey) {
      segments.push(`correct answer ${reviewEntry.correctDisplayKey}`);
    }
    return segments.join(' · ');
  }

  if (reviewEntry?.status === 'incorrect') {
    const segments = ['Incorrect'];
    if (reviewEntry.selectedDisplayKey) {
      segments.push(`picked ${reviewEntry.selectedDisplayKey}`);
    }
    if (reviewEntry.correctDisplayKey) {
      segments.push(`correct answer ${reviewEntry.correctDisplayKey}`);
    }
    return segments.join(' · ');
  }

  return 'Unanswered';
}
