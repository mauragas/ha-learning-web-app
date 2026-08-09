export function createScrollTopController(options = {}) {
  const {
    button,
    windowObject = typeof window !== 'undefined' ? window : null,
    threshold = 200,
  } = options;

  if (!button) {
    throw new Error('A scroll to top button must be provided.');
  }

  if (!windowObject) {
    button.hidden = true;
    button.classList.remove('is-visible');
    return {
      sync() {},
      destroy() {},
    };
  }

  function getScrollPosition() {
    if (typeof windowObject.scrollY === 'number') {
      return windowObject.scrollY;
    }

    if (typeof windowObject.pageYOffset === 'number') {
      return windowObject.pageYOffset;
    }

    return 0;
  }

  function sync() {
    const isVisible = getScrollPosition() >= threshold;
    button.classList.toggle('is-visible', isVisible);
    button.hidden = !isVisible;
  }

  function handleClick(event) {
    event?.preventDefault?.();
    windowObject.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }

  windowObject.addEventListener('scroll', sync, { passive: true });
  button.addEventListener('click', handleClick);
  sync();

  return {
    sync,
    destroy() {
      windowObject.removeEventListener('scroll', sync, { passive: true });
      button.removeEventListener('click', handleClick);
    },
  };
}
