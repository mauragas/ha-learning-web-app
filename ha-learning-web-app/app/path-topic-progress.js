function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

export function isPathTopicListSectionTitle(title) {
  const normalizedTitle = normalizeText(title).toLowerCase();
  return normalizedTitle === 'topics' || normalizedTitle === 'modules';
}

export function buildPathTopicProgressEntries(pathEntry, getProgressSummary, currentDocumentPath = null) {
  const documents = Array.isArray(pathEntry?.documents) ? pathEntry.documents : [];
  return documents.map((documentEntry) => {
    const progress = typeof getProgressSummary === 'function'
      ? getProgressSummary(documentEntry.questionStudyIds)
      : { answered: 0, total: 0, percent: 0 };

    return {
      documentPath: documentEntry.path,
      title: documentEntry.title || documentEntry.path,
      noteCount: Number.isFinite(documentEntry.noteCount) ? documentEntry.noteCount : 0,
      answered: Number.isFinite(progress?.answered) ? progress.answered : 0,
      total: Number.isFinite(progress?.total) ? progress.total : 0,
      percent: Number.isFinite(progress?.percent)
        ? progress.percent
        : ((Number.isFinite(progress?.total) && progress.total > 0)
          ? Math.round(((progress.answered || 0) / progress.total) * 100)
          : 0),
      isActive: documentEntry.path === currentDocumentPath,
    };
  });
}

export function buildTopicProgressMetaText(entry = {}) {
  const answered = Number.isFinite(entry.answered) ? entry.answered : 0;
  const total = Number.isFinite(entry.total) ? entry.total : 0;
  const noteCount = Number.isFinite(entry.noteCount) ? entry.noteCount : 0;
  return `${answered}/${total} answered · ${noteCount} notes`;
}

export function shouldRenderInlineTopicProgress(options = {}) {
  const matchedLinkCount = Number.isFinite(options.matchedLinkCount) ? options.matchedLinkCount : 0;
  if (matchedLinkCount !== 1) {
    return false;
  }

  const normalizedListItemText = normalizeText(options.listItemText);
  const normalizedPrimaryLinkText = normalizeText(options.primaryLinkText);
  if (!normalizedListItemText || !normalizedPrimaryLinkText) {
    return false;
  }

  return normalizedListItemText === normalizedPrimaryLinkText;
}
