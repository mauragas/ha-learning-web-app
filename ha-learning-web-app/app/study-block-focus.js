const ACTIVE_SCROLL_ANIMATION_KEY = Symbol('learningStudyAppActiveScrollAnimation');
const DEFAULT_SCROLL_DURATION_MS = 600;
const MIN_CENTERED_TARGET_TOP_OFFSET_PX = 24;
const MAX_CENTERED_TARGET_TOP_OFFSET_PX = 160;

function defaultWindowObject() {
  return typeof window !== 'undefined' ? window : null;
}

function bindWindowMethod(methodName) {
  const windowObject = defaultWindowObject();
  if (!windowObject || typeof windowObject[methodName] !== 'function') {
    return null;
  }

  return windowObject[methodName].bind(windowObject);
}

function resolveFocusStudyBlockOptions(options = {}) {
  return {
    documentView: options.documentView,
    studyId: options.studyId,
    scrollTargetSelector: options.scrollTargetSelector ?? null,
    scrollAlignment: options.scrollAlignment ?? (options.scrollTargetSelector ? 'start' : 'center'),
    highlightClassName: options.highlightClassName ?? 'is-highlighted',
    highlightDurationMs: options.highlightDurationMs ?? 1800,
    scrollDurationMs: options.scrollDurationMs ?? DEFAULT_SCROLL_DURATION_MS,
    windowObject: options.windowObject ?? defaultWindowObject(),
    cssEscape: options.cssEscape ?? (globalThis.CSS?.escape ? globalThis.CSS.escape.bind(globalThis.CSS) : String),
    requestAnimationFrameFn: options.requestAnimationFrameFn ?? bindWindowMethod('requestAnimationFrame'),
    cancelAnimationFrameFn: options.cancelAnimationFrameFn ?? bindWindowMethod('cancelAnimationFrame'),
    setTimeoutFn: options.setTimeoutFn ?? bindWindowMethod('setTimeout'),
  };
}

function findStudyBlockTarget(documentView, studyId, cssEscape) {
  if (!documentView || !studyId || typeof documentView.querySelector !== 'function') {
    return null;
  }

  const selector = `[data-study-id="${cssEscape(String(studyId))}"]`;
  return documentView.querySelector(selector);
}

function resolveScrollTarget(target, scrollTargetSelector) {
  if (!scrollTargetSelector || typeof target?.querySelector !== 'function') {
    return target;
  }

  return target.querySelector(scrollTargetSelector) || target;
}

function scheduleScrollIntoView(options = {}) {
  const {
    windowObject,
    scrollTarget,
    scrollAlignment,
    scrollDurationMs,
    requestAnimationFrameFn,
    cancelAnimationFrameFn,
  } = options;

  const scrollIntoView = (timestamp = null) => {
    animateWindowScrollToElement({
      windowObject,
      scrollTarget,
      scrollAlignment,
      durationMs: scrollDurationMs,
      requestAnimationFrameFn,
      cancelAnimationFrameFn,
      initialTimestamp: timestamp,
    });
  };

  if (typeof requestAnimationFrameFn === 'function') {
    requestAnimationFrameFn((timestamp) => scrollIntoView(timestamp));
    return;
  }

  scrollIntoView();
}

function scheduleHighlightRemoval(target, highlightClassName, highlightDurationMs, setTimeoutFn) {
  if (typeof setTimeoutFn !== 'function') {
    return;
  }

  setTimeoutFn(() => {
    target.classList?.remove?.(highlightClassName);
  }, highlightDurationMs);
}

function getWindowScrollY(windowObject) {
  if (!windowObject) {
    return 0;
  }

  if (typeof windowObject.scrollY === 'number') {
    return windowObject.scrollY;
  }

  if (typeof windowObject.pageYOffset === 'number') {
    return windowObject.pageYOffset;
  }

  return 0;
}

function easeInOutCubic(progress) {
  if (progress <= 0) {
    return 0;
  }

  if (progress >= 1) {
    return 1;
  }

  return progress < 0.5
    ? 4 * progress * progress * progress
    : 1 - ((-2 * progress + 2) ** 3) / 2;
}

function cancelActiveScrollAnimation(windowObject, cancelAnimationFrameFn) {
  if (!windowObject) {
    return;
  }

  const activeAnimation = windowObject[ACTIVE_SCROLL_ANIMATION_KEY];
  if (
    activeAnimation
    && typeof activeAnimation.frameId === 'number'
    && typeof cancelAnimationFrameFn === 'function'
  ) {
    cancelAnimationFrameFn(activeAnimation.frameId);
  }

  windowObject[ACTIVE_SCROLL_ANIMATION_KEY] = null;
}

function getWindowInnerHeight(windowObject) {
  if (!windowObject) {
    return 0;
  }

  if (typeof windowObject.innerHeight === 'number' && Number.isFinite(windowObject.innerHeight)) {
    return windowObject.innerHeight;
  }

  const clientHeight = windowObject.document?.documentElement?.clientHeight;
  if (typeof clientHeight === 'number' && Number.isFinite(clientHeight)) {
    return clientHeight;
  }

  return 0;
}

