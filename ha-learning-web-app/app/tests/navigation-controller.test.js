import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAppNavigation,
  getPathLandingDocumentPath,
  getSidebarPathEntries,
  resolvePathIdForDocument,
} from '../navigation-controller.js';

test('navigation switches between root overview and a selected path', () => {
  const navigation = createAppNavigation();

  assert.equal(navigation.getState().view, 'root');
  assert.equal(navigation.getState().selectedPathId, null);

  navigation.enterPath('path-algorithms', 'algorithms/01-intro.md');

  assert.equal(navigation.getState().view, 'path');
  assert.equal(navigation.getState().selectedPathId, 'path-algorithms');
  assert.equal(navigation.getState().selectedDocumentPath, 'algorithms/01-intro.md');

  navigation.goToRoot();

  assert.equal(navigation.getState().view, 'root');
  assert.equal(navigation.getState().selectedPathId, null);
  assert.equal(navigation.getState().selectedDocumentPath, null);
});

test('navigation can switch into an exam view without keeping stale path selection', () => {
  const navigation = createAppNavigation();

  navigation.enterPath('path-alpha', 'path-alpha/module-a-practice.md');
  navigation.enterExam('sample-exam');

  assert.deepEqual(navigation.getState(), {
    view: 'exam',
    selectedExamId: 'sample-exam',
    selectedPathId: null,
    selectedDocumentPath: null,
  });

  navigation.goToRoot();

  assert.deepEqual(navigation.getState(), {
    view: 'root',
    selectedExamId: null,
    selectedPathId: null,
    selectedDocumentPath: null,
  });
});

test('resolvePathIdForDocument finds the owning path for a document', () => {
  const pathEntries = [
    {
      pathId: 'path-alpha',
      overviewDocumentPath: 'learning/path-alpha/README.md',
      documents: [
        { path: 'learning/path-alpha/01.md' },
        { path: 'learning/path-alpha/02.md' },
      ],
    },
    {
      pathId: 'path-beta',
      overviewDocumentPath: 'learning/path-beta/README.md',
      documents: [
        { path: 'learning/path-beta/01.md' },
      ],
    },
  ];

  assert.equal(resolvePathIdForDocument(pathEntries, 'learning/path-beta/01.md'), 'path-beta');
  assert.equal(resolvePathIdForDocument(pathEntries, 'learning/path-beta/README.md'), 'path-beta');
  assert.equal(resolvePathIdForDocument(pathEntries, 'learning/missing/01.md'), null);
});

test('getPathLandingDocumentPath prefers the overview README and falls back to the first module', () => {
  assert.equal(
    getPathLandingDocumentPath({
      overviewDocumentPath: 'path-alpha/README.md',
      documents: [{ path: 'path-alpha/01-foundations.md' }],
    }),
    'path-alpha/README.md',
  );

  assert.equal(
    getPathLandingDocumentPath({
      documents: [{ path: 'path-beta/01-intro.md' }],
    }),
    'path-beta/01-intro.md',
  );

  assert.equal(getPathLandingDocumentPath({ documents: [] }), null);
});

test('getSidebarPathEntries returns only the selected path in path view', () => {
  const pathEntries = [
    { pathId: 'path-alpha' },
    { pathId: 'path-beta' },
    { pathId: 'path-gamma' },
  ];

  assert.deepEqual(getSidebarPathEntries(pathEntries, 'path-beta'), [
    { pathId: 'path-beta' },
  ]);
  assert.deepEqual(getSidebarPathEntries(pathEntries, null), pathEntries);
});
