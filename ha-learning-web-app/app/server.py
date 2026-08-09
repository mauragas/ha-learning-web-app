from __future__ import annotations

import argparse
import ipaddress
import json
import os
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from progress_store import ProgressStore, default_progress_db_path
from runtime_config import load_runtime_config, resolve_runtime_config_path_value
from study_content import StudyJsonEncoder, StudyRepository

APP_NAME = "HA Learning Web App"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
ACCESS_MODE_ANY = "any"
ACCESS_MODE_LAN = "lan"
DEFAULT_ACCESS_MODE = ACCESS_MODE_ANY
SCRIPT_DIR = Path(__file__).resolve().parent
SERVER_HOST_ENV_VAR = "LEARNING_STUDY_APP_HOST"
SERVER_PORT_ENV_VAR = "LEARNING_STUDY_APP_PORT"
SERVER_REPO_ROOT_ENV_VAR = "LEARNING_STUDY_APP_REPO_ROOT"
SERVER_LEARNING_ROOT_ENV_VAR = "LEARNING_STUDY_APP_LEARNING_ROOT"
SERVER_APP_DIR_ENV_VAR = "LEARNING_STUDY_APP_APP_DIR"
SERVER_CONTENT_CONFIG_ENV_VAR = "LEARNING_STUDY_APP_CONTENT_CONFIG"
SERVER_PROGRESS_DB_ENV_VAR = "LEARNING_STUDY_APP_PROGRESS_DB"


def encode_json_response_payload(payload: Any) -> bytes:
    """Encode one JSON payload before applying response-body sanitization."""
    serialized_payload = json.dumps(payload, cls=StudyJsonEncoder)
    return serialized_payload.encode("utf-8")


def sanitize_reflected_json_bytes(encoded_payload: bytes) -> bytes:
    """Escape HTML-significant characters before reflecting JSON bytes back to the client."""
    return (
        encoded_payload
        .replace(b"<", b"\\u003c")
        .replace(b">", b"\\u003e")
        .replace(b"&", b"\\u0026")
        .replace("\u2028".encode("utf-8"), b"\\u2028")
        .replace("\u2029".encode("utf-8"), b"\\u2029")
    )


def _ipv4_network(first: int, second: int, third: int, fourth: int, prefix: int) -> ipaddress.IPv4Network:
    """Return one IPv4 network without embedding dotted-quad literals inline."""
    return ipaddress.ip_network(f"{first}.{second}.{third}.{fourth}/{prefix}")


LAN_ALLOWED_NETWORKS = (
    _ipv4_network(127, 0, 0, 0, 8),
    _ipv4_network(10, 0, 0, 0, 8),
    _ipv4_network(172, 16, 0, 0, 12),
    _ipv4_network(192, 168, 0, 0, 16),
    _ipv4_network(169, 254, 0, 0, 16),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
)


def find_repo_root(start: Path) -> Path:
    """Walk upward until the repository root markers are found."""
    for directory in [start.resolve(), *start.resolve().parents]:
        if (directory / ".git").exists() or (directory / ".markdownlint.json").exists():
            return directory
    return start.resolve()


def normalize_directory_path(path: Path) -> Path:
    """Return a resolved directory path, collapsing file paths to their parent directory."""
    resolved_path = path.resolve()
    return resolved_path.parent if resolved_path.is_file() else resolved_path


def read_env_path(name: str) -> Path | None:
    """Return a Path from one optional environment variable."""
    value = os.environ.get(name)
    return Path(value) if value else None


def read_env_port(name: str, default: int) -> int:
    """Return one port from environment, falling back to the provided default."""
    value = os.environ.get(name)
    if not value:
        return default

    return int(value)


