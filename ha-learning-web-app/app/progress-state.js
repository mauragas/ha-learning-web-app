export const DEFAULT_STATE_VERSION = 6;

export function buildEmptyProgressState() {
  return {
    answered: {},
    revealed: {},
    responses: {},
    done: {},
    activeExamSession: null,
    lastDocumentPath: null,
    lastFocusStudyId: null,
    lastPathId: null,
    updatedAt: null,
    version: DEFAULT_STATE_VERSION,
  };
}

export function normalizeProgressState(payload) {
  const state = buildEmptyProgressState();

  if (!payload || typeof payload !== 'object') {
    return state;
  }

  state.answered = normalizeBooleanMap(payload.answered);
  state.revealed = normalizeBooleanMap(payload.revealed);
  state.responses = normalizeResponseMap(payload.responses);
  state.done = normalizeBooleanMap(payload.done);
  state.activeExamSession = normalizeExamSession(payload.activeExamSession);
  state.lastDocumentPath = normalizeOptionalString(payload.lastDocumentPath);
  state.lastFocusStudyId = normalizeOptionalString(payload.lastFocusStudyId);
  state.lastPathId = normalizeOptionalString(payload.lastPathId);
  state.updatedAt = normalizeOptionalString(payload.updatedAt);
  state.version = normalizeVersion(payload.version);

  return state;
}

export function toggleNoteDoneInState(state, studyId) {
  const normalizedState = normalizeProgressState(state);
  const targetId = String(studyId || '').trim();
  if (!targetId) {
    return normalizedState;
  }

  if (normalizedState.done[targetId]) {
    delete normalizedState.done[targetId];
  } else {
    normalizedState.done[targetId] = true;
  }
  normalizedState.updatedAt = new Date().toISOString();
  return normalizedState;
}

export function clearProgressForStudyIds(state, studyIds = []) {
  const normalizedState = normalizeProgressState(state);
  const targetIds = Array.from(new Set(
    (studyIds || [])
      .map((studyId) => String(studyId || '').trim())
      .filter(Boolean),
  ));

  if (!targetIds.length) {
    normalizedState.updatedAt = new Date().toISOString();
    return normalizedState;
  }

  targetIds.forEach((studyId) => {
    delete normalizedState.answered[studyId];
    delete normalizedState.revealed[studyId];
    delete normalizedState.responses[studyId];
    delete normalizedState.done[studyId];
  });

  normalizedState.updatedAt = new Date().toISOString();
  return normalizedState;
}

export function normalizeExamSession(payload) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const examId = normalizeOptionalString(payload.examId);
  const sessionSeed = normalizeOptionalString(payload.sessionSeed);
  const questionStudyIds = Array.from(new Set(
    (Array.isArray(payload.questionStudyIds) ? payload.questionStudyIds : [])
      .map((studyId) => normalizeOptionalString(studyId))
      .filter(Boolean),
  ));

  if (!examId || !sessionSeed || questionStudyIds.length === 0) {
    return null;
  }

  const parsedCurrentIndex = Number.parseInt(String(payload.currentIndex ?? 0), 10);
  const currentIndex = Number.isNaN(parsedCurrentIndex)
    ? 0
    : Math.min(Math.max(parsedCurrentIndex, 0), questionStudyIds.length - 1);

  return {
    examId,
    sessionSeed,
    questionStudyIds,
    currentIndex,
    isFinished: Boolean(payload.isFinished),
  };
}

export function setActiveExamSessionInState(state, activeExamSession) {
  const normalizedState = normalizeProgressState(state);
  normalizedState.activeExamSession = normalizeExamSession(activeExamSession);
  normalizedState.updatedAt = new Date().toISOString();
  return normalizedState;
}

export function clearActiveExamSessionInState(state) {
  const normalizedState = normalizeProgressState(state);
  normalizedState.activeExamSession = null;
  normalizedState.updatedAt = new Date().toISOString();
  return normalizedState;
}

