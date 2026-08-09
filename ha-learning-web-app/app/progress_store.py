from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

APP_STORAGE_DIR_NAME = "ha-learning-web-app"
DEFAULT_PROGRESS_DB_NAME = "progress.sqlite3"
DEFAULT_PROGRESS_KEY = "default"
STATE_VERSION = 6


def build_empty_progress_state() -> dict[str, Any]:
    """Return the default empty progress payload."""
    return {
        "answered": {},
        "revealed": {},
        "responses": {},
        "done": {},
        "activeExamSession": None,
        "lastDocumentPath": None,
        "lastFocusStudyId": None,
        "lastPathId": None,
        "updatedAt": None,
        "version": STATE_VERSION,
    }


def default_progress_db_path(app_dir: Path) -> Path:
    """Return the preferred on-disk SQLite path for progress data."""
    data_home = os.environ.get("XDG_DATA_HOME")
    if data_home:
        preferred_directory = Path(data_home) / APP_STORAGE_DIR_NAME
    else:
        preferred_directory = Path.home() / ".local" / "share" / APP_STORAGE_DIR_NAME

    fallback_directory = app_dir.resolve() / ".local-data"
    for candidate_directory in (preferred_directory, fallback_directory):
        try:
            candidate_directory.mkdir(parents=True, exist_ok=True)
            return candidate_directory / DEFAULT_PROGRESS_DB_NAME
        except OSError:
            continue

    return fallback_directory / DEFAULT_PROGRESS_DB_NAME


def normalize_progress_state(payload: Any, *, ensure_timestamp: bool = False) -> dict[str, Any]:
    """Return a sanitized progress payload safe to store in SQLite."""
    if payload is None:
        state = build_empty_progress_state()
    elif not isinstance(payload, dict):
        raise ValueError("Progress state must be a JSON object.")
    else:
        state = build_empty_progress_state()
        state["answered"] = _normalize_boolean_map(payload.get("answered"))
        state["revealed"] = _normalize_boolean_map(payload.get("revealed"))
        state["responses"] = _normalize_response_map(payload.get("responses"))
        state["done"] = _normalize_boolean_map(payload.get("done"))
        state["activeExamSession"] = _normalize_exam_session(payload.get("activeExamSession"))
        state["lastDocumentPath"] = _normalize_optional_string(payload.get("lastDocumentPath"))
        state["lastFocusStudyId"] = _normalize_optional_string(payload.get("lastFocusStudyId"))
        state["lastPathId"] = _normalize_optional_string(payload.get("lastPathId"))
        state["updatedAt"] = _normalize_optional_string(payload.get("updatedAt"))
        state["version"] = _normalize_version(payload.get("version"))

    if ensure_timestamp and not state["updatedAt"]:
        state["updatedAt"] = current_timestamp()

    return state


def current_timestamp() -> str:
    """Return the current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _normalize_boolean_map(payload: Any) -> dict[str, bool]:
    if not isinstance(payload, dict):
        return {}
    return {str(key): bool(value) for key, value in payload.items()}


def _normalize_response_map(payload: Any) -> dict[str, dict[str, Any]]:
    if not isinstance(payload, dict):
        return {}

    normalized: dict[str, dict[str, Any]] = {}
    for key, value in payload.items():
        if not isinstance(value, dict):
            continue

        normalized[str(key)] = {
            "selectedChoice": _normalize_optional_string(value.get("selectedChoice")),
            "checked": bool(value.get("checked")),
            "isCorrect": _normalize_optional_boolean(value.get("isCorrect")),
        }

    return normalized


def _normalize_optional_string(value: Any) -> str | None:
    if value is None:
        return None
    normalized = str(value).strip()
    return normalized or None


def _normalize_optional_boolean(value: Any) -> bool | None:
    if value is None:
        return None
    return bool(value)


def _normalize_exam_session(payload: Any) -> dict[str, Any] | None:
    if not isinstance(payload, dict):
        return None

    exam_id = _normalize_optional_string(payload.get("examId"))
    session_seed = _normalize_optional_string(payload.get("sessionSeed"))
    question_study_ids = list(dict.fromkeys(
        study_id
        for study_id in (_normalize_optional_string(value) for value in payload.get("questionStudyIds", []))
        if study_id
    )) if isinstance(payload.get("questionStudyIds"), list) else []

    if not exam_id or not session_seed or not question_study_ids:
        return None

    try:
        parsed_current_index = int(payload.get("currentIndex", 0))
    except (TypeError, ValueError):
        parsed_current_index = 0

    return {
        "examId": exam_id,
        "sessionSeed": session_seed,
        "questionStudyIds": question_study_ids,
        "currentIndex": max(0, min(parsed_current_index, len(question_study_ids) - 1)),
        "isFinished": bool(payload.get("isFinished")),
    }


def _normalize_version(value: Any) -> int:
    if value is None:
        return STATE_VERSION
    try:
        version = int(value)
    except (TypeError, ValueError):
        return STATE_VERSION
    return max(STATE_VERSION, version)


class ProgressStore:
    """Persist and retrieve study progress from a local SQLite database."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path.resolve()
        self._write_lock = threading.Lock()

    def load_state(self) -> dict[str, Any]:
        """Load the latest progress payload from disk."""
        with self._connect() as connection:
            self._initialize_database(connection)
            row = connection.execute(
                "SELECT payload_json FROM progress_state WHERE storage_key = ?",
                (DEFAULT_PROGRESS_KEY,),
            ).fetchone()

        if not row:
            return build_empty_progress_state()

        try:
            payload = json.loads(str(row[0]))
        except json.JSONDecodeError:
            return build_empty_progress_state()

        return normalize_progress_state(payload)

    def save_state(self, payload: Any) -> dict[str, Any]:
        """Persist a sanitized progress payload and return the stored version."""
        state = normalize_progress_state(payload, ensure_timestamp=True)
        encoded_state = json.dumps(state, sort_keys=True)

        with self._write_lock:
            with self._connect() as connection:
                self._initialize_database(connection)
                connection.execute(
                    """
                    INSERT INTO progress_state (storage_key, payload_json, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(storage_key)
                    DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
                    """,
                    (DEFAULT_PROGRESS_KEY, encoded_state, state["updatedAt"]),
                )
                connection.commit()

        return state

    def build_response_payload(self) -> dict[str, Any]:
        """Return the JSON payload exposed by the progress API."""
        return {
            "state": self.load_state(),
            "storage": {
                "kind": "sqlite",
                "path": str(self.db_path),
            },
        }

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        return sqlite3.connect(str(self.db_path), timeout=30)

    def _initialize_database(self, connection: sqlite3.Connection) -> None:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS progress_state (
                storage_key TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
        )
