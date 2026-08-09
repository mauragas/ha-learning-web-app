import test from 'node:test';
import assert from 'node:assert/strict';
import {
  focusRenderedHashTarget,
  resolveQuestionStudyIdFromHash,
} from '../hash-navigation.js';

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

test('focusRenderedHashTarget uses the study-block focus helper for question anchors', () => {
  const focusCalls = [];
  const questionCard = {
    dataset: {
      studyId: 'study-q81',
    },
  };
  const documentView = {
    querySelector(selector) {
      if (selector === '#q81') {
        return questionCard;
      }
      return null;
    },
  };

  const result = focusRenderedHashTarget({
    documentView,
    hashTarget: 'q81',
    focusBlock(studyId) {
      focusCalls.push(studyId);
    },
    cssEscape: (value) => value,
  });

  assert.deepEqual(focusCalls, ['study-q81']);
  assert.equal(result?.action, 'focus-study');
  assert.equal(result?.target, questionCard);
});

test('focusRenderedHashTarget falls back to highlighting and scrolling plain section anchors', () => {
  const frameQueue = [];
  const timeouts = [];
  const sectionTarget = {
    classList: createClassList(),
    scrollIntoViewCalls: [],
    scrollIntoView(options) {
      this.scrollIntoViewCalls.push(options);
    },
  };
  const documentView = {
    querySelector(selector) {
      if (selector === '#restore-flow') {
        return sectionTarget;
      }
      return null;
    },
  };

  const result = focusRenderedHashTarget({
    documentView,
    hashTarget: 'restore-flow',
    cssEscape: (value) => value,
    requestAnimationFrameFn(callback) {
      frameQueue.push(callback);
      return frameQueue.length;
    },
    setTimeoutFn(callback, delay) {
      timeouts.push({ callback, delay });
      return timeouts.length;
    },
  });

  assert.equal(result?.action, 'scroll-target');
  assert.equal(sectionTarget.classList.contains('is-highlighted'), true);
  assert.equal(frameQueue.length, 1);
  frameQueue[0]();
  assert.deepEqual(sectionTarget.scrollIntoViewCalls, [{ behavior: 'smooth', block: 'start' }]);
  assert.deepEqual(timeouts.map((entry) => entry.delay), [1800]);
  timeouts[0].callback();
  assert.equal(sectionTarget.classList.contains('is-highlighted'), false);
});

test('focusRenderedHashTarget returns null when the hash id is not rendered in the current document', () => {
  const documentView = {
    querySelector() {
      return null;
    },
  };

  assert.equal(
    focusRenderedHashTarget({
      documentView,
      hashTarget: 'missing-question',
      cssEscape: (value) => value,
    }),
    null,
  );
});

test('resolveQuestionStudyIdFromHash matches question hashes by visible source label when the rendered anchor uses a global id', () => {
  const blocks = [
    {
      kind: 'question',
      studyId: 'study-local-14',
      sourceLabel: '14',
      questionAnchorId: 'q245',
    },
  ];

  assert.equal(resolveQuestionStudyIdFromHash(blocks, '#q14'), 'study-local-14');
  assert.equal(resolveQuestionStudyIdFromHash(blocks, '#q245'), 'study-local-14');
});
