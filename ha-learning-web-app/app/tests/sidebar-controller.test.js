import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSidebarController,
  resolveSidebarOpenStateForView,
  scrollActiveSidebarItemIntoView,
} from '../sidebar-controller.js';

function createMockElement(initialClassName = '') {
  const classes = new Set(initialClassName.split(/\s+/).filter(Boolean));
  return {
    querySelector: (selector) => {
      if (selector === '.sidebar-toggle-icon') {
        return { textContent: '☰' };
      }
      if (selector === '.sidebar-toggle-label') {
        return { textContent: 'Menu' };
      }
      return null;
    },
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) {
            classes.delete(name);
            return false;
          }
          classes.add(name);
          return true;
        }

        if (force) {
          classes.add(name);
          return true;
        }

        classes.delete(name);
        return false;
      },
      contains: (name) => classes.has(name),
      toString: () => Array.from(classes).join(' '),
    },
    setAttribute: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

test('toggle controller updates shell and button state', () => {
  const appShell = createMockElement();
  const sidebarToggle = createMockElement();
  const sidebarBackdrop = createMockElement();

  const controller = createSidebarController({
    appShell,
    sidebarToggle,
    sidebarBackdrop,
    isMobile: () => false,
    initialOpen: true,
  });

  assert.equal(appShell.classList.contains('is-sidebar-open'), true);
  assert.equal(appShell.classList.contains('is-sidebar-collapsed'), false);
  assert.equal(appShell.classList.contains('is-sidebar-overlay-open'), false);

  controller.toggle();

  assert.equal(appShell.classList.contains('is-sidebar-open'), false);
  assert.equal(appShell.classList.contains('is-sidebar-collapsed'), true);
  assert.equal(sidebarToggle.classList.contains('is-collapsed'), true);

  controller.setOpen(true);

  assert.equal(appShell.classList.contains('is-sidebar-open'), true);
  assert.equal(sidebarToggle.classList.contains('is-collapsed'), false);
  assert.equal(appShell.classList.contains('is-sidebar-collapsed'), false);
  assert.equal(appShell.classList.contains('is-sidebar-overlay-open'), false);
});

test('mobile sidebar toggles overlay-open state for scroll locking', () => {
  const appShell = createMockElement();
  const sidebarToggle = createMockElement();
  const sidebarBackdrop = createMockElement();

  const controller = createSidebarController({
    appShell,
    sidebarToggle,
    sidebarBackdrop,
    isMobile: () => true,
    initialOpen: true,
  });

  assert.equal(appShell.classList.contains('is-sidebar-open'), true);
  assert.equal(appShell.classList.contains('is-sidebar-overlay-open'), true);

  controller.close();

  assert.equal(appShell.classList.contains('is-sidebar-open'), false);
  assert.equal(appShell.classList.contains('is-sidebar-overlay-open'), false);
  assert.equal(appShell.classList.contains('is-sidebar-collapsed'), true);
});

test('resolveSidebarOpenStateForView keeps desktop path navigation open but closes mobile path overlays', () => {
  assert.equal(resolveSidebarOpenStateForView({ view: 'path', isMobile: false }), true);
  assert.equal(resolveSidebarOpenStateForView({ view: 'path', isMobile: true }), false);
  assert.equal(resolveSidebarOpenStateForView({ view: 'exam', isMobile: false }), false);
  assert.equal(resolveSidebarOpenStateForView({ view: 'root', isMobile: true }), false);
});

test('active sidebar document scroll is scheduled on the next animation frame', () => {
  const activeItem = {
    scrollIntoViewCalls: [],
    scrollIntoView(options) {
      this.scrollIntoViewCalls.push(options);
    },
  };
  const frameQueue = [];
  const libraryList = {
    querySelector(selector) {
      if (selector === '.library-item.is-active') {
        return activeItem;
      }

      if (selector === '.path-item.is-active') {
        return null;
      }

      return null;
    },
  };

  const result = scrollActiveSidebarItemIntoView({
    libraryList,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
  });

  assert.equal(result, activeItem, 'the active sidebar item should be returned');
  assert.deepEqual(activeItem.scrollIntoViewCalls, [], 'scrolling should wait for the animation frame');
  assert.equal(frameQueue.length, 1, 'the scroll should be scheduled with requestAnimationFrame');

  frameQueue[0]();

  assert.deepEqual(activeItem.scrollIntoViewCalls, [
    { behavior: 'smooth', block: 'nearest', inline: 'nearest' },
  ], 'the active sidebar item should be scrolled smoothly into view');
});

test('active sidebar document scrolling no-ops when no selected document is rendered', () => {
  const frameQueue = [];
  const libraryList = {
    querySelector() {
      return null;
    },
  };

  const result = scrollActiveSidebarItemIntoView({
    libraryList,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
  });

  assert.equal(result, null, 'no active item should be returned when nothing is selected');
  assert.equal(frameQueue.length, 0, 'no scroll should be scheduled without an active item');
});

test('active sidebar scroll prefers the selected document row over the selected path summary', () => {
  const activeLibraryItem = {
    scrollIntoViewCalls: [],
    scrollIntoView(options) {
      this.scrollIntoViewCalls.push(options);
    },
  };
  const activePathItem = {
    scrollIntoViewCalls: [],
    scrollIntoView(options) {
      this.scrollIntoViewCalls.push(options);
    },
  };
  const frameQueue = [];
  const libraryList = {
    querySelector(selector) {
      if (selector === '.library-item.is-active') {
        return activeLibraryItem;
      }

      if (selector === '.path-item.is-active') {
        return activePathItem;
      }

      return null;
    },
  };

  const result = scrollActiveSidebarItemIntoView({
    libraryList,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
  });

  assert.equal(result, activeLibraryItem, 'the active document row should take precedence over the path summary');

  frameQueue[0]();

  assert.deepEqual(activeLibraryItem.scrollIntoViewCalls, [
    { behavior: 'smooth', block: 'nearest', inline: 'nearest' },
  ]);
  assert.deepEqual(activePathItem.scrollIntoViewCalls, [], 'the path summary should not steal the auto-scroll target when a document row is active');
});

test('active sidebar scroll falls back to the selected path summary for README landing pages', () => {
  const activePathItem = {
    scrollIntoViewCalls: [],
    scrollIntoView(options) {
      this.scrollIntoViewCalls.push(options);
    },
  };
  const frameQueue = [];
  const libraryList = {
    querySelector(selector) {
      if (selector === '.library-item.is-active') {
        return null;
      }

      if (selector === '.path-item.is-active') {
        return activePathItem;
      }

      return null;
    },
  };

  const result = scrollActiveSidebarItemIntoView({
    libraryList,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
  });

  assert.equal(result, activePathItem, 'the selected path summary should be returned when no module item is active');
  assert.equal(frameQueue.length, 1, 'README landing pages should still schedule a sidebar scroll');

  frameQueue[0]();

  assert.deepEqual(activePathItem.scrollIntoViewCalls, [
    { behavior: 'smooth', block: 'nearest', inline: 'nearest' },
  ]);
});
