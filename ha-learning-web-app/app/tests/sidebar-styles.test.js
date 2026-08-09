import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const stylesPath = path.join(__dirname, '..', 'styles.css');
const styles = readFileSync(stylesPath, 'utf8');

function getDesktopStylesheet(css) {
  const mobileStart = css.indexOf('@media (max-width: 960px)');
  return mobileStart === -1 ? css : css.slice(0, mobileStart);
}

test('collapsed desktop sidebar hides non-toggle children to prevent text bleed', () => {
  const desktopStyles = getDesktopStylesheet(styles);
  const ruleMatch = desktopStyles.match(/\.app-shell\.is-sidebar-collapsed\s+\.sidebar\s*>\s*:not\(\.sidebar-toggle\)\s*\{([^}]*)\}/);

  assert.ok(ruleMatch, 'desktop collapsed sidebar should hide non-toggle children');

  const ruleBody = ruleMatch[1];
  assert.match(ruleBody, /opacity:\s*0\s*;/, 'desktop collapsed sidebar should fade non-toggle children');
  assert.match(ruleBody, /visibility:\s*hidden\s*;/, 'desktop collapsed sidebar should hide non-toggle children');
  assert.match(ruleBody, /pointer-events:\s*none\s*;/, 'desktop collapsed sidebar should disable pointer events on hidden children');
});

test('mobile styles make tables and Mermaid blocks fit comfortably on small screens', () => {
  const mobileStyles = styles.match(/@media \(max-width: 560px\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(mobileStyles, 'small-screen media query should exist');

  const mobileBlock = mobileStyles[1];
  assert.match(mobileBlock, /\.table-wrapper\s*\{[^}]*padding:\s*0\.6rem\s+0;[^}]*\}/, 'mobile tables should use tighter padding');
  assert.match(mobileBlock, /\.mermaid-block\s*\{[^}]*padding:\s*0\.6rem;[^}]*\}/, 'mobile Mermaid blocks should use tighter padding');
  assert.match(mobileBlock, /-webkit-overflow-scrolling:\s*touch;/, 'mobile content should use touch-friendly scrolling');
});

test('table styles prefer horizontal scroll over heavily compressed mobile columns', () => {
  const tableRule = styles.match(/\.table-wrapper table\s*\{([^}]*)\}/);
  const cellRule = styles.match(/\.table-wrapper th,\s*\n\.table-wrapper td\s*\{([^}]*)\}/);
  const mobileStyles = styles.match(/@media \(max-width: 560px\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(tableRule, 'base table rule should exist');
  assert.ok(cellRule, 'table cell rule should exist');
  assert.ok(mobileStyles, 'small-screen media query should exist');

  assert.match(tableRule[1], /width:\s*max-content\s*;/, 'base table should size to its content when needed');
  assert.match(tableRule[1], /min-width:\s*100%\s*;/, 'base table should still fill available width when content is narrower');
  assert.match(cellRule[1], /overflow-wrap:\s*normal\s*;/, 'table cells should avoid aggressive anywhere wrapping');
  assert.match(cellRule[1], /word-break:\s*normal\s*;/, 'table cells should preserve words and rely on horizontal scroll instead');
  assert.match(mobileStyles[1], /\.table-wrapper table\s*\{[^}]*min-width:\s*40rem;[^}]*\}/, 'mobile tables should keep a wider minimum width so users can scroll instead of seeing crushed columns');
});

