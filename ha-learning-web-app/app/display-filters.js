export function shouldIncludeBlockForDisplay(block, options = {}) {
  const {
    showUnansweredOnly = false,
    showCompletedNotesOnly = false,
    isAnswered = () => false,
    isNoteDone = () => false,
  } = options;

  if (block?.kind === 'question') {
    if (!showUnansweredOnly) {
      return true;
    }
    return !isAnswered(block.studyId);
  }

  if (block?.kind === 'note') {
    if (!showCompletedNotesOnly) {
      return true;
    }
    return isNoteDone(block.studyId);
  }

  return true;
}
