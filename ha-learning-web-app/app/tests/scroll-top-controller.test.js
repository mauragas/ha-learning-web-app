import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrollTopController } from '../scroll-top-controller.js';

function createClassList() {
  const tokens = new Set();
  return {
    add(...names) {
      names.forEach((name) => tokens.add(name));
    },
    remove(...names) {
      names.forEach((name) => tokens.delete(name));
    },
    toggle(name, force) {
      if (force === undefined) {
        if (tokens.has(name)) {
          tokens.delete(name);
          return false;
        }
        tokens.add(name);
        return true;
      }

      if (force) {
        tokens.add(name);
        return true;
      }

      tokens.delete(name);
      return false;
    },
    contains(name) {
      return tokens.has(name);
    },
  };
}

function createButtonStub() {
  const listeners = new Map();
  return {
    classList: createClassList(),
    hidden: false,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type, handler) {
      if (listeners.get(type) === handler) {
        listeners.delete(type);
      }
    },
    dispatch(type, event = {}) {
      const handler = listeners.get(type);
      if (handler) {
        handler({
          preventDefault() {},
          ...event,
        });
      }
    },
  };
}

function createWindowStub(initialScrollY = 0) {
  const listeners = new Map();
  return {
    scrollY: initialScrollY,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type, handler) {
      if (listeners.get(type) === handler) {
        listeners.delete(type);
      }
    },
    dispatch(type) {
      const handler = listeners.get(type);
      if (handler) {
        handler();
      }
    },
    scrollToCalls: [],
    scrollTo(options) {
      this.scrollToCalls.push(options);
    },
  };
}

test('scroll top controller keeps the button hidden until the page is scrolled past the threshold', () => {
  const button = createButtonStub();
  const windowStub = createWindowStub(40);

  createScrollTopController({
    button,
    windowObject: windowStub,
    threshold: 160,
  });

  assert.equal(button.classList.contains('is-visible'), false, 'button should start hidden near the top of the page');
  assert.equal(button.hidden, true, 'button should be hidden from assistive tech until it is needed');

  windowStub.scrollY = 240;
  windowStub.dispatch('scroll');

  assert.equal(button.classList.contains('is-visible'), true, 'button should appear after scrolling down');
  assert.equal(button.hidden, false, 'button should become available once visible');
});

test('scroll top controller scrolls smoothly back to the top when activated', () => {
  const button = createButtonStub();
  const windowStub = createWindowStub(320);

  createScrollTopController({
    button,
    windowObject: windowStub,
    threshold: 160,
  });

  button.dispatch('click');

  assert.deepEqual(windowStub.scrollToCalls, [
    { top: 0, behavior: 'smooth' },
  ], 'button should trigger a smooth scroll to the top');
});

test('scroll top controller removes listeners when destroyed', () => {
  const button = createButtonStub();
  const windowStub = createWindowStub(240);
  const controller = createScrollTopController({
    button,
    windowObject: windowStub,
    threshold: 160,
  });

  controller.destroy();
  windowStub.scrollY = 0;
  windowStub.dispatch('scroll');

  assert.equal(button.classList.contains('is-visible'), true, 'destroy should stop future scroll updates from changing the last visible state');
});
