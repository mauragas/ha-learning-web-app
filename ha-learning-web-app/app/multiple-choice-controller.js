function createFallbackFeedbackElement() {
  return {
    className: '',
    textContent: '',
    replaceWith() {},
    remove() {},
  };
}

function createFeedbackElement(className, textContent) {
  const element = typeof document !== 'undefined' && typeof document.createElement === 'function'
    ? document.createElement('p')
    : createFallbackFeedbackElement();

  element.className = className;
  element.textContent = textContent;
  return element;
}

function buildDefaultCheckedFeedback({ correctAnswer, response }) {
  if (response?.checked !== true || !response?.selectedChoice) {
    return null;
  }

  if (response.isCorrect) {
    return createFeedbackElement(
      'quiz-feedback is-correct',
      `Correct — option ${response.selectedChoice} is the right answer.`,
    );
  }

  return createFeedbackElement(
    'quiz-feedback is-incorrect',
    `Incorrect — you chose ${response.selectedChoice}, but the correct answer is ${correctAnswer}.`,
  );
}

function buildDefaultPendingFeedback() {
  return createFeedbackElement('quiz-feedback is-pending', 'Select an option before checking your answer.');
}

function replaceFeedback(section, nextFeedback) {
  if (!section || typeof section.querySelector !== 'function') {
    return;
  }

  const existingFeedback = section.querySelector('.quiz-feedback');
  if (existingFeedback && nextFeedback) {
    if (typeof existingFeedback.replaceWith === 'function') {
      existingFeedback.replaceWith(nextFeedback);
      return;
    }
  }

  if (existingFeedback && !nextFeedback) {
    if (typeof existingFeedback.remove === 'function') {
      existingFeedback.remove();
    }
    return;
  }

  if (!existingFeedback && nextFeedback && typeof section.append === 'function') {
    section.append(nextFeedback);
  }
}

export function createMultipleChoiceController(options = {}) {
  const {
    studyId,
    correctAnswer,
    checkAnswerScrollDurationMs = 900,
    inputs = [],
    section,
    checkButton,
    clearButton,
    getQuestionResponse = () => null,
    setQuestionResponse = () => {},
    clearQuestionResponse = () => {},
    setRevealed = () => {},
    answerToggleController = null,
    syncQuestionCardState = () => {},
    syncProgress = () => {},
    focusBlock = () => {},
    buildCheckedFeedback = ({ response }) => buildDefaultCheckedFeedback({ correctAnswer, response }),
    buildPendingFeedback = buildDefaultPendingFeedback,
  } = options;

  if (!studyId) {
    throw new Error('A study ID must be provided.');
  }

  if (!section) {
    throw new Error('A choice section must be provided.');
  }

  if (!checkButton) {
    throw new Error('A check answer button must be provided.');
  }

  if (!clearButton) {
    throw new Error('A clear choice button must be provided.');
  }

  const inputList = Array.isArray(inputs) ? inputs : [];

  function getSelectedChoice() {
    const checkedInput = inputList.find((input) => input?.checked);
    if (checkedInput?.value) {
      return checkedInput.value;
    }

    return getQuestionResponse(studyId)?.selectedChoice || null;
  }

  function sync() {
    const response = getQuestionResponse(studyId);
    checkButton.textContent = response?.checked ? 'Check again' : 'Check answer';
    replaceFeedback(section, buildCheckedFeedback({ response }));
    answerToggleController?.sync?.();
    syncQuestionCardState();
    return response;
  }

  function handleInputChange(event) {
    const selectedChoice = event?.currentTarget?.value || null;
    if (!selectedChoice) {
      return;
    }

    setQuestionResponse(studyId, {
      selectedChoice,
      checked: false,
      isCorrect: null,
    });
    sync();
    syncProgress();
  }

  function check(event) {
    event?.preventDefault?.();
    const selectedChoice = getSelectedChoice();
    if (!selectedChoice) {
      replaceFeedback(section, buildPendingFeedback());
      return null;
    }

    const isCorrect = selectedChoice === correctAnswer;
    setQuestionResponse(studyId, {
      selectedChoice,
      checked: true,
      isCorrect,
    });
    setRevealed(studyId, true);
    sync();
    syncProgress();
    focusBlock(studyId, {
      scrollTargetSelector: '.answer-panel',
      scrollDurationMs: checkAnswerScrollDurationMs,
    });

    return {
      selectedChoice,
      isCorrect,
    };
  }

  function clear(event) {
    event?.preventDefault?.();
    inputList.forEach((input) => {
      if (input) {
        input.checked = false;
      }
    });
    clearQuestionResponse(studyId);
    sync();
    syncProgress();
    focusBlock(studyId);
  }

  inputList.forEach((input) => {
    input?.addEventListener?.('change', handleInputChange);
  });
  checkButton.addEventListener('click', check);
  clearButton.addEventListener('click', clear);
  sync();

  return {
    sync,
    check,
    clear,
    destroy() {
      inputList.forEach((input) => {
        input?.removeEventListener?.('change', handleInputChange);
      });
      checkButton.removeEventListener('click', check);
      clearButton.removeEventListener('click', clear);
    },
  };
}