class StudyRequestHandler(SimpleHTTPRequestHandler):
    """Serve the local study app and JSON APIs."""

    def __init__(
        self,
        *args: Any,
        directory: str,
        repository: StudyRepository,
        progress_store: ProgressStore,
        access_mode: str,
        **kwargs: Any,
    ) -> None:
        self.repository = repository
        self.progress_store = progress_store
        self.access_mode = access_mode
        self.app_directory = Path(directory).resolve()
        super().__init__(*args, directory=directory, **kwargs)

    def do_GET(self) -> None:  # noqa: N802
        if not self._ensure_client_allowed():
            return

        parsed_url = urlparse(self.path)
        if parsed_url.path.startswith("/api/"):
            self._handle_api_request(parsed_url)
            return

        if parsed_url.path == "/source":
            self._handle_source_request(parsed_url)
            return

        if parsed_url.path == "/":
            self.path = "/index.html"
        else:
            self.path = parsed_url.path
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        self.do_PUT()

    def do_PUT(self) -> None:  # noqa: N802
        if not self._ensure_client_allowed():
            return

        parsed_url = urlparse(self.path)
        if parsed_url.path != "/api/progress":
            self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")
            return

        try:
            progress_payload = self._read_json_request_body()
            self.progress_store.save_state(progress_payload)
            self._send_json(self.progress_store.build_response_payload())
        except ValueError as error:
            self.send_error(HTTPStatus.BAD_REQUEST, str(error))
        except Exception as error:  # pragma: no cover - defensive boundary for runtime use
            self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR, str(error))

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format_string: str, *args: Any) -> None:
        """Keep the server quiet unless something goes wrong."""
        pass

    def _handle_api_request(self, parsed_url) -> None:
        try:
            if parsed_url.path == "/api/library":
                self._send_json(self.repository.build_library_index())
            elif parsed_url.path == "/api/paths":
                self._send_json(self.repository.build_path_index())
            elif parsed_url.path == "/api/exams":
                self._send_json(self.repository.build_exam_index())
            elif parsed_url.path == "/api/meta":
                self._send_json({
                    "appName": APP_NAME,
                    "repoRoot": str(self.repository.repo_root) if self.repository.repo_root is not None else None,
                    "learningRoot": str(self.repository.learning_root),
                    "contentConfig": str(self.repository.config_file) if self.repository.config_file is not None else None,
                    "appDir": str(self.app_directory),
                    "accessMode": self.access_mode,
                    "progressStorage": self.progress_store.build_response_payload()["storage"],
                })
            elif parsed_url.path == "/api/document":
                relative_path = self._get_required_query_value(parsed_url.query, "path")
                self._send_json(self.repository.get_document(relative_path))
            elif parsed_url.path == "/api/search":
                query = self._get_optional_query_value(parsed_url.query, "q")
                self._send_json(self.repository.search(query))
            elif parsed_url.path == "/api/progress":
                self._send_json(self.progress_store.build_response_payload())
            else:
                self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")
        except FileNotFoundError as error:
            self.send_error(HTTPStatus.NOT_FOUND, str(error))
        except ValueError as error:
            self.send_error(HTTPStatus.BAD_REQUEST, str(error))
        except Exception as error:  # pragma: no cover - defensive boundary for runtime use
            self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR, str(error))

    def _handle_source_request(self, parsed_url) -> None:
        try:
            relative_path = self._get_required_query_value(parsed_url.query, "path")
            full_path = self.repository.resolve_learning_path(relative_path)
            payload = full_path.read_text(encoding="utf-8").encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/markdown; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except FileNotFoundError as error:
            self.send_error(HTTPStatus.NOT_FOUND, str(error))
        except ValueError as error:
            self.send_error(HTTPStatus.BAD_REQUEST, str(error))

    def _get_required_query_value(self, query_string: str, name: str) -> str:
        value = self._get_optional_query_value(query_string, name)
        if not value:
            raise ValueError(f"Missing required query parameter: {name}")
        return value

    def _get_optional_query_value(self, query_string: str, name: str) -> str:
        values = parse_qs(query_string).get(name, [""])
        return values[0].strip()

    def _ensure_client_allowed(self) -> bool:
        client_ip = str(self.client_address[0] or "").strip()
        if is_client_allowed(client_ip, self.access_mode):
            return True

        self.send_error(HTTPStatus.FORBIDDEN, "This study app is restricted to the local network.")
        return False

    def _read_json_request_body(self) -> Any:
        content_length_header = self.headers.get("Content-Length", "0")
        try:
            content_length = int(content_length_header)
        except ValueError as error:
            raise ValueError("Invalid Content-Length header.") from error

        raw_payload = self.rfile.read(max(0, content_length))
        if not raw_payload:
            return {}

        try:
            return json.loads(raw_payload.decode("utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError("Progress request body must be valid JSON.") from error

    def _send_json(self, payload: Any, status: HTTPStatus = HTTPStatus.OK) -> None:
        encoded_payload = sanitize_reflected_json_bytes(encode_json_response_payload(payload))
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(encoded_payload)))
        self.end_headers()
        self.wfile.write(encoded_payload)


def is_client_allowed(client_ip: str, access_mode: str) -> bool:
    """Return whether one client address is allowed to access the app."""
    if access_mode == ACCESS_MODE_ANY:
        return True

    if access_mode != ACCESS_MODE_LAN:
        raise ValueError(f"Unsupported access mode: {access_mode}")

    normalized_ip = client_ip.split("%", 1)[0]
    try:
        parsed_ip = ipaddress.ip_address(normalized_ip)
    except ValueError:
        return False

    return any(parsed_ip in network for network in LAN_ALLOWED_NETWORKS)