test('scroll to top button uses a floating round layout with explicit visible state', () => {
  const baseRule = styles.match(/\.scroll-top-button\s*\{([^}]*)\}/);
  const visibleRule = styles.match(/\.scroll-top-button\.is-visible\s*\{([^}]*)\}/);

  assert.ok(baseRule, 'scroll to top button base rule should exist');
  assert.ok(visibleRule, 'scroll to top button visible rule should exist');

  assert.match(baseRule[1], /position:\s*fixed\s*;/, 'scroll to top button should float over the viewport');
  assert.match(baseRule[1], /right:\s*clamp\(/, 'scroll to top button should sit near the bottom-right corner');
  assert.match(baseRule[1], /bottom:\s*clamp\(/, 'scroll to top button should sit above the lower viewport edge');
  assert.match(baseRule[1], /border-radius:\s*999px\s*;/, 'scroll to top button should be round');
  assert.match(baseRule[1], /opacity:\s*0\s*;/, 'scroll to top button should start hidden');
  assert.match(baseRule[1], /pointer-events:\s*none\s*;/, 'hidden scroll to top button should ignore pointer events');
  assert.match(visibleRule[1], /opacity:\s*1\s*;/, 'visible scroll to top button should fade in');
  assert.match(visibleRule[1], /pointer-events:\s*auto\s*;/, 'visible scroll to top button should accept interaction');
});

test('root overview progress badge uses a higher-contrast pill treatment', () => {
  const badgeRule = styles.match(/\.root-overview-progress\s*\{([^}]*)\}/);

  assert.ok(badgeRule, 'root overview progress badge rule should exist');
  assert.match(badgeRule[1], /background:\s*rgba\(8,\s*47,\s*73,\s*0\.92\)\s*;/, 'progress badge should use a darker background for contrast');
  assert.match(badgeRule[1], /border:\s*1px\s+solid\s+rgba\(125,\s*211,\s*252,\s*0\.28\)\s*;/, 'progress badge should use a visible border to separate it from the tile');
  assert.match(badgeRule[1], /color:\s*#f8fafc\s*;/, 'progress badge should use a near-white foreground for stronger contrast');
});

test('sidebar chrome uses neutral dark grey surfaces instead of navy backgrounds', () => {
  const sidebarRule = styles.match(/(?:^|\n)\.sidebar\s*\{([^}]*)\}/m);
  const sidebarToggleRule = styles.match(/(?:^|\n)\.sidebar-toggle\s*\{([^}]*)\}/m);
  const scrollTopRule = styles.match(/(?:^|\n)\.scroll-top-button\s*\{([^}]*)\}/m);

  assert.ok(sidebarRule, 'sidebar base rule should exist');
  assert.ok(sidebarToggleRule, 'sidebar toggle base rule should exist');
  assert.ok(scrollTopRule, 'scroll to top button rule should exist');

  assert.match(
    sidebarRule[1],
    /background:\s*linear-gradient\(180deg,\s*rgba\(35,\s*35,\s*39,\s*0\.97\),\s*rgba\(17,\s*17,\s*17,\s*0\.97\)\)\s*;/,
    'sidebar should use a neutral grey gradient instead of a navy tint',
  );
  assert.match(
    sidebarToggleRule[1],
    /background:\s*rgba\(35,\s*35,\s*39,\s*0\.92\)\s*;/,
    'sidebar toggle should use a neutral grey base background',
  );
  assert.match(
    scrollTopRule[1],
    /background:\s*rgba\(35,\s*35,\s*39,\s*0\.92\)\s*;/,
    'scroll to top button should use a neutral grey background',
  );
});

