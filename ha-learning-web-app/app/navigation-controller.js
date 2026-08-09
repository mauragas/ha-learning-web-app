export function createAppNavigation(initialState = {}) {
  const state = {
    view: initialState.view || 'root',
    selectedExamId: initialState.selectedExamId || null,
    selectedPathId: initialState.selectedPathId || null,
    selectedDocumentPath: initialState.selectedDocumentPath || null,
  };

  function getState() {
    return { ...state };
  }

  function enterPath(pathId, documentPath = null) {
    state.view = 'path';
    state.selectedExamId = null;
    state.selectedPathId = pathId;
    state.selectedDocumentPath = documentPath;
  }

  function enterExam(examId) {
    state.view = 'exam';
    state.selectedExamId = examId;
    state.selectedPathId = null;
    state.selectedDocumentPath = null;
  }

  function goToRoot() {
    state.view = 'root';
    state.selectedExamId = null;
    state.selectedPathId = null;
    state.selectedDocumentPath = null;
  }

  return {
    getState,
    enterExam,
    enterPath,
    goToRoot,
  };
}

function normalizeOptionalPathValue(value) {
  const normalizedValue = String(value || '').trim();
  return normalizedValue || null;
}

export function getPathLandingDocumentPath(pathEntry) {
  const overviewDocumentPath = normalizeOptionalPathValue(pathEntry?.overviewDocumentPath);
  if (overviewDocumentPath) {
    return overviewDocumentPath;
  }

  return normalizeOptionalPathValue(pathEntry?.documents?.[0]?.path);
}

export function resolvePathIdForDocument(pathEntries, documentPath, preferredPathId = null) {
  if (preferredPathId) {
    return preferredPathId;
  }

  const normalizedDocumentPath = normalizeOptionalPathValue(documentPath);
  if (!normalizedDocumentPath) {
    return null;
  }

  for (const pathEntry of Array.isArray(pathEntries) ? pathEntries : []) {
    if (normalizeOptionalPathValue(pathEntry?.overviewDocumentPath) === normalizedDocumentPath) {
      return pathEntry.pathId;
    }

    if (pathEntry.documents?.some((documentEntry) => normalizeOptionalPathValue(documentEntry.path) === normalizedDocumentPath)) {
      return pathEntry.pathId;
    }
  }

  return null;
}

export function getSidebarPathEntries(pathEntries, selectedPathId) {
  const entries = Array.isArray(pathEntries) ? pathEntries : [];
  if (!selectedPathId) {
    return entries;
  }

  const selectedPath = entries.find((pathEntry) => pathEntry.pathId === selectedPathId);
  return selectedPath ? [selectedPath] : [];
}