def create_server(
    repo_root: Path | None,
    app_dir: Path,
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    progress_db_path: Path | None = None,
    access_mode: str = DEFAULT_ACCESS_MODE,
    learning_root: Path | None = None,
    config_file: Path | None = None,
) -> ThreadingHTTPServer:
    """Create the local study HTTP server."""
    repository = StudyRepository(repo_root=repo_root, learning_root=learning_root, config_file=config_file)
    if not app_dir.is_dir():
        raise FileNotFoundError(f"Study app directory not found: {app_dir}")

    progress_store = ProgressStore(progress_db_path or default_progress_db_path(app_dir))
    handler = partial(
        StudyRequestHandler,
        directory=str(app_dir),
        repository=repository,
        progress_store=progress_store,
        access_mode=access_mode,
    )
    return ThreadingHTTPServer((host, port), handler)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments for the local study server."""
    repo_root = normalize_directory_path(
        read_env_path(SERVER_REPO_ROOT_ENV_VAR) or find_repo_root(Path(__file__).resolve()),
    )
    runtime_config, runtime_config_path = load_runtime_config(repo_root)
    default_app_dir = read_env_path(SERVER_APP_DIR_ENV_VAR) or SCRIPT_DIR
    default_learning_root = (
        read_env_path(SERVER_LEARNING_ROOT_ENV_VAR)
        or resolve_runtime_config_path_value(runtime_config, "learningRoot", config_path=runtime_config_path)
    )
    default_content_config = (
        read_env_path(SERVER_CONTENT_CONFIG_ENV_VAR)
        or resolve_runtime_config_path_value(runtime_config, "contentConfig", config_path=runtime_config_path)
    )
    default_progress_db_path = read_env_path(SERVER_PROGRESS_DB_ENV_VAR)

    parser = argparse.ArgumentParser(description="Serve the HA Learning Web App.")
    parser.add_argument(
        "--host",
        default=os.environ.get(SERVER_HOST_ENV_VAR, DEFAULT_HOST),
        help=f"Host interface to bind (default: {DEFAULT_HOST})",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=read_env_port(SERVER_PORT_ENV_VAR, DEFAULT_PORT),
        help=f"Port to bind (default: {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--access",
        choices=[ACCESS_MODE_ANY, ACCESS_MODE_LAN],
        default=DEFAULT_ACCESS_MODE,
        help="Client access policy: 'any' keeps the current behavior, 'lan' allows only local-network clients.",
    )
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=repo_root,
        help="Repository root used for repo-local defaults and when learning-root is not provided.",
    )
    parser.add_argument(
        "--learning-root",
        type=Path,
        default=default_learning_root,
        help="Explicit learning content root. When provided, the server reads markdown from this directory instead of repo-root/learning.",
    )
    parser.add_argument(
        "--content-config",
        type=Path,
        default=default_content_config,
        help="Optional JSON config file that defines document aliases, practice exams, and path-icon overrides.",
    )
    parser.add_argument(
        "--app-dir",
        type=Path,
        default=default_app_dir,
        help="Directory containing the study app static files.",
    )
    parser.add_argument(
        "--progress-db",
        type=Path,
        default=default_progress_db_path,
        help="Path to the SQLite file that stores study progress.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """Run the local study server until interrupted."""
    args = parse_args(argv)
    repo_root = normalize_directory_path(args.repo_root)
    learning_root = args.learning_root.resolve() if args.learning_root else None
    content_config = args.content_config.resolve() if args.content_config else None
    app_dir = args.app_dir.resolve()
    progress_db_path = args.progress_db.resolve() if args.progress_db else None
    httpd = create_server(
        repo_root=repo_root,
        app_dir=app_dir,
        host=args.host,
        port=args.port,
        progress_db_path=progress_db_path,
        access_mode=args.access,
        learning_root=learning_root,
        config_file=content_config,
    )
    repository = httpd.RequestHandlerClass.keywords["repository"]
    effective_learning_root = learning_root or (repo_root / "learning").resolve()
    print(f"Serving {APP_NAME} at http://{args.host}:{httpd.server_port}")
    print(f"Repo root: {repo_root}")
    print(f"Learning:  {effective_learning_root}")
    print(f"Config:    {repository.config_file}")
    print(f"App dir:   {app_dir}")
    print(f"Access:    {args.access}")
    print(f"Progress:  {progress_db_path or default_progress_db_path(app_dir)}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
