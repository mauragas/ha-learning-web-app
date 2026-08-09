function isInternalLink(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    return false;
  }
  if (
    trimmed.startsWith('#')
    || trimmed.startsWith('?')
    || trimmed.startsWith('/')
    || trimmed.startsWith('./')
    || trimmed.startsWith('../')
  ) {
    return true;
  }

  if (/^(mailto:|tel:)/i.test(trimmed)) {
    return false;
  }

  try {
    const currentUrl = typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : 'http://127.0.0.1/';
    return new URL(trimmed, currentUrl).origin === new URL(currentUrl).origin;
  } catch {
    return false;
  }
}

function replaceInlineMarkdownLinks(text, renderLink) {
  const source = String(text || '');
  let index = 0;
  let result = '';

  while (index < source.length) {
    const labelStart = source.indexOf('[', index);
    if (labelStart === -1) {
      result += source.slice(index);
      break;
    }

    const labelEnd = source.indexOf(']', labelStart + 1);
    if (labelEnd === -1 || source[labelEnd + 1] !== '(') {
      result += source.slice(index, labelStart + 1);
      index = labelStart + 1;
      continue;
    }

    const urlEnd = source.indexOf(')', labelEnd + 2);
    if (urlEnd === -1) {
      result += source.slice(index, labelStart + 1);
      index = labelStart + 1;
      continue;
    }

    const label = source.slice(labelStart + 1, labelEnd);
    const url = source.slice(labelEnd + 2, urlEnd);
    if (!label || !url || url.includes('(')) {
      result += source.slice(index, urlEnd + 1);
      index = urlEnd + 1;
      continue;
    }

    result += source.slice(index, labelStart);
    result += renderLink(label, url);
    index = urlEnd + 1;
  }

  return result;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

(function attachMarkdownInline(globalScope, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  globalScope.learningAppMarkdownInline = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, () => {
  function sanitizeUrl(url) {
    const trimmed = String(url || '').trim();
    if (trimmed.toLowerCase().startsWith('javascript:')) {
      return '#';
    }
    return escapeHtml(trimmed);
  }

  function renderInlineMarkdown(text) {
    let tokenIndex = 0;
    const tokens = [];
    let prepared = String(text || '').replace(/`([^`]+)`/g, (_, code) => {
      const token = `@@CODE_${tokenIndex}@@`;
      tokens.push({ token, html: `<code>${escapeHtml(code)}</code>` });
      tokenIndex += 1;
      return token;
    });

    prepared = escapeHtml(prepared);
    prepared = replaceInlineMarkdownLinks(prepared, (label, url) => {
      const safeUrl = sanitizeUrl(url);
      const attrs = isInternalLink(url)
        ? `href="${safeUrl}"`
        : `href="${safeUrl}" target="_blank" rel="noreferrer"`;
      return `<a ${attrs}>${label}</a>`;
    });
    prepared = prepared.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    prepared = prepared.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    tokens.forEach(({ token, html }) => {
      prepared = prepared.replace(token, html);
    });

    return prepared;
  }

  return {
    escapeHtml,
    sanitizeUrl,
    isInternalLink,
    renderInlineMarkdown,
  };
});
