from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

from progress_store import APP_STORAGE_DIR_NAME, default_progress_db_path
from runtime_config import load_runtime_config, resolve_runtime_config_path_value

APP_NAME = "HA Learning Web App"
LOCAL_HTTP_SCHEME = "http"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
DEFAULT_TIMEOUT_SECONDS = 10.0
SCRIPT_DIR = Path(__file__).resolve().parent
SERVER_SCRIPT_PATH = SCRIPT_DIR / "server.py"
SERVER_HOST_ENV_VAR = "LEARNING_STUDY_APP_HOST"
SERVER_PORT_ENV_VAR = "LEARNING_STUDY_APP_PORT"
SERVER_REPO_ROOT_ENV_VAR = "LEARNING_STUDY_APP_REPO_ROOT"
SERVER_LEARNING_ROOT_ENV_VAR = "LEARNING_STUDY_APP_LEARNING_ROOT"
SERVER_APP_DIR_ENV_VAR = "LEARNING_STUDY_APP_APP_DIR"
SERVER_CONTENT_CONFIG_ENV_VAR = "LEARNING_STUDY_APP_CONTENT_CONFIG"
SERVER_PROGRESS_DB_ENV_VAR = "LEARNING_STUDY_APP_PROGRESS_DB"


class LauncherError(RuntimeError):
    """Raised when the launcher cannot start or reuse the local study server."""


def find_repo_root(start: Path) -> Path:
    """Walk upward until repository markers are found."""
    for directory in [start.resolve(), *start.resolve().parents]:
        if (directory / ".git").exists() or (directory / ".markdownlint.json").exists():
            return directory
    return start.resolve()


def read_runtime_state(runtime_file: Path) -> dict[str, Any] | None:
    """Load persisted runtime state, ignoring missing or invalid files."""
    validated_runtime_file = validate_runtime_state_path(runtime_file)
    if not validated_runtime_file.is_file():
        return None

    try:
        return json.loads(validated_runtime_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def write_runtime_state(runtime_file: Path, payload: dict[str, Any]) -> None:
    """Persist runtime state for later launcher reuse."""
    validated_runtime_file = validate_runtime_state_path(runtime_file)
    validated_runtime_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    encoded_payload = json.dumps(payload, indent=2, sort_keys=True) + "\n"
    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=validated_runtime_file.parent,
            delete=False,
        ) as temporary_file:
            temporary_file.write(encoded_payload)
            temporary_path = Path(temporary_file.name)
        temporary_path.replace(validated_runtime_file)
    finally:
        if temporary_path and temporary_path.exists():
            temporary_path.unlink(missing_ok=True)


def repo_key(repo_root: Path) -> str:
    """Return a short stable key for per-repository runtime files."""
    return hashlib.sha1(str(repo_root.resolve()).encode("utf-8")).hexdigest()[:12]


def runtime_directory() -> Path:
    """Return the preferred runtime directory for launcher state."""
    xdg_runtime_dir = os.environ.get("XDG_RUNTIME_DIR")
    if xdg_runtime_dir:
        return Path(xdg_runtime_dir) / "ha-learning-web-app"
    return Path.home() / ".cache" / "ha-learning-web-app"


def state_directory() -> Path:
    """Return the preferred durable state directory for launcher metadata."""
    xdg_state_home = os.environ.get("XDG_STATE_HOME")
    if xdg_state_home:
        return Path(xdg_state_home) / "ha-learning-web-app"
    return Path.home() / ".local" / "state" / "ha-learning-web-app"


def log_directory() -> Path:
    """Return the directory for background server logs."""
    xdg_cache_home = os.environ.get("XDG_CACHE_HOME")
    if xdg_cache_home:
        return Path(xdg_cache_home) / "ha-learning-web-app"
    return Path.home() / ".cache" / "ha-learning-web-app"


def resolve_user_path(path: Path) -> Path:
    """Resolve a user-supplied path after expanding a leading tilde."""
    return path.expanduser().resolve()


def is_path_within(path: Path, base_path: Path) -> bool:
    """Return True when a resolved path stays inside a resolved base path."""
    try:
        path.relative_to(base_path)
    except ValueError:
        return False
    return True


def allowed_progress_db_roots(app_dir: Path) -> tuple[Path, ...]:
    """Return the trusted directories where launcher-managed progress data may live."""
    xdg_data_home = os.environ.get("XDG_DATA_HOME")
    preferred_data_home = resolve_user_path(Path(xdg_data_home)) if xdg_data_home else Path.home() / ".local" / "share"
    return (
        resolve_user_path(preferred_data_home / APP_STORAGE_DIR_NAME),
        resolve_user_path(app_dir / ".local-data"),
    )


