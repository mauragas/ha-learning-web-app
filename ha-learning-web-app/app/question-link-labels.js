import { buildRouteUrl, parseRouteFromUrl } from './route-state.js';
import { normalizeHashFragment } from './section-navigation.js';

const QUESTION_LINK_TEXT_RE = /^q\d+$/i;

function resolveBrowserBaseUrl(browserBaseUrl) {
  return browserBaseUrl instanceof URL ? browserBaseUrl : new URL(String(browserBaseUrl || '').trim() || 'http://127.0.0.1/');
}

function normalizeQuestionHash(rawHash) {
  const normalizedHash = normalizeHashFragment(rawHash);
  return QUESTION_LINK_TEXT_RE.test(normalizedHash) ? normalizedHash.toLowerCase() : null;
}

function buildQuestionHashCandidates(questionReference) {
  const candidates = new Set();

  const explicitAnchorId = normalizeQuestionHash(questionReference?.questionAnchorId || '');
  if (explicitAnchorId) {
    candidates.add(explicitAnchorId);
  }

  const sourceLabelMatch = /^(\d+)$/.exec(String(questionReference?.sourceLabel || '').trim());
  if (sourceLabelMatch) {
    candidates.add(`q${sourceLabelMatch[1]}`);
  }

  return candidates;
}

function flattenPathDocuments(pathEntries) {
  return (Array.isArray(pathEntries) ? pathEntries : []).flatMap((pathEntry) => pathEntry?.documents || []);
}

function findTargetDocumentMatch(pathEntries, targetDocumentPath) {
  for (const pathEntry of Array.isArray(pathEntries) ? pathEntries : []) {
    for (const documentEntry of Array.isArray(pathEntry?.documents) ? pathEntry.documents : []) {
      if (documentEntry?.path === targetDocumentPath) {
        return {
          pathEntry,
          documentEntry,
        };
      }
    }
  }

  return null;
}

function resolveQuestionReferenceUrl(href, browserBaseUrl) {
  const trimmedHref = String(href || '').trim();
  if (!trimmedHref) {
    return null;
  }

  if (trimmedHref.startsWith('#')) {
    return null;
  }

  try {
    return new URL(trimmedHref, resolveBrowserBaseUrl(browserBaseUrl));
  } catch {
    return null;
  }
}

function resolveTargetDocumentPath(href, currentDocumentPath, browserBaseUrl) {
  const trimmedHref = String(href || '').trim();
  if (!trimmedHref) {
    return null;
  }

  if (trimmedHref.startsWith('#')) {
    return currentDocumentPath || null;
  }

  try {
    const resolvedUrl = new URL(trimmedHref, browserBaseUrl);
    if (resolvedUrl.origin !== new URL(browserBaseUrl).origin) {
      return null;
    }

    return parseRouteFromUrl(resolvedUrl.toString()).selectedDocumentPath;
  } catch {
    return null;
  }
}

function resolveTargetHash(href, browserBaseUrl) {
  const trimmedHref = String(href || '').trim();
  if (!trimmedHref) {
    return '';
  }

  if (trimmedHref.startsWith('#')) {
    return trimmedHref;
  }

  try {
    return new URL(trimmedHref, browserBaseUrl).hash || '';
  } catch {
    return '';
  }
}

