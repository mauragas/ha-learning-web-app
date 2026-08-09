from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

EXCLUDED_MARKDOWN_FILES = {"README.md"}
CONTENT_CONFIG_FILENAME = ".ha-learning-web-app.json"
STUDY_ID_COMMENT_PATTERN = re.compile(r"^\s*<!--\s*study-id:\s*([A-Za-z0-9._:-]+)\s*-->\s*$")
QUESTION_LABEL_PATTERN = re.compile(r"^(?:[A-Z]{0,3}\d+|\d+)(?:\s+\([^)]*\))?$")
QUESTION_MARKER_PATTERN = re.compile(r"^\*\*Question:\*\*$", re.IGNORECASE)
CODE_FENCE_PATTERN = re.compile(r"^\s*(`{3,}|~{3,})")
QUESTION_ANCHOR_PREFIX = '<a id="q'
QUESTION_ANCHOR_SUFFIX = '"></a>'

INLINE_ANSWER_MARKERS = {
    "**Short answer:**": "Answer",
    "**Answer:**": "Answer",
}
ANSWER_LINE_MARKERS = {
    "**Short answer:**": "Answer",
    "**Answer:**": "Answer",
}
CHOICE_LINE_PATTERN = re.compile(r"^\s*[-*]\s+([A-Z])\.\s+(\S(?:.*\S)?)\s*$")
HUMANIZED_TITLE_TOKENS = {
    "api": "API",
    "apis": "APIs",
    "bdd": "BDD",
    "csharp": "C#",
    "cqrs": "CQRS",
    "db": "DB",
    "ddd": "DDD",
    "devops": "DevOps",
    "dotnet": ".NET",
    "gdpr": "GDPR",
    "grpc": "gRPC",
    "hipaa": "HIPAA",
    "jwt": "JWT",
    "maui": "MAUI",
    "nosql": "NoSQL",
    "oauth": "OAuth",
    "orm": "ORM",
    "orms": "ORMs",
    "qa": "Q&A",
    "sql": "SQL",
    "tdd": "TDD",
}


def strip_markdown(text: str) -> str:
    """Collapse markdown-ish text into plain searchable text."""
    plain = text.replace("`", "")
    plain = plain.replace("**", "")
    plain = plain.replace("*", "")
    plain = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", plain)
    plain = re.sub(r"^#{1,6}\s+", "", plain, flags=re.MULTILINE)
    plain = re.sub(r"\s+", " ", plain)
    return plain.strip()


def parse_heading(line: str) -> tuple[int, str] | None:
    """Return the heading level and text when the line is an ATX heading."""
    stripped = line.strip()
    if not stripped.startswith("#"):
        return None

    level = len(stripped) - len(stripped.lstrip("#"))
    if level < 1 or level > 6:
        return None

    heading_text = stripped[level:].strip()
    if not heading_text:
        return None

    return level, heading_text


def normalize_heading_text(text: str) -> str:
    """Trim wrapping markdown from heading text."""
    normalized = text.strip()
    if normalized.startswith("**") and normalized.endswith("**") and len(normalized) > 4:
        normalized = normalized[2:-2].strip()
    return normalized


def parse_code_fence_delimiter(line: str) -> str | None:
    """Return the opening or closing code-fence delimiter when a line starts one."""
    code_fence_match = CODE_FENCE_PATTERN.match(line)
    if not code_fence_match:
        return None
    return code_fence_match.group(1)


def trim_buffer(lines: list[str]) -> list[str]:
    """Trim blank lines and stray separators from the edges of a markdown buffer."""
    trimmed = list(lines)
    while trimmed and not trimmed[0].strip():
        trimmed.pop(0)
    while trimmed and not trimmed[-1].strip():
        trimmed.pop()
    while trimmed and trimmed[0].strip() == "---":
        trimmed.pop(0)
        while trimmed and not trimmed[0].strip():
            trimmed.pop(0)
    while trimmed and trimmed[-1].strip() == "---":
        trimmed.pop()
        while trimmed and not trimmed[-1].strip():
            trimmed.pop()
    return trimmed


def has_meaningful_content(lines: list[str]) -> bool:
    """Return True when a buffer contains more than blank lines or separators."""
    return any(line.strip() and line.strip() != "---" for line in lines)


def parse_question_part(question_part: str) -> dict[str, Any] | None:
    """Parse either the fully bold or bold-prefix question syntax."""
    parsed_header = parse_fully_bold_question(question_part)
    if parsed_header is not None:
        return parsed_header
    return parse_prefixed_question(question_part)


def parse_inline_answer_question(line: str) -> dict[str, Any] | None:
    """Parse question lines that include an inline answer label on the same line."""
    stripped = line.strip()
    for marker, answer_label in INLINE_ANSWER_MARKERS.items():
        marker_index = stripped.find(f" {marker}")
        if marker_index <= 0:
            continue

        question_part = stripped[:marker_index].strip()
        answer_part = stripped[marker_index + 1 + len(marker):].strip()
        parsed_header = parse_question_part(question_part)
        if parsed_header is None:
            continue

        parsed_header["inlineAnswerLabel"] = answer_label
        parsed_header["inlineAnswerText"] = answer_part
        return parsed_header

    return None


