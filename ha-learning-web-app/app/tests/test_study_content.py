from __future__ import annotations

import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import study_content  # noqa: E402


class StudyContentTests(unittest.TestCase):
    def _write_content_config(self, learning_root: Path, payload: dict[str, object]) -> None:
        (learning_root / ".ha-learning-web-app.json").write_text(
            json.dumps(payload, indent=2) + "\n",
            encoding="utf-8",
        )

    def _write_sample_exam_source_files(self, learning_root: Path) -> None:
        (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
        exam_root = learning_root / "practice-track"
        exam_root.mkdir()
        (exam_root / "README.md").write_text(
            "# Practice Track\n\nSample practice content.\n",
            encoding="utf-8",
        )

        exam_files = {
            "module-a-practice-domain-models.md": "Domain models",
            "module-b-practice-distribution.md": "Distribution planning",
            "module-c-practice-integration.md": "Integration patterns",
            "module-d-practice-optimization.md": "Optimization workflow",
            "module-e-practice-operations.md": "Operations review",
        }

        for filename, title in exam_files.items():
            (exam_root / filename).write_text(
                f"# Sample Practice — {title}\n\n## Questions\n\n**1. Example question?**\n\n**Answer:**\n\n- A. Wrong\n- B. Correct\n\n**Correct answer: B.**\n\nBecause it is correct.\n",
                encoding="utf-8",
            )

    def test_parse_document_extracts_standard_question_and_answer(self) -> None:
        markdown = """# Sample Topic

## Basics

**1. What is hashing?**

**Answer:**

Hashing maps a value to a bucket.

- Fast lookups
- Trade-offs depend on collisions
"""

        document = study_content.parse_markdown_document("sample.md", markdown)

        self.assertEqual(document["title"], "Sample Topic")
        question_blocks = [block for block in document["blocks"] if block["kind"] == "question"]
        self.assertEqual(len(question_blocks), 1)

        question = question_blocks[0]
        self.assertEqual(question["sourceLabel"], "1")
        self.assertEqual(question["question"], "What is hashing?")
        self.assertEqual(question["sectionPath"], ["Basics"])
        self.assertEqual(question["promptMarkdown"], "")
        self.assertIn("Hashing maps a value to a bucket.", question["answerMarkdown"])
        self.assertEqual(question["answerLabel"], "Answer")
        self.assertIsNone(question["correctAnswer"])

    def test_parse_document_supports_inline_short_answer_questions(self) -> None:
        markdown = """# Practice

## Quick review

**AQ1. Why use a cache?** **Short answer:** It reduces latency for repeated reads.

- It can also reduce load on the backing store.
"""

        document = study_content.parse_markdown_document("practice.md", markdown)
        question = next(block for block in document["blocks"] if block["kind"] == "question")

        self.assertEqual(question["sourceLabel"], "AQ1")
        self.assertEqual(question["question"], "Why use a cache?")
        self.assertEqual(question["promptMarkdown"], "")
        self.assertEqual(question["answerLabel"], "Answer")
        self.assertIn("It reduces latency for repeated reads.", question["answerMarkdown"])
        self.assertIn("- It can also reduce load", question["answerMarkdown"])

    def test_parse_document_supports_question_lines_with_trailing_anchor_suffix(self) -> None:
        markdown = """# Practice

## Distribution

**80. Which server-side mechanism is most appropriate?** <a id="q80"></a>

**Answer:**

Use a pre-trigger.
"""

        document = study_content.parse_markdown_document("practice.md", markdown)
        question = next(block for block in document["blocks"] if block["kind"] == "question")

        self.assertEqual(question["sourceLabel"], "80")
        self.assertEqual(question["questionAnchorId"], "q80")
        self.assertEqual(question["question"], "Which server-side mechanism is most appropriate?")
        self.assertIn("Use a pre-trigger.", question["answerMarkdown"])

    def test_parse_document_supports_scenario_questions_with_choices(self) -> None:
        markdown = """# Scenarios

## Design

**PQ1 (Scenario).** Which option is best for this workload?

- A. Wrong choice
- B. Best choice

**Correct answer: B.**

Because it matches the dominant access pattern.
"""

        document = study_content.parse_markdown_document("scenario.md", markdown)
        question = next(block for block in document["blocks"] if block["kind"] == "question")

        self.assertEqual(question["sourceLabel"], "PQ1 (Scenario)")
        self.assertEqual(question["question"], "Which option is best for this workload?")
        self.assertEqual(question["promptMarkdown"], "")
        self.assertEqual(
            question["choices"],
            [
                {"key": "A", "markdown": "Wrong choice"},
                {"key": "B", "markdown": "Best choice"},
            ],
        )
        self.assertEqual(question["answerLabel"], "Correct answer")
        self.assertEqual(question["correctAnswer"], "B")
        self.assertIn("dominant access pattern", question["answerMarkdown"])

    def test_parse_document_extracts_choices_when_practice_options_live_inside_answer_section(self) -> None:
        markdown = """# Practice

## Design and implement data models

**1. Which option is best for this workload?**

**Answer:**

Related learning: [Partitioning Strategy](03-partitioning-strategy.md).

- A. Wrong choice
- B. Best choice
- C. Another wrong choice

**Correct answer: B.**

**Why B is correct:**
- It matches the dominant access pattern.
"""

        document = study_content.parse_markdown_document("practice.md", markdown)
        question = next(block for block in document["blocks"] if block["kind"] == "question")

        self.assertEqual(question["sourceLabel"], "1")
        self.assertEqual(question["question"], "Which option is best for this workload?")
        self.assertEqual(
            question["choices"],
            [
                {"key": "A", "markdown": "Wrong choice"},
                {"key": "B", "markdown": "Best choice"},
                {"key": "C", "markdown": "Another wrong choice"},
            ],
        )
        self.assertEqual(question["correctAnswer"], "B")
        self.assertIn("Related learning:", question["answerMarkdown"])
        self.assertIn("Why B is correct", question["answerMarkdown"])
        self.assertNotIn("- A. Wrong choice", question["answerMarkdown"])

    def test_parse_question_sections_with_heading_label_and_question_marker(self) -> None:
        markdown = """# Algorithms

## Graphs

### 1. Find Shortest Path in a Graph (Dijkstra's Algorithm)

**Question:**

Given a weighted graph, find the shortest path from a source node to all other nodes.

**Solution (Using Priority Queue):**

Use a priority queue.
"""

        document = study_content.parse_markdown_document("graphs.md", markdown)
        question_blocks = [block for block in document["blocks"] if block["kind"] == "question"]

        self.assertEqual(len(question_blocks), 1)
        question = question_blocks[0]
        self.assertEqual(question["sourceLabel"], "1")
        self.assertEqual(question["question"], "Given a weighted graph, find the shortest path from a source node to all other nodes.")
        self.assertEqual(question["sectionPath"], ["Graphs"])
        self.assertIn("Use a priority queue.", question["promptMarkdown"])

    def test_parse_document_preserves_note_sections(self) -> None:
        markdown = """# Notes

## Overview

This section is prose only.

- It should become a note block.

## Quiz

**1. What is a queue?**

**Answer:**

FIFO.
"""

        document = study_content.parse_markdown_document("notes.md", markdown)
        note_blocks = [block for block in document["blocks"] if block["kind"] == "note"]
        question_blocks = [block for block in document["blocks"] if block["kind"] == "question"]

        self.assertEqual(len(note_blocks), 1)
        self.assertEqual(note_blocks[0]["title"], "Overview")
        self.assertIn("This section is prose only.", note_blocks[0]["contentMarkdown"])
        self.assertEqual(len(question_blocks), 1)

    def test_document_sections_include_parent_and_nested_headings(self) -> None:
        markdown = """# Notes

## Questions to Ask Employers

### General Questions

Role expectations.

### Autonomy and Culture

Team practices.
"""

        document = study_content.parse_markdown_document("notes.md", markdown)

        self.assertEqual(
            document["sections"],
            ["Questions to Ask Employers", "General Questions", "Autonomy and Culture"],
        )

    def test_question_study_id_is_stable_across_file_moves(self) -> None:
        markdown = """# Same question

## Basics

**1. What is a stack?**

**Answer:**

LIFO.
"""

        first_document = study_content.parse_markdown_document("algorithms/old.md", markdown)
        moved_document = study_content.parse_markdown_document("algorithms/new-place.md", markdown)

        first_question = next(block for block in first_document["blocks"] if block["kind"] == "question")
        moved_question = next(block for block in moved_document["blocks"] if block["kind"] == "question")

        self.assertEqual(first_question["studyId"], moved_question["studyId"])

    def test_parser_recovers_when_a_code_fence_is_never_closed(self) -> None:
        markdown = """# Broken fences

## Section

**Q1. First question?**

**Short answer:** First answer.

```text
- This fence never closes cleanly.

**Q2. Second question?**

**Answer:**

Second answer.
"""

        document = study_content.parse_markdown_document("broken.md", markdown)
        question_blocks = [block for block in document["blocks"] if block["kind"] == "question"]

        self.assertEqual(len(question_blocks), 2)
        self.assertEqual(question_blocks[0]["question"], "First question?")
        self.assertEqual(question_blocks[1]["question"], "Second question?")

    def test_parser_keeps_headings_inside_closed_code_fences_in_note_content(self) -> None:
        markdown = """# Notes

## Resume Tips

**Example README structure:**

```markdown
## Project Name
Brief description.

## Tech Stack
- ASP.NET Core
```

Closing advice.
"""

        document = study_content.parse_markdown_document("notes.md", markdown)
        note_blocks = [block for block in document["blocks"] if block["kind"] == "note"]

        self.assertEqual(len(note_blocks), 1)
        self.assertEqual(document["sections"], ["Resume Tips"])
        self.assertIn("```markdown", note_blocks[0]["contentMarkdown"])
        self.assertIn("## Project Name", note_blocks[0]["contentMarkdown"])
        self.assertIn("Closing advice.", note_blocks[0]["contentMarkdown"])

    def test_only_the_first_h1_sets_the_document_title(self) -> None:
        markdown = """# Real title

## Section

**1. What is this?**

**Answer:**

# This should stay in content, not replace the title.
"""

        document = study_content.parse_markdown_document("title.md", markdown)
        question = next(block for block in document["blocks"] if block["kind"] == "question")

        self.assertEqual(document["title"], "Real title")
        self.assertIn("# This should stay in content", question["answerMarkdown"])

    def test_resolve_relative_learning_path_supports_legacy_document_aliases(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir(parents=True)
            (learning_root / "path-gamma").mkdir()
            (learning_root / "path-gamma" / "01-foundations.md").write_text(
                "# Path Gamma Foundations\n",
                encoding="utf-8",
            )
            self._write_content_config(learning_root, {
                "documentAliases": {
                    "path-gamma/01-legacy.md": "path-gamma/01-foundations.md",
                },
            })

            repository = study_content.StudyRepository(repo_root)

            self.assertEqual(
                repository.resolve_relative_learning_path("path-gamma/01-legacy.md"),
                "path-gamma/01-foundations.md",
            )

    def test_repository_can_read_from_explicit_learning_root_outside_repo_checkout(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            learning_root = temp_path / "mounted-learning"
            learning_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
            (learning_root / "security.md").write_text(
                "# Security\n\n## Basics\n\n**1. What is MFA?**\n\n**Answer:**\n\nExtra factor.\n",
                encoding="utf-8",
            )

            repository = study_content.StudyRepository(learning_root=learning_root)
            library = repository.build_library_index()

            self.assertIsNone(repository.repo_root)
            self.assertEqual(repository.learning_root, learning_root.resolve())
            self.assertEqual([entry["path"] for entry in library], ["security.md"])

    def test_repository_raises_clear_error_for_missing_explicit_learning_root(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            missing_learning_root = Path(temp_dir) / "missing-learning"

            with self.assertRaisesRegex(
                FileNotFoundError,
                rf"Learning directory not found: {re.escape(str(missing_learning_root.resolve()))}",
            ):
                study_content.StudyRepository(learning_root=missing_learning_root)

    def test_build_library_index_scans_learning_tree_recursively_and_excludes_readme(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
            (learning_root / "security.md").write_text(
                "# Security\n\n## Basics\n\n**1. What is MFA?**\n\n**Answer:**\n\nExtra factor.\n",
                encoding="utf-8",
            )
            nested_dir = learning_root / "path-alpha"
            nested_dir.mkdir()
            (nested_dir / "01-foundations.md").write_text(
                "# Foundations\n\n## Overview\n\nThis is a prose section.\n",
                encoding="utf-8",
            )

            repository = study_content.StudyRepository(repo_root)
            library = repository.build_library_index()

        self.assertEqual([entry["path"] for entry in library], ["path-alpha/01-foundations.md", "security.md"])
        security_entry = next(entry for entry in library if entry["path"] == "security.md")
        foundations_entry = next(entry for entry in library if entry["path"] == "path-alpha/01-foundations.md")
        self.assertEqual(security_entry["questionCount"], 1)
        self.assertEqual(foundations_entry["noteCount"], 1)

    def test_build_path_index_groups_folder_docs_and_multipart_series(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")

            path_alpha_root = learning_root / "path-alpha"
            path_alpha_root.mkdir()
            (path_alpha_root / "README.md").write_text(
                "# Path Alpha\n\nThis path teaches a topic from fundamentals to practice.\n",
                encoding="utf-8",
            )
            (path_alpha_root / "01-foundations.md").write_text(
                "# Foundations\n\n## Basics\n\n**1. What is a foundation?**\n\n**Answer:**\n\nA starting point.\n",
                encoding="utf-8",
            )
            (path_alpha_root / "02-partitioning.md").write_text(
                "# Partitioning\n\n## Basics\n\n**1. What is a segment key?**\n\n**Answer:**\n\nA grouping key.\n",
                encoding="utf-8",
            )

            (learning_root / "path-series-part1.md").write_text(
                "# Path Series\n\n## Basics\n\n**1. What is a toolkit?**\n\n**Answer:**\n\nA reusable collection.\n",
                encoding="utf-8",
            )
            (learning_root / "path-series-part2.md").write_text(
                "# Path Series - Part 2\n\n## Advanced\n\n**1. What is batching?**\n\n**Answer:**\n\nGrouped work.\n",
                encoding="utf-8",
            )

            repository = study_content.StudyRepository(repo_root)
            path_index = repository.build_path_index()

        self.assertEqual([path_entry["pathId"] for path_entry in path_index], ["path-alpha", "path-series"])

        path_alpha = path_index[0]
        self.assertEqual(path_alpha["pathTitle"], "Path Alpha")
        self.assertIn("fundamentals to practice", path_alpha["pathDescription"])
        self.assertEqual(path_alpha["overviewDocumentPath"], "path-alpha/README.md")
        self.assertEqual(path_alpha["documentCount"], 2)
        self.assertEqual(path_alpha["questionCount"], 2)
        self.assertEqual(
            [document["path"] for document in path_alpha["documents"]],
            ["path-alpha/01-foundations.md", "path-alpha/02-partitioning.md"],
        )
        self.assertEqual(len(path_alpha["questionStudyIds"]), 2)

        path_series = path_index[1]
        self.assertEqual(path_series["pathTitle"], "Path Series")
        self.assertIsNone(path_series["overviewDocumentPath"])
        self.assertEqual(path_series["documentCount"], 2)
        self.assertEqual(
            [document["path"] for document in path_series["documents"]],
            ["path-series-part1.md", "path-series-part2.md"],
        )
        self.assertEqual(
            [document["documentOrder"] for document in path_series["documents"]],
            [1, 2],
        )

    def test_document_payload_includes_path_metadata(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
            (learning_root / "path-series-part1.md").write_text(
                "# Path Series\n\n## Basics\n\n**1. What is a toolkit?**\n\n**Answer:**\n\nA reusable collection.\n",
                encoding="utf-8",
            )
            (learning_root / "path-series-part2.md").write_text(
                "# Path Series - Part 2\n\n## Advanced\n\n**1. What is batching?** <a id=\"q42\"></a>\n\n**Answer:**\n\nGrouped work.\n",
                encoding="utf-8",
            )

            repository = study_content.StudyRepository(repo_root)
            document = repository.get_document("path-series-part2.md")

        self.assertEqual(document["pathId"], "path-series")
        self.assertEqual(document["pathTitle"], "Path Series")
        self.assertEqual(document["documentOrder"], 2)
        self.assertEqual(len(document["questionStudyIds"]), 1)
        self.assertEqual(
            document["questionReferences"],
            [
                {
                    "sourceLabel": "1",
                    "questionAnchorId": "q42",
                    "studyId": document["questionStudyIds"][0],
                },
            ],
        )

    def test_build_exam_index_uses_the_explicit_configured_source_documents(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            self._write_sample_exam_source_files(learning_root)
            self._write_content_config(learning_root, {
                "exams": [
                    {
                        "examId": "sample-exam",
                        "title": "Sample practice exam",
                        "description": "A 30-question mixed practice session built from a configured scenario bank.",
                        "sessionQuestionCount": 30,
                        "documentPaths": [
                            "practice-track/module-a-practice-domain-models.md",
                            "practice-track/module-b-practice-distribution.md",
                            "practice-track/module-c-practice-integration.md",
                            "practice-track/module-d-practice-optimization.md",
                            "practice-track/module-e-practice-operations.md",
                        ],
                    },
                ],
            })

            repository = study_content.StudyRepository(repo_root)
            exam_index = repository.build_exam_index()

        self.assertEqual(len(exam_index), 1)
        sample_exam = exam_index[0]
        self.assertEqual(sample_exam["examId"], "sample-exam")
        self.assertEqual(sample_exam["sessionQuestionCount"], 30)
        self.assertEqual(sample_exam["questionCount"], 5)
        self.assertEqual(
            [document["path"] for document in sample_exam["sourceDocuments"]],
            [
                "practice-track/module-a-practice-domain-models.md",
                "practice-track/module-b-practice-distribution.md",
                "practice-track/module-c-practice-integration.md",
                "practice-track/module-d-practice-optimization.md",
                "practice-track/module-e-practice-operations.md",
            ],
        )

    def test_build_exam_index_fails_clearly_when_a_configured_source_document_is_missing(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            exam_root = learning_root / "practice-track"
            exam_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
            (exam_root / "module-a-practice-domain-models.md").write_text(
                "# Only one file\n\n## Questions\n\n**1. Example?**\n\n**Answer:**\n\nA.\n",
                encoding="utf-8",
            )
            self._write_content_config(learning_root, {
                "exams": [
                    {
                        "examId": "sample-exam",
                        "title": "Sample practice exam",
                        "description": "Configured from the content repo.",
                        "sessionQuestionCount": 30,
                        "documentPaths": [
                            "practice-track/module-a-practice-domain-models.md",
                            "practice-track/module-b-practice-distribution.md",
                        ],
                    },
                ],
            })

            repository = study_content.StudyRepository(repo_root)

            with self.assertRaisesRegex(FileNotFoundError, "module-b-practice-distribution.md"):
                repository.build_exam_index()

    def test_legacy_flat_path_alias_resolves_to_new_folder_backed_document(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")

            series_root = learning_root / "path-series"
            series_root.mkdir()
            (series_root / "README.md").write_text("# Path Series\n", encoding="utf-8")
            (series_root / "01-foundations.md").write_text(
                "# Path Series\n\n## Basics\n\n**1. What is a toolkit?**\n\n**Answer:**\n\nA reusable collection.\n",
                encoding="utf-8",
            )
            self._write_content_config(learning_root, {
                "documentAliases": {
                    "path-series-part1.md": "path-series/01-foundations.md",
                },
            })

            repository = study_content.StudyRepository(repo_root)
            document = repository.get_document("path-series-part1.md")

        self.assertEqual(document["path"], "path-series/01-foundations.md")
        self.assertEqual(document["pathId"], "path-series")
        self.assertEqual(document["documentOrder"], 1)

    def test_build_path_index_includes_optional_path_icon_override(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
            (learning_root / "security.md").write_text(
                "# Security\n\n## Basics\n\n**1. What is MFA?**\n\n**Answer:**\n\nExtra factor.\n",
                encoding="utf-8",
            )
            self._write_content_config(learning_root, {
                "pathIcons": {
                    "security": {
                        "label": "SEC",
                        "start": "#112233",
                        "end": "#334455",
                        "accent": "#556677",
                    },
                },
            })

            repository = study_content.StudyRepository(repo_root)
            path_index = repository.build_path_index()

        self.assertEqual(path_index[0]["pathIcon"], {
            "label": "SEC",
            "start": "#112233",
            "end": "#334455",
            "accent": "#556677",
        })


if __name__ == "__main__":
    unittest.main()
