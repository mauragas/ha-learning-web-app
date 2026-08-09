export function slugifySectionTitle(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function normalizeHashFragment(rawHash) {
  const trimmed = String(rawHash || '').trim();
  if (!trimmed) {
    return '';
  }

  const withoutHash = trimmed.replace(/^#/, '');
  if (!withoutHash) {
    return '';
  }

  try {
    return slugifySectionTitle(decodeURIComponent(withoutHash));
  } catch {
    return slugifySectionTitle(withoutHash);
  }
}

function buildQuestionAnchorId(block) {
  const explicitAnchorId = String(block?.questionAnchorId || '').trim().toLowerCase();
  if (/^q\d+$/.test(explicitAnchorId)) {
    return explicitAnchorId;
  }

  const rawLabel = String(block?.sourceLabel || '').trim();
  if (!/^\d+$/.test(rawLabel)) {
    return null;
  }
  return `q${rawLabel}`;
}

export function buildBlockAnchorTargets(blocks) {
  const seenSectionPaths = new Set();
  const seenAnchorIds = new Set();

  return (Array.isArray(blocks) ? blocks : []).map((block) => {
    const ids = [];
    const pathSegments = [];

    for (const segment of Array.isArray(block?.sectionPath) ? block.sectionPath : []) {
      if (!segment) {
        continue;
      }

      pathSegments.push(String(segment));
      const pathKey = pathSegments.map((part) => part.toLowerCase()).join('\u001f');
      if (seenSectionPaths.has(pathKey)) {
        continue;
      }
      seenSectionPaths.add(pathKey);

      const baseId = slugifySectionTitle(segment) || 'section';
      let uniqueId = baseId;
      let suffix = 2;
      while (seenAnchorIds.has(uniqueId)) {
        uniqueId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      seenAnchorIds.add(uniqueId);
      ids.push(uniqueId);
    }

    const questionAnchorId = buildQuestionAnchorId(block);
    if (questionAnchorId && !seenAnchorIds.has(questionAnchorId)) {
      seenAnchorIds.add(questionAnchorId);
      ids.push(questionAnchorId);
    }

    return {
      studyId: block?.studyId || null,
      ids,
      primaryId: ids.at(-1) || null,
    };
  });
}

function orderDocumentEntries(documentEntries, currentDocumentPath) {
  const entries = Array.isArray(documentEntries) ? documentEntries : [];
  return [
    ...entries.filter((entry) => entry?.path === currentDocumentPath),
    ...entries.filter((entry) => entry?.path !== currentDocumentPath),
  ];
}

function buildCandidateHashIds(entry) {
  const candidateIds = new Set();

  if (entry?.title) {
    const titleId = slugifySectionTitle(entry.title);
    if (titleId) {
      candidateIds.add(titleId);
    }
  }

  for (const sectionTitle of Array.isArray(entry?.sections) ? entry.sections : []) {
    const sectionId = slugifySectionTitle(sectionTitle);
    if (sectionId) {
      candidateIds.add(sectionId);
    }
  }

  return candidateIds;
}

export function findDocumentPathForHash(documentEntries, currentDocumentPath, rawHash) {
  const normalizedHash = normalizeHashFragment(rawHash);
  if (!normalizedHash) {
    return null;
  }

  const orderedEntries = orderDocumentEntries(documentEntries, currentDocumentPath);

  for (const entry of orderedEntries) {
    if (buildCandidateHashIds(entry).has(normalizedHash)) {
      return entry.path || null;
    }
  }

  return null;
}