test('done notes and blue interactive states keep readable contrast', () => {
  const primaryButtonRule = styles.match(/(?:^|\n)button\s*\{([^}]*)\}/m);
  const sidebarToggleActiveRule = styles.match(/\.sidebar-toggle\.is-active\s*\{([^}]*)\}/);
  const pathActiveRule = styles.match(/\.path-item:hover,\s*\n\.path-item\.is-active\s*\{([^}]*)\}/);
  const libraryActiveRule = styles.match(/\.library-item:hover,\s*\n\.library-item\.is-active\s*\{([^}]*)\}/);
  const doneNoteRule = styles.match(/\.note-card\.is-done\s*\{([^}]*)\}/);

  assert.ok(primaryButtonRule, 'primary button rule should exist');
  assert.ok(sidebarToggleActiveRule, 'active sidebar toggle rule should exist');
  assert.ok(pathActiveRule, 'active path rule should exist');
  assert.ok(libraryActiveRule, 'active library item rule should exist');
  assert.ok(doneNoteRule, 'done note rule should exist');

  assert.match(
    primaryButtonRule[1],
    /color:\s*#020617\s*;/,
    'primary buttons should use a near-black foreground on the light blue fill',
  );
  assert.match(
    sidebarToggleActiveRule[1],
    /background:\s*rgba\(47,\s*47,\s*53,\s*0\.96\)\s*;/,
    'active sidebar toggle should keep a dark grey background so its label meets contrast requirements',
  );
  assert.match(
    sidebarToggleActiveRule[1],
    /color:\s*#f8fafc\s*;/,
    'active sidebar toggle should use a near-white foreground over the darker active background',
  );
  assert.match(
    pathActiveRule[1],
    /background:\s*rgba\(47,\s*47,\s*53,\s*0\.96\)\s*;/,
    'active sidebar path entries should keep a dark grey background instead of inheriting the generic blue button hover fill',
  );
  assert.match(
    pathActiveRule[1],
    /color:\s*#f8fafc\s*;/,
    'active sidebar path entries should use a high-contrast near-white foreground',
  );
  assert.match(
    libraryActiveRule[1],
    /background:\s*rgba\(47,\s*47,\s*53,\s*0\.96\)\s*;/,
    'active document entries should keep a dark grey background instead of inheriting the generic blue button hover fill',
  );
  assert.match(
    libraryActiveRule[1],
    /color:\s*#f8fafc\s*;/,
    'active document entries should use a high-contrast near-white foreground',
  );
  assert.match(
    doneNoteRule[1],
    /background:\s*rgba\(35,\s*35,\s*39,\s*0\.92\)\s*;/,
    'done notes should use a neutral dark grey background instead of the old navy tone',
  );
});

test('secondary button hover avoids bright cyan-on-cyan contrast loss', () => {
  const secondaryHoverRule = styles.match(/\.button-secondary:hover\s*\{([^}]*)\}/);

  assert.ok(secondaryHoverRule, 'secondary button hover rule should exist');
  assert.match(
    secondaryHoverRule[1],
    /background:\s*rgba\(47,\s*47,\s*53,\s*0\.96\)\s*;/,
    'secondary button hover should use a dark grey background instead of inheriting the bright generic button hover fill',
  );
  assert.match(
    secondaryHoverRule[1],
    /border-color:\s*rgba\(125,\s*211,\s*252,\s*0\.45\)\s*;/,
    'secondary button hover should keep a cool accent border without overwhelming the fill',
  );
  assert.match(
    secondaryHoverRule[1],
    /color:\s*#f8fafc\s*;/,
    'secondary button hover should use a near-white foreground for readable contrast',
  );
});

test('button links reuse button chrome so raw source renders like a real button', () => {
  const buttonLinkRule = styles.match(/(?:^|\n)\.button-link\s*\{([^}]*)\}/m);

  assert.ok(buttonLinkRule, 'button-link rule should exist');
  assert.match(buttonLinkRule[1], /display:\s*inline-flex\s*;/, 'button-link should keep inline-flex layout');
  assert.match(buttonLinkRule[1], /border:\s*1px\s+solid\s+transparent\s*;/, 'button-link should reserve a button border');
  assert.match(buttonLinkRule[1], /border-radius:\s*0\.8rem\s*;/, 'button-link should use the same rounded corners as buttons');
  assert.match(buttonLinkRule[1], /padding:\s*0\.8rem\s+1rem\s*;/, 'button-link should use the same inner spacing as buttons');
  assert.match(buttonLinkRule[1], /min-height:\s*2\.75rem\s*;/, 'button-link should use the same button height');
  assert.match(buttonLinkRule[1], /font-weight:\s*700\s*;/, 'button-link should use the same strong button label weight');
});