def validate_progress_db_path(progress_db_path: Path, app_dir: Path) -> Path:
    """Resolve and validate a caller-provided progress database path."""
    resolved_path = resolve_user_path(progress_db_path)
    trusted_roots = allowed_progress_db_roots(app_dir)

    if any(is_path_within(resolved_path, trusted_root) for trusted_root in trusted_roots):
        return resolved_path

    allowed_locations = ", ".join(str(path) for path in trusted_roots)
    raise LauncherError(
        f"Progress database path must stay inside the managed study-app storage directories: {allowed_locations}",
    )


def validate_runtime_state_path(runtime_file: Path) -> Path:
    """Resolve and validate the runtime state file path."""
    resolved_path = resolve_user_path(runtime_file)
    trusted_root = resolve_user_path(state_directory())
    if is_path_within(resolved_path, trusted_root):
        return resolved_path

    raise LauncherError(f"Runtime state file must stay inside the managed state directory: {trusted_root}")


def validate_log_path(log_path: Path) -> Path:
    """Resolve and validate the launcher-managed log path."""
    resolved_path = resolve_user_path(log_path)
    trusted_root = resolve_user_path(log_directory())
    if is_path_within(resolved_path, trusted_root):
        return resolved_path

    raise LauncherError(f"Server log path must stay inside the managed log directory: {trusted_root}")


def validate_executable_path(executable_path: str, label: str) -> str:
    """Resolve and validate one executable path before it is passed to subprocess APIs."""
    resolved_path = resolve_user_path(Path(executable_path))
    if not resolved_path.is_file() or not os.access(resolved_path, os.X_OK):
        raise LauncherError(f"{label} was not found or is not executable: {resolved_path}")
    return str(resolved_path)


def validate_subprocess_argument(value: str, label: str) -> str:
    """Validate one dynamic subprocess argument so it cannot smuggle extra command content."""
    normalized_value = str(value)
    if not normalized_value or "\x00" in normalized_value or any(character in normalized_value for character in ("\r", "\n")):
        raise LauncherError(f"{label} must be a single safe command argument.")
    return normalized_value


def build_server_launch_environment(
    repo_root: Path,
    app_dir: Path,
    host: str,
    port: int,
    learning_root: Path | None = None,
    content_config: Path | None = None,
    progress_db_path: Path | None = None,
) -> dict[str, str]:
    """Build a validated environment for launching the background study server."""
    environment = os.environ.copy()
    environment[SERVER_HOST_ENV_VAR] = validate_subprocess_argument(validate_host(host), 'Host')
    environment[SERVER_PORT_ENV_VAR] = validate_subprocess_argument(str(validate_port(port)), 'Port')
    environment[SERVER_REPO_ROOT_ENV_VAR] = validate_subprocess_argument(str(resolve_user_path(repo_root)), 'Repository root')
    environment[SERVER_APP_DIR_ENV_VAR] = validate_subprocess_argument(str(resolve_user_path(app_dir)), 'App directory')

    if learning_root is None:
        environment.pop(SERVER_LEARNING_ROOT_ENV_VAR, None)
    else:
        environment[SERVER_LEARNING_ROOT_ENV_VAR] = validate_subprocess_argument(
            str(resolve_user_path(learning_root)),
            'Learning root',
        )

    if content_config is None:
        environment.pop(SERVER_CONTENT_CONFIG_ENV_VAR, None)
    else:
        environment[SERVER_CONTENT_CONFIG_ENV_VAR] = validate_subprocess_argument(
            str(resolve_user_path(content_config)),
            'Content config path',
        )

    if progress_db_path is None:
        environment.pop(SERVER_PROGRESS_DB_ENV_VAR, None)
    else:
        environment[SERVER_PROGRESS_DB_ENV_VAR] = validate_subprocess_argument(
            str(resolve_user_path(progress_db_path)),
            'Progress database path',
        )

    return environment


def validate_server_script_path(script_path: Path) -> Path:
    """Resolve and validate the launcher-managed server script path."""
    resolved_path = resolve_user_path(script_path)
    if not resolved_path.is_file() or not is_path_within(resolved_path, SCRIPT_DIR):
        raise LauncherError(f"Server script not found: {resolved_path}")
    return resolved_path