def split_trailing_question_anchor(line: str) -> tuple[str, str | None]:
    """Remove one trailing hidden question anchor from a markdown question line and return its id."""
    stripped = line.rstrip()
    anchor_start = stripped.rfind(QUESTION_ANCHOR_PREFIX)
    if anchor_start == -1:
        return stripped, None

    anchor = stripped[anchor_start:]
    if not anchor.startswith(QUESTION_ANCHOR_PREFIX) or not anchor.endswith(QUESTION_ANCHOR_SUFFIX):
        return stripped, None

    question_number = anchor[len(QUESTION_ANCHOR_PREFIX):-len(QUESTION_ANCHOR_SUFFIX)]
    if not question_number.isdigit() or len(question_number) > 3:
        return stripped, None

    return stripped[:anchor_start].rstrip(), f'q{question_number}'


def parse_fully_bold_question(line: str) -> dict[str, Any] | None:
    """Parse `**Q1. Question?**` and `**1. Question?**` styles."""
    stripped, question_anchor_id = split_trailing_question_anchor(line.strip())
    if not (stripped.startswith("**") and stripped.endswith("**") and len(stripped) > 4):
        return None

    inner = stripped[2:-2].strip()
    prefix, separator, question_text = inner.partition(". ")
    if not separator or not QUESTION_LABEL_PATTERN.match(prefix.strip()):
        return None

    return {
        "sourceLabel": prefix.strip(),
        "question": question_text.strip(),
        "questionAnchorId": question_anchor_id,
        "inlineAnswerLabel": None,
        "inlineAnswerText": "",
    }


def parse_prefixed_question(line: str) -> dict[str, Any] | None:
    """Parse `**PQ1 (Scenario).** Question text` style lines."""
    stripped, question_anchor_id = split_trailing_question_anchor(line.strip())
    if not stripped.startswith("**"):
        return None

    closing_index = stripped.find("**", 2)
    if closing_index == -1:
        return None

    bold_prefix = stripped[2:closing_index].strip()
    remainder = stripped[closing_index + 2:].strip()
    if not remainder or not bold_prefix.endswith("."):
        return None

    normalized_label = bold_prefix[:-1].strip()
    if not QUESTION_LABEL_PATTERN.match(normalized_label):
        return None

    return {
        "sourceLabel": normalized_label,
        "question": remainder,
        "questionAnchorId": question_anchor_id,
        "inlineAnswerLabel": None,
        "inlineAnswerText": "",
    }


def parse_question_header(line: str) -> dict[str, Any] | None:
    """Parse supported question header variants from one line."""
    inline_answer_header = parse_inline_answer_question(line)
    if inline_answer_header is not None:
        return inline_answer_header

    return parse_question_part(line)


def parse_heading_question_label(line: str) -> dict[str, Any] | None:
    """Parse heading-based question labels such as `### 1. Find Shortest Path`."""
    heading = parse_heading(line)
    if heading is None:
        return None

    heading_level, heading_text = heading
    if heading_level < 2:
        return None

    prefix, separator, _ = heading_text.partition(". ")
    if not separator or not QUESTION_LABEL_PATTERN.match(prefix.strip()):
        return None

    return {
        "sourceLabel": prefix.strip(),
    }


def parse_answer_transition(line: str) -> dict[str, Any] | None:
    """Parse supported answer-label lines."""
    stripped = line.strip()

    for marker, answer_label in ANSWER_LINE_MARKERS.items():
        if stripped.startswith(marker):
            return {
                "answerLabel": answer_label,
                "answerText": stripped[len(marker):].strip(),
                "correctAnswer": None,
            }

    if stripped.startswith("**Correct answer:") and stripped.endswith("**"):
        content = stripped[2:-2].strip()
        _, _, answer_value = content.partition(":")
        normalized_value = answer_value.strip().rstrip(".")
        return {
            "answerLabel": "Correct answer",
            "answerText": "",
            "correctAnswer": normalized_value,
        }

    return None


def derive_study_id(*parts: str) -> str:
    """Return a stable study id from normalized content rather than file path."""
    normalized_parts = [strip_markdown(part).lower() for part in parts if strip_markdown(part)]
    digest = hashlib.sha1("\n".join(normalized_parts).encode("utf-8")).hexdigest()[:12]
    return f"study-{digest}"


def parse_document_order_from_stem(stem: str) -> int | None:
    """Extract a numeric sort prefix such as `01-foo` or `01_foo` from a file stem."""
    normalized_stem = stem.replace("_", "-")
    prefix, separator, _ = normalized_stem.partition("-")
    if separator and prefix.isdigit():
        return int(prefix)
    return None


def parse_series_part_from_stem(stem: str) -> tuple[str, int] | None:
    """Extract the logical series id and part number from `name-part2` style stems."""
    normalized_stem = stem.lower()
    marker = "-part"
    marker_index = normalized_stem.rfind(marker)
    if marker_index <= 0:
        return None

    path_id = stem[:marker_index]
    part_suffix = stem[marker_index + len(marker):]
    if not path_id or not part_suffix.isdigit():
        return None

    return path_id, int(part_suffix)


def strip_part_suffix_from_title(title: str) -> str:
    """Remove trailing ` - Part N` from a document title when present."""
    marker = " - Part "
    marker_index = title.rfind(marker)
    if marker_index <= 0:
        return title

    suffix = title[marker_index + len(marker):].strip()
    if suffix.isdigit():
        return title[:marker_index].strip()
    return title