test('selected sidebar document shows a progress bar beneath its metadata', () => {
  const progressRule = styles.match(/\.library-item-progress\s*\{([^}]*)\}/);
  const activeProgressRule = styles.match(/\.library-item\.is-active\s+\.library-item-progress\s*\{([^}]*)\}/);
  const progressFillRule = styles.match(/\.library-item-progress-fill\s*\{([^}]*)\}/);

  assert.ok(progressRule, 'library item progress bar rule should exist');
  assert.ok(activeProgressRule, 'active library item progress bar rule should exist');
  assert.ok(progressFillRule, 'library item progress fill rule should exist');

  assert.match(progressRule[1], /display:\s*none\s*;/, 'document progress bar should stay hidden for unselected sidebar items');
  assert.match(progressRule[1], /height:\s*0\.4?5?rem\s*;/, 'document progress bar should use a compact pill height');
  assert.match(progressRule[1], /background:\s*rgba\(69,\s*69,\s*79,\s*0\.7\)\s*;/, 'document progress bar track should use the neutral sidebar track color');
  assert.match(activeProgressRule[1], /display:\s*block\s*;/, 'selected sidebar items should reveal the progress bar');
  assert.match(progressFillRule[1], /background:\s*linear-gradient\(90deg,\s*rgba\(52,\s*211,\s*153,\s*0\.92\),\s*rgba\(56,\s*189,\s*248,\s*0\.92\)\)\s*;/, 'document progress fill should reuse the green-to-blue completion gradient');
});

test('exam view uses a single-column app shell and exposes a dedicated progress bar style', () => {
  const examAppShellRule = styles.match(/\.app-shell\.is-exam-view\s*\{([^}]*)\}/);
  const collapsedExamAppShellRule = styles.match(/\.app-shell\.is-exam-view\.is-sidebar-collapsed\s*\{([^}]*)\}/);
  const examShellRule = styles.match(/\.exam-shell\s*\{([^}]*)\}/);
  const examProgressRule = styles.match(/\.exam-progress-bar\s*\{([^}]*)\}/);
  const examProgressFillRule = styles.match(/\.exam-progress-fill\s*\{([^}]*)\}/);

  assert.ok(examAppShellRule, 'exam view app-shell rule should exist');
  assert.ok(collapsedExamAppShellRule, 'collapsed exam view app-shell rule should exist');
  assert.ok(examShellRule, 'exam shell rule should exist');
  assert.ok(examProgressRule, 'exam progress bar rule should exist');
  assert.ok(examProgressFillRule, 'exam progress fill rule should exist');

  assert.match(examAppShellRule[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/, 'exam view should collapse to a single-column layout');
  assert.match(collapsedExamAppShellRule[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/, 'collapsed exam view should keep the main content out of the zero-width sidebar column');
  assert.match(examShellRule[1], /display:\s*grid\s*;/, 'exam shell should use a grid layout');
  assert.match(examShellRule[1], /gap:\s*1rem\s*;/, 'exam shell should separate the header, question, and navigation clearly');
  assert.match(examProgressRule[1], /height:\s*0\.6rem\s*;/, 'exam progress bar should be visually prominent');
  assert.match(examProgressFillRule[1], /background:\s*linear-gradient\(90deg,\s*rgba\(52,\s*211,\s*153,\s*0\.92\),\s*rgba\(56,\s*189,\s*248,\s*0\.92\)\)\s*;/, 'exam progress fill should reuse the completion gradient');
});

test('mobile exam navigation keeps stacked buttons compact instead of assigning a tall flex basis', () => {
  const mobileStyles = styles.match(/@media \(max-width: 960px\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(mobileStyles, 'mobile media query should exist');
  assert.match(mobileStyles[1], /\.exam-navigation\s*\{[^}]*flex-direction:\s*column\s*;[^}]*\}/, 'mobile exam navigation should stack buttons vertically');
  assert.match(mobileStyles[1], /\.exam-navigation\s*>\s*button\s*\{[^}]*flex:\s*0\s+0\s+auto\s*;[^}]*\}/, 'stacked mobile exam buttons should drop the desktop 12rem flex basis so they stay compact');
});

