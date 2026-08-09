import { createScrollTopController } from './scroll-top-controller.js';
import { focusStudyBlock } from './study-block-focus.js';
import {
  focusRenderedHashTarget,
  resolveQuestionStudyIdFromHash,
} from './hash-navigation.js';
import { createMultipleChoiceController } from './multiple-choice-controller.js';
import { createQuestionAnswerToggleController } from './question-answer-toggle.js';
import { buildChoicePresentation } from './choice-randomization.js';
import {
  buildExamReviewStatusText,
  buildExamSummary,
  buildFinishedExamResponses,
  buildExamSession,
  countAvailableExamQuestions,
  reconcileExamSession,
} from './exam-session.js';
import {
  createSidebarController,
  resolveSidebarOpenStateForView,
  scrollActiveSidebarItemIntoView,
} from './sidebar-controller.js';
import {
  createAppNavigation,
  getPathLandingDocumentPath,
  getSidebarPathEntries,
  resolvePathIdForDocument,
} from './navigation-controller.js';
import { getPathIconDataUri } from './path-icons.js';
import {
  areRouteStatesEqual,
  buildRouteUrl,
  createRouteState,
  parseRouteFromUrl,
} from './route-state.js';
import {
  resolveLearningMarkdownLink,
  sanitizeRenderedHtmlUrl as sanitizeRenderedLinkUrl,
} from './rendered-link-url.js';
import {
  isQuestionReferenceHref,
  normalizeQuestionReferenceLinks,
  resolveSourceStudyIdFromLinkTarget,
} from './question-link-labels.js';
import {
  buildBlockAnchorTargets,
  findDocumentPathForHash,
  normalizeHashFragment,
  slugifySectionTitle,
} from './section-navigation.js';
import {
  formatNoteSectionPath,
  groupBlocksForDisplay,
} from './note-groups.js';
import {
  buildPathTopicProgressEntries,
  buildTopicProgressMetaText,
  isPathTopicListSectionTitle,
  shouldRenderInlineTopicProgress,
} from './path-topic-progress.js';
import {
  DEFAULT_STATE_VERSION,
  buildEmptyProgressState,
  clearActiveExamSessionInState,
  clearProgressForStudyIds,
  isProgressStateAtLeastAsRecent,
  isNoteDone,
  normalizeProgressState,
  setActiveExamSessionCurrentIndexInState,
  setActiveExamSessionFinishedInState,
  setActiveExamSessionInState,
  toggleNoteDoneInState,
} from './progress-state.js';
import { shouldIncludeBlockForDisplay } from './display-filters.js';

const STORAGE_KEY = 'ha-learning-web-app:v2';
const CHOICE_SESSION_SEED_STORAGE_KEY = 'ha-learning-web-app:choice-seed';
const STATE_VERSION = DEFAULT_STATE_VERSION;