function resolveQuestionReferenceNavigationHref(options = {}) {
  const {
    href,
    currentDocumentPath,
    currentView = 'path',
    pathEntries,
    browserBaseUrl = 'http://127.0.0.1/',
  } = options;

  const targetDocumentPath = resolveTargetDocumentPath(href, currentDocumentPath, browserBaseUrl);
  if (!targetDocumentPath) {
    return null;
  }

  const normalizedTargetHash = normalizeQuestionHash(resolveTargetHash(href, browserBaseUrl));
  if (!normalizedTargetHash) {
    return null;
  }

  const trimmedHref = String(href || '').trim();
  if (currentView !== 'exam' && trimmedHref.startsWith('#') && targetDocumentPath === currentDocumentPath) {
    return `#${normalizedTargetHash}`;
  }

  const targetDocumentMatch = findTargetDocumentMatch(pathEntries, targetDocumentPath);
  if (!targetDocumentMatch) {
    return null;
  }

  const nextUrl = new URL(buildRouteUrl(resolveBrowserBaseUrl(browserBaseUrl).toString(), {
    view: 'path',
    selectedPathId: targetDocumentMatch.pathEntry?.pathId || null,
    selectedDocumentPath: targetDocumentPath,
  }));
  nextUrl.hash = `#${normalizedTargetHash}`;
  return `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
}

function formatQuestionReferenceLabel(sourceLabel) {
  const normalizedLabel = String(sourceLabel || '').trim();
  return /^\d+$/.test(normalizedLabel) ? `Q${normalizedLabel}` : normalizedLabel;
}

export function isQuestionReferenceHref(href, browserBaseUrl = 'http://127.0.0.1/') {
  const trimmedHref = String(href || '').trim();
  if (!trimmedHref) {
    return false;
  }

  if (trimmedHref.startsWith('#')) {
    return normalizeQuestionHash(trimmedHref) !== null;
  }

  const resolvedUrl = resolveQuestionReferenceUrl(trimmedHref, browserBaseUrl);
  if (!resolvedUrl) {
    return false;
  }

  const baseUrl = resolveBrowserBaseUrl(browserBaseUrl);
  if (resolvedUrl.origin !== baseUrl.origin) {
    return false;
  }

  if (normalizeQuestionHash(resolvedUrl.hash) === null) {
    return false;
  }

  return parseRouteFromUrl(resolvedUrl.toString()).selectedDocumentPath !== null;
}

export function resolveSourceStudyIdFromLinkTarget(target) {
  if (!target || typeof target.closest !== 'function') {
    return null;
  }

  const studyElement = target.closest('[data-study-id]');
  const studyId = String(studyElement?.dataset?.studyId || '').trim();
  if (studyId) {
    return studyId;
  }

  const anchorTargetElement = target.closest('[data-anchor-target-study-id]');
  const anchorTargetStudyId = String(anchorTargetElement?.dataset?.anchorTargetStudyId || '').trim();
  return anchorTargetStudyId || null;
}

export function resolveQuestionReferenceDisplayLabel(options = {}) {
  const {
    href,
    currentDocumentPath,
    pathEntries,
    browserBaseUrl = 'http://127.0.0.1/',
  } = options;

  const targetDocumentPath = resolveTargetDocumentPath(href, currentDocumentPath, browserBaseUrl);
  if (!targetDocumentPath) {
    return null;
  }

  const targetHash = resolveTargetHash(href, browserBaseUrl);
  const normalizedTargetHash = normalizeQuestionHash(targetHash);
  if (!normalizedTargetHash) {
    return null;
  }

  const targetDocument = findTargetDocumentMatch(pathEntries, targetDocumentPath)?.documentEntry
    || flattenPathDocuments(pathEntries).find((documentEntry) => documentEntry?.path === targetDocumentPath);
  if (!targetDocument) {
    return null;
  }

  const questionReference = (Array.isArray(targetDocument.questionReferences) ? targetDocument.questionReferences : [])
    .find((entry) => buildQuestionHashCandidates(entry).has(normalizedTargetHash));
  if (!questionReference) {
    return null;
  }

  return formatQuestionReferenceLabel(questionReference.sourceLabel);
}

export function normalizeQuestionReferenceLinks(container, options = {}) {
  if (!container || typeof container.querySelectorAll !== 'function') {
    return 0;
  }

  let changeCount = 0;
  for (const anchor of container.querySelectorAll('a[href]')) {
    const currentHref = anchor.getAttribute('href') || '';
    const currentLabel = String(anchor.textContent || '').trim();
    if (!QUESTION_LINK_TEXT_RE.test(currentLabel)) {
      continue;
    }

    const nextLabel = resolveQuestionReferenceDisplayLabel({
      href: currentHref,
      ...options,
    });

    const nextHref = resolveQuestionReferenceNavigationHref({
      href: currentHref,
      ...options,
    });

    let changed = false;

    if (nextLabel && nextLabel !== currentLabel) {
      anchor.textContent = nextLabel;
      changed = true;
    }

    if (nextHref && nextHref !== currentHref) {
      anchor.setAttribute('href', nextHref);
      changed = true;
    }

    if (changed) {
      changeCount += 1;
    }
  }

  return changeCount;
}
