export const PATH_ICON_IDS = Object.freeze([]);

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const LABEL_STOP_WORDS = new Set(['and', 'the', 'of', 'to', 'for', 'with', 'a', 'an', 'in', 'on']);
const COLOR_PALETTES = Object.freeze([
  Object.freeze({ start: '#0f766e', end: '#2563eb', accent: '#99f6e4' }),
  Object.freeze({ start: '#7c3aed', end: '#ec4899', accent: '#ddd6fe' }),
  Object.freeze({ start: '#1d4ed8', end: '#38bdf8', accent: '#bfdbfe' }),
  Object.freeze({ start: '#ea580c', end: '#dc2626', accent: '#fdba74' }),
  Object.freeze({ start: '#4338ca', end: '#06b6d4', accent: '#c4b5fd' }),
  Object.freeze({ start: '#166534', end: '#0f766e', accent: '#86efac' }),
  Object.freeze({ start: '#b45309', end: '#db2777', accent: '#fde68a' }),
  Object.freeze({ start: '#0f172a', end: '#0ea5e9', accent: '#93c5fd' }),
]);

function hashText(text) {
  const normalizedText = String(text || 'study-path');
  let hash = 2166136261;

  for (const character of normalizedText) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

function escapeXml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeHexColor(value, fallback) {
  const normalizedValue = String(value || '').trim();
  return HEX_COLOR_PATTERN.test(normalizedValue) ? normalizedValue : fallback;
}

function tokenizeLabelSource(source) {
  return String(source || '')
    .replace(/[._/]+/g, '-')
    .split(/[^A-Za-z0-9+#]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function deriveIconLabel(pathId, pathTitle = '') {
  const candidateTokens = tokenizeLabelSource(pathTitle || pathId);
  const filteredTokens = candidateTokens.filter((token) => !LABEL_STOP_WORDS.has(token.toLowerCase()));
  const activeTokens = filteredTokens.length ? filteredTokens : candidateTokens;

  if (!activeTokens.length) {
    return 'ST';
  }

  if (activeTokens.length === 1) {
    const normalizedToken = activeTokens[0].replace(/[^A-Za-z0-9+#]/g, '');
    return (normalizedToken.slice(0, 3) || 'ST').toUpperCase();
  }

  return activeTokens
    .slice(0, 3)
    .map((token) => (token.replace(/[^A-Za-z0-9+#]/g, '').slice(0, 1) || '').toUpperCase())
    .join('') || 'ST';
}

function resolveFontSize(label) {
  if (label.length >= 4) {
    return 20;
  }
  if (label.length === 3) {
    return 24;
  }
  return 30;
}

function buildVariantMarkup(spec) {
  const sharedLabel = `<text x="64" y="74" fill="#f8fafc" font-size="${resolveFontSize(spec.label)}" font-family="Inter,Segoe UI,sans-serif" font-weight="800" text-anchor="middle" letter-spacing="0.08em">${escapeXml(spec.label)}</text>`;
  switch (spec.variant) {
    case 1:
      return `
        <rect x="28" y="30" width="72" height="68" rx="18" fill="#08111f" fill-opacity="0.20" stroke="#f8fafc" stroke-opacity="0.88" stroke-width="4.5"/>
        <path d="M38 48h52" stroke="#e0f2fe" stroke-width="5" stroke-linecap="round" opacity="0.9"/>
        <path d="M38 92h52" stroke="${sanitizeHexColor(spec.accent, '#bfdbfe')}" stroke-width="5" stroke-linecap="round" opacity="0.84"/>
        ${sharedLabel}
      `;
    case 2:
      return `
        <circle cx="42" cy="42" r="10" fill="#f8fafc" fill-opacity="0.86"/>
        <circle cx="86" cy="42" r="10" fill="#f8fafc" fill-opacity="0.86"/>
        <circle cx="64" cy="92" r="10" fill="${sanitizeHexColor(spec.accent, '#bfdbfe')}" fill-opacity="0.9"/>
        <path d="M50 48 59 61M78 48 69 61M64 82V67" fill="none" stroke="#f8fafc" stroke-width="5.5" stroke-linecap="round"/>
        ${sharedLabel}
      `;
    default:
      return `
        <rect x="30" y="28" width="68" height="72" rx="20" fill="#08111f" fill-opacity="0.18" stroke="#f8fafc" stroke-opacity="0.9" stroke-width="4.5"/>
        <circle cx="64" cy="38" r="8" fill="${sanitizeHexColor(spec.accent, '#bfdbfe')}" fill-opacity="0.88"/>
        <path d="M44 96h40" stroke="#dbeafe" stroke-width="5" stroke-linecap="round" opacity="0.84"/>
        ${sharedLabel}
      `;
  }
}

function resolveIconSpec(pathId, options = {}) {
  const normalizedPathId = String(pathId || '').trim() || 'study-path';
  const iconOverride = options && typeof options.icon === 'object' && options.icon !== null ? options.icon : {};
  const palette = COLOR_PALETTES[hashText(normalizedPathId) % COLOR_PALETTES.length];
  const label = String(iconOverride.label || deriveIconLabel(normalizedPathId, options.title || '')).trim().slice(0, 4) || 'ST';

  return {
    start: sanitizeHexColor(iconOverride.start, palette.start),
    end: sanitizeHexColor(iconOverride.end, palette.end),
    accent: sanitizeHexColor(iconOverride.accent, palette.accent),
    label,
    variant: hashText(`${normalizedPathId}:${label}`) % 3,
  };
}

function buildSvg(spec) {
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" aria-hidden="true">
  <defs>
    <linearGradient id="panel" x1="16" y1="12" x2="112" y2="116" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${spec.start}"/>
      <stop offset="1" stop-color="${spec.end}"/>
    </linearGradient>
    <radialGradient id="glow" cx="28%" cy="18%" r="80%">
      <stop offset="0" stop-color="${spec.accent}" stop-opacity="0.46"/>
      <stop offset="1" stop-color="${spec.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="8" y="8" width="112" height="112" rx="30" fill="#020617"/>
  <rect x="12" y="12" width="104" height="104" rx="26" fill="url(#panel)"/>
  <circle cx="38" cy="26" r="40" fill="url(#glow)"/>
  <rect x="20" y="20" width="88" height="88" rx="24" fill="#0f172a" fill-opacity="0.16" stroke="#ffffff" stroke-opacity="0.16"/>
  ${buildVariantMarkup(spec)}
</svg>`.trim();
}

export function getPathIconSvg(pathId, options = {}) {
  return buildSvg(resolveIconSpec(pathId, options));
}

export function getPathIconDataUri(pathId, options = {}) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(getPathIconSvg(pathId, options))}`;
}
