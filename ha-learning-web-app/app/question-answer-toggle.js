export function createQuestionAnswerToggleController(options = {}) {
  const {
    studyId,
    revealButton,
    answerContainer,
    isRevealed = () => false,
    setRevealed = () => {},
    focusBlock = () => {},
  } = options;

  if (!studyId) {
    throw new Error('A study ID must be provided.');
  }

  if (!revealButton) {
    throw new Error('A reveal button must be provided.');
  }

  if (!answerContainer) {
    throw new Error('An answer container must be provided.');
  }

  function sync() {
    const revealed = Boolean(isRevealed(studyId));
    revealButton.textContent = revealed ? 'Hide answer' : 'Reveal answer';
    answerContainer.hidden = !revealed;
    return revealed;
  }

  function toggle(event) {
    event?.preventDefault?.();
    const nextValue = !isRevealed(studyId);
    setRevealed(studyId, nextValue);
    sync();
    focusBlock(studyId, nextValue ? { scrollTargetSelector: '.answer-panel' } : {});
    return nextValue;
  }

  revealButton.addEventListener('click', toggle);
  sync();

  return {
    sync,
    toggle,
    destroy() {
      revealButton.removeEventListener('click', toggle);
    },
  };
}
