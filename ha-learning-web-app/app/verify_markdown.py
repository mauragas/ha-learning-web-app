from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any

from runtime_config import load_runtime_config, resolve_runtime_config_path_value


def find_repo_root(start: Path) -> Path:
    """Walk upward until repository markers are found."""
    for directory in [start.resolve(), *start.resolve().parents]:
        if (directory / ".git").exists() or (directory / ".markdownlint.json").exists():
            return directory
    return start.resolve()


def parse_code_fence_header(line: str) -> tuple[str, str | None] | None:
    """Return the fence delimiter and optional language/info token for one opening fence."""
    stripped = line.lstrip()
    if not stripped or stripped[0] not in {"`", "~"}:
        return None

    delimiter_character = stripped[0]
    delimiter_length = 0
    while delimiter_length < len(stripped) and stripped[delimiter_length] == delimiter_character:
        delimiter_length += 1

    if delimiter_length < 3:
        return None

    delimiter = stripped[:delimiter_length]
    info_string = stripped[delimiter_length:].strip()
    language = info_string.split()[0] if info_string else None
    return delimiter, language


def find_empty_fenced_code_blocks(markdown_text: str) -> list[dict[str, Any]]:
    """Return empty fenced code blocks with line numbers and the next non-empty line preview."""
    issues: list[dict[str, Any]] = []
    lines = markdown_text.splitlines()
    index = 0

    while index < len(lines):
        fence_header = parse_code_fence_header(lines[index])
        if fence_header is None:
            index += 1
            continue

        delimiter, language = fence_header
        closing_index = index + 1
        while closing_index < len(lines) and not lines[closing_index].strip().startswith(delimiter):
            closing_index += 1

        if closing_index >= len(lines):
            break

        block_lines = lines[index + 1:closing_index]
        if not any(line.strip() for line in block_lines):
            next_non_empty_line = next((line.strip() for line in lines[closing_index + 1:] if line.strip()), None)
            issues.append({
                "startLine": index + 1,
                "endLine": closing_index + 1,
                "language": language,
                "nextNonEmptyLine": next_non_empty_line,
            })

        index = closing_index + 1

    return issues


def is_table_row(line: str) -> bool:
    """Return True for a markdown table row that uses pipe delimiters."""
    stripped = line.strip()
    return bool(stripped) and stripped.startswith("|") and "|" in stripped[1:]


def find_broken_markdown_tables(markdown_text: str) -> list[dict[str, Any]]:
    """Return a single issue when a blank line breaks a markdown table row sequence."""
    issues: list[dict[str, Any]] = []
    lines = markdown_text.splitlines()

    for index, line in enumerate(lines):
        fence_header = parse_code_fence_header(line)
        if fence_header is not None:
            continue

        if not is_table_row(line):
            continue

        next_index = index + 1
        while next_index < len(lines) and not lines[next_index].strip():
            next_index += 1

        if next_index >= len(lines) or not is_table_row(lines[next_index]):
            continue

        if lines[index + 1].strip() == "":
            issues.append({
                "kind": "broken-table",
                "startLine": index + 1,
                "endLine": next_index + 1,
                "reason": "blank line between table rows",
            })

    return issues


def resolve_learning_scan_roots(repo_root: Path | None, learning_root: Path | None) -> tuple[Path | None, Path]:
    """Resolve the repo root and effective learning root for markdown verification."""
    resolved_repo_root = repo_root.resolve() if repo_root is not None else None
    if learning_root is not None:
        resolved_learning_root = learning_root.resolve()
        if not resolved_learning_root.is_dir():
            raise FileNotFoundError(f"Learning directory not found: {resolved_learning_root}")
        return resolved_repo_root, resolved_learning_root

    if resolved_repo_root is None:
        raise ValueError("verify_learning_markdown requires either repo_root or learning_root.")

    resolved_learning_root = (resolved_repo_root / "learning").resolve()
    if not resolved_learning_root.is_dir():
        raise FileNotFoundError(f"Learning directory not found under {resolved_repo_root}")

    return resolved_repo_root, resolved_learning_root


def build_markdown_issue_path(markdown_path: Path, repo_root: Path | None, learning_root: Path) -> str:
    """Return the display path for one markdown issue."""
    if repo_root is not None:
        try:
            return str(markdown_path.relative_to(repo_root)).replace("\\", "/")
        except ValueError:
            pass

    return str(markdown_path.relative_to(learning_root)).replace("\\", "/")


def verify_learning_markdown(repo_root: Path | None = None, learning_root: Path | None = None) -> list[dict[str, Any]]:
    """Scan learning markdown files and return repo-relative markdown issues."""
    resolved_repo_root, resolved_learning_root = resolve_learning_scan_roots(repo_root, learning_root)

    issues: list[dict[str, Any]] = []
    for markdown_path in sorted(resolved_learning_root.rglob("*.md")):
        markdown_text = markdown_path.read_text(encoding="utf-8")
        repo_relative_path = build_markdown_issue_path(markdown_path, resolved_repo_root, resolved_learning_root)

        for issue in find_empty_fenced_code_blocks(markdown_text):
            issues.append({
                "path": repo_relative_path,
                "kind": "empty-fence",
                **issue,
            })

        for issue in find_broken_markdown_tables(markdown_text):
            issues.append({
                "path": repo_relative_path,
                **issue,
            })

    return issues


def format_issue(issue: dict[str, Any]) -> str:
    """Format one verification issue for human-readable CLI output."""
    if issue.get("kind") == "broken-table":
        return (
            f"{issue['path']}:{issue['startLine']}-{issue['endLine']} "
            f"broken markdown table; {issue['reason']}"
        )

    language = issue.get("language") or "plain-text"
    preview = issue.get("nextNonEmptyLine") or "<no following non-empty line>"
    if len(preview) > 120:
        preview = preview[:117] + "..."
    return (
        f"{issue['path']}:{issue['startLine']}-{issue['endLine']} "
        f"empty `{language}` fence; next non-empty line: {preview}"
    )


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments for markdown verification."""
    repo_root = find_repo_root(Path(__file__).resolve())
    runtime_config, runtime_config_path = load_runtime_config(repo_root)
    default_learning_root = resolve_runtime_config_path_value(runtime_config, "learningRoot", config_path=runtime_config_path)
    parser = argparse.ArgumentParser(description="Verify HA Learning Web App markdown inputs.")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=repo_root,
        help="Repository root used when learning-root is not provided.",
    )
    parser.add_argument(
        "--learning-root",
        type=Path,
        default=default_learning_root,
        help="Explicit learning content root to verify instead of repo-root/learning.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """Run markdown verification and report markdown issues."""
    args = parse_args(argv)
    issues = verify_learning_markdown(args.repo_root, args.learning_root)
    if not issues:
        print("No markdown issues found under learning/.")
        return 0

    print(f"Found {len(issues)} markdown issue(s) under learning/:")
    for issue in issues:
        print(f"- {format_issue(issue)}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
