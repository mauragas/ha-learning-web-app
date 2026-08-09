# Changelog

All notable changes to the HA Learning Web App Home Assistant add-on are documented here.

## 1.2.0 - 2026-08-09

### Repository changes

- Repackaged the project as a standalone Home Assistant add-on repository.
- Renamed the add-on slug and default content mirror path to `ha-learning-web-app`.
- Clarified installation via the Home Assistant Add-on Store repository flow instead of HACS.
- Removed generated staging output and duplicate internal packaging files from the published repository.

## 1.1.1 - 2026-08-02

### Fixed

- Question-reference links rendered inside practice-exam questions now route to the correct source document and anchor instead of keeping an exam-only `#q...` hash that could not open the destination question.
- Visible `Q...` labels and their underlying destinations now stay aligned when a practice document uses explicit global question anchors such as `q157` for a locally numbered question like `Q70`.

## 1.1.0 - 2026-08-01

### Added

- Practice exam mode with resumable sessions, progress tracking, and a review summary.
- Deterministic multiple-choice answer shuffling in the UI, including remapped explanation labels that stay aligned with the visible answer letters.
- A bundled `CHANGELOG.md` in the staged Home Assistant add-on output.

### Changed

- The staged add-on bundle now includes every browser runtime module required by `app.js`, including `hash-navigation.js` and `question-link-labels.js`.
- Exam navigation buttons now stay compact on narrow screens instead of stretching to a large stacked height.
