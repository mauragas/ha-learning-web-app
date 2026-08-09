import test from 'node:test';
import assert from 'node:assert/strict';

import { buildChoicePresentation } from '../choice-randomization.js';

test('choice presentation keeps canonical scoring keys while remapping visible letters and explanation markers', () => {
  const answerMarkdown = [
    '**Why B is correct:**',
    '- **A** optimizes for the rare lookup.',
    '- **B** matches the dominant access pattern.',
    '- **D** over-engineers the design.',
  ].join('\n');

  const presentation = buildChoicePresentation({
    studyId: 'study-42',
    seed: 'session-123',
    choices: [
      { key: 'A', markdown: 'Wrong answer' },
      { key: 'B', markdown: 'Correct answer' },
      { key: 'C', markdown: 'Another wrong answer' },
      { key: 'D', markdown: 'Over-engineered answer' },
    ],
    correctAnswer: 'B',
    answerMarkdown,
  });

  assert.equal(presentation.displayChoices.length, 4);
  assert.notDeepEqual(
    presentation.displayChoices.map((choice) => choice.canonicalKey),
    ['A', 'B', 'C', 'D'],
    'the UI order should be mixed instead of mirroring the markdown order',
  );
  assert.deepEqual(
    presentation.displayChoices.map((choice) => choice.displayKey),
    ['A', 'B', 'C', 'D'],
    'visible letters should be reassigned by display position',
  );
  assert.equal(presentation.correctDisplayKey, presentation.canonicalToDisplay.B);
  assert.match(
    presentation.remappedAnswerMarkdown,
    new RegExp(`\\*\\*Why ${presentation.canonicalToDisplay.B} is correct:\\*\\*`),
    'the visible correct-answer heading should track the shuffled display letter',
  );
  assert.match(
    presentation.remappedAnswerMarkdown,
    new RegExp(`- \\*\\*${presentation.canonicalToDisplay.A}\\*\\* optimizes for the rare lookup\\.`),
    'structured explanation bullets should reuse the visible display letters',
  );
  assert.match(
    presentation.remappedAnswerMarkdown,
    new RegExp(`- \\*\\*${presentation.canonicalToDisplay.D}\\*\\* over-engineers the design\\.`),
    'every structured option reference should be remapped consistently',
  );
});

test('choice presentation stays stable for the same session seed and changes across different seeds', () => {
  const options = {
    studyId: 'study-99',
    choices: [
      { key: 'A', markdown: 'Option A' },
      { key: 'B', markdown: 'Option B' },
      { key: 'C', markdown: 'Option C' },
      { key: 'D', markdown: 'Option D' },
    ],
    correctAnswer: 'C',
    answerMarkdown: '**Why C is correct:**',
  };

  const first = buildChoicePresentation({ ...options, seed: 'seed-one' });
  const second = buildChoicePresentation({ ...options, seed: 'seed-one' });
  const differentSeed = buildChoicePresentation({ ...options, seed: 'seed-two' });

  assert.deepEqual(first.displayChoices, second.displayChoices, 'the same seed should keep the same UI ordering during rerenders');
  assert.equal(first.correctDisplayKey, second.correctDisplayKey);
  assert.notDeepEqual(
    first.displayChoices.map((choice) => choice.canonicalKey),
    differentSeed.displayChoices.map((choice) => choice.canonicalKey),
    'a different session seed should produce a different answer order in the UI',
  );
});

test('choice presentation remaps option labels when the colon lives inside the bold marker', () => {
  const answerMarkdown = [
    '**Why A is correct:**',
    '**Why the other options fail:**',
    '- **B:** Composite indexes do not replace element-level indexing.',
    '- **C:** Flattening arrays into strings harms modeling.',
    '- **D:** Disabling indexing guarantees scan-heavy behavior.',
  ].join('\n');

  const presentation = buildChoicePresentation({
    studyId: 'study-live-bug',
    seed: 'session-live-bug',
    choices: [
      { key: 'A', markdown: 'Correct answer' },
      { key: 'B', markdown: 'Composite index' },
      { key: 'C', markdown: 'Flatten strings' },
      { key: 'D', markdown: 'Disable indexing' },
    ],
    correctAnswer: 'A',
    answerMarkdown,
  });

  assert.match(
    presentation.remappedAnswerMarkdown,
    new RegExp(`\\*\\*Why ${presentation.canonicalToDisplay.A} is correct:\\*\\*`),
    'the correct-answer heading should still remap when the correct canonical label moves',
  );
  assert.match(
    presentation.remappedAnswerMarkdown,
    new RegExp(`- \\*\\*${presentation.canonicalToDisplay.B}:\\*\\* Composite indexes do not replace element-level indexing\\.`),
    'option B should remap even when the colon is inside the bold marker',
  );
  assert.match(
    presentation.remappedAnswerMarkdown,
    new RegExp(`- \\*\\*${presentation.canonicalToDisplay.C}:\\*\\* Flattening arrays into strings harms modeling\\.`),
    'option C should remap even when the colon is inside the bold marker',
  );
});
