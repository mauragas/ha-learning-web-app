import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuestionAnswerToggleController } from '../question-answer-toggle.js';

function createButtonStub() {
  const listeners = new Map();
  return {
    textContent: '',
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

test('question answer toggle updates the existing DOM in place and focuses the answer without requesting a rerender', () => {
  let revealed = false;
  const revealButton = createButtonStub();
  const answerContainer = { hidden: true };
  const focusCalls = [];
  const controller = createQuestionAnswerToggleController({
    studyId: 'study-37',
    revealButton,
    answerContainer,
    isRevealed: () => revealed,
    setRevealed: (_studyId, value) => {
      revealed = value;
    },
    focusBlock: (studyId, options = {}) => {
      focusCalls.push({ studyId, options });
    },
  });

  assert.equal(revealButton.textContent, 'Reveal answer');
  assert.equal(answerContainer.hidden, true);

  controller.toggle();

  assert.equal(revealed, true, 'state should persist the revealed answer');
  assert.equal(revealButton.textContent, 'Hide answer', 'button copy should update in place');
  assert.equal(answerContainer.hidden, false, 'the existing answer panel should be shown without a full rerender');
  assert.deepEqual(focusCalls, [
    { studyId: 'study-37', options: { scrollTargetSelector: '.answer-panel' } },
  ], 'revealing should focus the answer panel');

  controller.toggle();

  assert.equal(revealed, false, 'state should persist hiding the answer');
  assert.equal(revealButton.textContent, 'Reveal answer');
  assert.equal(answerContainer.hidden, true, 'hiding should collapse the existing answer panel in place');
  assert.deepEqual(focusCalls[1], {
    studyId: 'study-37',
    options: {},
  }, 'hiding should move focus back to the question card');
});