def humanize_slug(slug: str) -> str:
    """Convert a slug-like identifier into a readable fallback title."""
    words = []
    for token in slug.replace("_", "-").split("-"):
        if not token:
            continue
        normalized_token = token.lower()
        words.append(HUMANIZED_TITLE_TOKENS.get(normalized_token, token.capitalize()))
    return " ".join(words)


def normalize_optional_config_text(value: Any) -> str | None:
    """Return one optional trimmed config string."""
    if value is None:
        return None
    normalized_value = str(value).strip()
    return normalized_value or None


def normalize_required_config_text(value: Any, field_name: str) -> str:
    """Return one required trimmed config string."""
    normalized_value = normalize_optional_config_text(value)
    if normalized_value is None:
        raise ValueError(f"Content config field '{field_name}' must be a non-empty string.")
    return normalized_value


def normalize_relative_learning_path_text(value: Any, field_name: str) -> str:
    """Return one normalized learning-root-relative path from config."""
    normalized_path = normalize_required_config_text(value, field_name).replace("\\", "/")
    while normalized_path.startswith("./"):
        normalized_path = normalized_path[2:]

    if (
        normalized_path.startswith("/")
        or normalized_path.startswith("../")
        or "/../" in f"/{normalized_path}"
        or re.match(r"^[A-Za-z]:[/\\]", normalized_path)
    ):
        raise ValueError(f"Content config field '{field_name}' must stay inside the learning root.")

    return normalized_path


def normalize_positive_int(value: Any, field_name: str) -> int:
    """Return one positive integer config value."""
    try:
        normalized_value = int(value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"Content config field '{field_name}' must be a positive integer.") from error

    if normalized_value <= 0:
        raise ValueError(f"Content config field '{field_name}' must be a positive integer.")

    return normalized_value


def normalize_document_aliases(payload: Any) -> dict[str, str]:
    """Normalize document alias mappings from optional content config."""
    if payload is None:
        return {}

    if not isinstance(payload, dict):
        raise ValueError("Content config field 'documentAliases' must be a JSON object.")

    normalized_aliases: dict[str, str] = {}
    for source_path, target_path in payload.items():
        normalized_source = normalize_relative_learning_path_text(source_path, "documentAliases source path")
        normalized_target = normalize_relative_learning_path_text(target_path, f"documentAliases[{normalized_source}]")
        normalized_aliases[normalized_source] = normalized_target

    return normalized_aliases


def normalize_path_icon_overrides(payload: Any) -> dict[str, dict[str, str]]:
    """Normalize optional path-icon overrides from content config."""
    if payload is None:
        return {}

    if not isinstance(payload, dict):
        raise ValueError("Content config field 'pathIcons' must be a JSON object.")

    normalized_icons: dict[str, dict[str, str]] = {}
    for raw_path_id, raw_icon_config in payload.items():
        path_id = normalize_required_config_text(raw_path_id, "pathIcons path id")
        if not isinstance(raw_icon_config, dict):
            raise ValueError(f"Content config field 'pathIcons.{path_id}' must be a JSON object.")

        normalized_icon: dict[str, str] = {}
        for field_name in ("label", "start", "end", "accent"):
            field_value = normalize_optional_config_text(raw_icon_config.get(field_name))
            if field_value is not None:
                normalized_icon[field_name] = field_value

        if normalized_icon:
            normalized_icons[path_id] = normalized_icon

    return normalized_icons


def normalize_exam_definitions(payload: Any) -> tuple[dict[str, Any], ...]:
    """Normalize optional practice-exam definitions from content config."""
    if payload is None:
        return ()

    if not isinstance(payload, list):
        raise ValueError("Content config field 'exams' must be a JSON array.")

    normalized_exams: list[dict[str, Any]] = []
    for exam_index, raw_exam in enumerate(payload, start=1):
        if not isinstance(raw_exam, dict):
            raise ValueError(f"Content config exam #{exam_index} must be a JSON object.")

        exam_id = normalize_required_config_text(raw_exam.get("examId"), f"exams[{exam_index}].examId")
        title = normalize_required_config_text(raw_exam.get("title"), f"exams[{exam_index}].title")
        description = normalize_optional_config_text(raw_exam.get("description")) or ""
        session_question_count = normalize_positive_int(
            raw_exam.get("sessionQuestionCount"),
            f"exams[{exam_index}].sessionQuestionCount",
        )

        document_paths_payload = raw_exam.get("documentPaths")
        if not isinstance(document_paths_payload, list):
            raise ValueError(f"Content config field 'exams[{exam_index}].documentPaths' must be a JSON array.")

        normalized_document_paths: list[str] = []
        for document_path_index, raw_document_path in enumerate(document_paths_payload, start=1):
            normalized_document_path = normalize_relative_learning_path_text(
                raw_document_path,
                f"exams[{exam_index}].documentPaths[{document_path_index}]",
            )
            if normalized_document_path not in normalized_document_paths:
                normalized_document_paths.append(normalized_document_path)

        if not normalized_document_paths:
            raise ValueError(f"Content config exam '{exam_id}' must define at least one source document.")

        normalized_exams.append({
            "examId": exam_id,
            "title": title,
            "description": description,
            "sessionQuestionCount": session_question_count,
            "documentPaths": tuple(normalized_document_paths),
        })

    return tuple(normalized_exams)


