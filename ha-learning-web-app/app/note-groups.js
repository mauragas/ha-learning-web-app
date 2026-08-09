export function groupBlocksForDisplay(blocks) {
  return (Array.isArray(blocks) ? blocks : []).map((block) => ({
    kind: block?.kind === 'note' ? 'note' : 'question',
    block,
  }));
}

export function formatNoteSectionPath(block) {
  const title = String(block?.title || '').trim();
  const sectionPath = Array.isArray(block?.sectionPath)
    ? block.sectionPath
      .map((segment) => String(segment || '').trim())
      .filter(Boolean)
    : [];

  if (!sectionPath.length) {
    return null;
  }

  const label = sectionPath.join(' → ');
  return label === title ? null : label;
}
