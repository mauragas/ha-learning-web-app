import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isQuestionReferenceHref,
  normalizeQuestionReferenceLinks,
  resolveSourceStudyIdFromLinkTarget,
  resolveQuestionReferenceDisplayLabel,
} from '../question-link-labels.js';

test('resolveQuestionReferenceDisplayLabel maps a global anchor-style q117 link to the destination visible question label', () => {
  const pathEntries = [
    {
      pathId: 'track-alpha',
      documents: [
        {
          path: 'track-alpha/module-e-maintenance-practice.md',
          questionReferences: [
            {
              sourceLabel: '55',
              questionAnchorId: 'q117',
              studyId: 'study-d9acfff87d23',
            },
          ],
        },
      ],
    },
  ];

  assert.equal(
    resolveQuestionReferenceDisplayLabel({
      href: '/?pathId=track-alpha&doc=track-alpha%2Fmodule-e-maintenance-practice.md#q117',
      currentDocumentPath: 'track-alpha/module-a-modeling-practice.md',
      pathEntries,
      browserBaseUrl: 'http://127.0.0.1:8765/',
    }),
    'Q55',
  );
});

test('normalizeQuestionReferenceLinks rewrites rendered Q-links to the destination visible question number', () => {
  const anchor = {
    textContent: 'Q117',
    getAttribute(name) {
      return name === 'href'
        ? '/?pathId=track-alpha&doc=track-alpha%2Fmodule-e-maintenance-practice.md#q117'
        : null;
    },
    setAttribute() {},
  };
  const container = {
    querySelectorAll(selector) {
      return selector === 'a[href]' ? [anchor] : [];
    },
  };
  const pathEntries = [
    {
      pathId: 'track-alpha',
      documents: [
        {
          path: 'track-alpha/module-e-maintenance-practice.md',
          questionReferences: [
            {
              sourceLabel: '55',
              questionAnchorId: 'q117',
              studyId: 'study-d9acfff87d23',
            },
          ],
        },
      ],
    },
  ];

  const changeCount = normalizeQuestionReferenceLinks(container, {
    currentDocumentPath: 'track-alpha/module-a-modeling-practice.md',
    pathEntries,
    browserBaseUrl: 'http://127.0.0.1:8765/',
  });

  assert.equal(changeCount, 1);
  assert.equal(anchor.textContent, 'Q55');
});

test('normalizeQuestionReferenceLinks rewrites fragment-only question links to source document routes in exam view', () => {
  const anchor = {
    textContent: 'Q157',
    href: '#q157',
    getAttribute(name) {
      return name === 'href' ? this.href : null;
    },
    setAttribute(name, value) {
      if (name === 'href') {
        this.href = value;
      }
    },
  };
  const container = {
    querySelectorAll(selector) {
      return selector === 'a[href]' ? [anchor] : [];
    },
  };
  const pathEntries = [
    {
      pathId: 'track-alpha',
      documents: [
        {
          path: 'track-alpha/module-e-maintenance-practice.md',
          questionReferences: [
            {
              sourceLabel: '70',
              questionAnchorId: 'q157',
              studyId: 'study-question-70',
            },
          ],
        },
      ],
    },
  ];

  const changeCount = normalizeQuestionReferenceLinks(container, {
    currentDocumentPath: 'track-alpha/module-e-maintenance-practice.md',
    currentView: 'exam',
    pathEntries,
    browserBaseUrl: 'http://127.0.0.1:8765/?exam=sample-exam',
  });

  assert.equal(changeCount, 1);
  assert.equal(anchor.textContent, 'Q70');
  assert.equal(
    anchor.href,
    '/?pathId=track-alpha&doc=track-alpha%2Fmodule-e-maintenance-practice.md#q157',
  );
});

test('isQuestionReferenceHref recognizes same-origin question links and ignores unrelated URLs', () => {
  assert.equal(isQuestionReferenceHref('#q14', 'http://127.0.0.1:8765/'), true);
  assert.equal(
    isQuestionReferenceHref(
      '/?pathId=track-alpha&doc=track-alpha%2Fmodule-e-maintenance-practice.md#q23',
      'http://127.0.0.1:8765/',
    ),
    true,
  );
  assert.equal(isQuestionReferenceHref('https://example.com/#q23', 'http://127.0.0.1:8765/'), false);
  assert.equal(isQuestionReferenceHref('/?pathId=track-alpha&doc=track-alpha%2Fmodule-e.md#overview', 'http://127.0.0.1:8765/'), false);
});

test('resolveSourceStudyIdFromLinkTarget prefers the enclosing study block', () => {
  const studyElement = {
    dataset: {
      studyId: 'study-question-7',
    },
  };
  const target = {
    closest(selector) {
      if (selector === '[data-study-id]') {
        return studyElement;
      }
      return null;
    },
  };

  assert.equal(resolveSourceStudyIdFromLinkTarget(target), 'study-question-7');
});
