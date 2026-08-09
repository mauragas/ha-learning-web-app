import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultipleChoiceController } from '../multiple-choice-controller.js';

function createButtonStub(initialText = '') {
  const listeners = new Map();
  return {
    textContent: initialText,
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
          currentTarget: this,
          ...event,
        });
      }
    },
  };
}

function createInputStub(value) {
  const listeners = new Map();
  return {
    value,
    checked: false,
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
        handler({
          preventDefault() {},
          currentTarget: this,
        });
      }
    },
  };
}

function createSectionStub() {
  let feedbackNode = null;
  return {
    append(node) {
      feedbackNode = node;
    },
    querySelector(selector) {
      if (selector === '.quiz-feedback') {
        return feedbackNode;
      }
      return null;
    },
    getFeedbackText() {
      return feedbackNode?.textContent ?? null;
    },
  };
}

test('multiple choice controller checks an answer in place and focuses the revealed answer panel without rerendering', () => {
  let response = null;
  let revealed = false;
  const section = createSectionStub();
  const checkButton = createButtonStub('Check answer');
  const clearButton = createButtonStub('Clear choice');
  const inputA = createInputStub('A');
  const inputB = createInputStub('B');
  const focusCalls = [];
  let progressSyncCount = 0;
  let questionCardSyncCount = 0;
  let answerToggleSyncCount = 0;

  const controller = createMultipleChoiceController({
    studyId: 'study-37',
    correctAnswer: 'B',
    inputs: [inputA, inputB],
    section,
    checkButton,
    clearButton,
    getQuestionResponse: () => response,
    setQuestionResponse: (_studyId, nextResponse) => {
      response = nextResponse;
    },
    clearQuestionResponse: () => {
      response = null;
    },
    setRevealed: (_studyId, value) => {
      revealed = value;
    },
    answerToggleController: {
      sync() {
        answerToggleSyncCount += 1;
      },
    },
    syncQuestionCardState() {
      questionCardSyncCount += 1;
    },
    syncProgress() {
      progressSyncCount += 1;
    },
    focusBlock(studyId, options = {}) {
      focusCalls.push({ studyId, options });
    },
  });

  inputA.checked = true;
  controller.check();

  assert.deepEqual(response, {
    selectedChoice: 'A',
    checked: true,
    isCorrect: false,
  }, 'checked response should be persisted in place');
  assert.equal(revealed, true, 'checking an answer should reveal the answer panel');
  assert.equal(checkButton.textContent, 'Check again', 'the button label should update without a full rerender');
  assert.match(section.getFeedbackText() || '', /Incorrect — you chose A, but the correct answer is B\./);
  assert.deepEqual(focusCalls, [
    {
      studyId: 'study-37',
      options: {
        scrollTargetSelector: '.answer-panel',
        scrollDurationMs: 900,
      },
    },
  ], 'checking should focus the revealed answer panel with the slower check-answer animation');
  assert.equal(progressSyncCount, 1, 'document and sidebar progress should be refreshed without rerendering the full document');
  assert.equal(questionCardSyncCount > 0, true, 'the current question card state should be synchronized in place');
  assert.equal(answerToggleSyncCount > 0, true, 'the reveal button state should stay in sync with the revealed answer');

  inputA.checked = false;
  inputB.checked = true;
  inputB.dispatch('change');

  assert.deepEqual(response, {
    selectedChoice: 'B',
    checked: false,
    isCorrect: null,
  }, 'changing the selected option should clear the checked result in place');
  assert.equal(checkButton.textContent, 'Check answer', 'changing selection should switch the button back to check mode');
});
