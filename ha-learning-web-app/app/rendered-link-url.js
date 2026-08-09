const DEFAULT_ALLOWED_RENDERED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

function normalizeLearningDocumentPathname(pathname) {
  return String(pathname || '').replace(/^\/+/, '');
}

function normalizeAllowedProtocols(allowedProtocols) {
  if (allowedProtocols instanceof Set) {
    return allowedProtocols;
  }

  if (Array.isArray(allowedProtocols)) {
    return new Set(allowedProtocols);
  }

  return DEFAULT_ALLOWED_RENDERED_URL_PROTOCOLS;
}

function resolveBrowserBaseUrl(browserBaseUrl) {
  if (browserBaseUrl instanceof URL) {
    return browserBaseUrl;
  }

  const normalizedBaseUrl = String(browserBaseUrl || '').trim() || 'http://127.0.0.1/';
  return new URL(normalizedBaseUrl);
}

export function resolveLearningMarkdownLink(url, currentDocumentPath, browserBaseUrl = 'http://127.0.0.1/') {
  const trimmedUrl = String(url || '').trim();
  const normalizedCurrentDocumentPath = String(currentDocumentPath || '').trim();
  if (!trimmedUrl || !normalizedCurrentDocumentPath || trimmedUrl.startsWith('#')) {
    return null;
  }

  try {
    const baseUrl = resolveBrowserBaseUrl(browserBaseUrl);
    const documentBaseUrl = new URL(normalizedCurrentDocumentPath, baseUrl);
    const resolvedUrl = new URL(trimmedUrl, documentBaseUrl);
    if (resolvedUrl.origin !== baseUrl.origin || !resolvedUrl.pathname.toLowerCase().endsWith('.md')) {
      return null;
    }

    return {
      documentPath: normalizeLearningDocumentPathname(resolvedUrl.pathname),
      hash: resolvedUrl.hash || '',
    };
  } catch {
    return null;
  }
}

export function sanitizeRenderedHtmlUrl(url, browserBaseUrl = 'http://127.0.0.1/', allowedProtocols = DEFAULT_ALLOWED_RENDERED_URL_PROTOCOLS) {
  const trimmedUrl = String(url || '').trim();
  if (!trimmedUrl) {
    return '#';
  }

  if (trimmedUrl.startsWith('#')) {
    return trimmedUrl;
  }

  try {
    const baseUrl = resolveBrowserBaseUrl(browserBaseUrl);
    const safeProtocols = normalizeAllowedProtocols(allowedProtocols);
    const resolvedUrl = new URL(trimmedUrl, baseUrl);
    if (!safeProtocols.has(resolvedUrl.protocol)) {
      return '#';
    }
    if ((resolvedUrl.protocol === 'http:' || resolvedUrl.protocol === 'https:') && resolvedUrl.origin === baseUrl.origin) {
      return `${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`;
    }
    return resolvedUrl.toString();
  } catch {
    return '#';
  }
}
