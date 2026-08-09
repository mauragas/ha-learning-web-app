export function resolveSidebarOpenStateForView(options = {}) {
  const {
    view = 'root',
    isMobile = false,
  } = options;

  if (view !== 'path') {
    return false;
  }

  return !isMobile;
}

export function createSidebarController(options = {}) {
  const {
    appShell,
    sidebar,
    sidebarToggle,
    sidebarBackdrop,
    isMobile = () => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return false;
      }

      return window.matchMedia('(max-width: 960px)').matches;
    },
    initialOpen,
  } = options;

  if (!appShell) {
    throw new Error('A shell element must be provided.');
  }

  let isOpen = typeof initialOpen === 'boolean' ? initialOpen : !isMobile();

  function sync() {
    const mobile = isMobile();
    appShell.classList.toggle('is-sidebar-open', isOpen);
    appShell.classList.toggle('is-sidebar-collapsed', !isOpen);
    appShell.classList.toggle('is-sidebar-overlay-open', Boolean(mobile && isOpen));

    if (sidebarBackdrop) {
      sidebarBackdrop.classList.toggle('is-visible', Boolean(mobile && isOpen));
    }

    if (sidebarToggle) {
      sidebarToggle.setAttribute('aria-expanded', String(isOpen));
      sidebarToggle.classList.toggle('is-active', isOpen);
      sidebarToggle.classList.toggle('is-collapsed', !isOpen);

      const icon = sidebarToggle.querySelector('.sidebar-toggle-icon');
      if (icon) {
        icon.textContent = isOpen ? '✕' : '☰';
      }

      const label = sidebarToggle.querySelector('.sidebar-toggle-label');
      if (label) {
        label.textContent = isOpen ? 'Close' : 'Menu';
      }
    }

    if (sidebar?.dataset) {
      sidebar.dataset.open = String(isOpen);
    }
  }

  function setOpen(nextOpen) {
    isOpen = Boolean(nextOpen);
    sync();
  }

  function open() {
    setOpen(true);
  }

  function close() {
    setOpen(false);
  }

  function toggle() {
    setOpen(!isOpen);
  }

  function handleResize() {
    sync();
  }

  const mediaQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 960px)')
    : null;

  mediaQuery?.addEventListener?.('change', handleResize);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleResize);
  }

  sync();

  return {
    open,
    close,
    toggle,
    setOpen,
    isOpen: () => isOpen,
    isMobileView: () => isMobile(),
    destroy() {
      mediaQuery?.removeEventListener?.('change', handleResize);
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleResize);
      }
    },
  };
}

export function scrollActiveSidebarItemIntoView(options = {}) {
  const {
    libraryList,
    activeLibrarySelector = '.library-item.is-active',
    activePathSelector = '.path-item.is-active',
    requestAnimationFrameFn = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
      ? window.requestAnimationFrame.bind(window)
      : null,
  } = options;

  if (!libraryList || typeof libraryList.querySelector !== 'function') {
    return null;
  }

  const activeItem = libraryList.querySelector(activeLibrarySelector)
    || libraryList.querySelector(activePathSelector);
  if (!activeItem || typeof activeItem.scrollIntoView !== 'function') {
    return activeItem || null;
  }

  const scrollToActiveItem = () => {
    if (typeof activeItem.isConnected === 'boolean' && !activeItem.isConnected) {
      return;
    }

    activeItem.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  };

  if (typeof requestAnimationFrameFn === 'function') {
    requestAnimationFrameFn(scrollToActiveItem);
    return activeItem;
  }

  scrollToActiveItem();
  return activeItem;
}