export function setActiveExamSessionCurrentIndexInState(state, currentIndex) {
  const normalizedState = normalizeProgressState(state);
  if (!normalizedState.activeExamSession) {
    normalizedState.updatedAt = new Date().toISOString();
    return normalizedState;
  }

  const parsedCurrentIndex = Number.parseInt(String(currentIndex ?? 0), 10);
  normalizedState.activeExamSession = {
    ...normalizedState.activeExamSession,
    currentIndex: Number.isNaN(parsedCurrentIndex)
      ? normalizedState.activeExamSession.currentIndex
      : Math.min(
        Math.max(parsedCurrentIndex, 0),
        normalizedState.activeExamSession.questionStudyIds.length - 1,
      ),
  };
  normalizedState.updatedAt = new Date().toISOString();
  return normalizedState;
}

export function setActiveExamSessionFinishedInState(state, isFinished) {
  const normalizedState = normalizeProgressState(state);
  if (!normalizedState.activeExamSession) {
    normalizedState.updatedAt = new Date().toISOString();
    return normalizedState;
  }

  normalizedState.activeExamSession = {
    ...normalizedState.activeExamSession,
    isFinished: Boolean(isFinished),
  };
  normalizedState.updatedAt = new Date().toISOString();
  return normalizedState;
}

export function isProgressStateAtLeastAsRecent(candidateState, baselineState) {
  const normalizedCandidateState = normalizeProgressState(candidateState);
  const normalizedBaselineState = normalizeProgressState(baselineState);
  const candidateTimestamp = toTimestampValue(normalizedCandidateState.updatedAt);
  const baselineTimestamp = toTimestampValue(normalizedBaselineState.updatedAt);

  if (candidateTimestamp !== baselineTimestamp) {
    return candidateTimestamp > baselineTimestamp;
  }

  return compareProgressStateTieBreaker(
    buildProgressStateTieBreaker(normalizedCandidateState),
    buildProgressStateTieBreaker(normalizedBaselineState),
  ) >= 0;
}

export function isNoteDone(state, studyId) {
  const targetId = String(studyId || '').trim();
  if (!targetId || !state || typeof state !== 'object') {
    return false;
  }

  const doneMap = state.done;
  if (!doneMap || typeof doneMap !== 'object') {
    return false;
  }

  return Boolean(doneMap[targetId]);
}

export function normalizeBooleanMap(payload) {
  if (!payload || typeof payload !== 'object') {
    return {};
  }

  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [String(key), Boolean(value)]),
  );
}

export function normalizeResponseMap(payload) {
  if (!payload || typeof payload !== 'object') {
    return {};
  }

  return Object.fromEntries(
    Object.entries(payload)
      .filter(([, response]) => response && typeof response === 'object')
      .map(([key, response]) => [
        String(key),
        {
          selectedChoice: normalizeOptionalString(response.selectedChoice),
          checked: Boolean(response.checked),
          isCorrect: normalizeOptionalBoolean(response.isCorrect),
        },
      ]),
  );
}

export function normalizeOptionalString(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized || null;
}

export function normalizeOptionalBoolean(value) {
  if (value === null || value === undefined) {
    return null;
  }

  return Boolean(value);
}

export function normalizeVersion(value) {
  const parsedValue = Number.parseInt(String(value ?? DEFAULT_STATE_VERSION), 10);
  if (Number.isNaN(parsedValue)) {
    return DEFAULT_STATE_VERSION;
  }

  return Math.max(DEFAULT_STATE_VERSION, parsedValue);
}

function toTimestampValue(value) {
  if (!value) {
    return 0;
  }

  const parsedValue = Date.parse(value);
  return Number.isNaN(parsedValue) ? 0 : parsedValue;
}

function buildProgressStateTieBreaker(state) {
  const checkedResponseCount = Object.values(state.responses)
    .filter((response) => response?.checked === true)
    .length;

  return [
    state.activeExamSession ? 1 : 0,
    state.activeExamSession?.isFinished ? 1 : 0,
    state.activeExamSession?.currentIndex ?? -1,
    checkedResponseCount,
    Object.keys(state.answered).length,
    Object.keys(state.done).length,
    Object.keys(state.revealed).length,
  ];
}

function compareProgressStateTieBreaker(leftValues, rightValues) {
  const comparisonLength = Math.max(leftValues.length, rightValues.length);
  for (let index = 0; index < comparisonLength; index += 1) {
    const leftValue = leftValues[index] ?? 0;
    const rightValue = rightValues[index] ?? 0;
    if (leftValue === rightValue) {
      continue;
    }

    return leftValue > rightValue ? 1 : -1;
  }

  return 0;
}
