const ROOT_ROUTE = Object.freeze({
  view: 'root',
  selectedPathId: null,
  selectedDocumentPath: null,
  focusStudyId: null,
});

function createExamRoute(selectedExamId) {
  return {
    view: 'exam',
    selectedExamId,
    selectedPathId: null,
    selectedDocumentPath: null,
    focusStudyId: null,
  };
}

function normalizeOptionalRouteValue(value) {
  const normalizedValue = typeof value === 'string' ? value.trim() : '';
  return normalizedValue || null;
}

function normalizeRouteDocumentPath(value) {
  let normalizedValue = normalizeOptionalRouteValue(value);
  if (!normalizedValue) {
    return null;
  }

  for (let decodePass = 0; decodePass < 4; decodePass += 1) {
    let decodedValue;
    try {
      decodedValue = decodeURIComponent(normalizedValue);
    } catch {
      break;
    }

    if (decodedValue === normalizedValue) {
      break;
    }

    normalizedValue = decodedValue.trim();
    if (!normalizedValue) {
      return null;
    }
  }

  return normalizedValue;
}

export function createRouteState(route = {}) {
  const normalizedInput = route && typeof route === 'object' ? route : {};
  const selectedExamId = normalizeOptionalRouteValue(normalizedInput.selectedExamId);
  if (normalizedInput.view === 'exam' && selectedExamId) {
    return createExamRoute(selectedExamId);
  }

  const selectedDocumentPath = normalizeRouteDocumentPath(normalizedInput.selectedDocumentPath);
  const view = normalizedInput.view === 'path' && selectedDocumentPath ? 'path' : 'root';
  if (view === 'root') {
    return { ...ROOT_ROUTE };
  }

  return {
    view: 'path',
    selectedPathId: normalizeOptionalRouteValue(normalizedInput.selectedPathId),
    selectedDocumentPath,
    focusStudyId: normalizeOptionalRouteValue(normalizedInput.focusStudyId),
  };
}

function resolveRouteViewFromUrl(url, selectedExamId) {
  if (selectedExamId) {
    return 'exam';
  }

  return url.searchParams.get('doc') ? 'path' : 'root';
}

export function parseRouteFromUrl(rawUrl) {
  const url = new URL(rawUrl, 'http://127.0.0.1');
  const selectedExamId = url.searchParams.get('exam');

  return createRouteState({
    view: resolveRouteViewFromUrl(url, selectedExamId),
    selectedExamId,
    selectedPathId: url.searchParams.get('pathId'),
    selectedDocumentPath: url.searchParams.get('doc'),
    focusStudyId: url.searchParams.get('studyId'),
  });
}

export function buildRouteUrl(rawUrl, route = {}, options = {}) {
  const url = new URL(rawUrl, 'http://127.0.0.1');
  const normalizedRoute = createRouteState(route);
  const { preserveHash = false } = options;
  const currentDocumentPath = normalizeRouteDocumentPath(url.searchParams.get('doc'));

  url.searchParams.delete('pathId');
  url.searchParams.delete('doc');
  url.searchParams.delete('studyId');
  url.searchParams.delete('exam');

  if (normalizedRoute.view === 'exam') {
    url.searchParams.set('exam', normalizedRoute.selectedExamId);
  } else if (normalizedRoute.view === 'path') {
    if (normalizedRoute.selectedPathId) {
      url.searchParams.set('pathId', normalizedRoute.selectedPathId);
    }
    url.searchParams.set('doc', normalizedRoute.selectedDocumentPath);
    if (normalizedRoute.focusStudyId) {
      url.searchParams.set('studyId', normalizedRoute.focusStudyId);
    }
  }

  const shouldKeepHash = preserveHash || (
    normalizedRoute.view === 'path'
    && normalizedRoute.selectedDocumentPath === currentDocumentPath
  );
  if (!shouldKeepHash) {
    url.hash = '';
  }

  return url.toString();
}

export function areRouteStatesEqual(left, right) {
  const leftRoute = createRouteState(left);
  const rightRoute = createRouteState(right);

  return leftRoute.view === rightRoute.view
    && leftRoute.selectedExamId === rightRoute.selectedExamId
    && leftRoute.selectedPathId === rightRoute.selectedPathId
    && leftRoute.selectedDocumentPath === rightRoute.selectedDocumentPath
    && leftRoute.focusStudyId === rightRoute.focusStudyId;
}
