import { hashSeed, seededShuffle } from './seeded-random.js';

const CHOICE_LABEL_RE = /^[A-Z]+$/;
const WHY_CORRECT_LINE_PREFIX = '**Why ';
const WHY_CORRECT_LINE_SUFFIX = ' is correct:**';

function normalizeChoice(choice) {
  if (!choice || typeof choice !== 'object') {
    return null;
  }

  const canonicalKey = String(choice.key || '').trim();
  if (!canonicalKey) {
    return null;
  }

  return {
    canonicalKey,
    markdown: String(choice.markdown || '').trim(),
  };
}

function buildDisplayChoiceLabel(index) {
  let value = Number(index) + 1;
  let label = '';

  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCodePoint(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }

  return label;
}

function areChoicesInOriginalOrder(left, right) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((choice, index) => choice.canonicalKey === right[index]?.canonicalKey);
}

function rotateChoices(choices, offset) {
  if (!Array.isArray(choices) || choices.length < 2) {
    return Array.isArray(choices) ? [...choices] : [];
  }

  const normalizedOffset = ((offset % choices.length) + choices.length) % choices.length;
  if (normalizedOffset === 0) {
    return [...choices];
  }

  return [
    ...choices.slice(normalizedOffset),
    ...choices.slice(0, normalizedOffset),
  ];
}

function remapChoiceLabel(label, canonicalToDisplay) {
  return canonicalToDisplay[String(label || '').trim()] || String(label || '').trim();
}

function isHorizontalWhitespace(character) {
  return character === ' ' || character === '\t';
}

function isUppercaseAsciiLetter(character) {
  return character >= 'A' && character <= 'Z';
}

function remapWhyCorrectHeading(line, canonicalToDisplay) {
  if (!line.startsWith(WHY_CORRECT_LINE_PREFIX) || !line.endsWith(WHY_CORRECT_LINE_SUFFIX)) {
    return null;
  }

  const label = line
    .slice(WHY_CORRECT_LINE_PREFIX.length, line.length - WHY_CORRECT_LINE_SUFFIX.length)
    .trim();
  if (!CHOICE_LABEL_RE.test(label)) {
    return null;
  }

  return `${WHY_CORRECT_LINE_PREFIX}${remapChoiceLabel(label, canonicalToDisplay)}${WHY_CORRECT_LINE_SUFFIX}`;
}

function readStructuredChoicePrefix(line) {
  let index = 0;
  while (index < line.length && isHorizontalWhitespace(line[index])) {
    index += 1;
  }

  let requiresWhitespaceAfterSuffix = true;
  if (line[index] === '-' || line[index] === '*') {
    index += 1;
    const whitespaceStart = index;
    while (index < line.length && isHorizontalWhitespace(line[index])) {
      index += 1;
    }
    if (index === whitespaceStart) {
      return null;
    }
    requiresWhitespaceAfterSuffix = false;
  }

  if (line.slice(index, index + 2) !== '**') {
    return null;
  }

  return {
    prefix: line.slice(0, index + 2),
    labelStart: index + 2,
    requiresWhitespaceAfterSuffix,
  };
}

function remapStructuredChoiceLine(line, canonicalToDisplay) {
  const prefixData = readStructuredChoicePrefix(line);
  if (!prefixData) {
    return null;
  }

  const { prefix, labelStart, requiresWhitespaceAfterSuffix } = prefixData;
  let labelEnd = labelStart;
  while (labelEnd < line.length && isUppercaseAsciiLetter(line[labelEnd])) {
    labelEnd += 1;
  }
  if (labelEnd === labelStart) {
    return null;
  }

  let punctuation = '';
  if (line[labelEnd] === ':') {
    punctuation = ':';
    labelEnd += 1;
  }
  if (line.slice(labelEnd, labelEnd + 2) !== '**') {
    return null;
  }

  const afterSuffixIndex = labelEnd + 2;
  const afterSuffix = line[afterSuffixIndex];
  if (requiresWhitespaceAfterSuffix && afterSuffix && !isHorizontalWhitespace(afterSuffix)) {
    return null;
  }

  const label = punctuation
    ? line.slice(labelStart, labelEnd - 1)
    : line.slice(labelStart, labelEnd);

  return `${prefix}${remapChoiceLabel(label, canonicalToDisplay)}${punctuation}**${line.slice(afterSuffixIndex)}`;
}

function remapChoiceReferenceLine(line, canonicalToDisplay) {
  const trailingCarriageReturn = line.endsWith('\r') ? '\r' : '';
  const contentLine = trailingCarriageReturn ? line.slice(0, -1) : line;
  const remappedLine = remapWhyCorrectHeading(contentLine, canonicalToDisplay)
    ?? remapStructuredChoiceLine(contentLine, canonicalToDisplay)
    ?? contentLine;

  return `${remappedLine}${trailingCarriageReturn}`;
}

export function remapChoiceReferences(markdown, canonicalToDisplay = {}) {
  return String(markdown || '')
    .split('\n')
    .map((line) => remapChoiceReferenceLine(line, canonicalToDisplay))
    .join('\n');
}

export function buildChoicePresentation(options = {}) {
  const {
    studyId = '',
    seed = 'default-choice-seed',
    choices = [],
    correctAnswer = null,
    answerMarkdown = '',
  } = options;

  const normalizedChoices = choices
    .map((choice) => normalizeChoice(choice))
    .filter(Boolean);

  const shuffleSeed = `${seed}::${String(studyId || '').trim()}::choices`;
  let shuffledChoices = seededShuffle(normalizedChoices, shuffleSeed);

  if (normalizedChoices.length > 1 && areChoicesInOriginalOrder(shuffledChoices, normalizedChoices)) {
    const rotationOffset = (hashSeed(shuffleSeed) % (normalizedChoices.length - 1)) + 1;
    shuffledChoices = rotateChoices(shuffledChoices, rotationOffset);
  }

  const displayChoices = shuffledChoices.map((choice, index) => ({
    canonicalKey: choice.canonicalKey,
    displayKey: buildDisplayChoiceLabel(index),
    markdown: choice.markdown,
  }));

  const canonicalToDisplay = Object.fromEntries(
    displayChoices.map((choice) => [choice.canonicalKey, choice.displayKey]),
  );
  const displayToCanonical = Object.fromEntries(
    displayChoices.map((choice) => [choice.displayKey, choice.canonicalKey]),
  );
  const normalizedCorrectAnswer = String(correctAnswer || '').trim() || null;

  return {
    displayChoices,
    canonicalToDisplay,
    displayToCanonical,
    correctDisplayKey: normalizedCorrectAnswer ? canonicalToDisplay[normalizedCorrectAnswer] || normalizedCorrectAnswer : null,
    remappedAnswerMarkdown: remapChoiceReferences(answerMarkdown, canonicalToDisplay),
  };
}
