import test from 'node:test';
import assert from 'node:assert/strict';
import { focusStudyBlock } from '../study-block-focus.js';

function createClassList() {
  const tokens = new Set();
  return {
    add(...names) {
      names.forEach((name) => tokens.add(name));
    },
    remove(...names) {
      names.forEach((name) => tokens.delete(name));
    },
    contains(name) {
      return tokens.has(name);
    },
  };
}

function runNextFrame(frameQueue, timestamp) {
  const callback = frameQueue.shift();
  assert.equal(typeof callback, 'function', 'an animation frame callback should be queued');
  callback(timestamp);
}

test('focusStudyBlock scrolls the revealed answer panel on the next animation frame while keeping the question highlighted', () => {
  const answerPanel = {
    getBoundingClientRect() {
      return {
        top: 680,
      };
    },
  };

  const questionCard = {
    classList: createClassList(),
    querySelector(selector) {
      if (selector === '.answer-panel') {
        return answerPanel;
      }
      return null;
    },
  };

  const documentView = {
    querySelector(selector) {
      if (selector === '[data-study-id="study-42"]') {
        return questionCard;
      }
      return null;
    },
  };

  const frameQueue = [];
  const scheduledTimeouts = [];
  const windowStub = {
    scrollY: 120,
    scrollToCalls: [],
    scrollTo(options) {
      this.scrollToCalls.push(options);
      this.scrollY = options.top;
    },
  };

  const result = focusStudyBlock({
    documentView,
    studyId: 'study-42',
    scrollTargetSelector: '.answer-panel',
    cssEscape: (value) => value,
    windowObject: windowStub,
    scrollDurationMs: 600,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
    setTimeoutFn(callback, delay) {
      scheduledTimeouts.push({ callback, delay });
      return 1;
    },
  });

  assert.equal(result?.target, questionCard, 'the matching question card should be returned');
  assert.equal(result?.scrollTarget, answerPanel, 'the answer panel should be used as the scroll target');
  assert.equal(questionCard.classList.contains('is-highlighted'), true, 'the question card should be highlighted immediately');
  assert.equal(windowStub.scrollToCalls.length, 0, 'scrolling should wait until the next animation frame');
  assert.equal(frameQueue.length, 1, 'the scroll should be scheduled with requestAnimationFrame');
  assert.deepEqual(scheduledTimeouts.map((entry) => entry.delay), [1800], 'highlight cleanup should keep the current timeout');

  runNextFrame(frameQueue, 0);

  assert.equal(windowStub.scrollToCalls.length, 0, 'the deferred callback should start the animation rather than jumping immediately');
  assert.equal(frameQueue.length, 1, 'the custom animation should schedule a follow-up frame');

  runNextFrame(frameQueue, 150);
  runNextFrame(frameQueue, 300);
  runNextFrame(frameQueue, 450);
  runNextFrame(frameQueue, 600);

  assert.equal(windowStub.scrollToCalls.length >= 4, true, 'the viewport should move through multiple animation steps for a smoother scroll');
  assert.equal(windowStub.scrollToCalls[0].top > 120, true, 'the first scroll step should move toward the target');
  assert.equal(windowStub.scrollToCalls.at(-1).top, 800, 'the final scroll step should align the answer panel to the top of the viewport');

  scheduledTimeouts[0].callback();

  assert.equal(questionCard.classList.contains('is-highlighted'), false, 'the highlight should be removed after the timeout');
});

test('focusStudyBlock centers question cards more comfortably in the viewport by default', () => {
  const questionCard = {
    classList: createClassList(),
    getBoundingClientRect() {
      return {
        top: 680,
        bottom: 1000,
        height: 320,
      };
    },
    querySelector() {
      return null;
    },
  };

  const documentView = {
    querySelector(selector) {
      if (selector === '[data-study-id="study-63"]') {
        return questionCard;
      }
      return null;
    },
  };

  const frameQueue = [];
  const windowStub = {
    innerHeight: 800,
    scrollY: 120,
    scrollToCalls: [],
    scrollTo(options) {
      this.scrollToCalls.push(options);
      this.scrollY = options.top;
    },
  };

  focusStudyBlock({
    documentView,
    studyId: 'study-63',
    cssEscape: (value) => value,
    windowObject: windowStub,
    scrollDurationMs: 600,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
    setTimeoutFn() {
      return 1;
    },
  });

  runNextFrame(frameQueue, 0);
  runNextFrame(frameQueue, 150);
  runNextFrame(frameQueue, 300);
  runNextFrame(frameQueue, 450);
  runNextFrame(frameQueue, 600);

  assert.equal(windowStub.scrollToCalls.at(-1).top, 640, 'the final scroll should keep the question comfortably below the top edge');
});