def validate_host(host: str) -> str:
    """Validate one host string used for local server launch and browser URLs."""
    normalized_host = str(host or "").strip()
    if not normalized_host or any(character.isspace() for character in normalized_host) or any(character in normalized_host for character in ("/", "\\", "\x00")):
        raise LauncherError("Host must be a local IP address or 'localhost'.")

    if normalized_host.lower() == "localhost":
        return "localhost"

    try:
        ipaddress.ip_address(normalized_host)
    except ValueError as error:
        raise LauncherError("Host must be a local IP address or 'localhost'.") from error

    return normalized_host


def validate_port(port: int) -> int:
    """Validate one TCP port value used for local server launch and browser URLs."""
    try:
        normalized_port = int(port)
    except (TypeError, ValueError) as error:
        raise LauncherError("Port must be an integer between 1 and 65535.") from error

    if not 1 <= normalized_port <= 65535:
        raise LauncherError("Port must be an integer between 1 and 65535.")

    return normalized_port


def format_host_for_url(host: str) -> str:
    """Return one validated host formatted for URL assembly."""
    validated_host = validate_host(host)
    if validated_host == "localhost":
        return validated_host

    parsed_ip = ipaddress.ip_address(validated_host)
    return f"[{validated_host}]" if parsed_ip.version == 6 else validated_host


def validate_local_app_url(url: str) -> str:
    """Validate the browser URL before handing it to an OS-level opener."""
    parsed_url = urlsplit(str(url or "").strip())
    if parsed_url.scheme != LOCAL_HTTP_SCHEME or parsed_url.username or parsed_url.password or not parsed_url.hostname:
        raise LauncherError("Browser URL must target the local HTTP study app.")

    validated_host = validate_host(parsed_url.hostname)
    validated_port = validate_port(parsed_url.port or DEFAULT_PORT)

    if validated_host != "localhost":
        parsed_ip = ipaddress.ip_address(validated_host)
        if not (parsed_ip.is_loopback or parsed_ip.is_private or parsed_ip.is_unspecified):
            raise LauncherError("Browser URL must target a local or private study-app address.")

    normalized_path = parsed_url.path or ""
    if normalized_path and not normalized_path.startswith("/"):
        raise LauncherError("Browser URL path must be absolute.")

    return urlunsplit((
        LOCAL_HTTP_SCHEME,
        f"{format_host_for_url(validated_host)}:{validated_port}",
        normalized_path,
        parsed_url.query,
        parsed_url.fragment,
    ))


def runtime_state_path(repo_root: Path) -> Path:
    """Return the state-file path for one repository checkout."""
    return state_directory() / f"{repo_key(repo_root)}-runtime.json"


def server_log_path(repo_root: Path) -> Path:
    """Return the launcher-managed server log path for one repository checkout."""
    return log_directory() / f"{repo_key(repo_root)}-server.log"


def app_url(host: str, port: int) -> str:
    """Return the base app URL for the local server."""
    return f"{LOCAL_HTTP_SCHEME}://{format_host_for_url(host)}:{validate_port(port)}"


def meta_url(base_url: str) -> str:
    """Return the metadata endpoint URL for a running server."""
    return f"{base_url}/api/meta"


def read_json_url(url: str, timeout: float = 1.0) -> dict[str, Any]:
    """Fetch a JSON payload from the local study server."""
    with urllib.request.urlopen(url, timeout=timeout) as response:
        payload = response.read().decode("utf-8")
    data = json.loads(payload)
    if not isinstance(data, dict):
        raise LauncherError(f"Expected JSON object from {url}")
    return data


def metadata_path_matches(metadata: dict[str, Any], key: str, expected_path: Path | None) -> bool:
    """Return True when one optional metadata path matches the expected value."""
    if expected_path is None:
        return True

    metadata_value = metadata.get(key)
    return bool(metadata_value) and Path(str(metadata_value)).resolve() == expected_path.resolve()


def server_matches_repo_root(
    base_url: str,
    repo_root: Path,
    app_dir: Path | None = None,
    learning_root: Path | None = None,
    content_config: Path | None = None,
) -> bool:
    """Return True when a running server belongs to the requested repository and asset directory."""
    try:
        metadata = read_json_url(meta_url(base_url))
    except (LauncherError, OSError, ValueError):
        return False

    metadata_repo_root = metadata.get("repoRoot")
    metadata_app_name = metadata.get("appName")
    if not metadata_repo_root or metadata_app_name != APP_NAME:
        return False

    if Path(str(metadata_repo_root)).resolve() != repo_root.resolve():
        return False

    return (
        metadata_path_matches(metadata, "appDir", app_dir)
        and metadata_path_matches(metadata, "learningRoot", learning_root)
        and metadata_path_matches(metadata, "contentConfig", content_config)
    )