def load_content_config(learning_root: Path, config_file: Path | None = None) -> tuple[dict[str, Any], Path | None]:
    """Load optional content config from either an explicit path or the learning root."""
    resolved_config_path = config_file.resolve() if config_file is not None else (learning_root / CONTENT_CONFIG_FILENAME).resolve()
    if not resolved_config_path.is_file():
        if config_file is not None:
            raise FileNotFoundError(f"Content config file not found: {resolved_config_path}")
        return {
            "documentAliases": {},
            "exams": (),
            "pathIcons": {},
        }, None

    try:
        payload = json.loads(resolved_config_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ValueError(f"Content config file must contain valid JSON: {resolved_config_path}") from error

    if not isinstance(payload, dict):
        raise ValueError(f"Content config file must contain a top-level JSON object: {resolved_config_path}")

    return {
        "documentAliases": normalize_document_aliases(payload.get("documentAliases")),
        "exams": normalize_exam_definitions(payload.get("exams")),
        "pathIcons": normalize_path_icon_overrides(payload.get("pathIcons")),
    }, resolved_config_path


def is_ordered_list_line(stripped_line: str) -> bool:
    """Return True when a stripped line starts with an ordered-list marker."""
    prefix = stripped_line.partition(".")[0]
    return prefix.isdigit() and stripped_line.startswith(f"{prefix}.")


def is_description_break_line(line: str) -> bool:
    """Return True when the line should stop first-paragraph description capture."""
    stripped_line = line.strip()
    if not stripped_line:
        return True
    if parse_heading(line) is not None:
        return True
    if stripped_line.startswith((">", "- ", "* ", "|")):
        return True
    return is_ordered_list_line(stripped_line)


def collect_first_description_paragraph(markdown_lines: list[str]) -> str | None:
    """Collect the first prose paragraph after an H1 from markdown lines."""
    description_lines: list[str] = []

    for line in markdown_lines:
        if is_description_break_line(line):
            if description_lines:
                break
            continue

        description_lines.append(line.strip())

    return " ".join(description_lines).strip() or None


def extract_title_and_description(markdown_text: str) -> tuple[str | None, str | None]:
    """Extract the first H1 title and first prose paragraph from markdown text."""
    title: str | None = None
    in_code_block = False
    post_title_lines: list[str] = []

    for line in markdown_text.splitlines():
        if CODE_FENCE_PATTERN.match(line):
            in_code_block = not in_code_block
            continue

        if in_code_block:
            continue

        heading = parse_heading(line)
        if title is None:
            if heading and heading[0] == 1:
                title = normalize_heading_text(heading[1])
            continue

        post_title_lines.append(line)

    description = collect_first_description_paragraph(post_title_lines)
    return title, description


def infer_document_path_group(relative_path: str) -> dict[str, Any]:
    """Infer the logical study path grouping and document order from the relative markdown path."""
    relative_path_obj = Path(relative_path)
    path_parts = relative_path_obj.parts
    stem = relative_path_obj.stem

    if len(path_parts) > 1:
        return {
            "pathId": path_parts[0],
            "pathKind": "folder",
            "documentOrder": parse_document_order_from_stem(stem) or 10_000,
        }

    series_part = parse_series_part_from_stem(stem)
    if series_part is not None:
        path_id, part_number = series_part
        return {
            "pathId": path_id,
            "pathKind": "series",
            "documentOrder": part_number,
        }

    return {
        "pathId": stem,
        "pathKind": "standalone",
        "documentOrder": parse_document_order_from_stem(stem) or 1,
    }


def split_prompt_lines_and_choices(prompt_lines: list[str]) -> tuple[list[str], list[dict[str, str]]]:
    """Separate multiple-choice option lines from ordinary prompt markdown."""
    filtered_prompt_lines: list[str] = []
    choices: list[dict[str, str]] = []
    current_choice: dict[str, Any] | None = None

    def flush_current_choice() -> None:
        nonlocal current_choice
        if current_choice is None:
            return
        choice_markdown = "\n".join(trim_buffer(current_choice["lines"]))
        choices.append({"key": current_choice["key"], "markdown": choice_markdown})
        current_choice = None

    for line in prompt_lines:
        choice_match = CHOICE_LINE_PATTERN.match(line)
        if choice_match:
            flush_current_choice()
            current_choice = {"key": choice_match.group(1), "lines": [choice_match.group(2)]}
            continue

        if current_choice is not None and (not line.strip() or line.startswith("  ") or line.startswith("\t")):
            current_choice["lines"].append(line.strip())
            continue

        flush_current_choice()
        filtered_prompt_lines.append(line)

    flush_current_choice()
    return filtered_prompt_lines, choices


def extract_embedded_answer_choices(
    answer_lines: list[str],
    *,
    existing_choices: list[dict[str, str]],
    correct_answer: str | None,
) -> tuple[list[str], list[dict[str, str]]]:
    """Extract scenario-style A/B/C choices when they were authored inside the answer section."""
    if existing_choices or not correct_answer:
        return answer_lines, existing_choices

    filtered_answer_lines, answer_choices = split_prompt_lines_and_choices(answer_lines)
    if len(answer_choices) < 2:
        return answer_lines, existing_choices

    return filtered_answer_lines, answer_choices


def build_question_block(
    *,
    source_label: str,
    question_text: str,
    prompt_lines: list[str],
    answer_lines: list[str],
    answer_label: str,
    correct_answer: str | None,
    section_path: list[str],
    explicit_study_id: str | None,
    question_anchor_id: str | None,
) -> dict[str, Any]:
    """Create a serialized question block."""
    filtered_prompt_lines, choices = split_prompt_lines_and_choices(prompt_lines)
    filtered_answer_lines, choices = extract_embedded_answer_choices(
        answer_lines,
        existing_choices=choices,
        correct_answer=correct_answer,
    )
    prompt_markdown = "\n".join(trim_buffer(filtered_prompt_lines))
    answer_markdown = "\n".join(trim_buffer(filtered_answer_lines))
    study_id = explicit_study_id or derive_study_id(question_text, prompt_markdown, answer_markdown)
    choice_text = " ".join(choice["markdown"] for choice in choices)
    search_text = " ".join(part for part in [question_text, prompt_markdown, choice_text, answer_markdown, *section_path] if part)
    return {
        "kind": "question",
        "studyId": study_id,
        "sourceLabel": source_label,
        "questionAnchorId": question_anchor_id,
        "question": question_text,
        "sectionPath": list(section_path),
        "promptMarkdown": prompt_markdown,
        "choices": choices,
        "answerLabel": answer_label,
        "answerMarkdown": answer_markdown,
        "correctAnswer": correct_answer,
        "searchText": strip_markdown(search_text),
    }


def build_note_block(
    *,
    lines: list[str],
    section_path: list[str],
    explicit_study_id: str | None,
) -> dict[str, Any] | None:
    """Create a serialized note block when content exists."""
    trimmed_lines = trim_buffer(lines)
    if not has_meaningful_content(trimmed_lines):
        return None

    content_markdown = "\n".join(trimmed_lines)
    note_title = section_path[-1] if section_path else "Overview"
    study_id = explicit_study_id or derive_study_id(note_title, content_markdown)
    return {
        "kind": "note",
        "studyId": study_id,
        "title": note_title,
        "sectionPath": list(section_path),
        "contentMarkdown": content_markdown,
        "searchText": strip_markdown(f"{note_title} {content_markdown}"),
    }


class DocumentBuilder:
    """Stateful parser for one markdown learning document."""

    def __init__(self, relative_path: str) -> None:
        self.relative_path = relative_path
        self.title = Path(relative_path).stem.replace("-", " ").replace("_", " ").title()
        self.document_title_seen = False
        self.heading_stack: list[str] = []
        self.blocks: list[dict[str, Any]] = []
        self.note_lines: list[str] = []
        self.current_question: dict[str, Any] | None = None
        self.pending_heading_question: dict[str, Any] | None = None
        self.pending_study_id: str | None = None
        self.in_code_block = False
        self.code_fence_delimiter: str | None = None

    def parse(self, text: str) -> dict[str, Any]:
        for raw_line in text.splitlines():
            self._process_line(raw_line)

        self._flush_current_question()
        self._flush_note_lines()
        return self._build_document_payload()

    def _process_line(self, line: str) -> None:
        if self._handle_code_fence_line(line):
            return

        if self._recover_from_unclosed_code_fence(line):
            self._process_line(line)
            return

        if self.in_code_block:
            self._append_content_line(line)
            return

        if self._handle_study_id_comment(line):
            return

        if self._handle_heading_line(line):
            return

        if self._start_heading_question_if_present(line):
            return

        if self._start_question_if_present(line):
            return

        if self._transition_question_answer_if_present(line):
            return

        self._append_content_line(line)

    def _handle_code_fence_line(self, line: str) -> bool:
        delimiter = parse_code_fence_delimiter(line)
        if delimiter is None:
            return False

        if not self.in_code_block:
            self.in_code_block = True
            self.code_fence_delimiter = delimiter
        elif self.code_fence_delimiter and line.strip().startswith(self.code_fence_delimiter):
            self.in_code_block = False
            self.code_fence_delimiter = None
        self._append_content_line(line)
        return True

    def _handle_study_id_comment(self, line: str) -> bool:
        explicit_study_id = self._parse_study_id_comment(line)
        if explicit_study_id is None:
            return False

        self.pending_study_id = explicit_study_id
        return True

    def _recover_from_unclosed_code_fence(self, line: str) -> bool:
        if not self.in_code_block:
            return False

        if parse_question_header(line) is None and parse_heading_question_label(line) is None:
            return False

        self.in_code_block = False
        self.code_fence_delimiter = None
        return True

    def _handle_heading_line(self, line: str) -> bool:
        parsed_heading = parse_heading(line)
        if parsed_heading is None:
            return False

        heading_level, heading_text = parsed_heading
        normalized_heading_text = normalize_heading_text(heading_text)
        if heading_level == 1:
            if self.document_title_seen:
                return False
            self.title = normalized_heading_text
            self.document_title_seen = True
            return True

        self.pending_heading_question = None
        self._flush_current_question()
        self._flush_note_lines()
        heading_question = parse_heading_question_label(line)
        if heading_question is not None:
            self.pending_heading_question = heading_question
            return True

        self._set_heading_path(heading_level, normalized_heading_text)
        return True

    def _start_heading_question_if_present(self, line: str) -> bool:
        if self.pending_heading_question is None:
            return False

        if not QUESTION_MARKER_PATTERN.match(line.strip()):
            return False

        self._flush_current_question()
        self._flush_note_lines()
        self.current_question = {
            "sourceLabel": self.pending_heading_question["sourceLabel"],
            "questionAnchorId": self.pending_heading_question.get("questionAnchorId"),
            "question": "",
            "promptLines": [],
            "answerLines": [],
            "answerLabel": "Answer",
            "correctAnswer": None,
            "phase": "prompt",
            "studyId": self.pending_study_id,
            "questionTextPending": True,
        }
        self.pending_heading_question = None
        self.pending_study_id = None
        return True

    def _start_question_if_present(self, line: str) -> bool:
        question_header = parse_question_header(line)
        if question_header is None:
            return False

        self._flush_current_question()
        self._flush_note_lines()
        self.current_question = {
            "sourceLabel": question_header["sourceLabel"],
            "questionAnchorId": question_header.get("questionAnchorId"),
            "question": question_header["question"],
            "promptLines": [],
            "answerLines": [],
            "answerLabel": "Answer",
            "correctAnswer": None,
            "phase": "answer" if question_header["inlineAnswerLabel"] else "prompt",
            "studyId": self.pending_study_id,
        }
        self.pending_study_id = None

        if question_header["inlineAnswerLabel"]:
            self.current_question["answerLabel"] = question_header["inlineAnswerLabel"]
            inline_answer_text = question_header["inlineAnswerText"]
            if inline_answer_text:
                self.current_question["answerLines"].append(inline_answer_text)

        return True

    def _transition_question_answer_if_present(self, line: str) -> bool:
        if self.current_question is None:
            return False

        answer_transition = parse_answer_transition(line)
        if answer_transition is None:
            return False

        self.current_question["phase"] = "answer"
        self.current_question["answerLabel"] = answer_transition["answerLabel"]
        self.current_question["correctAnswer"] = answer_transition["correctAnswer"]
        if answer_transition["answerText"]:
            self.current_question["answerLines"].append(answer_transition["answerText"])
        return True

    def _parse_study_id_comment(self, line: str) -> str | None:
        comment_match = STUDY_ID_COMMENT_PATTERN.match(line)
        if not comment_match:
            return None
        return comment_match.group(1)

    def _append_content_line(self, line: str) -> None:
        if self.current_question is None:
            self.note_lines.append(line)
            return

        if self.current_question.get("questionTextPending"):
            if not line.strip():
                return
            self.current_question["question"] = line.strip()
            self.current_question["questionTextPending"] = False
            return

        if self.current_question["phase"] == "prompt":
            self.current_question["promptLines"].append(line)
            return

        self.current_question["answerLines"].append(line)

    def _set_heading_path(self, level: int, heading_text: str) -> None:
        if level < 2:
            return
        depth = level - 2
        self.heading_stack = self.heading_stack[:depth]
        self.heading_stack.append(heading_text)

    def _flush_note_lines(self) -> None:
        note_block = build_note_block(
            lines=self.note_lines,
            section_path=self.heading_stack,
            explicit_study_id=self.pending_study_id,
        )
        self.note_lines = []
        if note_block is not None:
            self.blocks.append(note_block)
            self.pending_study_id = None

    def _flush_current_question(self) -> None:
        if self.current_question is None:
            return

        block = build_question_block(
            source_label=self.current_question["sourceLabel"],
            question_text=self.current_question["question"],
            prompt_lines=self.current_question["promptLines"],
            answer_lines=self.current_question["answerLines"],
            answer_label=self.current_question["answerLabel"],
            correct_answer=self.current_question["correctAnswer"],
            section_path=self.heading_stack,
            explicit_study_id=self.current_question["studyId"],
            question_anchor_id=self.current_question.get("questionAnchorId"),
        )
        self.blocks.append(block)
        self.current_question = None

    def _build_document_payload(self) -> dict[str, Any]:
        question_count = sum(1 for block in self.blocks if block["kind"] == "question")
        note_count = sum(1 for block in self.blocks if block["kind"] == "note")
        section_titles: list[str] = []
        for block in self.blocks:
            for section_title in block["sectionPath"]:
                if section_title not in section_titles:
                    section_titles.append(section_title)
        return {
            "path": self.relative_path,
            "title": self.title,
            "questionCount": question_count,
            "noteCount": note_count,
            "sections": section_titles,
            "blocks": self.blocks,
        }


def parse_markdown_document(relative_path: str, text: str) -> dict[str, Any]:
    """Parse one markdown learning document into question and note blocks."""
    return DocumentBuilder(relative_path).parse(text)


class StudyRepository:
    """Read learning markdown files on demand with lightweight mtime caching."""

    def __init__(self, repo_root: Path | None = None, learning_root: Path | None = None, config_file: Path | None = None) -> None:
        self.repo_root = repo_root.resolve() if repo_root is not None else None

        if learning_root is None:
            if self.repo_root is None:
                raise ValueError("StudyRepository requires either repo_root or learning_root.")

            self.learning_root = (self.repo_root / "learning").resolve()
            if not self.learning_root.is_dir():
                raise FileNotFoundError(f"Learning directory not found under {self.repo_root}")
        else:
            self.learning_root = learning_root.resolve()
            if not self.learning_root.is_dir():
                raise FileNotFoundError(f"Learning directory not found: {self.learning_root}")

        loaded_content_config, self.config_file = load_content_config(self.learning_root, config_file=config_file)
        self.document_aliases: dict[str, str] = loaded_content_config["documentAliases"]
        self.exam_definitions: tuple[dict[str, Any], ...] = loaded_content_config["exams"]
        self.path_icon_overrides: dict[str, dict[str, str]] = loaded_content_config["pathIcons"]

        self._document_cache: dict[Path, tuple[int, dict[str, Any]]] = {}
        self._path_overview_cache: dict[str, tuple[int | None, dict[str, str | None]]] = {}

    def iter_markdown_paths(self) -> list[str]:
        return sorted(
            str(path.relative_to(self.learning_root)).replace("\\", "/")
            for path in self.learning_root.rglob("*.md")
            if path.name not in EXCLUDED_MARKDOWN_FILES
        )

    def build_library_index(self) -> list[dict[str, Any]]:
        library = []
        for relative_path in self.iter_markdown_paths():
            document = self.get_document(relative_path)
            library.append({
                "path": document["path"],
                "title": document["title"],
                "pathId": document["pathId"],
                "pathTitle": document["pathTitle"],
                "pathDescription": document["pathDescription"],
                "pathIcon": document["pathIcon"],
                "overviewDocumentPath": document["overviewDocumentPath"],
                "pathKind": document["pathKind"],
                "documentOrder": document["documentOrder"],
                "questionCount": document["questionCount"],
                "noteCount": document["noteCount"],
                "sections": document["sections"],
                "questionStudyIds": document["questionStudyIds"],
                "questionReferences": document["questionReferences"],
            })
        return sorted(library, key=lambda entry: (entry["pathTitle"].lower(), entry["documentOrder"], entry["title"].lower(), entry["path"]))

    def build_path_index(self) -> list[dict[str, Any]]:
        """Return grouped study paths with ordered documents and aggregate question metadata."""
        grouped_paths: dict[str, dict[str, Any]] = {}

        for document in self.build_library_index():
            path_entry = grouped_paths.setdefault(document["pathId"], {
                "pathId": document["pathId"],
                "pathTitle": document["pathTitle"],
                "pathDescription": document["pathDescription"],
                "pathIcon": document["pathIcon"],
                "overviewDocumentPath": document["overviewDocumentPath"],
                "pathKind": document["pathKind"],
                "questionCount": 0,
                "noteCount": 0,
                "documentCount": 0,
                "questionStudyIds": [],
                "documents": [],
            })

            path_entry["questionCount"] += document["questionCount"]
            path_entry["noteCount"] += document["noteCount"]
            path_entry["documentCount"] += 1
            path_entry["questionStudyIds"].extend(document["questionStudyIds"])
            path_entry["documents"].append({
                "path": document["path"],
                "title": document["title"],
                "pathId": document["pathId"],
                "pathTitle": document["pathTitle"],
                "pathIcon": document["pathIcon"],
                "documentOrder": document["documentOrder"],
                "questionCount": document["questionCount"],
                "noteCount": document["noteCount"],
                "questionStudyIds": document["questionStudyIds"],
                "questionReferences": document["questionReferences"],
                "sections": document["sections"],
            })

        sorted_paths = sorted(grouped_paths.values(), key=lambda path_entry: (path_entry["pathTitle"].lower(), path_entry["pathId"]))
        for path_entry in sorted_paths:
            path_entry["documents"].sort(key=lambda document: (document["documentOrder"], document["title"].lower(), document["path"]))
        return sorted_paths

    def build_exam_index(self) -> list[dict[str, Any]]:
        """Return explicitly configured practice exams and their source-document metadata."""
        exams: list[dict[str, Any]] = []

        for exam_definition in self.exam_definitions:
            source_documents: list[dict[str, Any]] = []
            question_count = 0
            question_study_ids: list[str] = []

            for relative_path in exam_definition["documentPaths"]:
                document = self.get_document(relative_path)
                source_documents.append({
                    "path": document["path"],
                    "title": document["title"],
                    "pathId": document["pathId"],
                    "pathTitle": document["pathTitle"],
                    "documentOrder": document["documentOrder"],
                    "questionCount": document["questionCount"],
                })
                question_count += document["questionCount"]
                question_study_ids.extend(document["questionStudyIds"])

            exams.append({
                "examId": exam_definition["examId"],
                "title": exam_definition["title"],
                "description": exam_definition["description"],
                "sessionQuestionCount": exam_definition["sessionQuestionCount"],
                "questionCount": question_count,
                "questionStudyIds": question_study_ids,
                "sourceDocuments": source_documents,
            })

        return exams

    def search(self, query: str, limit: int = 100) -> list[dict[str, Any]]:
        normalized_query = strip_markdown(query).lower()
        if not normalized_query:
            return []

        results: list[dict[str, Any]] = []
        for relative_path in self.iter_markdown_paths():
            document = self.get_document(relative_path)
            document_haystack = strip_markdown(f"{document['title']} {relative_path} {' '.join(document['sections'])}").lower()
            if normalized_query in document_haystack:
                results.append({
                    "kind": "document",
                    "path": document["path"],
                    "title": document["title"],
                    "pathId": document["pathId"],
                    "pathTitle": document["pathTitle"],
                    "sectionPath": [],
                    "studyId": None,
                    "snippet": f"{document['questionCount']} questions, {document['noteCount']} note sections",
                })

            for block in document["blocks"]:
                if normalized_query not in block["searchText"].lower():
                    continue
                if block["kind"] == "question":
                    snippet = block["question"]
                else:
                    snippet = strip_markdown(block["contentMarkdown"])[:160]
                results.append({
                    "kind": block["kind"],
                    "path": document["path"],
                    "title": document["title"],
                    "pathId": document["pathId"],
                    "pathTitle": document["pathTitle"],
                    "sectionPath": block["sectionPath"],
                    "studyId": block["studyId"],
                    "snippet": snippet,
                })

            if len(results) >= limit:
                return results[:limit]

        return results[:limit]

    def get_document(self, relative_path: str) -> dict[str, Any]:
        canonical_relative_path = self.resolve_relative_learning_path(relative_path)
        full_path = self.resolve_learning_path(canonical_relative_path)
        current_mtime = full_path.stat().st_mtime_ns
        cached = self._document_cache.get(full_path)
        if cached is None or cached[0] != current_mtime:
            document = parse_markdown_document(
                str(full_path.relative_to(self.learning_root)).replace("\\", "/"),
                full_path.read_text(encoding="utf-8"),
            )
            self._document_cache[full_path] = (current_mtime, document)
        else:
            document = cached[1]

        return self._enrich_document(canonical_relative_path, document)

    def resolve_relative_learning_path(self, relative_path: str) -> str:
        """Resolve a requested relative path to its canonical current learning-path location."""
        normalized_relative_path = relative_path.replace("\\", "/")
        requested_path = (self.learning_root / normalized_relative_path).resolve()
        try:
            requested_path.relative_to(self.learning_root)
        except ValueError:
            return normalized_relative_path

        if requested_path.is_file():
            return normalized_relative_path

        return self.document_aliases.get(normalized_relative_path, normalized_relative_path)

    def resolve_learning_path(self, relative_path: str) -> Path:
        canonical_relative_path = self.resolve_relative_learning_path(relative_path)
        full_path = (self.learning_root / canonical_relative_path).resolve()
        try:
            full_path.relative_to(self.learning_root)
        except ValueError as error:
            raise ValueError(f"Path escapes learning root: {canonical_relative_path}") from error
        if not full_path.is_file():
            raise FileNotFoundError(f"Learning file not found: {canonical_relative_path}")
        return full_path

    def _enrich_document(self, relative_path: str, document: dict[str, Any]) -> dict[str, Any]:
        """Attach path metadata and question ids to a parsed document payload."""
        path_group = infer_document_path_group(relative_path)
        path_title, path_description = self._resolve_path_identity(path_group, document["title"])
        overview_document_path = self._resolve_path_overview_document_path(path_group)
        question_study_ids = [block["studyId"] for block in document["blocks"] if block["kind"] == "question"]
        question_references = [
            {
                "sourceLabel": block["sourceLabel"],
                "questionAnchorId": block["questionAnchorId"],
                "studyId": block["studyId"],
            }
            for block in document["blocks"]
            if block["kind"] == "question"
        ]

        enriched_document = dict(document)
        enriched_document.update({
            "pathId": path_group["pathId"],
            "pathKind": path_group["pathKind"],
            "pathTitle": path_title,
            "pathDescription": path_description,
            "pathIcon": self._resolve_path_icon(path_group["pathId"]),
            "overviewDocumentPath": overview_document_path,
            "documentOrder": path_group["documentOrder"],
            "questionStudyIds": question_study_ids,
            "questionReferences": question_references,
        })
        return enriched_document

    def _resolve_path_icon(self, path_id: str) -> dict[str, str] | None:
        """Return one optional path-icon override loaded from content config."""
        icon_override = self.path_icon_overrides.get(path_id)
        return dict(icon_override) if icon_override else None

    def _resolve_path_overview_document_path(self, path_group: dict[str, Any]) -> str | None:
        """Return the folder README path when one exists for a grouped learning path."""
        if path_group["pathKind"] != "folder":
            return None

        overview = self._read_folder_path_overview(path_group["pathId"])
        return overview["documentPath"]

    def _resolve_path_identity(self, path_group: dict[str, Any], document_title: str) -> tuple[str, str | None]:
        """Resolve a human-friendly path title and optional description for one document group."""
        path_kind = path_group["pathKind"]
        path_id = path_group["pathId"]
        if path_kind == "folder":
            overview = self._read_folder_path_overview(path_id)
            return overview["title"] or humanize_slug(path_id), overview["description"]

        if path_kind == "series":
            return strip_part_suffix_from_title(document_title), None

        return document_title, None

    def _read_folder_path_overview(self, path_id: str) -> dict[str, str | None]:
        """Read folder-level README metadata for a grouped learning path."""
        readme_path = self.learning_root / path_id / "README.md"
        if not readme_path.is_file():
            return {"title": None, "description": None, "documentPath": None}

        current_mtime = readme_path.stat().st_mtime_ns
        cached = self._path_overview_cache.get(path_id)
        if cached is not None and cached[0] == current_mtime:
            return cached[1]

        title, description = extract_title_and_description(readme_path.read_text(encoding="utf-8"))
        overview = {
            "title": title,
            "description": description,
            "documentPath": f"{path_id}/README.md",
        }
        self._path_overview_cache[path_id] = (current_mtime, overview)
        return overview


class StudyJsonEncoder(json.JSONEncoder):
    """JSON encoder reserved for future custom types."""

    def default(self, obj: Any) -> Any:
        return super().default(obj)