test('exam result borders use brighter green red and yellow accents for easier scanning', () => {
  const rootRule = styles.match(/:root\s*\{([\s\S]*?)\n\}/);
  const correctSummaryRule = styles.match(/\.exam-summary-stat\.is-correct\s*\{([^}]*)\}/);
  const incorrectSummaryRule = styles.match(/\.exam-summary-stat\.is-incorrect\s*\{([^}]*)\}/);
  const correctReviewRule = styles.match(/\.exam-review-item\.is-correct\s*\{([^}]*)\}/);
  const incorrectReviewRule = styles.match(/\.exam-review-item\.is-incorrect\s*\{([^}]*)\}/);
  const unansweredReviewRule = styles.match(/\.exam-review-item\.is-unanswered\s*\{([^}]*)\}/);
  const answeredQuestionRule = styles.match(/\.question-card\.is-answered\s*\{([^}]*)\}/);
  const correctQuestionRule = styles.match(/\.question-card\.is-correct\s*\{([^}]*)\}/);
  const incorrectQuestionRule = styles.match(/\.question-card\.is-incorrect\s*\{([^}]*)\}/);

  assert.ok(rootRule, 'root stylesheet variables should exist');
  assert.ok(correctSummaryRule, 'correct exam summary stat rule should exist');
  assert.ok(incorrectSummaryRule, 'incorrect exam summary stat rule should exist');
  assert.ok(correctReviewRule, 'correct exam review rule should exist');
  assert.ok(incorrectReviewRule, 'incorrect exam review rule should exist');
  assert.ok(unansweredReviewRule, 'unanswered exam review rule should exist');
  assert.ok(answeredQuestionRule, 'answered question rule should exist');
  assert.ok(correctQuestionRule, 'correct question rule should exist');
  assert.ok(incorrectQuestionRule, 'incorrect question rule should exist');

  assert.match(rootRule[1], /--success-border-strong:\s*rgba\(52,\s*211,\s*153,\s*0\.82\)\s*;/, 'root styles should define a brighter green border token');
  assert.match(rootRule[1], /--danger-border-strong:\s*rgba\(248,\s*113,\s*113,\s*0\.82\)\s*;/, 'root styles should define a brighter red border token');
  assert.match(rootRule[1], /--warning-border-strong:\s*rgba\(251,\s*191,\s*36,\s*0\.78\)\s*;/, 'root styles should define a brighter yellow border token');

  assert.match(correctSummaryRule[1], /border-color:\s*var\(--success-border-strong\)\s*;/, 'correct summary stats should use the brighter green border token');
  assert.match(incorrectSummaryRule[1], /border-color:\s*var\(--danger-border-strong\)\s*;/, 'incorrect summary stats should use the brighter red border token');
  assert.match(correctReviewRule[1], /border-color:\s*var\(--success-border-strong\)\s*;/, 'correct review rows should use the brighter green border token');
  assert.match(incorrectReviewRule[1], /border-color:\s*var\(--danger-border-strong\)\s*;/, 'incorrect review rows should use the brighter red border token');
  assert.match(unansweredReviewRule[1], /border-color:\s*var\(--warning-border-strong\)\s*;/, 'unanswered review rows should use the brighter yellow border token');
  assert.match(answeredQuestionRule[1], /border-color:\s*var\(--success-border-strong\)\s*;/, 'answered question cards should keep a brighter visible border');
  assert.match(correctQuestionRule[1], /border-color:\s*var\(--success-border-strong\)\s*;/, 'correct question cards should use the brighter green border token');
  assert.match(incorrectQuestionRule[1], /border-color:\s*var\(--danger-border-strong\)\s*;/, 'incorrect question cards should use the brighter red border token');
});