function clampNumber(value, minValue, maxValue) {
  return Math.min(maxValue, Math.max(minValue, value));
}

function resolveCenteredTargetTopOffset(windowObject, scrollTarget) {
  if (typeof scrollTarget?.getBoundingClientRect !== 'function') {
    return 0;
  }

  const viewportHeight = getWindowInnerHeight(windowObject);
  const targetRect = scrollTarget.getBoundingClientRect();
  const targetHeight = typeof targetRect?.height === 'number'
    ? targetRect.height
    : Math.max(0, (targetRect?.bottom ?? 0) - (targetRect?.top ?? 0));
  if (!viewportHeight || !targetHeight) {
    return 0;
  }

  const idealOffset = (viewportHeight - targetHeight) / 2;
  const minOffset = Math.max(MIN_CENTERED_TARGET_TOP_OFFSET_PX, viewportHeight * 0.06);
  const maxOffset = Math.max(
    minOffset,
    Math.min(MAX_CENTERED_TARGET_TOP_OFFSET_PX, viewportHeight * 0.22),
  );
  return clampNumber(idealOffset, minOffset, maxOffset);
}

function resolveTargetTopOffset(windowObject, scrollTarget, scrollAlignment) {
  if (scrollAlignment === 'center') {
    return resolveCenteredTargetTopOffset(windowObject, scrollTarget);
  }

  return 0;
}

function animateWindowScrollToElement(options = {}) {
  const {
    windowObject,
    scrollTarget,
    scrollAlignment = 'start',
    durationMs = DEFAULT_SCROLL_DURATION_MS,
    requestAnimationFrameFn,
    cancelAnimationFrameFn = typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function'
      ? window.cancelAnimationFrame.bind(window)
      : null,
    initialTimestamp = null,
  } = options;

  if (!scrollTarget) {
    return;
  }

  if (
    !windowObject
    || typeof windowObject.scrollTo !== 'function'
    || typeof scrollTarget.getBoundingClientRect !== 'function'
  ) {
    scrollTarget.scrollIntoView?.({
      behavior: 'smooth',
      block: scrollAlignment === 'center' ? 'center' : 'start',
    });
    return;
  }

  const startY = getWindowScrollY(windowObject);
  const targetRect = scrollTarget.getBoundingClientRect();
  const targetTopOffset = resolveTargetTopOffset(windowObject, scrollTarget, scrollAlignment);
  const targetY = Math.max(0, startY + (typeof targetRect?.top === 'number' ? targetRect.top : 0) - targetTopOffset);

  cancelActiveScrollAnimation(windowObject, cancelAnimationFrameFn);

  if (Math.abs(targetY - startY) < 1 || typeof requestAnimationFrameFn !== 'function') {
    windowObject.scrollTo({ top: targetY });
    return;
  }

  const animationState = {
    frameId: null,
  };
  windowObject[ACTIVE_SCROLL_ANIMATION_KEY] = animationState;

  const startTimestampValue = typeof initialTimestamp === 'number' ? initialTimestamp : null;

  const step = (timestamp) => {
    if (windowObject[ACTIVE_SCROLL_ANIMATION_KEY] !== animationState) {
      return;
    }

    const effectiveStartTimestamp = startTimestampValue ?? timestamp;
    const progress = durationMs <= 0
      ? 1
      : Math.min(1, Math.max(0, (timestamp - effectiveStartTimestamp) / durationMs));
    const easedProgress = easeInOutCubic(progress);
    const nextY = startY + ((targetY - startY) * easedProgress);

    windowObject.scrollTo({
      top: progress >= 1 ? targetY : nextY,
    });

    if (progress >= 1) {
      if (windowObject[ACTIVE_SCROLL_ANIMATION_KEY] === animationState) {
        windowObject[ACTIVE_SCROLL_ANIMATION_KEY] = null;
      }
      return;
    }

    animationState.frameId = requestAnimationFrameFn(step);
  };

  animationState.frameId = requestAnimationFrameFn(step);
}

export function focusStudyBlock(options = {}) {
  const {
    documentView,
    studyId,
    scrollTargetSelector,
    scrollAlignment,
    highlightClassName,
    highlightDurationMs,
    scrollDurationMs,
    windowObject,
    cssEscape,
    requestAnimationFrameFn,
    cancelAnimationFrameFn,
    setTimeoutFn,
  } = resolveFocusStudyBlockOptions(options);

  const target = findStudyBlockTarget(documentView, studyId, cssEscape);
  if (!target) {
    return null;
  }

  const scrollTarget = resolveScrollTarget(target, scrollTargetSelector);

  target.classList?.add?.(highlightClassName);

  scheduleScrollIntoView({
    windowObject,
    scrollTarget,
    scrollAlignment,
    scrollDurationMs,
    requestAnimationFrameFn,
    cancelAnimationFrameFn,
  });
  scheduleHighlightRemoval(target, highlightClassName, highlightDurationMs, setTimeoutFn);

  return {
    target,
    scrollTarget,
  };
}