const elements = {
  appShell: document.getElementById('app-shell'),
  sidebar: document.getElementById('app-sidebar'),
  sidebarToggle: document.getElementById('sidebar-toggle'),
  sidebarBackdrop: document.getElementById('sidebar-backdrop'),
  libraryList: document.getElementById('library-list'),
  libraryCount: document.getElementById('library-count'),
  backToRootSidebarButton: document.getElementById('back-to-root-sidebar'),
  rootOverview: document.getElementById('root-overview'),
  examOverview: document.getElementById('exam-overview'),
  examOverviewGrid: document.getElementById('exam-overview-grid'),
  rootOverviewGrid: document.getElementById('root-overview-grid'),
  rootOverviewRefresh: document.getElementById('root-overview-refresh'),
  contentToolbar: document.querySelector('.content-toolbar'),
  libraryStatus: document.getElementById('library-status'),
  libraryTitle: document.getElementById('library-title'),
  documentPath: document.getElementById('document-path'),
  documentTitle: document.getElementById('document-title'),
  documentMeta: document.getElementById('document-meta'),
  documentStatus: document.getElementById('document-status'),
  documentView: document.getElementById('document-view'),
  examShell: document.getElementById('exam-shell'),
  examTitle: document.getElementById('exam-title'),
  examMeta: document.getElementById('exam-meta'),
  examStatus: document.getElementById('exam-status'),
  examView: document.getElementById('exam-view'),
  examProgressBar: document.getElementById('exam-progress-bar'),
  examProgressFill: document.getElementById('exam-progress-fill'),
  examExitButton: document.getElementById('exam-exit'),
  examSummaryToggleButton: document.getElementById('exam-summary-toggle'),
  examRestartButton: document.getElementById('exam-restart'),
  examNavigation: document.querySelector('.exam-navigation'),
  examPreviousButton: document.getElementById('exam-previous'),
  examNextButton: document.getElementById('exam-next'),
  sourceLink: document.getElementById('source-link'),
  refreshButton: document.getElementById('refresh-document'),
  backToRootButton: document.getElementById('back-to-root'),
  clearCurrentProgressButton: document.getElementById('clear-current-progress'),
  unansweredOnly: document.getElementById('unanswered-only'),
  completedNotesOnly: document.getElementById('completed-notes-only'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  clearSearchButton: document.getElementById('clear-search'),
  libraryItemTemplate: document.getElementById('library-item-template'),
  mermaidViewer: document.getElementById('mermaid-viewer'),
  mermaidViewerCanvas: document.getElementById('mermaid-viewer-canvas'),
  mermaidViewerClose: document.getElementById('mermaid-viewer-close'),
  mermaidZoomLevel: document.getElementById('mermaid-zoom-level'),
  mermaidZoomIn: document.getElementById('mermaid-zoom-in'),
  mermaidZoomOut: document.getElementById('mermaid-zoom-out'),
  mermaidZoomReset: document.getElementById('mermaid-zoom-reset'),
  scrollToTopButton: document.getElementById('scroll-to-top'),
};

const rendererState = {
  marked: window.learningAppMarked ?? null,
  markedRenderer: null,
  mermaid: window.learningAppMermaid ?? null,
  codeHighlighter: window.learningAppCodeHighlighter ?? null,
  markdownInline: window.learningAppMarkdownInline ?? null,
  markdownRenderer: window.learningAppMarkdownRenderer ?? null,
};

const appState = loadState();
const progressSync = {
  remoteAvailable: false,
  allowRemoteWrites: false,
  saveQueue: Promise.resolve(),
  warnedUnavailable: false,
};
let libraryEntries = [];
let examEntries = [];
let pathEntries = [];
let currentDocument = null;
let currentDocumentPath = null;
let currentSearchQuery = '';
let currentSearchResults = [];
let highlightedStudyId = null;
let activeExamContext = null;
let mermaidRenderCounter = 0;
let sidebarController = null;
let navigation = createAppNavigation();
let documentEnhancementRunId = 0;
const examQuestionBankCache = new Map();
const uiChoiceSessionSeed = getOrCreateChoiceSessionSeed();
const mermaidViewerState = {
  scale: 1,
  activeSvg: null,
  activeTrigger: null,
  pinchStartDistance: 0,
  pinchStartScale: 1,
};
const MERMAID_VIEWER_MIN_SCALE = 1;
const MERMAID_VIEWER_MAX_SCALE = 4;
const MERMAID_VIEWER_SCALE_STEP = 0.25;
const ALLOWED_CLIENT_REQUEST_PATHS = new Set(['/api/document', '/api/exams', '/api/paths', '/api/progress', '/api/search']);
const ALLOWED_LOCAL_LINK_PATHS = new Set(['/source']);
const ALLOWED_RENDERED_HTML_TAGS = new Set([
  'a',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'li',
  'ol',
  'p',
  'pre',
  'span',
  'strong',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'ul',
]);
const DANGEROUS_RENDERED_HTML_TAGS = new Set(['base', 'embed', 'iframe', 'link', 'meta', 'object', 'script', 'style']);
const ALLOWED_RENDERED_HTML_ATTRIBUTES = new Set(['class', 'data-mermaid-source', 'href', 'id', 'rel', 'target']);
const ALLOWED_RENDERED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const QUESTION_DISPLAY_LABEL_RE = /\b[A-Z]*\d+\b/i;
const MARKDOWN_FENCE_RE = /^(`{3,}|~{3,})(?:\s+([\w#-]+))?\s*$/;
let fallbackSessionSeedCounter = 0;

function buildFallbackSessionSeed() {
  fallbackSessionSeedCounter += 1;
  const performanceTime = typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? Math.floor(performance.now() * 1000)
    : 0;

  return [
    'session',
    Date.now().toString(16),
    performanceTime.toString(16),
    fallbackSessionSeedCounter.toString(16),
  ].join('-');
}

function buildRandomSessionSeed() {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto ?? null : null;
  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  if (typeof cryptoApi?.getRandomValues === 'function') {
    const values = new Uint32Array(4);
    cryptoApi.getRandomValues(values);
    return Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('-');
  }

  return buildFallbackSessionSeed();
}

function getOrCreateChoiceSessionSeed() {
  try {
    const storedSeed = window.sessionStorage?.getItem(CHOICE_SESSION_SEED_STORAGE_KEY);
    if (storedSeed) {
      return storedSeed;
    }

    const nextSeed = buildRandomSessionSeed();
    window.sessionStorage?.setItem(CHOICE_SESSION_SEED_STORAGE_KEY, nextSeed);
    return nextSeed;
  } catch {
    return buildRandomSessionSeed();
  }
}

function getBrowserBaseUrl() {
  const currentHref = typeof window !== 'undefined' && window.location?.href
    ? window.location.href
    : 'http://127.0.0.1/';
  return new URL(currentHref);
}

function validateLearningDocumentPath(path) {
  const normalizedPath = String(path || '').trim();
  if (!normalizedPath || normalizedPath.startsWith('/') || normalizedPath.includes('\\') || normalizedPath.includes('\0')) {
    throw new Error('Document path must stay within the local learning library.');
  }

  const segments = normalizedPath.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('Document path must stay within the local learning library.');
  }

  return normalizedPath;
}

function buildLocalAppUrl(pathname, params = {}, options = {}) {
  const { allowedPathnames = ALLOWED_CLIENT_REQUEST_PATHS } = options;
  if (!allowedPathnames.has(pathname)) {
    throw new Error(`Blocked unsafe local app path: ${pathname}`);
  }

  const url = new URL(pathname, getBrowserBaseUrl());
  const searchParams = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    searchParams.set(key, String(value));
  });
  url.search = searchParams.toString();
  return `${url.pathname}${url.search}${url.hash}`;
}

function validateClientRequestUrl(url) {
  const baseUrl = getBrowserBaseUrl();
  const resolvedUrl = new URL(String(url || ''), baseUrl);
  if (!['http:', 'https:'].includes(resolvedUrl.protocol)) {
    throw new Error(`Blocked unsafe request protocol: ${resolvedUrl.protocol}`);
  }
  if (resolvedUrl.origin !== baseUrl.origin) {
    throw new Error(`Blocked cross-origin request URL: ${resolvedUrl.origin}`);
  }
  if (!ALLOWED_CLIENT_REQUEST_PATHS.has(resolvedUrl.pathname)) {
    throw new Error(`Blocked unsupported request endpoint: ${resolvedUrl.pathname}`);
  }
  return `${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`;
}

function sanitizeRenderedHtmlClassName(value) {
  return String(value || '')
    .split(/\s+/)
    .filter((token) => /^[A-Za-z0-9_-]+$/.test(token))
    .join(' ');
}

function sanitizeRenderedHtmlId(value) {
  return String(value || '').replace(/[^A-Za-z0-9_:-]/g, '');
}

function isKnownLearningDocumentPath(documentPath) {
  const safeDocumentPath = validateLearningDocumentPath(documentPath);
  return safeDocumentPath === currentDocumentPath
    || libraryEntries.some((entry) => entry.path === safeDocumentPath)
    || pathEntries.some((pathEntry) => pathEntry.documents?.some((documentEntry) => documentEntry.path === safeDocumentPath));
}

function buildLearningDocumentRouteUrl(documentPath, hash = '') {
  const safeDocumentPath = validateLearningDocumentPath(documentPath);
  if (!isKnownLearningDocumentPath(safeDocumentPath)) {
    return null;
  }

  const resolvedPathId = resolvePathIdForDocument(pathEntries, safeDocumentPath, getCurrentSelectedPathId());
  const routeUrl = new URL(buildRouteUrl(getBrowserBaseUrl().toString(), createRouteState({
    view: 'path',
    selectedPathId: resolvedPathId,
    selectedDocumentPath: safeDocumentPath,
  })), getBrowserBaseUrl());
  routeUrl.hash = hash || '';
  return `${routeUrl.pathname}${routeUrl.search}${routeUrl.hash}`;
}

function sanitizeRenderedHtmlUrl(url) {
  const resolvedMarkdownLink = resolveLearningMarkdownLink(url, currentDocumentPath, getBrowserBaseUrl());
  if (resolvedMarkdownLink) {
    const routedLearningDocumentUrl = buildLearningDocumentRouteUrl(
      resolvedMarkdownLink.documentPath,
      resolvedMarkdownLink.hash,
    );
    if (routedLearningDocumentUrl) {
      return routedLearningDocumentUrl;
    }
  }

  return sanitizeRenderedLinkUrl(url, getBrowserBaseUrl(), ALLOWED_RENDERED_URL_PROTOCOLS);
}

function sanitizeRenderedHtmlClassAttribute(element, attribute) {
  const sanitizedClassName = sanitizeRenderedHtmlClassName(attribute.value);
  if (sanitizedClassName) {
    element.setAttribute('class', sanitizedClassName);
    return;
  }

  element.removeAttribute(attribute.name);
}

function sanitizeRenderedHtmlIdAttribute(element, attribute) {
  const sanitizedId = sanitizeRenderedHtmlId(attribute.value);
  if (sanitizedId) {
    element.id = sanitizedId;
    return;
  }

  element.removeAttribute(attribute.name);
}

function sanitizeRenderedHtmlHrefAttribute(element, attribute) {
  const safeHref = sanitizeRenderedHtmlUrl(attribute.value);
  element.setAttribute('href', safeHref);
  if (safeHref === '#') {
    element.removeAttribute('target');
    element.removeAttribute('rel');
  }
}

function sanitizeRenderedHtmlTargetAttribute(element, attribute) {
  if (attribute.value !== '_blank') {
    element.removeAttribute(attribute.name);
  }
}

function sanitizeRenderedHtmlRelAttribute(element) {
  element.setAttribute('rel', 'noreferrer');
}

const RENDERED_HTML_ATTRIBUTE_SANITIZERS = {
  class: sanitizeRenderedHtmlClassAttribute,
  href: sanitizeRenderedHtmlHrefAttribute,
  id: sanitizeRenderedHtmlIdAttribute,
  rel: sanitizeRenderedHtmlRelAttribute,
  target: sanitizeRenderedHtmlTargetAttribute,
};

function sanitizeRenderedHtmlAttribute(element, attribute) {
  const attributeName = attribute.name.toLowerCase();
  if (attributeName.startsWith('on') || !ALLOWED_RENDERED_HTML_ATTRIBUTES.has(attributeName)) {
    element.removeAttribute(attribute.name);
    return;
  }

  RENDERED_HTML_ATTRIBUTE_SANITIZERS[attributeName]?.(element, attribute);
}

function sanitizeRenderedHtmlAttributes(element) {
  Array.from(element.attributes).forEach((attribute) => {
    sanitizeRenderedHtmlAttribute(element, attribute);
  });
}

function unwrapRenderedHtmlElement(element) {
  const parentNode = element.parentNode;
  if (!parentNode) {
    element.remove();
    return;
  }

  while (element.firstChild) {
    parentNode.insertBefore(element.firstChild, element);
  }
  element.remove();
}

function sanitizeRenderedHtmlNode(node) {
  if (!(node instanceof Element)) {
    return;
  }

  Array.from(node.children).forEach((childNode) => {
    sanitizeRenderedHtmlNode(childNode);
  });

  const tagName = node.tagName.toLowerCase();
  if (DANGEROUS_RENDERED_HTML_TAGS.has(tagName)) {
    node.remove();
    return;
  }

  if (!ALLOWED_RENDERED_HTML_TAGS.has(tagName)) {
    unwrapRenderedHtmlElement(node);
    return;
  }

  sanitizeRenderedHtmlAttributes(node);
}

function createSanitizedHtmlFragment(html) {
  const fragment = document.createDocumentFragment();
  if (typeof DOMParser !== 'function') {
    fragment.append(document.createTextNode(String(html || '')));
    return fragment;
  }

  const parsedDocument = new DOMParser().parseFromString(String(html || ''), 'text/html');
  Array.from(parsedDocument.body.children).forEach((childNode) => {
    sanitizeRenderedHtmlNode(childNode);
  });

  while (parsedDocument.body.firstChild) {
    fragment.append(parsedDocument.body.firstChild);
  }
  return fragment;
}

function replaceElementContentWithSanitizedHtml(element, html) {
  if (!element) {
    return;
  }

  element.replaceChildren(createSanitizedHtmlFragment(html));
}

function initializeViewportHeight() {
  const updateViewportHeight = () => {
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    document.documentElement.style.setProperty('--app-viewport-height', `${viewportHeight}px`);
  };

  updateViewportHeight();
  window.addEventListener('resize', updateViewportHeight);
  window.visualViewport?.addEventListener('resize', updateViewportHeight);
}

window.addEventListener('learning-app-markdown-ready', () => {
  rendererState.marked = window.learningAppMarked ?? rendererState.marked;
  rerenderActiveStudyView();
});

window.addEventListener('learning-app-mermaid-ready', () => {
  rendererState.mermaid = window.learningAppMermaid ?? rendererState.mermaid;
  rerenderActiveStudyView();
});

try {
  await initialize();
} catch (error) {
  console.error(error);
  setDocumentStatus(`Failed to initialize the study app: ${error.message}`);
}

async function initialize() {
  initializeViewportHeight();
  bindEvents();
  initializeSidebar();
  initializeScrollTopButton();
  await hydrateProgressState();
  await refreshLibrary();

  const initialRoute = window.history.state && typeof window.history.state === 'object'
    ? createRouteState(window.history.state)
    : parseRouteFromUrl(window.location.href);

  if (initialRoute.view === 'path' && initialRoute.selectedDocumentPath) {
    await openDocument(initialRoute.selectedDocumentPath, initialRoute.focusStudyId || null, {
      pathId: initialRoute.selectedPathId,
      historyMode: 'replace',
      preserveHash: true,
    });
    return;
  }

  if (initialRoute.view === 'exam' && initialRoute.selectedExamId) {
    await openExam(initialRoute.selectedExamId, { historyMode: 'replace' });
    return;
  }

  showRootOverview({ historyMode: 'replace' });
  setDocumentStatus('Select a path from the overview to begin.');
}

function initializeSidebar() {
  sidebarController = createSidebarController({
    appShell: elements.appShell,
    sidebar: elements.sidebar,
    sidebarToggle: elements.sidebarToggle,
    sidebarBackdrop: elements.sidebarBackdrop,
    initialOpen: true,
  });

  elements.sidebarToggle?.addEventListener('click', () => {
    sidebarController.toggle();
  });

  elements.sidebarBackdrop?.addEventListener('click', () => {
    sidebarController.close();
  });
}

function initializeScrollTopButton() {
  if (!elements.scrollToTopButton) {
    return;
  }

  createScrollTopController({
    button: elements.scrollToTopButton,
  });
}

function bindQuestionLinkSourceTracking(host) {
  if (!(host instanceof HTMLElement)) {
    return;
  }

  host.addEventListener('click', (event) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
    ) {
      return;
    }

    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(anchor instanceof HTMLAnchorElement)) {
      return;
    }

    if (anchor.target === '_blank' || anchor.hasAttribute('download')) {
      return;
    }

    const href = anchor.getAttribute('href') || '';
    if (!isQuestionReferenceHref(href, getBrowserBaseUrl().toString())) {
      return;
    }

    const sourceStudyId = resolveSourceStudyIdFromLinkTarget(anchor);
    if (!sourceStudyId) {
      return;
    }

    rememberFocusedStudyId(sourceStudyId, 'replace');
  });
}

function bindEvents() {
  const handleBackToPaths = () => {
    showRootOverview();
  };

  const handleClearCurrentProgress = () => {
    if (!currentDocument) {
      return;
    }

    const studyIds = currentDocument.blocks
      .map((block) => block.studyId)
      .filter(Boolean);

    overwriteAppState(clearProgressForStudyIds(appState, studyIds));
    saveState();
    renderCurrentDocument();
    refreshSidebarView();
  };

  elements.refreshButton.addEventListener('click', async () => {
    await refreshCurrentView();
  });

  elements.rootOverviewRefresh?.addEventListener('click', async () => {
    await refreshLibrary();
  });

  elements.backToRootButton?.addEventListener('click', handleBackToPaths);
  elements.backToRootSidebarButton?.addEventListener('click', handleBackToPaths);
  elements.clearCurrentProgressButton?.addEventListener('click', handleClearCurrentProgress);
  elements.examExitButton?.addEventListener('click', handleBackToPaths);
  elements.examSummaryToggleButton?.addEventListener('click', () => {
    toggleExamSummaryView();
  });
  elements.examRestartButton?.addEventListener('click', async () => {
    const examId = navigation.getState().selectedExamId || activeExamContext?.examEntry?.examId || appState.activeExamSession?.examId;
    if (!examId) {
      return;
    }

    await openExam(examId, { restart: true, historyMode: 'replace' });
  });
  elements.examPreviousButton?.addEventListener('click', () => {
    navigateExamSession(-1);
  });
  elements.examNextButton?.addEventListener('click', () => {
    void handleExamNextAction();
  });

  elements.unansweredOnly.addEventListener('change', () => {
    renderCurrentDocument();
  });

  elements.completedNotesOnly.addEventListener('change', () => {
    renderCurrentDocument();
  });

  elements.searchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = elements.searchInput.value.trim();
    if (!query) {
      currentSearchQuery = '';
      currentSearchResults = [];
      renderPathList(pathEntries);
      return;
    }

    currentSearchQuery = query;
    await runSearch(query);
  });

  elements.clearSearchButton.addEventListener('click', () => {
    currentSearchQuery = '';
    currentSearchResults = [];
    elements.searchInput.value = '';
    renderPathList(pathEntries);
  });

  window.addEventListener('popstate', () => {
    void restoreRoute(window.history.state ?? parseRouteFromUrl(window.location.href));
  });

  window.addEventListener('hashchange', () => {
    if (navigation.getState().view === 'path') {
      void scrollToHashTarget('replace');
    }
  });

  elements.mermaidViewer?.addEventListener('click', (event) => {
    if (event.target === elements.mermaidViewer) {
      closeMermaidViewer();
    }
  });

  elements.mermaidViewerClose?.addEventListener('click', () => {
    closeMermaidViewer();
  });

  elements.mermaidZoomIn?.addEventListener('click', () => {
    applyMermaidViewerScale(mermaidViewerState.scale + MERMAID_VIEWER_SCALE_STEP);
  });

  elements.mermaidZoomOut?.addEventListener('click', () => {
    applyMermaidViewerScale(mermaidViewerState.scale - MERMAID_VIEWER_SCALE_STEP);
  });

  elements.mermaidZoomReset?.addEventListener('click', () => {
    applyMermaidViewerScale(1);
  });

  elements.mermaidViewerCanvas?.addEventListener('touchstart', handleMermaidViewerTouchStart, { passive: false });
  elements.mermaidViewerCanvas?.addEventListener('touchmove', handleMermaidViewerTouchMove, { passive: false });
  elements.mermaidViewerCanvas?.addEventListener('touchend', handleMermaidViewerTouchEnd, { passive: false });
  elements.mermaidViewerCanvas?.addEventListener('touchcancel', handleMermaidViewerTouchEnd, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && elements.mermaidViewer && !elements.mermaidViewer.hidden) {
      closeMermaidViewer();
    }
  });

  bindQuestionLinkSourceTracking(elements.documentView);
  bindQuestionLinkSourceTracking(elements.examView);
}

async function refreshLibrary() {
  setLibraryStatus('Loading library...');
  const [nextPathEntries, nextExamEntries] = await Promise.all([
    fetchJson(buildLocalAppUrl('/api/paths')),
    fetchJson(buildLocalAppUrl('/api/exams')),
  ]);
  pathEntries = nextPathEntries;
  examEntries = nextExamEntries;
  examQuestionBankCache.clear();
  libraryEntries = pathEntries.flatMap((pathEntry) => pathEntry.documents || []);

  if (navigation.getState().view === 'root') {
    renderRootOverview();
    return;
  }

  if (navigation.getState().view === 'exam') {
    const examId = navigation.getState().selectedExamId || activeExamContext?.examEntry?.examId || appState.activeExamSession?.examId;
    if (examId) {
      await openExam(examId, { suppressStatus: true, historyMode: 'replace' });
      return;
    }
  }

  if (currentSearchQuery) {
    await runSearch(currentSearchQuery);
    return;
  }

  renderPathList(pathEntries);
}

async function refreshCurrentView() {
  await refreshLibrary();
  if (navigation.getState().view === 'exam') {
    const examId = navigation.getState().selectedExamId || activeExamContext?.examEntry?.examId || appState.activeExamSession?.examId;
    if (examId) {
      await openExam(examId, { suppressStatus: true, historyMode: 'replace' });
    }
    return;
  }

  if (currentDocumentPath) {
    await openDocument(currentDocumentPath, highlightedStudyId, {
      suppressStatus: true,
      pathId: getCurrentSelectedPathId(),
    });
  }
}

async function runSearch(query) {
  setLibraryStatus(`Searching for “${query}”...`);
  const searchResults = await fetchJson(buildLocalAppUrl('/api/search', { q: query }));
  currentSearchResults = searchResults;
  renderLibraryList(filterSearchResultsForSelectedPath(searchResults), { mode: 'search', query });
}

function refreshSidebarView() {
  if (navigation.getState().view !== 'path') {
    return;
  }

  if (currentSearchQuery) {
    renderLibraryList(filterSearchResultsForSelectedPath(currentSearchResults), {
      mode: 'search',
      query: currentSearchQuery,
    });
    return;
  }

  renderPathList(pathEntries);
}

async function openDocument(path, studyId = null, options = {}) {
  const {
    suppressStatus = false,
    pathId = null,
    historyMode = 'push',
    preserveHash = false,
  } = options;
  const safePath = validateLearningDocumentPath(path);
  activeExamContext = null;
  elements.examView.replaceChildren();
  setExamStatus('');
  const resolvedPathId = resolvePathIdForDocument(pathEntries, safePath, pathId || getCurrentSelectedPathId());
  currentDocumentPath = safePath;
  highlightedStudyId = studyId;
  appState.lastDocumentPath = safePath;
  appState.lastFocusStudyId = studyId;
  appState.lastPathId = resolvedPathId;
  saveState();

  if (resolvedPathId) {
    navigation.enterPath(resolvedPathId, safePath);
  } else {
    navigation.goToRoot();
  }

  syncNavigationView();

  if (!suppressStatus) {
    setDocumentStatus('Loading document...');
  }

  currentDocument = await fetchJson(buildLocalAppUrl('/api/document', { path: safePath }));
  const safeCurrentDocumentPath = validateLearningDocumentPath(currentDocument.path);
  currentDocumentPath = safeCurrentDocumentPath;
  const actualPathId = resolvePathIdForDocument(pathEntries, safeCurrentDocumentPath, currentDocument.pathId || resolvedPathId);
  const resolvedFocusStudyId = studyId || resolveQuestionStudyIdFromHash(currentDocument.blocks, window.location.hash);
  highlightedStudyId = resolvedFocusStudyId;
  appState.lastFocusStudyId = resolvedFocusStudyId;
  if (actualPathId) {
    navigation.enterPath(actualPathId, safeCurrentDocumentPath);
    appState.lastPathId = actualPathId;
  }
  appState.lastDocumentPath = safeCurrentDocumentPath;
  syncBrowserHistory(createCurrentRouteState({
    view: 'path',
    selectedPathId: actualPathId || resolvedPathId,
    selectedDocumentPath: safeCurrentDocumentPath,
    focusStudyId: resolvedFocusStudyId || null,
  }), historyMode, { preserveHash });
  renderCurrentDocument({ restoreHighlightedStudyFocus: true });
  saveState();
  refreshSidebarView();
  syncNavigationView();
}

function rerenderCurrentDocument() {
  if (!currentDocument) {
    return;
  }

  renderCurrentDocument({ restoreHighlightedStudyFocus: true });
}

function rerenderActiveStudyView() {
  if (navigation.getState().view === 'exam') {
    renderExamView();
    return;
  }

  rerenderCurrentDocument();
}

function syncCurrentDocumentSummary() {
  if (!currentDocument) {
    return;
  }

  const questionBlocks = currentDocument.blocks.filter((block) => block.kind === 'question');
  const answeredCount = questionBlocks.filter((block) => isAnswered(block.studyId)).length;
  const questionCount = questionBlocks.length;
  const noteCount = currentDocument.blocks.filter((block) => block.kind === 'note').length;
  const currentPath = getCurrentPathEntry();
  const pathProgress = currentPath ? getProgressSummary(currentPath.questionStudyIds) : null;
  const documentProgress = getProgressSummary(currentDocument.questionStudyIds);

  elements.documentPath.textContent = currentPath ? `${currentPath.pathTitle} path` : currentDocument.path;
  elements.documentTitle.textContent = currentDocument.title;
  elements.documentMeta.textContent = buildDocumentMeta({
    answeredCount,
    questionCount,
    noteCount,
    currentPath,
    pathProgress,
    documentProgress,
  });
  elements.sourceLink.href = buildLocalAppUrl(
    '/source',
    { path: validateLearningDocumentPath(currentDocument.path) },
    { allowedPathnames: ALLOWED_LOCAL_LINK_PATHS },
  );
}

function queuePostEnhancementDocumentFocus(renderRunId, options = {}) {
  const { restoreHighlightedStudyFocus = false } = options;
  if (renderRunId !== documentEnhancementRunId || navigation.getState().view !== 'path') {
    return;
  }

  const hashTarget = normalizeHashFragment(window.location.hash);
  if (hashTarget) {
    void scrollToHashTarget('replace');
    return;
  }

  if (restoreHighlightedStudyFocus && highlightedStudyId) {
    focusBlock(highlightedStudyId);
  }
}

function renderCurrentDocument(options = {}) {
  const { restoreHighlightedStudyFocus = false } = options;
  if (!currentDocument) {
    return;
  }

  closeMermaidViewer({ restoreFocus: false });

  syncCurrentDocumentSummary();

  elements.documentView.replaceChildren();
  const fragment = document.createDocumentFragment();
  const unansweredOnly = elements.unansweredOnly.checked;
  const completedNotesOnly = elements.completedNotesOnly.checked;
  const blockAnchorTargets = new Map(
    buildBlockAnchorTargets(currentDocument.blocks).map((anchorTarget) => [anchorTarget.studyId, anchorTarget]),
  );
  const displayGroups = groupBlocksForDisplay(currentDocument.blocks);

  displayGroups.forEach((group) => {
    const block = group.block;
    if (!block) {
      return;
    }

    if (group.kind === 'question') {
      if (!shouldIncludeBlockForDisplay(block, {
        showUnansweredOnly: unansweredOnly,
        isAnswered,
      })) {
        return;
      }

      const blockElement = renderQuestionBlock(block, {
        mode: 'path',
        choiceSeed: uiChoiceSessionSeed,
      });
      appendBlockWithAnchors(fragment, blockElement, blockAnchorTargets.get(block.studyId));
      return;
    }

    if (!shouldIncludeBlockForDisplay(block, {
      showCompletedNotesOnly: completedNotesOnly,
      isNoteDone: (studyId) => isNoteDone(appState, studyId),
    })) {
      return;
    }

    const blockElement = renderNoteBlock(block);
    appendBlockWithAnchors(fragment, blockElement, blockAnchorTargets.get(block.studyId));
  });

  elements.documentView.append(fragment);
  setDocumentStatus('');
  const renderRunId = ++documentEnhancementRunId;
  const shouldRestoreFocus = restoreHighlightedStudyFocus || Boolean(normalizeHashFragment(window.location.hash));
  const enhancementPromise = enhanceRenderedContent(elements.documentView);
  if (shouldRestoreFocus) {
    void enhancementPromise
      .catch((error) => {
        console.warn('Failed to finish rendered-content enhancement before restoring focus.', error);
      })
      .then(() => {
        queuePostEnhancementDocumentFocus(renderRunId, {
          restoreHighlightedStudyFocus,
        });
      });
  }

  return enhancementPromise;
}

function buildDocumentMeta({answeredCount, questionCount, noteCount, currentPath, pathProgress, documentProgress}) {
  const segments = [];
  segments.push(`${answeredCount}/${questionCount} answered in document`);

  if (currentPath && pathProgress) {
    segments.push(`${pathProgress.answered}/${pathProgress.total} answered in ${currentPath.pathTitle}`);
  } else if (documentProgress.total > 0) {
    segments.push(`${documentProgress.percent}% complete`);
  }

  segments.push(`${noteCount} note sections`);
  return segments.join(' · ');
}

function renderQuestionBlock(block, options = {}) {
  const {
    choiceSeed = uiChoiceSessionSeed,
    sourceDocumentTitle = null,
  } = options;
  const article = document.createElement('article');
  article.className = 'content-card question-card';
  article.dataset.studyId = block.studyId;
  syncQuestionCardState(article, block.studyId);

  const header = document.createElement('header');
  header.className = 'card-header';

  const identity = document.createElement('div');
  identity.className = 'question-identity';

  const number = document.createElement('p');
  number.className = 'question-number';
  number.textContent = getQuestionDisplayLabel(block.sourceLabel);
  number.setAttribute('aria-label', `Question ${block.sourceLabel}`);
  if (number.textContent !== block.sourceLabel) {
    number.title = block.sourceLabel;
  }

  const headerInfo = document.createElement('div');
  headerInfo.className = 'question-header-copy';
  const title = document.createElement('p');
  title.className = 'question-title markdown-block';
  replaceElementContentWithSanitizedHtml(title, renderInlineMarkdown(block.question));
  headerInfo.append(title);

  const section = document.createElement('p');
  section.className = 'section-path';
  const sectionSegments = [];
  if (sourceDocumentTitle) {
    sectionSegments.push(sourceDocumentTitle);
  }
  if (block.sectionPath.length) {
    sectionSegments.push(...block.sectionPath);
  }
  section.textContent = sectionSegments.length ? sectionSegments.join(' → ') : 'Overview';
  headerInfo.append(section);

  identity.append(number, headerInfo);

  const actions = document.createElement('div');
  actions.className = 'card-actions';

  const revealButton = document.createElement('button');
  revealButton.type = 'button';
  actions.append(revealButton);

  const isMultipleChoice = supportsChoiceSelection(block);
  const choicePresentation = isMultipleChoice
    ? buildChoicePresentation({
      studyId: block.studyId,
      seed: choiceSeed,
      choices: block.choices,
      correctAnswer: block.correctAnswer,
      answerMarkdown: block.answerMarkdown,
    })
    : null;
  if (!isMultipleChoice) {
    const answeredButton = document.createElement('button');
    answeredButton.type = 'button';
    answeredButton.className = 'button-secondary';
    answeredButton.textContent = isAnswered(block.studyId) ? 'Marked answered' : 'Mark answered';
    answeredButton.addEventListener('click', () => {
      toggleAnswered(block.studyId);
      refreshSidebarView();
      rerenderActiveStudyView();
      focusBlock(block.studyId);
    });
    actions.append(answeredButton);
  }
  header.append(identity, actions);
  article.append(header);

  if (block.promptMarkdown) {
    const promptContainer = document.createElement('div');
    promptContainer.className = 'markdown-block prompt-block';
    appendRenderedMarkdown(promptContainer, block.promptMarkdown);
    article.append(promptContainer);
  }

  const answerContainer = document.createElement('section');
  answerContainer.className = 'answer-panel';
  answerContainer.hidden = !isRevealed(block.studyId);

  if (block.correctAnswer) {
    const correctAnswer = document.createElement('p');
    correctAnswer.className = 'correct-answer';
    correctAnswer.textContent = `Correct answer: ${choicePresentation?.correctDisplayKey || block.correctAnswer}`;
    answerContainer.append(correctAnswer);
  }

  if (block.answerMarkdown) {
    const answerBody = document.createElement('div');
    answerBody.className = 'markdown-block';
    appendRenderedMarkdown(answerBody, choicePresentation?.remappedAnswerMarkdown || block.answerMarkdown);
    answerContainer.append(answerBody);
  }

  const answerToggleController = createQuestionAnswerToggleController({
    studyId: block.studyId,
    revealButton,
    answerContainer,
    isRevealed,
    setRevealed,
    focusBlock,
  });

  if (isMultipleChoice) {
    article.append(renderMultipleChoicePanel(block, {
      questionCard: article,
      answerToggleController,
      choicePresentation,
    }));
  }

  article.append(answerContainer);

  return article;
}

function renderMultipleChoicePanel(block, options = {}) {
  const {
    questionCard = null,
    answerToggleController = null,
    choicePresentation = null,
  } = options;
  const section = document.createElement('section');
  section.className = 'choice-panel';

  const choicesHeading = document.createElement('p');
  choicesHeading.className = 'choice-heading';
  choicesHeading.textContent = 'Choose an answer';
  section.append(choicesHeading);

  const response = getQuestionResponse(block.studyId);
  const form = document.createElement('div');
  form.className = 'choice-list';
  const inputs = [];

  const displayChoices = choicePresentation?.displayChoices || block.choices.map((choice) => ({
    canonicalKey: choice.key,
    displayKey: choice.key,
    markdown: choice.markdown,
  }));

  displayChoices.forEach((choice) => {
    const label = document.createElement('label');
    label.className = 'choice-option';

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `choice-${block.studyId}`;
    input.value = choice.canonicalKey;
    input.checked = response?.selectedChoice === choice.canonicalKey;

    const badge = document.createElement('span');
    badge.className = 'choice-key';
    badge.textContent = choice.displayKey;

    const content = document.createElement('div');
    content.className = 'choice-markdown markdown-block';
    appendRenderedMarkdown(content, choice.markdown);

    label.append(input, badge, content);
    form.append(label);
    inputs.push(input);
  });

  section.append(form);

  const controls = document.createElement('div');
  controls.className = 'choice-actions';

  const checkButton = document.createElement('button');
  checkButton.type = 'button';
  checkButton.textContent = response?.checked ? 'Check again' : 'Check answer';
  controls.append(checkButton);

  const clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.className = 'button-secondary';
  clearButton.textContent = 'Clear choice';
  controls.append(clearButton);

  section.append(controls);

  createMultipleChoiceController({
    studyId: block.studyId,
    correctAnswer: block.correctAnswer,
    inputs,
    section,
    checkButton,
    clearButton,
    getQuestionResponse,
    setQuestionResponse,
    clearQuestionResponse,
    setRevealed,
    answerToggleController,
    syncQuestionCardState: () => syncQuestionCardState(questionCard, block.studyId),
    syncProgress: () => {
      syncActiveStudyProgress();
    },
    focusBlock,
    buildCheckedFeedback: ({ response: nextResponse }) => buildChoiceFeedback(block, nextResponse, choicePresentation),
  });

  return section;
}

function syncQuestionCardState(questionCard, studyId) {
  if (!questionCard) {
    return;
  }

  const response = getQuestionResponse(studyId);
  questionCard.classList.toggle('is-answered', isAnswered(studyId));
  questionCard.classList.toggle('is-correct', response?.checked === true && response?.isCorrect === true);
  questionCard.classList.toggle('is-incorrect', response?.checked === true && response?.isCorrect === false);
}

function getChoiceDisplayLabel(choicePresentation, canonicalKey) {
  return choicePresentation?.canonicalToDisplay?.[canonicalKey] || canonicalKey;
}

function syncActiveStudyProgress() {
  if (navigation.getState().view === 'exam') {
    syncExamSummary();
    return;
  }

  syncCurrentDocumentSummary();
  refreshSidebarView();
}

function buildChoiceFeedback(block, response, choicePresentation = null) {
  if (response?.checked !== true || !response?.selectedChoice) {
    return null;
  }

  const selectedChoiceLabel = getChoiceDisplayLabel(choicePresentation, response.selectedChoice);
  const correctChoiceLabel = choicePresentation?.correctDisplayKey || block.correctAnswer;
  const feedback = document.createElement('p');
  feedback.className = 'quiz-feedback';
  if (response.isCorrect) {
    feedback.classList.add('is-correct');
    feedback.textContent = `Correct — option ${selectedChoiceLabel} is the right answer.`;
  } else {
    feedback.classList.add('is-incorrect');
    feedback.textContent = `Incorrect — you chose ${selectedChoiceLabel}, but the correct answer is ${correctChoiceLabel}.`;
  }
  return feedback;
}

function getQuestionDisplayLabel(sourceLabel) {
  const normalizedLabel = String(sourceLabel || '').trim();
  const compactLabelMatch = QUESTION_DISPLAY_LABEL_RE.exec(normalizedLabel);
  return compactLabelMatch ? compactLabelMatch[0] : normalizedLabel;
}

function getSelectedChoice(studyId, formElement) {
  const stored = getQuestionResponse(studyId);
  if (stored?.selectedChoice) {
    return stored.selectedChoice;
  }

  const checked = formElement.querySelector('input[type="radio"]:checked');
  return checked?.value || null;
}

function supportsChoiceSelection(block) {
  return Array.isArray(block.choices) && block.choices.length > 0 && Boolean(block.correctAnswer);
}

function renderNoteBlock(block) {
  const article = document.createElement('article');
  article.className = 'content-card note-card';
  article.dataset.studyId = block.studyId;
  if (isNoteDone(appState, block.studyId)) {
    article.classList.add('is-done');
  }

  const header = createNoteSectionHeader(block, {
    eyebrowText: 'Note section',
    headingLevel: 3,
    tagName: 'header',
  });

  const body = document.createElement('div');
  body.className = 'markdown-block note-body';
  if (isPathTopicsOverviewNote(block)) {
    body.classList.add('topic-progress-body');
    body.dataset.topicProgressPathId = currentDocument.pathId;
  }
  appendRenderedMarkdown(body, block.contentMarkdown);

  article.append(header, body);
  return article;
}

function isPathTopicsOverviewNote(block) {
  if (!currentDocument?.pathId || currentDocumentPath !== `${currentDocument.pathId}/README.md`) {
    return false;
  }

  return isPathTopicListSectionTitle(block?.title);
}

function createNoteSectionHeader(block, options = {}) {
  const {
    eyebrowText = 'Note section',
    headingLevel = 3,
    tagName = 'div',
  } = options;

  const header = document.createElement(tagName);
  if (tagName === 'header') {
    header.className = 'card-header note-section-header';
  } else {
    header.className = 'note-section-header';
  }

  const copy = document.createElement('div');
  copy.className = 'note-section-copy';
  appendNoteHeaderContent(copy, block, {
    eyebrowText,
    headingLevel,
  });

  header.append(copy, createNoteDoneActions(block.studyId));
  return header;
}

function createNoteDoneActions(studyId) {
  const actions = document.createElement('div');
  actions.className = 'card-actions note-actions';

  const doneButton = document.createElement('button');
  doneButton.type = 'button';
  doneButton.className = 'button-secondary';
  doneButton.textContent = isNoteDone(appState, studyId) ? 'Undo done' : 'Mark done';
  doneButton.addEventListener('click', () => {
    const nextState = toggleNoteDoneInState(appState, studyId);
    overwriteAppState(nextState);
    saveState();
    renderCurrentDocument();
    focusBlock(studyId);
  });

  actions.append(doneButton);
  return actions;
}

function appendNoteHeaderContent(container, block, options = {}) {
  const { eyebrowText = 'Note section', headingLevel = 3 } = options;
  if (eyebrowText) {
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = eyebrowText;
    container.append(eyebrow);
  }

  const title = document.createElement(`h${headingLevel}`);
  title.textContent = block.title;
  container.append(title);

  const pathLabel = formatNoteSectionPath(block);
  if (pathLabel) {
    const section = document.createElement('p');
    section.className = 'section-path';
    section.textContent = pathLabel;
    container.append(section);
  }
}

function appendBlockWithAnchors(fragment, blockElement, anchorTarget) {
  const ids = anchorTarget?.ids || [];
  if (!ids.length) {
    fragment.append(blockElement);
    return;
  }

  const primaryId = anchorTarget.primaryId || ids[ids.length - 1] || null;
  ids
    .filter((anchorId) => anchorId && anchorId !== primaryId)
    .forEach((anchorId) => {
      const marker = document.createElement('div');
      marker.id = anchorId;
      marker.className = 'section-anchor-marker';
      if (blockElement.dataset.studyId) {
        marker.dataset.anchorTargetStudyId = blockElement.dataset.studyId;
      }
      fragment.append(marker);
    });

  if (primaryId) {
    blockElement.id = primaryId;
  }
  fragment.append(blockElement);
}

function renderLibraryList(entries, options = {}) {
  const { mode = 'library', query = '' } = options;
  elements.libraryList.replaceChildren();
  elements.libraryStatus.textContent = '';

  elements.libraryTitle.textContent = mode === 'search' ? 'Search results' : 'Documents';
  elements.libraryCount.textContent = String(entries.length);

  if (!entries.length) {
    setLibraryStatus(mode === 'search' ? `No matches for “${query}”.` : 'No documents found.');
    return;
  }

  const fragment = document.createDocumentFragment();
  entries.forEach((entry) => {
    const item = elements.libraryItemTemplate.content.firstElementChild.cloneNode(true);
    const button = item.querySelector('.library-item');
    const title = item.querySelector('.library-item-title');
    const meta = item.querySelector('.library-item-meta');

    const itemTitle = entry.title || entry.path;
    button.dataset.path = entry.path;
    title.textContent = itemTitle;
    meta.textContent = buildLibraryItemMeta(entry);
    syncLibraryItemProgress(button, entry.questionStudyIds);

    if (entry.path === currentDocumentPath) {
      button.classList.add('is-active');
    }

    button.addEventListener('click', async () => {
      await openDocument(entry.path, entry.studyId || null, {
        pathId: resolvePathIdForDocument(pathEntries, entry.path, entry.pathId || getCurrentSelectedPathId()),
      });
    });

    fragment.append(item);
  });

  elements.libraryList.append(fragment);
  updateActiveLibraryItem();
}

function renderPathList(paths) {
  const selectedPathEntries = getSidebarPathEntries(paths, getCurrentSelectedPathId());
  elements.libraryList.replaceChildren();
  elements.libraryStatus.textContent = '';
  elements.libraryTitle.textContent = selectedPathEntries[0]?.pathTitle || 'Documents';
  elements.libraryCount.textContent = String(selectedPathEntries[0]?.documents?.length || 0);

  if (!selectedPathEntries.length) {
    setLibraryStatus('Choose a path from the overview to start studying.');
    return;
  }

  const fragment = document.createDocumentFragment();
  fragment.append(renderPathGroup(selectedPathEntries[0]));

  elements.libraryList.append(fragment);
  updateActiveLibraryItem();
}

function renderRootOverview() {
  elements.rootOverview.hidden = false;
  elements.rootOverviewGrid.replaceChildren();
  elements.examOverviewGrid?.replaceChildren();
  elements.libraryList.replaceChildren();
  elements.libraryStatus.textContent = '';
  elements.libraryTitle.textContent = 'Paths';
  elements.libraryCount.textContent = String(pathEntries.length);

  const availableExamCount = renderExamOverview();

  if (!pathEntries.length && availableExamCount === 0) {
    setLibraryStatus('No learning paths or practice exams found.');
    return;
  }

  const fragment = document.createDocumentFragment();
  pathEntries.forEach((pathEntry) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'root-overview-tile';
    tile.dataset.pathId = pathEntry.pathId;

    const iconFrame = document.createElement('span');
    iconFrame.className = 'root-overview-icon-frame';

    const icon = document.createElement('img');
    icon.className = 'root-overview-icon';
    icon.alt = '';
    icon.src = getPathIconDataUri(pathEntry.pathId, {
      title: pathEntry.pathTitle,
      icon: pathEntry.pathIcon,
    });
    icon.width = 96;
    icon.height = 96;
    icon.decoding = 'async';
    iconFrame.append(icon);

    const title = document.createElement('span');
    title.className = 'root-overview-title';
    title.textContent = pathEntry.pathTitle;

    const badge = document.createElement('span');
    badge.className = 'root-overview-progress';
    const progress = getProgressSummary(pathEntry.questionStudyIds);
    badge.textContent = `${progress.answered}/${progress.total} answered · ${pathEntry.documentCount} module${pathEntry.documentCount === 1 ? '' : 's'}`;

    const landingDocumentPath = getPathLandingDocumentPath(pathEntry);
    tile.disabled = !landingDocumentPath;
    tile.setAttribute(
      'aria-label',
      `${pathEntry.pathTitle}. ${progress.answered} of ${progress.total} answered across ${pathEntry.documentCount} module${pathEntry.documentCount === 1 ? '' : 's'}.`,
    );
    tile.addEventListener('click', async () => {
      if (!landingDocumentPath) {
        return;
      }
      await openDocument(landingDocumentPath, null, { pathId: pathEntry.pathId });
    });

    tile.append(iconFrame, title, badge);
    fragment.append(tile);
  });

  elements.rootOverviewGrid.append(fragment);
}

function renderExamOverview() {
  if (!elements.examOverview || !elements.examOverviewGrid) {
    return 0;
  }

  const entries = Array.isArray(examEntries) ? examEntries : [];
  elements.examOverview.hidden = entries.length === 0;
  if (!entries.length) {
    return 0;
  }

  const fragment = document.createDocumentFragment();
  entries.forEach((examEntry) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'exam-overview-card';
    card.dataset.examId = examEntry.examId;

    const title = document.createElement('h4');
    title.textContent = examEntry.title;

    const description = document.createElement('p');
    description.className = 'exam-overview-description';
    description.textContent = examEntry.description;

    const meta = document.createElement('p');
    meta.className = 'exam-overview-meta';
    meta.textContent = `${examEntry.sessionQuestionCount} questions per session · ${examEntry.questionCount} available questions`;

    const activeSession = appState.activeExamSession?.examId === examEntry.examId
      ? appState.activeExamSession
      : null;
    const status = document.createElement('p');
    status.className = 'exam-overview-status';
    status.textContent = buildExamOverviewStatusText(activeSession);

    card.setAttribute('aria-label', `${examEntry.title}. ${status.textContent}. ${meta.textContent}.`);
    card.addEventListener('click', async () => {
      await openExam(examEntry.examId, { historyMode: 'push' });
    });

    card.append(title, description, meta, status);
    fragment.append(card);
  });

  elements.examOverviewGrid.append(fragment);
  return entries.length;
}

function findExamEntry(examId) {
  const normalizedExamId = String(examId || '').trim();
  return examEntries.find((entry) => entry.examId === normalizedExamId) || null;
}

function buildExamQuestionEntries(examEntry, sourceDocuments = []) {
  return (Array.isArray(sourceDocuments) ? sourceDocuments : []).flatMap((document) => (
    document.blocks
      .filter((block) => block.kind === 'question')
      .map((block) => ({
        examId: examEntry.examId,
        studyId: block.studyId,
        block,
        documentPath: document.path,
        documentTitle: document.title,
        pathId: document.pathId,
        pathTitle: document.pathTitle,
        groupKey: document.path,
      }))
  ));
}

async function loadExamQuestionBank(examEntry) {
  const cachedEntries = examQuestionBankCache.get(examEntry.examId);
  if (cachedEntries) {
    return cachedEntries;
  }

  const sourceDocuments = await Promise.all(
    (examEntry.sourceDocuments || []).map((documentEntry) => fetchJson(buildLocalAppUrl('/api/document', {
      path: validateLearningDocumentPath(documentEntry.path),
    }))),
  );
  const questionEntries = buildExamQuestionEntries(examEntry, sourceDocuments);
  examQuestionBankCache.set(examEntry.examId, questionEntries);
  return questionEntries;
}

function getActiveExamSession() {
  return activeExamContext?.session || appState.activeExamSession || null;
}

function getActiveExamSummary() {
  return buildExamSummary({
    session: getActiveExamSession(),
    questionEntries: activeExamContext?.questionEntries || [],
    questionResponses: appState.responses,
  });
}

function getExamViewMode() {
  if (activeExamContext?.viewMode === 'summary') {
    return 'summary';
  }

  const session = getActiveExamSession();
  return session?.isFinished ? 'summary' : 'question';
}

function getCurrentExamQuestionEntry() {
  const session = activeExamContext?.session;
  if (!session || !activeExamContext?.questionById) {
    return null;
  }

  return activeExamContext.questionById.get(session.questionStudyIds[session.currentIndex]) || null;
}

function buildExamOverviewStatusText(activeSession) {
  if (!activeSession) {
    return 'Start a new mixed unanswered-question session';
  }

  if (activeSession.isFinished) {
    const completedQuestionCount = activeSession.questionStudyIds.length;
    return `Review finished summary · ${completedQuestionCount} question${completedQuestionCount === 1 ? '' : 's'} completed`;
  }

  const currentQuestionNumber = Math.min(activeSession.currentIndex + 1, activeSession.questionStudyIds.length);
  return `Resume current session · question ${currentQuestionNumber} of ${activeSession.questionStudyIds.length}`;
}

function resolveExamSession(examEntry, questionEntries, options = {}) {
  const { restart = false } = options;
  if (!restart) {
    const restoredSession = reconcileExamSession({
      examId: examEntry.examId,
      questionEntries,
      session: appState.activeExamSession,
    });
    if (restoredSession) {
      return {
        session: restoredSession,
        reducedSession: false,
      };
    }
  }

  const nextSession = buildExamSession({
    examId: examEntry.examId,
    sessionSeed: buildRandomSessionSeed(),
    questionLimit: examEntry.sessionQuestionCount,
    questionEntries,
    isAnswered,
  });
  const session = nextSession.questionStudyIds.length > 0 ? nextSession : null;

  return {
    session,
    reducedSession: Boolean(session && session.questionStudyIds.length < examEntry.sessionQuestionCount),
  };
}

function createActiveExamContext(examEntry, questionEntries, session, reducedSession) {
  return {
    examEntry,
    questionEntries,
    questionById: new Map(questionEntries.map((entry) => [entry.studyId, entry])),
    availableQuestionCount: countAvailableExamQuestions(questionEntries, isAnswered),
    reducedSession,
    session,
    viewMode: session?.isFinished ? 'summary' : 'question',
  };
}

function persistActiveExamSession(session) {
  const nextState = session
    ? setActiveExamSessionInState(appState, session)
    : clearActiveExamSessionInState(appState);
  overwriteAppState(nextState);
  saveState();
}

function buildOpenExamStatusMessage(session, reducedSession) {
  if (!session) {
    return 'No unanswered questions are currently available for this exam. Clear some answers or keep studying in the path view.';
  }

  if (!reducedSession) {
    return '';
  }

  const questionCount = session.questionStudyIds.length;
  return `Starting a shorter session because only ${questionCount} unanswered question${questionCount === 1 ? '' : 's'} are currently available.`;
}

async function openExam(examId, options = {}) {
  const {
    restart = false,
    historyMode = 'push',
    suppressStatus = false,
  } = options;
  const examEntry = findExamEntry(examId);
  if (!examEntry) {
    throw new Error(`Practice exam not found: ${examId}`);
  }

  currentDocument = null;
  currentDocumentPath = null;
  highlightedStudyId = null;
  navigation.enterExam(examEntry.examId);
  syncNavigationView();

  if (!suppressStatus) {
    setExamStatus('Loading practice exam...');
  }

  const questionEntries = await loadExamQuestionBank(examEntry);
  const { session, reducedSession } = resolveExamSession(examEntry, questionEntries, { restart });

  activeExamContext = createActiveExamContext(examEntry, questionEntries, session, reducedSession);
  persistActiveExamSession(session);

  if (!suppressStatus) {
    setExamStatus(buildOpenExamStatusMessage(session, reducedSession));
  }

  syncBrowserHistory(createCurrentRouteState({
    view: 'exam',
    selectedExamId: examEntry.examId,
  }), historyMode);
  renderExamView();
  syncNavigationView();
}

function syncExamSummary() {
  const examEntry = activeExamContext?.examEntry || null;
  const session = getActiveExamSession();
  const examSummary = getActiveExamSummary();
  const currentQuestionEntry = getCurrentExamQuestionEntry();
  const totalQuestions = examSummary.totalQuestions;
  const currentPosition = totalQuestions > 0 ? session.currentIndex + 1 : 0;
  const answeredCount = examSummary.answeredCount;
  const isFinished = Boolean(session?.isFinished);
  const isLastQuestion = Boolean(session && totalQuestions > 0 && session.currentIndex >= totalQuestions - 1);
  const isSummaryView = getExamViewMode() === 'summary';

  elements.examTitle.textContent = examEntry?.title || 'Practice exam';
  if (!examEntry) {
    elements.examMeta.textContent = 'Choose a practice exam to begin.';
  } else if (isFinished) {
    elements.examMeta.textContent = `Finished · ${examSummary.correctCount}/${totalQuestions} correct · ${examSummary.incorrectCount} incorrect · ${examSummary.unansweredCount} unanswered · ${examSummary.accuracyPercent}% score`;
  } else if (isSummaryView) {
    elements.examMeta.textContent = `Summary preview · ${examSummary.answeredCount}/${totalQuestions} answered · ${examSummary.correctCount} correct · ${examSummary.incorrectCount} incorrect`;
  } else if (!session || !currentQuestionEntry) {
    elements.examMeta.textContent = examEntry.description;
  } else {
    elements.examMeta.textContent = `Question ${currentPosition} of ${totalQuestions} · ${answeredCount} answered · ${currentQuestionEntry.documentTitle}`;
  }

  let progressPercent = 0;
  if (isFinished) {
    progressPercent = 100;
  } else if (totalQuestions > 0) {
    progressPercent = Math.round((currentPosition / totalQuestions) * 100);
  }
  elements.examProgressBar.value = progressPercent;
  elements.examProgressBar.textContent = `${progressPercent}%`;
  elements.examProgressFill.style.width = `${progressPercent}%`;
  elements.examPreviousButton.disabled = !session || session.currentIndex <= 0;
  elements.examNextButton.disabled = !session || isFinished;
  elements.examNextButton.textContent = isLastQuestion ? 'Finish exam' : 'Next question';
  elements.examRestartButton.disabled = !examEntry;
  elements.examNavigation.hidden = !session || isFinished || isSummaryView;
  elements.examSummaryToggleButton.hidden = !session || isFinished;
  elements.examSummaryToggleButton.textContent = isSummaryView ? 'Back to question' : 'Go to summary';
}

function buildExamSummaryStat(label, value, accentClassName = '') {
  const item = document.createElement('li');
  item.className = 'exam-summary-stat';
  if (accentClassName) {
    item.classList.add(accentClassName);
  }

  const valueElement = document.createElement('span');
  valueElement.className = 'exam-summary-stat-value';
  valueElement.textContent = String(value);

  const labelElement = document.createElement('span');
  labelElement.className = 'exam-summary-stat-label';
  labelElement.textContent = label;

  item.append(valueElement, labelElement);
  return item;
}

function reopenFinishedExamQuestion(studyId) {
  const session = getActiveExamSession();
  if (!session) {
    return;
  }

  const nextIndex = session.questionStudyIds.indexOf(studyId);
  if (nextIndex === -1) {
    return;
  }

  const nextState = setActiveExamSessionFinishedInState(
    setActiveExamSessionCurrentIndexInState(appState, nextIndex),
    false,
  );
  overwriteAppState(nextState);
  saveState({ remote: false });
  activeExamContext = {
    ...activeExamContext,
    session: appState.activeExamSession,
    viewMode: 'question',
  };
  renderExamView();
  focusBlock(studyId);
}

function toggleExamSummaryView() {
  const session = getActiveExamSession();
  if (!session || session.isFinished) {
    return;
  }

  activeExamContext = {
    ...activeExamContext,
    viewMode: getExamViewMode() === 'summary' ? 'question' : 'summary',
  };
  renderExamView();
  if (activeExamContext.viewMode === 'question') {
    focusBlock(session.questionStudyIds[session.currentIndex]);
    return;
  }

  elements.examShell?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearExamSummaryQuestionResults(targetStatuses = []) {
  const examSummary = getActiveExamSummary();
  const statusSet = new Set((Array.isArray(targetStatuses) ? targetStatuses : []).map((status) => String(status || '').trim()));
  const targetStudyIds = examSummary.reviewEntries
    .filter((entry) => statusSet.has(entry.status))
    .map((entry) => entry.studyId);

  if (!targetStudyIds.length) {
    return;
  }

  overwriteAppState(clearProgressForStudyIds(appState, targetStudyIds));
  activeExamContext = {
    ...activeExamContext,
    session: appState.activeExamSession,
  };
  saveState();
  renderExamView();
}

function renderExamSummaryView() {
  const examEntry = activeExamContext?.examEntry || null;
  const examSummary = getActiveExamSummary();
  const summaryCard = document.createElement('article');
  summaryCard.className = 'content-card exam-summary-card';

  const header = document.createElement('header');
  header.className = 'exam-summary-header';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'Exam summary';

  const title = document.createElement('h3');
  title.textContent = examEntry?.title || 'Practice exam summary';

  const copy = document.createElement('p');
  copy.className = 'toolbar-meta';
  copy.textContent = `You finished ${examSummary.totalQuestions} question${examSummary.totalQuestions === 1 ? '' : 's'} with ${examSummary.correctCount} correct answer${examSummary.correctCount === 1 ? '' : 's'} and ${examSummary.unansweredCount} unanswered.`;

  header.append(eyebrow, title, copy);
  summaryCard.append(header);

  const actionBar = document.createElement('div');
  actionBar.className = 'exam-summary-actions';

  const clearAnsweredButton = document.createElement('button');
  clearAnsweredButton.type = 'button';
  clearAnsweredButton.className = 'button-secondary';
  clearAnsweredButton.textContent = 'Clear all answered questions';
  clearAnsweredButton.disabled = examSummary.answeredCount === 0;
  clearAnsweredButton.addEventListener('click', () => {
    clearExamSummaryQuestionResults(['correct', 'incorrect']);
  });

  const clearIncorrectButton = document.createElement('button');
  clearIncorrectButton.type = 'button';
  clearIncorrectButton.className = 'button-secondary';
  clearIncorrectButton.textContent = 'Clear all incorrectly answered questions';
  clearIncorrectButton.disabled = examSummary.incorrectCount === 0;
  clearIncorrectButton.addEventListener('click', () => {
    clearExamSummaryQuestionResults(['incorrect']);
  });

  actionBar.append(clearAnsweredButton, clearIncorrectButton);
  summaryCard.append(actionBar);

  const statsList = document.createElement('ul');
  statsList.className = 'exam-summary-stats';
  statsList.append(
    buildExamSummaryStat('Total questions', examSummary.totalQuestions),
    buildExamSummaryStat('Answered', examSummary.answeredCount),
    buildExamSummaryStat('Correct', examSummary.correctCount, 'is-correct'),
    buildExamSummaryStat('Incorrect', examSummary.incorrectCount, 'is-incorrect'),
    buildExamSummaryStat('Unanswered', examSummary.unansweredCount),
    buildExamSummaryStat('Score', `${examSummary.accuracyPercent}%`, 'is-score'),
  );
  summaryCard.append(statsList);

  const reviewTitle = document.createElement('h4');
  reviewTitle.className = 'exam-review-title';
  reviewTitle.textContent = 'Question review';
  summaryCard.append(reviewTitle);

  const reviewList = document.createElement('ol');
  reviewList.className = 'exam-review-list';
  examSummary.reviewEntries.forEach((entry) => {
    const item = document.createElement('li');
    item.className = `exam-review-item is-${entry.status}`;

    const reviewButton = document.createElement('button');
    reviewButton.type = 'button';
    reviewButton.className = 'exam-review-link button-secondary';

    const questionTitle = document.createElement('p');
    questionTitle.className = 'exam-review-question';
    questionTitle.textContent = `${entry.sourceLabel || '?'} · ${entry.question}`;

    const meta = document.createElement('p');
    meta.className = 'exam-review-meta';
    const statusText = buildExamReviewStatusText(entry);
    meta.textContent = `${entry.documentTitle} · ${statusText}`;

    reviewButton.setAttribute('aria-label', `${entry.question}. ${statusText}. Open this exam question.`);
    reviewButton.addEventListener('click', () => {
      reopenFinishedExamQuestion(entry.studyId);
    });

    reviewButton.append(questionTitle, meta);
    item.append(reviewButton);
    reviewList.append(item);
  });
  summaryCard.append(reviewList);

  elements.examView.append(summaryCard);
}

function renderExamView() {
  if (!elements.examView) {
    return;
  }

  closeMermaidViewer({ restoreFocus: false });
  elements.examView.replaceChildren();
  const session = getActiveExamSession();
  const isSummaryView = getExamViewMode() === 'summary';

  if (session?.isFinished || isSummaryView) {
    renderExamSummaryView();
    syncExamSummary();
    void enhanceRenderedContent(elements.examView);
    return;
  }

  const currentQuestionEntry = getCurrentExamQuestionEntry();

  if (!currentQuestionEntry) {
    const emptyState = document.createElement('p');
    emptyState.className = 'exam-empty-state';
    emptyState.textContent = activeExamContext?.examEntry
      ? 'No unanswered questions are currently available for this exam. Clear some answers or keep studying in the path view.'
      : 'Choose a practice exam to begin.';
    elements.examView.append(emptyState);
    syncExamSummary();
    void enhanceRenderedContent(elements.examView);
    return;
  }

  currentDocumentPath = currentQuestionEntry.documentPath;
  const questionCard = renderQuestionBlock(currentQuestionEntry.block, {
    choiceSeed: activeExamContext.session.sessionSeed,
    sourceDocumentTitle: currentQuestionEntry.documentTitle,
  });
  elements.examView.append(questionCard);
  syncExamSummary();
  void enhanceRenderedContent(elements.examView);
}

async function finishActiveExamSession() {
  const session = getActiveExamSession();
  if (!session || session.isFinished) {
    return;
  }

  const finalizedResponses = buildFinishedExamResponses({
    session,
    questionEntries: activeExamContext?.questionEntries || [],
    questionResponses: appState.responses,
  });
  const responseFinalizedState = normalizeProgressState({
    ...appState,
    responses: finalizedResponses,
  });

  overwriteAppState(setActiveExamSessionFinishedInState(responseFinalizedState, true));
  saveState();
  activeExamContext = {
    ...activeExamContext,
    session: appState.activeExamSession,
    viewMode: 'summary',
  };
  renderExamView();
  elements.examShell?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  if (progressSync.remoteAvailable && progressSync.allowRemoteWrites) {
    try {
      await progressSync.saveQueue;
    } catch {
      // `queueRemoteStateSave` already toggles the fallback flags and logs the failure.
    }
  }
}

async function handleExamNextAction() {
  const session = getActiveExamSession();
  if (!session || session.isFinished) {
    return;
  }

  if (session.currentIndex >= session.questionStudyIds.length - 1) {
    await finishActiveExamSession();
    return;
  }

  navigateExamSession(1);
}

function navigateExamSession(offset) {
  const session = getActiveExamSession();
  if (!session || session.isFinished) {
    return;
  }

  const nextIndex = Math.min(
    Math.max(session.currentIndex + Number(offset || 0), 0),
    session.questionStudyIds.length - 1,
  );
  if (nextIndex === session.currentIndex) {
    return;
  }

  overwriteAppState(setActiveExamSessionCurrentIndexInState(appState, nextIndex));
  saveState({ remote: false });
  activeExamContext = {
    ...activeExamContext,
    session: appState.activeExamSession,
  };
  renderExamView();
  focusBlock(appState.activeExamSession.questionStudyIds[nextIndex]);
}

function showRootOverview(options = {}) {
  const { historyMode = 'push' } = options;
  currentSearchQuery = '';
  currentSearchResults = [];
  currentDocument = null;
  currentDocumentPath = null;
  highlightedStudyId = null;
  activeExamContext = null;
  appState.lastDocumentPath = null;
  appState.lastFocusStudyId = null;
  appState.lastPathId = null;
  elements.searchInput.value = '';
  elements.documentView.replaceChildren();
  elements.examView.replaceChildren();
  elements.documentPath.textContent = 'No document selected';
  elements.documentTitle.textContent = 'Select a learning document';
  elements.documentMeta.textContent = 'The app will load questions and notes on demand.';
  saveState();
  navigation.goToRoot();
  syncNavigationView();
  renderRootOverview();
  syncBrowserHistory(createRouteState({ view: 'root' }), historyMode);
  setDocumentStatus('');
  setExamStatus('');
}

function syncNavigationView() {
  const view = navigation.getState().view;
  const isPathView = view === 'path';
  const isExamView = view === 'exam';
  const isRootView = view === 'root';
  const shouldSidebarBeOpen = resolveSidebarOpenStateForView({
    view,
    isMobile: sidebarController?.isMobileView?.() ?? false,
  });
  elements.appShell?.classList.toggle('is-path-view', isPathView);
  elements.appShell?.classList.toggle('is-root-view', isRootView);
  elements.appShell?.classList.toggle('is-exam-view', isExamView);
  elements.sidebarBackdrop?.classList.toggle('is-visible', false);

  elements.sidebar.hidden = !isPathView;
  elements.sidebarToggle.hidden = !isPathView;
  elements.rootOverview.hidden = !isRootView;
  elements.examShell.hidden = !isExamView;
  if (isPathView) {
    elements.contentToolbar.hidden = false;
    elements.documentView.hidden = false;
    elements.backToRootButton.hidden = false;
    elements.clearCurrentProgressButton.hidden = false;
    elements.refreshButton.hidden = false;
    elements.unansweredOnly.parentElement.hidden = false;
    elements.completedNotesOnly.parentElement.hidden = false;
    elements.sourceLink.hidden = false;
    elements.examStatus.hidden = true;
    elements.examView.hidden = true;
    sidebarController?.setOpen(shouldSidebarBeOpen);
  } else {
    elements.contentToolbar.hidden = true;
    elements.documentView.hidden = true;
    elements.documentStatus.hidden = true;
    elements.backToRootButton.hidden = true;
    elements.clearCurrentProgressButton.hidden = true;
    elements.refreshButton.hidden = true;
    elements.unansweredOnly.parentElement.hidden = true;
    elements.completedNotesOnly.parentElement.hidden = true;
    elements.sourceLink.hidden = true;
    elements.examView.hidden = !isExamView;
    elements.examStatus.hidden = !isExamView || !elements.examStatus.textContent;
    sidebarController?.setOpen(shouldSidebarBeOpen);
  }
}

async function restoreRoute(routeState) {
  const nextRoute = createRouteState(routeState);
  if (nextRoute.view === 'exam' && nextRoute.selectedExamId) {
    await openExam(nextRoute.selectedExamId, {
      historyMode: 'skip',
      suppressStatus: true,
    });
    return;
  }

  if (nextRoute.view === 'path' && nextRoute.selectedDocumentPath) {
    await openDocument(nextRoute.selectedDocumentPath, nextRoute.focusStudyId || null, {
      pathId: nextRoute.selectedPathId,
      historyMode: 'skip',
      preserveHash: true,
    });
    return;
  }

  showRootOverview({ historyMode: 'skip' });
}

function renderPathGroup(pathEntry) {
  const item = document.createElement('li');
  item.className = 'path-group';

  const summaryButton = document.createElement('button');
  summaryButton.type = 'button';
  summaryButton.className = 'path-item';
  summaryButton.dataset.pathId = pathEntry.pathId;
  if (currentDocument?.pathId === pathEntry.pathId) {
    summaryButton.classList.add('is-active');
  }

  const summaryHeader = document.createElement('div');
  summaryHeader.className = 'path-summary';

  const title = document.createElement('span');
  title.className = 'path-title';
  title.textContent = pathEntry.pathTitle;

  const progress = getProgressSummary(pathEntry.questionStudyIds);
  const counts = document.createElement('span');
  counts.className = 'path-meta';
  counts.textContent = `${progress.answered}/${progress.total} answered · ${pathEntry.documentCount} module${pathEntry.documentCount === 1 ? '' : 's'}`;

  summaryHeader.append(title, counts);
  summaryButton.append(summaryHeader);

  if (pathEntry.pathDescription) {
    const description = document.createElement('span');
    description.className = 'path-description';
    description.textContent = pathEntry.pathDescription;
    summaryButton.append(description);
  }

  const progressBar = document.createElement('span');
  progressBar.className = 'path-progress-bar';
  const progressFill = document.createElement('span');
  progressFill.className = 'path-progress-fill';
  progressFill.style.width = `${progress.percent}%`;
  progressBar.append(progressFill);
  summaryButton.append(progressBar);

  summaryButton.addEventListener('click', async () => {
    const landingDocumentPath = getPathLandingDocumentPath(pathEntry);
    if (landingDocumentPath) {
      await openDocument(landingDocumentPath, null, { pathId: pathEntry.pathId });
    }
  });

  item.append(summaryButton);

  const documentList = document.createElement('ul');
  documentList.className = 'path-document-list';
  pathEntry.documents.forEach((documentEntry) => {
    documentList.append(renderPathDocumentItem(documentEntry, pathEntry.pathId));
  });

  item.append(documentList);
  return item;
}

function renderPathDocumentItem(documentEntry, pathId) {
  const item = elements.libraryItemTemplate.content.firstElementChild.cloneNode(true);
  const button = item.querySelector('.library-item');
  const title = item.querySelector('.library-item-title');
  const meta = item.querySelector('.library-item-meta');
  const progress = getProgressSummary(documentEntry.questionStudyIds);

  button.classList.add('path-document-item');
  button.dataset.path = documentEntry.path;
  title.textContent = documentEntry.title;
  meta.textContent = `${progress.answered}/${progress.total} answered · ${documentEntry.noteCount} notes`;
  syncLibraryItemProgress(button, documentEntry.questionStudyIds);

  if (documentEntry.path === currentDocumentPath) {
    button.classList.add('is-active');
  }

  button.addEventListener('click', async () => {
    await openDocument(documentEntry.path, null, { pathId });
  });

  return item;
}

function getCurrentSelectedPathId() {
  return navigation.getState().selectedPathId || appState.lastPathId || currentDocument?.pathId || null;
}

function syncLibraryItemProgress(button, questionStudyIds = null) {
  const progressBar = button?.querySelector?.('.library-item-progress');
  const progressFill = button?.querySelector?.('.library-item-progress-fill');
  if (!progressBar || !progressFill) {
    return;
  }

  if (!Array.isArray(questionStudyIds) || questionStudyIds.length === 0) {
    progressBar.hidden = true;
    progressBar.removeAttribute('title');
    progressFill.style.width = '0%';
    return;
  }

  const progress = getProgressSummary(questionStudyIds);
  progressBar.hidden = false;
  progressBar.title = `${progress.answered}/${progress.total} answered`;
  progressFill.style.width = `${progress.percent}%`;
}

function createCurrentRouteState(overrides = {}) {
  const nextView = overrides.view || navigation.getState().view;
  if (nextView === 'exam') {
    return createRouteState({
      view: 'exam',
      selectedExamId: overrides.selectedExamId
        ?? navigation.getState().selectedExamId
        ?? activeExamContext?.examEntry?.examId
        ?? appState.activeExamSession?.examId,
    });
  }

  return createRouteState({
    view: nextView,
    selectedPathId: overrides.selectedPathId ?? getCurrentSelectedPathId(),
    selectedDocumentPath: overrides.selectedDocumentPath ?? currentDocumentPath ?? appState.lastDocumentPath,
    focusStudyId: overrides.focusStudyId ?? highlightedStudyId ?? appState.lastFocusStudyId ?? null,
  });
}

function syncBrowserHistory(routeState, historyMode = 'push', options = {}) {
  if (historyMode === 'skip' || typeof window === 'undefined' || !window.history) {
    return;
  }

  const nextRoute = createRouteState(routeState);
  const nextUrl = buildRouteUrl(window.location.href, nextRoute, options);

  if (historyMode === 'push' && areRouteStatesEqual(window.history.state, nextRoute) && nextUrl === window.location.href) {
    return;
  }

  const method = historyMode === 'replace' ? 'replaceState' : 'pushState';
  window.history[method](nextRoute, '', nextUrl);
}

function filterSearchResultsForSelectedPath(entries) {
  const selectedPathId = getCurrentSelectedPathId();
  if (!selectedPathId) {
    return entries;
  }

  return entries.filter((entry) => {
    const entryPathId = entry.pathId || resolvePathIdForDocument(pathEntries, entry.path);
    return entryPathId === selectedPathId;
  });
}

function buildLibraryItemMeta(entry) {
  if (entry.kind === 'question') {
    const sectionLabel = entry.sectionPath.join(' → ');
    const pathLabel = entry.pathTitle || entry.pathId || 'Path';
    return `${pathLabel} · ${sectionLabel || 'Question'} · question`;
  }
  if (entry.kind === 'note') {
    const sectionLabel = entry.sectionPath.join(' → ');
    const pathLabel = entry.pathTitle || entry.pathId || 'Path';
    return `${pathLabel} · ${sectionLabel || 'Note'} · note`;
  }
  if (entry.kind === 'document') {
    const pathLabel = entry.pathTitle || entry.pathId || entry.path;
    return `${pathLabel} · ${entry.snippet || entry.path}`;
  }
  return `${entry.questionCount || 0} questions · ${entry.noteCount || 0} notes`;
}

function updateActiveLibraryItem() {
  const currentPathId = currentDocument?.pathId || getCurrentSelectedPathId();
  for (const button of elements.libraryList.querySelectorAll('.library-item')) {
    button.classList.toggle('is-active', button.dataset.path === currentDocumentPath);
  }

  for (const button of elements.libraryList.querySelectorAll('.path-item')) {
    button.classList.toggle('is-active', button.dataset.pathId === currentPathId);
  }

  scrollActiveSidebarItemIntoView({
    libraryList: elements.libraryList,
  });
}

function getCurrentPathEntry() {
  const selectedPathId = currentDocument?.pathId || getCurrentSelectedPathId();
  if (!selectedPathId) {
    return null;
  }
  return pathEntries.find((pathEntry) => pathEntry.pathId === selectedPathId) || null;
}

function getProgressSummary(questionStudyIds) {
  const ids = Array.isArray(questionStudyIds) ? questionStudyIds : [];
  const total = ids.length;
  const answered = ids.filter((studyId) => isAnswered(studyId)).length;
  return {
    answered,
    total,
    percent: total ? Math.round((answered / total) * 100) : 0,
  };
}

function setLibraryStatus(message) {
  elements.libraryStatus.textContent = message;
}

function setDocumentStatus(message) {
  elements.documentStatus.textContent = message;
  elements.documentStatus.hidden = navigation.getState().view !== 'path' || !message;
}

function setExamStatus(message) {
  elements.examStatus.textContent = message;
  elements.examStatus.hidden = navigation.getState().view !== 'exam' || !message;
}

function focusBlock(studyId, options = {}) {
  focusStudyBlock({
    documentView: navigation.getState().view === 'exam' ? elements.examView : elements.documentView,
    studyId,
    ...options,
  });
}

function rememberFocusedStudyId(studyId, historyMode = 'replace') {
  if (!studyId) {
    return;
  }

  const nextStudyId = String(studyId);
  const focusChanged = highlightedStudyId !== nextStudyId || appState.lastFocusStudyId !== nextStudyId;
  highlightedStudyId = nextStudyId;
  appState.lastFocusStudyId = nextStudyId;

  if (focusChanged) {
    saveState({ touch: false, remote: false });
  }

  syncBrowserHistory(createCurrentRouteState({
    focusStudyId: nextStudyId,
  }), historyMode, { preserveHash: true });
}

async function scrollToHashTarget(historyMode = 'replace') {
  const hashTarget = normalizeHashFragment(window.location.hash);
  if (!hashTarget) {
    return;
  }

  const focusedHashTarget = focusRenderedHashTarget({
    documentView: elements.documentView,
    hashTarget,
    focusBlock,
  });
  if (focusedHashTarget?.studyId) {
    rememberFocusedStudyId(focusedHashTarget.studyId, historyMode);
    return;
  }

  if (focusedHashTarget) {
    return;
  }

  const resolvedQuestionStudyId = resolveQuestionStudyIdFromHash(currentDocument?.blocks || [], hashTarget);
  if (resolvedQuestionStudyId) {
    rememberFocusedStudyId(resolvedQuestionStudyId, historyMode);
    focusBlock(resolvedQuestionStudyId);
    return;
  }

  {
    const candidatePath = findDocumentPathForHash(
      getCurrentPathEntry()?.documents || [],
      currentDocumentPath,
      hashTarget,
    );
    if (candidatePath && candidatePath !== currentDocumentPath) {
      await openDocument(candidatePath, null, {
        pathId: getCurrentSelectedPathId(),
        historyMode,
        preserveHash: true,
      });
    }
  }
}

function buildEmptyState() {
  return buildEmptyProgressState();
}

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return buildEmptyState();
    }

    return normalizeAppState(JSON.parse(raw));
  } catch (error) {
    console.warn('Failed to load study app state, resetting it.', error);
    return buildEmptyState();
  }
}

function persistStateLocally() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeAppState(appState)));
  } catch (error) {
    console.warn('Failed to persist study app state locally.', error);
  }
}

function normalizeAppState(payload) {
  return normalizeProgressState(payload);
}

function deepCloneSerializableValue(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => deepCloneSerializableValue(entry));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [key, deepCloneSerializableValue(entryValue)]),
    );
  }

  return value;
}

function overwriteAppState(nextState) {
  const normalizedState = normalizeAppState(nextState);
  appState.answered = normalizedState.answered;
  appState.revealed = normalizedState.revealed;
  appState.responses = normalizedState.responses;
  appState.done = normalizedState.done;
  appState.activeExamSession = normalizedState.activeExamSession;
  appState.lastDocumentPath = normalizedState.lastDocumentPath;
  appState.lastFocusStudyId = normalizedState.lastFocusStudyId;
  appState.lastPathId = normalizedState.lastPathId;
  appState.updatedAt = normalizedState.updatedAt;
  appState.version = normalizedState.version;
}

function cloneAppState(sourceState = appState) {
  const normalizedState = normalizeAppState(sourceState);
  const clonedState = typeof structuredClone === 'function'
    ? structuredClone(normalizedState)
    : deepCloneSerializableValue(normalizedState);
  return normalizeAppState(clonedState);
}

async function hydrateProgressState() {
  persistStateLocally();
  const localState = cloneAppState(appState);

  try {
    const remotePayload = await fetchJson(buildLocalAppUrl('/api/progress'));
    const remoteState = normalizeAppState(remotePayload?.state);
    const selection = selectPreferredProgressState(localState, remoteState);
    overwriteAppState(selection.state);
    persistStateLocally();
    progressSync.remoteAvailable = true;
    progressSync.allowRemoteWrites = true;
    progressSync.warnedUnavailable = false;

    if (selection.source === 'local') {
      const savedState = await pushStateToServer(selection.state);
      overwriteAppState(savedState);
      persistStateLocally();
    }
  } catch (error) {
    progressSync.remoteAvailable = false;
    progressSync.allowRemoteWrites = false;
    if (!progressSync.warnedUnavailable) {
      console.warn('Progress sync unavailable, using browser storage only.', error);
      progressSync.warnedUnavailable = true;
    }
    persistStateLocally();
  }
}

function selectPreferredProgressState(localState, remoteState) {
  const localHasProgress = hasMeaningfulState(localState);
  const remoteHasProgress = hasMeaningfulState(remoteState);

  if (localHasProgress && !remoteHasProgress) {
    return { state: localState, source: 'local' };
  }

  if (!localHasProgress && remoteHasProgress) {
    return { state: remoteState, source: 'remote' };
  }

  if (localHasProgress && remoteHasProgress) {
    return isProgressStateAtLeastAsRecent(localState, remoteState)
      ? { state: localState, source: 'local' }
      : { state: remoteState, source: 'remote' };
  }

  return { state: remoteState, source: 'remote' };
}

function hasMeaningfulState(state) {
  const normalizedState = normalizeAppState(state);
  return (
    Object.keys(normalizedState.answered).length > 0
    || Object.keys(normalizedState.revealed).length > 0
    || Object.keys(normalizedState.responses).length > 0
    || Object.keys(normalizedState.done).length > 0
    || Boolean(normalizedState.activeExamSession)
    || Boolean(normalizedState.lastDocumentPath)
    || Boolean(normalizedState.lastFocusStudyId)
    || Boolean(normalizedState.lastPathId)
  );
}

function toTimestampValue(value) {
  if (!value) {
    return 0;
  }

  const parsedValue = Date.parse(value);
  return Number.isNaN(parsedValue) ? 0 : parsedValue;
}

function saveState(options = {}) {
  const {
    touch = true,
    remote = true,
  } = options;
  appState.version = STATE_VERSION;
  if (touch) {
    appState.updatedAt = new Date().toISOString();
  }
  persistStateLocally();
  if (remote) {
    queueRemoteStateSave();
  }
}

function queueRemoteStateSave() {
  if (!progressSync.remoteAvailable || !progressSync.allowRemoteWrites) {
    return;
  }

  const queuedState = cloneAppState(appState);
  progressSync.saveQueue = progressSync.saveQueue
    .catch(() => undefined)
    .then(async () => {
      try {
        const savedState = await pushStateToServer(queuedState);
        if (isProgressStateAtLeastAsRecent(savedState, appState)) {
          overwriteAppState(savedState);
          persistStateLocally();
        }
      } catch (error) {
        progressSync.remoteAvailable = false;
        progressSync.allowRemoteWrites = false;
        console.warn('Falling back to browser-only progress storage.', error);
      }
    });
}

async function pushStateToServer(state) {
  const response = await fetchJson(buildLocalAppUrl('/api/progress'), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(normalizeAppState(state)),
  });

  return normalizeAppState(response?.state);
}

function getQuestionResponse(studyId) {
  return appState.responses[studyId] || null;
}

function setQuestionResponse(studyId, response) {
  appState.responses[studyId] = response;
  saveState();
}

function clearQuestionResponse(studyId) {
  delete appState.responses[studyId];
  saveState();
}

function isAnswered(studyId) {
  return Boolean(appState.answered[studyId] || appState.responses[studyId]?.checked === true);
}

function toggleAnswered(studyId) {
  appState.answered[studyId] = !appState.answered[studyId];
  saveState();
}

function isRevealed(studyId) {
  return Boolean(appState.revealed[studyId]);
}

function setRevealed(studyId, value) {
  appState.revealed[studyId] = Boolean(value);
  saveState();
}

async function fetchJson(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const safeUrl = validateClientRequestUrl(url);
  const response = await fetch(safeUrl, {
    cache: 'no-store',
    ...options,
    headers,
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.json();
}

function appendRenderedMarkdown(container, markdown) {
  replaceElementContentWithSanitizedHtml(container, renderMarkdown(markdown));
}

function renderMarkdown(markdown) {
  const normalized = String(markdown || '').replaceAll('\r\n', '\n').trim();
  if (!normalized) {
    return '';
  }

  const markedHtml = renderMarkdownWithMarked(normalized);
  if (markedHtml !== null) {
    return markedHtml;
  }

  return renderMarkdownFallback(normalized);
}

function renderMarkdownWithMarked(markdown) {
  const markedLibrary = getMarkedLibrary();
  if (!markedLibrary || typeof markedLibrary.parse !== 'function') {
    return null;
  }

  if (!rendererState.markedRenderer && typeof markedLibrary.Renderer === 'function') {
    const renderer = new markedLibrary.Renderer();
    renderer.code = (...args) => {
      const tokenOrCode = args[0];
      const source = typeof tokenOrCode === 'object' && tokenOrCode !== null
        ? tokenOrCode.text || ''
        : String(tokenOrCode || '');
      const language = typeof tokenOrCode === 'object' && tokenOrCode !== null
        ? tokenOrCode.lang || ''
        : String(args[1] || '');
      return renderCodeFenceHtml(source, language);
    };
    const markdownRenderer = getMarkdownRenderer();
    if (markdownRenderer?.wrapMarkedRenderer) {
      markdownRenderer.wrapMarkedRenderer(renderer);
    }
    rendererState.markedRenderer = renderer;
  }

  try {
    return markedLibrary.parse(markdown, {
      gfm: true,
      breaks: false,
      headerIds: true,
      headerPrefix: '',
      mangle: false,
      renderer: rendererState.markedRenderer || undefined,
    });
  } catch (error) {
    console.warn('Marked renderer failed, using local fallback renderer.', error);
    return null;
  }
}

function getMarkedLibrary() {
  rendererState.marked = window.learningAppMarked ?? rendererState.marked;
  return rendererState.marked;
}

function matchMarkdownFence(line) {
  return MARKDOWN_FENCE_RE.exec(String(line || ''));
}

function isHorizontalRuleLine(trimmedLine) {
  return /^([-*_])(?:\s*\1){2,}\s*$/.test(trimmedLine);
}

function buildUniqueHeadingId(headingText, headingIds) {
  const baseSlug = slugifySectionTitle(headingText) || 'section';
  const occurrence = headingIds.get(baseSlug) || 0;
  headingIds.set(baseSlug, occurrence + 1);
  return occurrence === 0 ? baseSlug : `${baseSlug}-${occurrence + 1}`;
}

function parseUnorderedListItem(line) {
  const trimmedStart = String(line || '').trimStart();
  if (trimmedStart.length < 2) {
    return null;
  }

  const marker = trimmedStart[0];
  if (marker !== '-' && marker !== '*') {
    return null;
  }

  if (!/\s/.test(trimmedStart[1])) {
    return null;
  }

  return trimmedStart.slice(1).trim();
}

function parseOrderedListItem(line) {
  const trimmedStart = String(line || '').trimStart();
  let index = 0;

  while (index < trimmedStart.length && /\d/.test(trimmedStart[index])) {
    index += 1;
  }

  if (index === 0 || trimmedStart[index] !== '.') {
    return null;
  }

  const separator = trimmedStart[index + 1];
  if (!separator || !/\s/.test(separator)) {
    return null;
  }

  return trimmedStart.slice(index + 1).trim();
}

function isHeadingLine(line) {
  return parseHeadingLine(line) !== null;
}

function parseHeadingLine(line) {
  const source = String(line || '');
  let level = 0;

  while (level < source.length && source[level] === '#') {
    level += 1;
  }

  if (level < 1 || level > 6 || !/\s/.test(source[level] || '')) {
    return null;
  }

  return {
    level,
    text: source.slice(level).trim(),
  };
}

function startsMarkdownBlock(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) {
    return false;
  }

  return Boolean(
    matchMarkdownFence(line)
    || isHorizontalRuleLine(trimmed)
    || trimmed.startsWith('|')
    || isHeadingLine(line)
    || trimmed.startsWith('>')
    || parseUnorderedListItem(line) !== null
    || parseOrderedListItem(line) !== null
  );
}

function consumeCodeFenceBlock(lines, startIndex, line) {
  const fenceMatch = matchMarkdownFence(line);
  if (!fenceMatch) {
    return null;
  }

  const fence = fenceMatch[1];
  const language = fenceMatch[2] || 'text';
  const codeLines = [];
  let index = startIndex + 1;

  while (index < lines.length && !lines[index].trim().startsWith(fence)) {
    codeLines.push(lines[index]);
    index += 1;
  }

  if (index < lines.length) {
    index += 1;
  }

  return {
    html: renderCodeFenceHtml(codeLines.join('\n'), language),
    nextIndex: index,
  };
}

function consumeTableBlock(lines, startIndex) {
  const tableLines = [];
  let index = startIndex;

  while (index < lines.length && lines[index].trim().startsWith('|')) {
    tableLines.push(lines[index]);
    index += 1;
  }

  return {
    html: renderTableHtml(tableLines),
    nextIndex: index,
  };
}

function consumeHeadingBlock(line, headingIds) {
  const parsedHeading = parseHeadingLine(line);
  if (!parsedHeading) {
    return null;
  }

  const level = Math.min(6, parsedHeading.level + 1);
  const headingText = parsedHeading.text;
  const headingId = buildUniqueHeadingId(headingText, headingIds);
  return `<h${level} id="${escapeHtml(headingId)}">${renderInlineMarkdown(headingText)}</h${level}>`;
}

function consumeBlockquoteBlock(lines, startIndex) {
  const quoteLines = [];
  let index = startIndex;

  while (index < lines.length && lines[index].trim().startsWith('>')) {
    quoteLines.push(lines[index].replace(/^\s*>\s?/, ''));
    index += 1;
  }

  return {
    html: `<blockquote>${renderMarkdownFallback(quoteLines.join('\n'))}</blockquote>`,
    nextIndex: index,
  };
}

function consumeListBlock(lines, startIndex, parseItem, tagName) {
  const firstItem = parseItem(lines[startIndex]);
  if (firstItem === null) {
    return null;
  }

  const items = [];
  let index = startIndex;

  while (index < lines.length) {
    const itemText = parseItem(lines[index]);
    if (itemText === null) {
      break;
    }

    items.push(`<li>${renderInlineMarkdown(itemText)}</li>`);
    index += 1;
  }

  return {
    html: `<${tagName}>${items.join('')}</${tagName}>`,
    nextIndex: index,
  };
}

function consumeParagraphBlock(lines, startIndex) {
  const paragraphLines = [];
  let index = startIndex;

  while (index < lines.length) {
    const nextLine = lines[index];
    if (!nextLine.trim() || startsMarkdownBlock(nextLine)) {
      break;
    }

    paragraphLines.push(nextLine.trim());
    index += 1;
  }

  return {
    html: `<p>${renderInlineMarkdown(paragraphLines.join(' '))}</p>`,
    nextIndex: index,
  };
}

function consumeMarkdownBlock(lines, startIndex, headingIds) {
  const line = lines[startIndex];
  const trimmed = line.trim();

  if (!trimmed) {
    return {
      html: '',
      nextIndex: startIndex + 1,
    };
  }

  const codeFenceBlock = consumeCodeFenceBlock(lines, startIndex, line);
  if (codeFenceBlock) {
    return codeFenceBlock;
  }

  if (isHorizontalRuleLine(trimmed)) {
    return {
      html: '<hr />',
      nextIndex: startIndex + 1,
    };
  }

  if (trimmed.startsWith('|')) {
    return consumeTableBlock(lines, startIndex);
  }

  const headingHtml = consumeHeadingBlock(line, headingIds);
  if (headingHtml) {
    return {
      html: headingHtml,
      nextIndex: startIndex + 1,
    };
  }

  if (trimmed.startsWith('>')) {
    return consumeBlockquoteBlock(lines, startIndex);
  }

  const unorderedListBlock = consumeListBlock(lines, startIndex, parseUnorderedListItem, 'ul');
  if (unorderedListBlock) {
    return unorderedListBlock;
  }

  const orderedListBlock = consumeListBlock(lines, startIndex, parseOrderedListItem, 'ol');
  if (orderedListBlock) {
    return orderedListBlock;
  }

  return consumeParagraphBlock(lines, startIndex);
}

function renderMarkdownFallback(markdown) {
  const lines = markdown.split('\n');
  const parts = [];
  const headingIds = new Map();
  let index = 0;

  while (index < lines.length) {
    const block = consumeMarkdownBlock(lines, index, headingIds);
    if (block.html) {
      parts.push(block.html);
    }
    index = block.nextIndex;
  }

  return parts.join('');
}

function renderTableHtml(tableLines) {
  const markdownRenderer = getMarkdownRenderer();
  if (markdownRenderer?.renderTableHtml) {
    return markdownRenderer.renderTableHtml(tableLines, renderInlineMarkdown);
  }

  const rows = tableLines.map(splitTableRow).filter((cells) => cells.length > 0);
  if (rows.length === 0) {
    return '';
  }

  const [headerRow, ...remainingRows] = rows;
  const bodyRows = isSeparatorRow(remainingRows[0]) ? remainingRows.slice(1) : remainingRows;

  const headHtml = `<thead>${renderTableRowHtml(headerRow, 'th')}</thead>`;
  const bodyHtml = bodyRows.length
    ? `<tbody>${bodyRows.map((row) => renderTableRowHtml(row, 'td')).join('')}</tbody>`
    : '';

  return `<div class="table-wrapper"><table>${headHtml}${bodyHtml}</table></div>`;
}

function renderTableCellHtml(cell, tagName) {
  return `<${tagName}>${renderInlineMarkdown(cell)}</${tagName}>`;
}

function renderTableRowHtml(row, tagName) {
  return `<tr>${row.map((cell) => renderTableCellHtml(cell, tagName)).join('')}</tr>`;
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isSeparatorRow(row) {
  if (!row) {
    return false;
  }
  return row.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function renderCodeFenceHtml(source, language) {
  const normalizedLanguage = String(language || 'text').trim().toLowerCase();
  if (normalizedLanguage === 'mermaid') {
    return renderMermaidPlaceholderHtml(source);
  }

  const highlighter = getCodeHighlighter();
  const highlightedCode = highlighter
    ? highlighter.highlightCode(source, normalizedLanguage)
    : escapeHtml(source);
  const languageLabel = normalizedLanguage && normalizedLanguage !== 'text'
    ? `<div class="code-label">${escapeHtml(normalizedLanguage)}</div>`
    : '';
  return `<div class="code-shell">${languageLabel}<pre class="code-block"><code class="language-${escapeHtml(normalizedLanguage || 'text')}">${highlightedCode}</code></pre></div>`;
}

function getCodeHighlighter() {
  rendererState.codeHighlighter = window.learningAppCodeHighlighter ?? rendererState.codeHighlighter;
  return rendererState.codeHighlighter;
}

function renderMermaidPlaceholderHtml(source) {
  const encodedSource = encodeURIComponent(source);
  return `<div class="mermaid-block" data-mermaid-source="${encodedSource}"><pre class="code-block mermaid-fallback"><code>${escapeHtml(source)}</code></pre></div>`;
}

async function enhanceRenderedContent(container) {
  await renderMermaidDiagrams(container);
  enhanceTopicProgressLists(container);
  normalizeQuestionReferenceLinks(container, {
    currentDocumentPath,
    currentView: navigation.getState().view,
    pathEntries,
    browserBaseUrl: getBrowserBaseUrl().toString(),
  });
}

function enhanceTopicProgressLists(container) {
  const topicProgressBodies = Array.from(container.querySelectorAll('.topic-progress-body[data-topic-progress-path-id]'));
  if (!topicProgressBodies.length) {
    return;
  }

  for (const body of topicProgressBodies) {
    const pathId = String(body.dataset.topicProgressPathId || '').trim();
    const pathEntry = pathEntries.find((entry) => entry.pathId === pathId);
    if (!pathEntry) {
      continue;
    }

    const progressEntries = buildPathTopicProgressEntries(pathEntry, getProgressSummary, currentDocumentPath);
    const progressIndex = new Map(progressEntries.map((entry) => [entry.documentPath, entry]));
    for (const listItem of body.querySelectorAll('li')) {
      enhanceTopicProgressListItem(listItem, progressIndex);
    }
  }
}

function enhanceTopicProgressListItem(listItem, progressIndex) {
  if (!(listItem instanceof HTMLElement)) {
    return;
  }

  listItem.querySelector('.topic-progress-group')?.remove();

  const matchedLinks = Array.from(listItem.querySelectorAll('a[href]'))
    .map((anchor) => buildTopicProgressLinkMatch(anchor, progressIndex))
    .filter(Boolean);

  if (!matchedLinks.length) {
    return;
  }

  if (shouldRenderInlineTopicProgress({
    matchedLinkCount: matchedLinks.length,
    listItemText: listItem.textContent,
    primaryLinkText: matchedLinks[0].labelText,
  })) {
    const [match] = matchedLinks;
    const enhancedLink = createTopicProgressLink(match, { secondary: false });
    match.anchor.replaceWith(enhancedLink);
    return;
  }

  const progressGroup = document.createElement('div');
  progressGroup.className = 'topic-progress-group';
  matchedLinks.forEach((match) => {
    progressGroup.append(createTopicProgressLink(match, { secondary: true }));
  });
  listItem.append(progressGroup);
}

function buildTopicProgressLinkMatch(anchor, progressIndex) {
  if (!(anchor instanceof HTMLAnchorElement)) {
    return null;
  }

  const documentPath = resolveTopicProgressDocumentPath(anchor.getAttribute('href'));
  if (!documentPath) {
    return null;
  }

  const progressEntry = progressIndex.get(documentPath);
  if (!progressEntry) {
    return null;
  }

  const labelText = String(anchor.textContent || '').replace(/\s+/g, ' ').trim() || progressEntry.title;
  return {
    anchor,
    documentPath,
    href: anchor.getAttribute('href') || '#',
    labelText,
    progressEntry,
  };
}

function resolveTopicProgressDocumentPath(href) {
  const trimmedHref = String(href || '').trim();
  if (!trimmedHref) {
    return null;
  }

  try {
    const resolvedUrl = new URL(trimmedHref, getBrowserBaseUrl());
    if (resolvedUrl.origin !== getBrowserBaseUrl().origin) {
      return null;
    }

    return parseRouteFromUrl(resolvedUrl.toString()).selectedDocumentPath;
  } catch {
    return null;
  }
}

function createTopicProgressLink(match, options = {}) {
  const { secondary = false } = options;
  const anchor = document.createElement('a');
  anchor.className = secondary ? 'topic-progress-link topic-progress-link--secondary' : 'topic-progress-link';
  if (match.progressEntry.isActive) {
    anchor.classList.add('is-active');
  }
  anchor.href = match.href;

  const title = document.createElement('span');
  title.className = 'topic-progress-link-title';
  title.textContent = match.labelText;

  const meta = document.createElement('span');
  meta.className = 'topic-progress-link-meta';
  meta.textContent = buildTopicProgressMetaText(match.progressEntry);

  const bar = document.createElement('span');
  bar.className = 'topic-progress-link-bar';
  bar.setAttribute('aria-hidden', 'true');

  const fill = document.createElement('span');
  fill.className = 'topic-progress-link-bar-fill';
  fill.style.width = `${match.progressEntry.percent}%`;
  bar.append(fill);

  anchor.append(title, meta, bar);
  return anchor;
}

async function renderMermaidDiagrams(container) {
  rendererState.mermaid = window.learningAppMermaid ?? rendererState.mermaid;
  const mermaid = rendererState.mermaid;
  if (!mermaid) {
    return;
  }

  const hosts = Array.from(container.querySelectorAll('.mermaid-block[data-mermaid-source]'));
  for (const host of hosts) {
    const encodedSource = host.dataset.mermaidSource || '';
    if (!encodedSource || host.dataset.rendered === 'true') {
      continue;
    }

    const diagramSource = decodeURIComponent(encodedSource);
    try {
      const renderId = `learning-study-mermaid-${mermaidRenderCounter++}`;
      const rendered = await mermaid.render(renderId, diagramSource);
      if (!document.body.contains(host)) {
        continue;
      }

      host.innerHTML = rendered.svg;
      host.dataset.rendered = 'true';
      host.classList.add('mermaid-rendered');
      setupInteractiveMermaidHost(host);
      if (typeof rendered.bindFunctions === 'function') {
        rendered.bindFunctions(host);
      }
    } catch (error) {
      console.warn('Failed to render Mermaid diagram.', error);
      host.classList.add('mermaid-error');
      if (!host.querySelector('.mermaid-error-message')) {
        const message = document.createElement('p');
        message.className = 'mermaid-error-message';
        message.textContent = 'Mermaid rendering failed, so the raw diagram source is shown instead.';
        host.append(message);
      }
    }
  }
}

function setupInteractiveMermaidHost(host) {
  if (!(host instanceof HTMLElement)) {
    return;
  }

  host.classList.add('is-interactive');
  host.tabIndex = 0;
  host.setAttribute('role', 'button');
  host.setAttribute('aria-label', 'Open Mermaid diagram viewer');

  if (host.dataset.viewerBound === 'true') {
    return;
  }

  host.dataset.viewerBound = 'true';
  host.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) {
      return;
    }
    openMermaidViewer(host);
  });
  host.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    event.preventDefault();
    openMermaidViewer(host);
  });
}

function openMermaidViewer(host) {
  if (!elements.mermaidViewer || !elements.mermaidViewerCanvas) {
    return;
  }

  const sourceSvg = host.querySelector('svg');
  if (!(sourceSvg instanceof SVGElement)) {
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'mermaid-viewer-diagram';

  const clonedSvg = sourceSvg.cloneNode(true);
  if (!(clonedSvg instanceof SVGElement)) {
    return;
  }

  wrapper.append(clonedSvg);
  elements.mermaidViewerCanvas.replaceChildren(wrapper);
  elements.mermaidViewer.hidden = false;
  elements.mermaidViewer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('is-mermaid-viewer-open');

  mermaidViewerState.activeSvg = clonedSvg;
  mermaidViewerState.activeTrigger = host;
  mermaidViewerState.pinchStartDistance = 0;
  mermaidViewerState.pinchStartScale = 1;
  applyMermaidViewerScale(1);
  elements.mermaidViewerClose?.focus();
}

function closeMermaidViewer(options = {}) {
  const { restoreFocus = true } = options;
  if (!elements.mermaidViewer || elements.mermaidViewer.hidden) {
    return;
  }

  elements.mermaidViewer.hidden = true;
  elements.mermaidViewer.setAttribute('aria-hidden', 'true');
  elements.mermaidViewerCanvas?.replaceChildren();
  document.body.classList.remove('is-mermaid-viewer-open');

  const focusTarget = mermaidViewerState.activeTrigger;
  mermaidViewerState.activeSvg = null;
  mermaidViewerState.activeTrigger = null;
  mermaidViewerState.scale = 1;
  mermaidViewerState.pinchStartDistance = 0;
  mermaidViewerState.pinchStartScale = 1;
  updateMermaidZoomLevel();

  if (restoreFocus && focusTarget instanceof HTMLElement) {
    focusTarget.focus();
  }
}

function applyMermaidViewerScale(nextScale, options = {}) {
  const { focusClientPoint = null } = options;
  const previousScale = mermaidViewerState.scale;
  const normalizedScale = Math.min(MERMAID_VIEWER_MAX_SCALE, Math.max(MERMAID_VIEWER_MIN_SCALE, nextScale));
  mermaidViewerState.scale = normalizedScale;
  const activeSvg = mermaidViewerState.activeSvg;
  if (activeSvg instanceof SVGElement) {
    activeSvg.style.width = `${Math.round(mermaidViewerState.scale * 100)}%`;
    activeSvg.style.maxWidth = 'none';
    activeSvg.style.height = 'auto';
  }

  if (
    focusClientPoint
    && elements.mermaidViewerCanvas
    && normalizedScale !== previousScale
    && previousScale > 0
  ) {
    const canvasRect = elements.mermaidViewerCanvas.getBoundingClientRect();
    const offsetX = focusClientPoint.clientX - canvasRect.left;
    const offsetY = focusClientPoint.clientY - canvasRect.top;
    const scaleRatio = normalizedScale / previousScale;
    const nextScrollLeft = ((elements.mermaidViewerCanvas.scrollLeft + offsetX) * scaleRatio) - offsetX;
    const nextScrollTop = ((elements.mermaidViewerCanvas.scrollTop + offsetY) * scaleRatio) - offsetY;

    window.requestAnimationFrame(() => {
      if (!elements.mermaidViewerCanvas) {
        return;
      }
      elements.mermaidViewerCanvas.scrollLeft = nextScrollLeft;
      elements.mermaidViewerCanvas.scrollTop = nextScrollTop;
    });
  }

  updateMermaidZoomLevel();
}

function updateMermaidZoomLevel() {
  if (!elements.mermaidZoomLevel) {
    return;
  }

  elements.mermaidZoomLevel.textContent = `${Math.round(mermaidViewerState.scale * 100)}%`;
}

function handleMermaidViewerTouchStart(event) {
  const { touches } = event;
  if (touches.length === 2) {
    event.preventDefault();
    mermaidViewerState.pinchStartDistance = getTouchDistance(touches[0], touches[1]);
    mermaidViewerState.pinchStartScale = mermaidViewerState.scale;
  }
}

function handleMermaidViewerTouchMove(event) {
  const { touches } = event;
  if (touches.length !== 2 || mermaidViewerState.pinchStartDistance <= 0) {
    return;
  }

  event.preventDefault();
  const nextDistance = getTouchDistance(touches[0], touches[1]);
  if (nextDistance <= 0) {
    return;
  }

  const nextScale = mermaidViewerState.pinchStartScale * (nextDistance / mermaidViewerState.pinchStartDistance);
  applyMermaidViewerScale(nextScale, {
    focusClientPoint: getTouchCenter(touches[0], touches[1]),
  });
}

function handleMermaidViewerTouchEnd(event) {
  const { touches } = event;
  if (touches.length === 2) {
    mermaidViewerState.pinchStartDistance = getTouchDistance(touches[0], touches[1]);
    mermaidViewerState.pinchStartScale = mermaidViewerState.scale;
    return;
  }

  mermaidViewerState.pinchStartDistance = 0;
  mermaidViewerState.pinchStartScale = mermaidViewerState.scale;
}

function getTouchDistance(firstTouch, secondTouch) {
  return Math.hypot(secondTouch.clientX - firstTouch.clientX, secondTouch.clientY - firstTouch.clientY);
}

function getTouchCenter(firstTouch, secondTouch) {
  return {
    clientX: (firstTouch.clientX + secondTouch.clientX) / 2,
    clientY: (firstTouch.clientY + secondTouch.clientY) / 2,
  };
}

function renderInlineMarkdown(text) {
  const inlineRenderer = getMarkdownInlineRenderer();
  if (inlineRenderer?.renderInlineMarkdown) {
    return inlineRenderer.renderInlineMarkdown(text);
  }

  return renderInlineMarkdownFallback(text);
}

function getMarkdownInlineRenderer() {
  rendererState.markdownInline = window.learningAppMarkdownInline ?? rendererState.markdownInline;
  return rendererState.markdownInline;
}

function getMarkdownRenderer() {
  rendererState.markdownRenderer = window.learningAppMarkdownRenderer ?? rendererState.markdownRenderer;
  return rendererState.markdownRenderer;
}

function renderInlineMarkdownFallback(text) {
  let tokenIndex = 0;
  const tokens = [];
  let prepared = text.replace(/`([^`]+)`/g, (_, code) => {
    const token = `@@CODE_${tokenIndex}@@`;
    tokens.push({ token, html: `<code>${escapeHtml(code)}</code>` });
    tokenIndex += 1;
    return token;
  });

  prepared = escapeHtml(prepared);
  prepared = replaceInlineMarkdownLinksFallback(prepared, (label, url) => {
    const safeUrl = sanitizeUrl(url);
    return `<a href="${safeUrl}" target="_blank" rel="noreferrer">${label}</a>`;
  });
  prepared = prepared.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  prepared = prepared.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  tokens.forEach(({ token, html }) => {
    prepared = prepared.replace(token, html);
  });

  return prepared;
}

function replaceInlineMarkdownLinksFallback(text, renderLink) {
  const source = String(text || '');
  let index = 0;
  let result = '';

  while (index < source.length) {
    const labelStart = source.indexOf('[', index);
    if (labelStart === -1) {
      result += source.slice(index);
      break;
    }

    const labelEnd = source.indexOf(']', labelStart + 1);
    if (labelEnd === -1 || source[labelEnd + 1] !== '(') {
      result += source.slice(index, labelStart + 1);
      index = labelStart + 1;
      continue;
    }

    const urlEnd = source.indexOf(')', labelEnd + 2);
    if (urlEnd === -1) {
      result += source.slice(index, labelStart + 1);
      index = labelStart + 1;
      continue;
    }

    const label = source.slice(labelStart + 1, labelEnd);
    const url = source.slice(labelEnd + 2, urlEnd);
    if (!label || !url || url.includes('(')) {
      result += source.slice(index, urlEnd + 1);
      index = urlEnd + 1;
      continue;
    }

    result += source.slice(index, labelStart);
    result += renderLink(label, url);
    index = urlEnd + 1;
  }

  return result;
}

function sanitizeUrl(url) {
  const inlineRenderer = getMarkdownInlineRenderer();
  if (inlineRenderer?.sanitizeUrl) {
    return inlineRenderer.sanitizeUrl(url);
  }

  const trimmed = url.trim();
  if (/^javascript:/i.test(trimmed)) {
    return '#';
  }
  return escapeHtml(trimmed);
}

function escapeHtml(text) {
  const inlineRenderer = getMarkdownInlineRenderer();
  if (inlineRenderer?.escapeHtml) {
    return inlineRenderer.escapeHtml(text);
  }

  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
