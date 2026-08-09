import { normalizeHashFragment } from './section-navigation.js';

function defaultCssEscape(value) {
  if (globalThis.CSS?.escape) {
    return globalThis.CSS.escape(String(value));
  }

  return String(value);
}

function defaultRequestAnimationFrame(callback) {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    return window.requestAnimationFrame(callback);
  }

  callback();
  return 0;
}

function defaultSetTimeout(callback, delay) {
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
    return window.setTimeout(callback, delay);
  }

  callback();
  return 0;
}

function resolveHashTargetStudyId(target) {
  return target?.dataset?.anchorTargetStudyId || target?.dataset?.studyId || null;
}

function normalizeQuestionHash(rawHash) {
  const normalizedHash = normalizeHashFragment(rawHash);
  return /^q\d+$/.test(normalizedHash) ? normalizedHash : null;
}

function buildQuestionHashCandidates(block) {
  const candidates = new Set();

  const explicitAnchorId = normalizeQuestionHash(block?.questionAnchorId || '');
  if (explicitAnchorId) {
    candidates.add(explicitAnchorId);
  }

  const sourceLabelMatch = /^(\d+)$/.exec(String(block?.sourceLabel || '').trim());
  if (sourceLabelMatch) {
    candidates.add(`q${sourceLabelMatch[1]}`);
  }

  return candidates;
}

export function resolveQuestionStudyIdFromHash(blocks, rawHash) {
  const normalizedHash = normalizeQuestionHash(rawHash);
  if (!normalizedHash) {
    return null;
  }

  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block?.kind !== 'question' || !block?.studyId) {
      continue;
    }

    if (buildQuestionHashCandidates(block).has(normalizedHash)) {
      return block.studyId;
    }
  }

  return null;
}

export function focusRenderedHashTarget(options = {}) {
  const {
    documentView,
    hashTarget,
    focusBlock = () => {},
    cssEscape = defaultCssEscape,
    requestAnimationFrameFn = defaultRequestAnimationFrame,
    setTimeoutFn = defaultSetTimeout,
    highlightClassName = 'is-highlighted',
    highlightDurationMs = 1800,
  } = options;

  if (!documentView || !hashTarget || typeof documentView.querySelector !== 'function') {
    return null;
  }

  const target = documentView.querySelector(`#${cssEscape(String(hashTarget))}`);
  if (!target) {
    return null;
  }

  const studyId = resolveHashTargetStudyId(target);
  if (studyId) {
    focusBlock(studyId);
    return {
      action: 'focus-study',
      studyId,
      target,
    };
  }

  target.classList?.add?.(highlightClassName);
  requestAnimationFrameFn(() => {
    target.scrollIntoView?.({
      behavior: 'smooth',
      block: 'start',
    });
  });
  setTimeoutFn(() => {
    target.classList?.remove?.(highlightClassName);
  }, highlightDurationMs);

  return {
    action: 'scroll-target',
    studyId: null,
    target,
  };
}
