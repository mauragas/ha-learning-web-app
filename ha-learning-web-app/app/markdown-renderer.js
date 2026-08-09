function isSeparatorRow(row) {
  if (!row) {
    return false;
  }
  return row.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function escapeMarkdownRendererHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeMarkdownTableSection(fragment, tagName) {
  if (!fragment) {
    return '';
  }

  const trimmed = String(fragment).trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed.startsWith(`<${tagName}`)) {
    return trimmed;
  }

  const rows = trimmed
    .split(/<\/?tr>/)
    .filter((row) => row.trim())
    .map((row) => row.trim())
    .filter(Boolean);

  if (rows.length === 0) {
    return '';
  }

  const cellTag = tagName === 'thead' ? 'th' : 'td';
  const wrappedRows = rows
    .map((row) => {
      const cells = row
        .split(/<\/?t[dh]>/)
        .filter((cell) => cell.trim())
        .map((cell) => cell.trim())
        .filter(Boolean);

      if (cells.length === 0) {
        return '';
      }

      const renderedCells = cells.map((cell) => `<${cellTag}>${cell}</${cellTag}>`).join('');
      return `<tr>${renderedCells}</tr>`;
    })
    .filter(Boolean);

  return `<${tagName}>${wrappedRows.join('')}</${tagName}>`;
}

function splitMarkdownTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderTableHtmlFromTokens(headerHtml, bodyHtml) {
  const normalizedHeader = normalizeMarkdownTableSection(headerHtml, 'thead');
  const normalizedBody = normalizeMarkdownTableSection(bodyHtml, 'tbody');
  return `<div class="table-wrapper"><table class="markdown-table">${normalizedHeader}${normalizedBody}</table></div>`;
}

(function attachMarkdownRenderer(globalScope, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  globalScope.learningAppMarkdownRenderer = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, () => {
  function defaultCellRenderer(cell, renderInlineMarkdown) {
    const text = String(cell ?? '').trim();
    if (typeof renderInlineMarkdown === 'function') {
      return renderInlineMarkdown(text);
    }
    return escapeMarkdownRendererHtml(text);
  }

  function renderTableCell(cell, tagName, renderInlineMarkdown) {
    return `<${tagName}>${defaultCellRenderer(cell, renderInlineMarkdown)}</${tagName}>`;
  }

  function renderTableRow(cells, tagName, renderInlineMarkdown) {
    return `<tr>${cells.map((cell) => renderTableCell(cell, tagName, renderInlineMarkdown)).join('')}</tr>`;
  }

  function renderTableHtml(tableLines, renderInlineMarkdown) {
    const rows = tableLines
      .map((line) => splitMarkdownTableRow(line))
      .filter((cells) => cells.length > 0);
    if (rows.length === 0) {
      return '';
    }

    const [headerRow, ...remainingRows] = rows;
    const bodyRows = isSeparatorRow(remainingRows[0]) ? remainingRows.slice(1) : remainingRows;

    const headHtml = `<thead>${renderTableRow(headerRow, 'th', renderInlineMarkdown)}</thead>`;
    const bodyHtml = bodyRows.length
      ? `<tbody>${bodyRows.map((row) => renderTableRow(row, 'td', renderInlineMarkdown)).join('')}</tbody>`
      : '';

    return renderTableHtmlFromTokens(headHtml, bodyHtml);
  }

  function wrapMarkedRenderer(baseRenderer) {
    if (!baseRenderer || typeof baseRenderer.table !== 'function') {
      return baseRenderer;
    }

    baseRenderer.table = (header, body) => renderTableHtmlFromTokens(header, body);
    return baseRenderer;
  }

  return {
    escapeHtml: escapeMarkdownRendererHtml,
    renderTableHtml,
    renderTableHtmlFromTokens,
    wrapMarkedRenderer,
  };
});