def is_port_available(host: str, port: int) -> bool:
    """Return True when the requested host/port can be bound locally."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((host, port))
        except OSError:
            return False
    return True


def find_available_port(host: str, preferred_port: int) -> int:
    """Return the preferred port when free, otherwise an ephemeral local port."""
    if is_port_available(host, preferred_port):
        return preferred_port

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return int(sock.getsockname()[1])


def start_server_process(
    repo_root: Path,
    app_dir: Path,
    host: str,
    port: int,
    log_path: Path,
    learning_root: Path | None = None,
    content_config: Path | None = None,
    progress_db_path: Path | None = None,
) -> subprocess.Popen[str]:
    """Start the background server process for the study app."""
    validated_python_executable = validate_executable_path(sys.executable, 'Python executable')
    validated_server_script = validate_server_script_path(SERVER_SCRIPT_PATH)
    validated_repo_root = resolve_user_path(repo_root)
    validated_app_dir = resolve_user_path(app_dir)
    validated_host = validate_host(host)
    validated_port = validate_port(port)
    validated_log_path = validate_log_path(log_path)
    validate_paths(validated_repo_root, validated_app_dir)
    validated_progress_db_path = validate_progress_db_path(progress_db_path, validated_app_dir) if progress_db_path is not None else None
    launch_environment = build_server_launch_environment(
        validated_repo_root,
        validated_app_dir,
        validated_host,
        validated_port,
        learning_root=learning_root,
        content_config=content_config,
        progress_db_path=validated_progress_db_path,
    )

    validated_log_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    command = [
        validate_subprocess_argument(validated_python_executable, 'Python executable'),
        validate_subprocess_argument(str(validated_server_script), 'Server script'),
    ]
    with validated_log_path.open("a", encoding="utf-8") as log_handle:
        return subprocess.Popen(
            command,
            cwd=str(validated_repo_root),
            env=launch_environment,
            stdout=log_handle,
            stderr=subprocess.STDOUT,
            shell=False,
            start_new_session=True,
            text=True,
        )


def wait_for_server(
    base_url: str,
    repo_root: Path,
    app_dir: Path,
    timeout_seconds: float,
    learning_root: Path | None = None,
    content_config: Path | None = None,
) -> None:
    """Wait until the expected local server responds successfully."""
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        if server_matches_repo_root(
            base_url,
            repo_root,
            app_dir,
            learning_root=learning_root,
            content_config=content_config,
        ):
            return
        time.sleep(0.2)

    raise LauncherError(f"Timed out waiting for {APP_NAME} to start at {base_url}.")


def matching_port_from_runtime_state(
    runtime_state: dict[str, Any] | None,
    host: str,
    repo_root: Path,
    app_dir: Path,
    learning_root: Path | None = None,
    content_config: Path | None = None,
) -> int | None:
    """Return a reusable port from persisted state when it still points at a matching server."""
    if not runtime_state:
        return None

    runtime_repo_root = runtime_state.get("repoRoot")
    runtime_port = runtime_state.get("port")
    if not runtime_repo_root or not runtime_port:
        return None

    if Path(str(runtime_repo_root)).resolve() != repo_root.resolve():
        return None

    port = int(runtime_port)
    if server_matches_repo_root(
        app_url(host, port),
        repo_root,
        app_dir,
        learning_root=learning_root,
        content_config=content_config,
    ):
        return port
    return None


def ensure_server_running(
    repo_root: Path,
    app_dir: Path,
    host: str,
    preferred_port: int,
    timeout_seconds: float,
    learning_root: Path | None = None,
    content_config: Path | None = None,
    progress_db_path: Path | None = None,
) -> tuple[int, bool]:
    """Reuse an existing matching server or start a new one."""
    runtime_file = runtime_state_path(repo_root)
    runtime_state = read_runtime_state(runtime_file)
    reused_port = matching_port_from_runtime_state(
        runtime_state,
        host,
        repo_root,
        app_dir,
        learning_root=learning_root,
        content_config=content_config,
    )
    if reused_port is not None:
        return reused_port, False

    preferred_base_url = app_url(host, preferred_port)
    if server_matches_repo_root(
        preferred_base_url,
        repo_root,
        app_dir,
        learning_root=learning_root,
        content_config=content_config,
    ):
        write_runtime_state(
            runtime_file,
            {
                "repoRoot": str(repo_root),
                "learningRoot": str(learning_root) if learning_root is not None else None,
                "contentConfig": str(content_config) if content_config is not None else None,
                "port": preferred_port,
            },
        )
        return preferred_port, False

    port = find_available_port(host, preferred_port)
    process = start_server_process(
        repo_root,
        app_dir,
        host,
        port,
        server_log_path(repo_root),
        learning_root=learning_root,
        content_config=content_config,
        progress_db_path=progress_db_path,
    )
    base_url = app_url(host, port)
    wait_for_server(
        base_url,
        repo_root,
        app_dir,
        timeout_seconds,
        learning_root=learning_root,
        content_config=content_config,
    )
    write_runtime_state(
        runtime_file,
        {
            "repoRoot": str(repo_root),
            "learningRoot": str(learning_root) if learning_root is not None else None,
            "contentConfig": str(content_config) if content_config is not None else None,
            "port": port,
            "pid": process.pid,
        },
    )
    return port, True


def open_browser(url: str) -> None:
    """Open the app URL in the user's default browser."""
    safe_url = validate_local_app_url(url)
    xdg_open = shutil.which("xdg-open")
    if xdg_open:
        safe_xdg_open = validate_executable_path(xdg_open, 'xdg-open')
        subprocess.Popen([safe_xdg_open, safe_url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return

    webbrowser.open(safe_url, new=2)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments for the user-facing launcher."""
    repo_root = find_repo_root(SCRIPT_DIR)
    runtime_config, runtime_config_path = load_runtime_config(repo_root)
    default_learning_root = resolve_runtime_config_path_value(runtime_config, "learningRoot", config_path=runtime_config_path)
    default_content_config = resolve_runtime_config_path_value(runtime_config, "contentConfig", config_path=runtime_config_path)
    parser = argparse.ArgumentParser(description="Launch the HA Learning Web App.")
    parser.add_argument("--repo-root", type=Path, default=repo_root, help="Repository root used for repo-local defaults and when learning-root is not provided.")
    parser.add_argument(
        "--app-dir",
        type=Path,
        default=SCRIPT_DIR,
        help="Directory containing the study app static assets.",
    )
    parser.add_argument(
        "--learning-root",
        type=Path,
        default=default_learning_root,
        help="Explicit learning content root. When provided, the launcher uses this directory instead of repo-root/learning.",
    )
    parser.add_argument(
        "--content-config",
        type=Path,
        default=default_content_config,
        help="Optional JSON config file that defines document aliases, practice exams, and path-icon overrides.",
    )
    parser.add_argument("--host", default=DEFAULT_HOST, help=f"Host interface to bind (default: {DEFAULT_HOST})")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Preferred port to reuse (default: {DEFAULT_PORT})")
    parser.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT_SECONDS, help="Seconds to wait for the server to become ready.")
    parser.add_argument(
        "--progress-db",
        type=Path,
        default=None,
        help="Path to the SQLite file that stores study progress.",
    )
    parser.add_argument("--no-browser", action="store_true", help="Start or reuse the server without opening a browser window.")
    return parser.parse_args(argv)


def validate_paths(repo_root: Path, app_dir: Path, learning_root: Path | None = None) -> None:
    """Raise a helpful error when the repository checkout is incomplete."""
    if learning_root is None and not (repo_root / "learning").is_dir():
        raise LauncherError(f"Learning directory not found under {repo_root}")
    if learning_root is not None and not learning_root.is_dir():
        raise LauncherError(f"Learning directory not found: {learning_root}")
    if not app_dir.is_dir():
        raise LauncherError(f"Study app directory not found: {app_dir}")
    if not is_path_within(app_dir, repo_root):
        raise LauncherError(f"Study app directory must stay inside the repository root: {app_dir}")
    if not SERVER_SCRIPT_PATH.is_file():
        raise LauncherError(f"Server script not found: {SERVER_SCRIPT_PATH}")


def main(argv: list[str] | None = None) -> int:
    """Start or reuse the local study server and open it in the default browser."""
    args = parse_args(argv)
    repo_root = resolve_user_path(args.repo_root)
    app_dir = resolve_user_path(args.app_dir)
    learning_root = resolve_user_path(args.learning_root) if args.learning_root else None
    content_config = resolve_user_path(args.content_config) if args.content_config else None

    try:
        validate_paths(repo_root, app_dir, learning_root=learning_root)
        progress_db_path = validate_progress_db_path(args.progress_db, app_dir) if args.progress_db else default_progress_db_path(app_dir)
        port, started_new_server = ensure_server_running(
            repo_root,
            app_dir,
            args.host,
            args.port,
            args.timeout,
            learning_root=learning_root,
            content_config=content_config,
            progress_db_path=progress_db_path,
        )
        url = app_url(args.host, port)
        if not args.no_browser:
            open_browser(url)
        action = "Started" if started_new_server else "Reused"
        print(f"{action} {APP_NAME} at {url}")
        return 0
    except LauncherError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
