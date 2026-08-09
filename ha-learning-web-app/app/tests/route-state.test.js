import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areRouteStatesEqual,
  buildRouteUrl,
  createRouteState,
  parseRouteFromUrl,
} from '../route-state.js';

test('parseRouteFromUrl returns root view when no document is present', () => {
  assert.deepEqual(parseRouteFromUrl('http://127.0.0.1:8765/'), {
    view: 'root',
    selectedPathId: null,
    selectedDocumentPath: null,
    focusStudyId: null,
  });
});

test('parseRouteFromUrl returns exam view when an exam route is present', () => {
  assert.deepEqual(parseRouteFromUrl('http://127.0.0.1:8765/?exam=sample-exam'), {
    view: 'exam',
    selectedExamId: 'sample-exam',
    selectedPathId: null,
    selectedDocumentPath: null,
    focusStudyId: null,
  });
});

test('parseRouteFromUrl normalizes double-encoded document paths from copied deep links', () => {
  assert.deepEqual(
    parseRouteFromUrl('http://127.0.0.1:8765/?pathId=track-alpha&doc=track-alpha%252Fmodule-a-practice.md'),
    {
      view: 'path',
      selectedPathId: 'track-alpha',
      selectedDocumentPath: 'track-alpha/module-a-practice.md',
      focusStudyId: null,
    },
  );
});

test('areRouteStatesEqual handles a null browser history state', () => {
  assert.equal(
    areRouteStatesEqual(null, {
      view: 'path',
      selectedPathId: 'track-beta',
      selectedDocumentPath: 'track-beta/01-planning-guide.md',
    }),
    false,
  );
});

test('buildRouteUrl encodes selected path and document in the URL', () => {
  const nextUrl = buildRouteUrl('http://127.0.0.1:8765/?from=test', {
    view: 'path',
    selectedPathId: 'testing',
    selectedDocumentPath: 'learning/testing/01-testing.md',
    focusStudyId: 'q-10',
  });

  const parsed = new URL(nextUrl);
  assert.equal(parsed.searchParams.get('from'), 'test');
  assert.equal(parsed.searchParams.get('pathId'), 'testing');
  assert.equal(parsed.searchParams.get('doc'), 'learning/testing/01-testing.md');
  assert.equal(parsed.searchParams.get('studyId'), 'q-10');
});

test('buildRouteUrl encodes an exam route and clears document-specific query params', () => {
  const nextUrl = buildRouteUrl(
    'http://127.0.0.1:8765/?pathId=track-alpha&doc=track-alpha%2Fmodule-a-practice.md',
    {
      view: 'exam',
      selectedExamId: 'sample-exam',
    },
  );

  const parsed = new URL(nextUrl);
  assert.equal(parsed.searchParams.get('exam'), 'sample-exam');
  assert.equal(parsed.searchParams.get('pathId'), null);
  assert.equal(parsed.searchParams.get('doc'), null);
  assert.equal(parsed.searchParams.get('studyId'), null);
});

test('buildRouteUrl clears a stale hash when switching to a different document', () => {
  const nextUrl = buildRouteUrl(
    'http://127.0.0.1:8765/?pathId=track-beta&doc=track-beta%2F01-planning-guide.md#decision-log',
    {
      view: 'path',
      selectedPathId: 'track-beta',
      selectedDocumentPath: 'track-beta/02-deep-dive.md',
    },
  );

  const parsed = new URL(nextUrl);
  assert.equal(parsed.searchParams.get('doc'), 'track-beta/02-deep-dive.md');
  assert.equal(parsed.hash, '');
});

test('buildRouteUrl preserves the current hash when cross-document anchor routing requests it', () => {
  const nextUrl = buildRouteUrl(
    'http://127.0.0.1:8765/?pathId=track-beta&doc=track-beta%2F01-planning-guide.md#decision-log',
    {
      view: 'path',
      selectedPathId: 'track-beta',
      selectedDocumentPath: 'track-beta/02-deep-dive.md',
    },
    { preserveHash: true },
  );

  const parsed = new URL(nextUrl);
  assert.equal(parsed.searchParams.get('doc'), 'track-beta/02-deep-dive.md');
  assert.equal(parsed.hash, '#decision-log');
});

test('areRouteStatesEqual normalizes equivalent route shapes', () => {
  assert.equal(
    areRouteStatesEqual(
      { view: 'root' },
      createRouteState({ selectedPathId: 'testing' }),
    ),
    true,
  );

  assert.equal(
    areRouteStatesEqual(
      {
        view: 'path',
        selectedPathId: 'testing',
        selectedDocumentPath: 'learning/testing/01-testing.md',
      },
      parseRouteFromUrl('http://127.0.0.1:8765/?pathId=testing&doc=learning%2Ftesting%2F01-testing.md'),
    ),
    true,
  );

  assert.equal(
    areRouteStatesEqual(
      {
        view: 'exam',
        selectedExamId: 'sample-exam',
      },
      parseRouteFromUrl('http://127.0.0.1:8765/?exam=sample-exam'),
    ),
    true,
  );
});
