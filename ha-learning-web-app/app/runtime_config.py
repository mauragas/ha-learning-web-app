from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

RUNTIME_CONFIG_ENV_VAR = "LEARNING_STUDY_APP_RUNTIME_CONFIG"
RUNTIME_CONFIG_FILENAME = "ha-learning-web-app.local.json"
XDG_RUNTIME_CONFIG_SUBPATH = Path("ha-learning-web-app") / "config.json"


def resolve_user_path(path: Path) -> Path:
    """Resolve a user-supplied path after expanding a leading tilde."""
    return path.expanduser().resolve()


def default_runtime_config_path() -> Path:
    """Return the preferred per-user runtime config location."""
    xdg_config_home = os.environ.get("XDG_CONFIG_HOME")
    base_directory = Path(xdg_config_home) if xdg_config_home else Path.home() / ".config"
    return resolve_user_path(base_directory / XDG_RUNTIME_CONFIG_SUBPATH)


def candidate_runtime_config_paths(repo_root: Path | None = None) -> list[Path]:
    """Return runtime config file candidates in precedence order."""
    candidates: list[Path] = []
    env_path = os.environ.get(RUNTIME_CONFIG_ENV_VAR)
    if env_path:
        candidates.append(resolve_user_path(Path(env_path)))

    if repo_root is not None:
        candidates.append(resolve_user_path(repo_root / RUNTIME_CONFIG_FILENAME))

    candidates.append(default_runtime_config_path())

    unique_candidates: list[Path] = []
    for candidate in candidates:
        if candidate not in unique_candidates:
            unique_candidates.append(candidate)
    return unique_candidates


def load_runtime_config(repo_root: Path | None = None) -> tuple[dict[str, Any], Path | None]:
    """Load the first available runtime config file, or return an empty config."""
    for candidate_path in candidate_runtime_config_paths(repo_root):
        if not candidate_path.is_file():
            continue

        try:
            payload = json.loads(candidate_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError(f"Runtime config file must contain valid JSON: {candidate_path}") from error

        if not isinstance(payload, dict):
            raise ValueError(f"Runtime config file must contain a top-level JSON object: {candidate_path}")

        return payload, candidate_path

    return {}, None


def resolve_runtime_config_path_value(
    config: dict[str, Any],
    key: str,
    *,
    config_path: Path | None = None,
) -> Path | None:
    """Resolve one optional path value from runtime config."""
    raw_value = config.get(key)
    if raw_value is None:
        return None

    normalized_value = str(raw_value).strip()
    if not normalized_value:
        return None

    configured_path = Path(normalized_value).expanduser()
    if not configured_path.is_absolute() and config_path is not None:
        configured_path = config_path.parent / configured_path

    return configured_path.resolve()
