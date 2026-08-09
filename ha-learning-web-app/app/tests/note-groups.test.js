import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatNoteSectionPath,
  groupBlocksForDisplay,
} from '../note-groups.js';

test('groupBlocksForDisplay keeps note sections separate so each note can manage its own UI state', () => {
  const groups = groupBlocksForDisplay([
    { kind: 'note', studyId: 'n1', title: 'Overview', sectionPath: [] },
    { kind: 'note', studyId: 'n2', title: 'C# / .NET', sectionPath: ['C# / .NET'] },
    { kind: 'question', studyId: 'q1', question: 'What is ref?', sectionPath: ['C# / .NET'] },
    { kind: 'note', studyId: 'n3', title: 'Stack and Heap', sectionPath: ['Stack and Heap'] },
    { kind: 'note', studyId: 'n4', title: 'Boxing and Unboxing', sectionPath: ['Boxing and Unboxing'] },
  ]);

  assert.deepEqual(groups, [
    {
      kind: 'note',
      block: { kind: 'note', studyId: 'n1', title: 'Overview', sectionPath: [] },
    },
    {
      kind: 'note',
      block: { kind: 'note', studyId: 'n2', title: 'C# / .NET', sectionPath: ['C# / .NET'] },
    },
    {
      kind: 'question',
      block: { kind: 'question', studyId: 'q1', question: 'What is ref?', sectionPath: ['C# / .NET'] },
    },
    {
      kind: 'note',
      block: { kind: 'note', studyId: 'n3', title: 'Stack and Heap', sectionPath: ['Stack and Heap'] },
    },
    {
      kind: 'note',
      block: { kind: 'note', studyId: 'n4', title: 'Boxing and Unboxing', sectionPath: ['Boxing and Unboxing'] },
    },
  ]);
});

test('formatNoteSectionPath omits labels that only repeat the note title', () => {
  assert.equal(
    formatNoteSectionPath({ title: 'Overview', sectionPath: [] }),
    null,
  );
  assert.equal(
    formatNoteSectionPath({ title: 'C# / .NET', sectionPath: ['C# / .NET'] }),
    null,
  );
  assert.equal(
    formatNoteSectionPath({ title: 'Crafting an Effective Resume', sectionPath: ['Resume and Portfolio Optimization', 'Crafting an Effective Resume'] }),
    'Resume and Portfolio Optimization → Crafting an Effective Resume',
  );
});
