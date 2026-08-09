from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import verify_markdown  # noqa: E402


class VerifyMarkdownTests(unittest.TestCase):
    def test_find_empty_fenced_code_blocks_reports_line_numbers_and_preview(self) -> None:
        markdown = """# Example

**Example:**

```csharp
```

var client = new CosmosClient(endpoint, credential)
"""

        issues = verify_markdown.find_empty_fenced_code_blocks(markdown)

        self.assertEqual(
            issues,
            [
                {
                    "startLine": 5,
                    "endLine": 6,
                    "language": "csharp",
                    "nextNonEmptyLine": "var client = new CosmosClient(endpoint, credential)",
                }
            ],
        )

    def test_verify_learning_markdown_returns_repo_relative_paths(self) -> None:
        markdown = """# Example

```json
```

{ \"id\": \"item-1\" }
"""

        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "sample.md").write_text(markdown, encoding="utf-8")

            issues = verify_markdown.verify_learning_markdown(repo_root)

        self.assertEqual(
            issues,
            [
                {
                    "path": "learning/sample.md",
                    "kind": "empty-fence",
                    "startLine": 3,
                    "endLine": 4,
                    "language": "json",
                    "nextNonEmptyLine": '{ "id": "item-1" }',
                }
            ],
        )

    def test_verify_learning_markdown_reports_broken_tables(self) -> None:
        markdown = """# Example

| Name | Value |
| --- | --- |

| Beta | 2 |
"""

        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / "learning"
            learning_root.mkdir()
            (learning_root / "sample.md").write_text(markdown, encoding="utf-8")

            issues = verify_markdown.verify_learning_markdown(repo_root)

        self.assertEqual(
            issues,
            [
                {
                    "path": "learning/sample.md",
                    "kind": "broken-table",
                    "startLine": 4,
                    "endLine": 6,
                    "reason": "blank line between table rows",
                }
            ],
        )

    def test_verify_learning_markdown_accepts_explicit_external_learning_root(self) -> None:
        markdown = """# Example

```json
```

{ "id": "item-1" }
"""

        with tempfile.TemporaryDirectory() as temp_dir:
            learning_root = Path(temp_dir) / "external-learning"
            learning_root.mkdir()
            (learning_root / "sample.md").write_text(markdown, encoding="utf-8")

            issues = verify_markdown.verify_learning_markdown(learning_root=learning_root)

        self.assertEqual(
            issues,
            [
                {
                    "path": "sample.md",
                    "kind": "empty-fence",
                    "startLine": 3,
                    "endLine": 4,
                    "language": "json",
                    "nextNonEmptyLine": '{ "id": "item-1" }',
                }
            ],
        )

    def test_repository_learning_markdown_has_no_empty_fenced_code_blocks(self) -> None:
        repo_root = SCRIPT_DIR.parents[1]
        if not (repo_root / "learning").is_dir():
            self.skipTest("This repository packages the app only; learning content is supplied separately.")

        issues = verify_markdown.verify_learning_markdown(repo_root)
        preview = "\n".join(verify_markdown.format_issue(issue) for issue in issues[:10])

        self.assertEqual(
            issues,
            [],
            f"Found empty fenced code blocks:\n{preview}",
        )


if __name__ == "__main__":
    unittest.main()
