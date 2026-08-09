from __future__ import annotations

import json
import os
import socket
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

SCRIPT_DIR = Path(__file__).resolve().parents[1]
APP_RELATIVE_PATH = Path('ha-learning-web-app') / 'app'
sys.path.insert(0, str(SCRIPT_DIR))

import launcher  # noqa: E402


class LauncherTests(unittest.TestCase):
    def _write_unmanaged_runtime_state(self, runtime_file: Path, payload: dict[str, object]) -> None:
        launcher.write_runtime_state(runtime_file, payload)

    def _start_server_process_with_unmanaged_log_path(self, repo_root: Path, app_dir: Path, log_path: Path) -> None:
        launcher.start_server_process(
            repo_root=repo_root,
            app_dir=app_dir,
            host='127.0.0.1',
            port=8765,
            log_path=log_path,
        )

    def test_parse_args_defaults_app_dir_to_script_directory(self) -> None:
        args = launcher.parse_args([])

        self.assertEqual(args.app_dir.resolve(), launcher.SCRIPT_DIR.resolve())

    def test_parse_args_reads_repo_local_runtime_learning_root_default(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            repo_root.mkdir(parents=True)
            learning_root = temp_path / 'external-learning'
            learning_root.mkdir()
            (repo_root / 'ha-learning-web-app.local.json').write_text(
                json.dumps({'learningRoot': str(learning_root)}, indent=2) + '\n',
                encoding='utf-8',
            )

            with mock.patch.object(launcher, 'find_repo_root', return_value=repo_root):
                args = launcher.parse_args([])

        self.assertEqual(args.learning_root, learning_root)

    def test_runtime_state_round_trip(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            payload = {'repoRoot': str(temp_path / 'repo'), 'port': 8765, 'pid': 1234}

            with mock.patch.dict(os.environ, {'XDG_STATE_HOME': str(temp_path / 'state-home')}):
                runtime_file = launcher.runtime_state_path(temp_path / 'repo')
                launcher.write_runtime_state(runtime_file, payload)
                loaded = launcher.read_runtime_state(runtime_file)

        self.assertEqual(loaded, payload)

    def test_find_available_port_falls_back_when_preferred_port_is_busy(self) -> None:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
            listener.bind(('127.0.0.1', 0))
            listener.listen()
            busy_port = listener.getsockname()[1]

            chosen_port = launcher.find_available_port('127.0.0.1', busy_port)

        self.assertNotEqual(chosen_port, busy_port)
        self.assertGreater(chosen_port, 0)

    def test_server_matches_repo_root_uses_meta_endpoint(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            expected_repo_root = (temp_path / 'learning-repo').resolve()
            expected_app_dir = (expected_repo_root / APP_RELATIVE_PATH).resolve()
            other_repo_root = (temp_path / 'other-repo').resolve()
            other_app_dir = (temp_path / 'other-app-dir').resolve()

            class MetaHandler(BaseHTTPRequestHandler):
                def do_GET(self):  # noqa: N802
                    if self.path != '/api/meta':
                        self.send_response(404)
                        self.end_headers()
                        return
                    payload = json.dumps({
                        'appName': launcher.APP_NAME,
                        'repoRoot': str(expected_repo_root),
                        'appDir': str(expected_app_dir),
                    }).encode('utf-8')
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Content-Length', str(len(payload)))
                    self.end_headers()
                    self.wfile.write(payload)

                def log_message(self, format_string, *args):
                    return

            httpd = ThreadingHTTPServer(('127.0.0.1', 0), MetaHandler)
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                base_url = f'http://127.0.0.1:{httpd.server_port}'
                self.assertTrue(launcher.server_matches_repo_root(base_url, expected_repo_root, expected_app_dir))
                self.assertFalse(launcher.server_matches_repo_root(base_url, other_repo_root, expected_app_dir))
                self.assertFalse(launcher.server_matches_repo_root(base_url, expected_repo_root, other_app_dir))
            finally:
                httpd.shutdown()
                httpd.server_close()
                thread.join(timeout=5)

    def test_open_browser_prefers_xdg_open(self) -> None:
        with mock.patch.object(launcher.shutil, 'which', return_value='/usr/bin/xdg-open'), \
             mock.patch.object(launcher.subprocess, 'Popen') as popen, \
             mock.patch.object(launcher.webbrowser, 'open') as webbrowser_open:
            launcher.open_browser('http://127.0.0.1:8765')

        popen.assert_called_once()
        webbrowser_open.assert_not_called()

    def test_open_browser_falls_back_to_webbrowser_module(self) -> None:
        with mock.patch.object(launcher.shutil, 'which', return_value=None), \
             mock.patch.object(launcher.webbrowser, 'open') as webbrowser_open:
            launcher.open_browser('http://127.0.0.1:8765')

        webbrowser_open.assert_called_once_with('http://127.0.0.1:8765', new=2)

    def test_open_browser_rejects_non_local_url(self) -> None:
        unsafe_url = 'http://example.com:8765'

        with self.assertRaises(launcher.LauncherError):
            launcher.open_browser(unsafe_url)

    def test_validate_subprocess_argument_rejects_newlines(self) -> None:
        with self.assertRaises(launcher.LauncherError):
            launcher.validate_subprocess_argument('127.0.0.1\n--port=1', 'Host')

    def test_start_server_process_uses_environment_for_runtime_values_instead_of_cli_flags(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_dir = repo_root / APP_RELATIVE_PATH
            learning_root = temp_path / 'external-learning'
            content_config = temp_path / 'content-config.json'
            (repo_root / 'learning').mkdir(parents=True)
            app_dir.mkdir(parents=True)
            learning_root.mkdir(parents=True)
            content_config.write_text('{}\n', encoding='utf-8')

            with mock.patch.dict(os.environ, {
                'XDG_CACHE_HOME': str(temp_path / 'cache-home'),
                'XDG_STATE_HOME': str(temp_path / 'state-home'),
                'XDG_DATA_HOME': str(temp_path / 'data-home'),
            }, clear=False), mock.patch.object(launcher.subprocess, 'Popen') as popen:
                launcher.start_server_process(
                    repo_root=repo_root,
                    app_dir=app_dir,
                    host='127.0.0.1',
                    port=8765,
                    log_path=launcher.server_log_path(repo_root),
                    learning_root=learning_root,
                    content_config=content_config,
                )

            command = popen.call_args.args[0]
            env = popen.call_args.kwargs['env']

        self.assertEqual(command[1], str(launcher.SERVER_SCRIPT_PATH))
        self.assertEqual(command[2:], [], 'runtime values should not be appended as CLI flags')
        self.assertEqual(env[launcher.SERVER_HOST_ENV_VAR], '127.0.0.1')
        self.assertEqual(env[launcher.SERVER_PORT_ENV_VAR], '8765')
        self.assertEqual(env[launcher.SERVER_REPO_ROOT_ENV_VAR], str(repo_root.resolve()))
        self.assertEqual(env[launcher.SERVER_LEARNING_ROOT_ENV_VAR], str(learning_root.resolve()))
        self.assertEqual(env[launcher.SERVER_APP_DIR_ENV_VAR], str(app_dir.resolve()))
        self.assertEqual(env[launcher.SERVER_CONTENT_CONFIG_ENV_VAR], str(content_config.resolve()))

    def test_write_runtime_state_rejects_path_outside_managed_directory(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            runtime_file = temp_path / 'runtime.json'
            payload = {'repoRoot': str(temp_path / 'repo')}

            with self.assertRaises(launcher.LauncherError):
                self._write_unmanaged_runtime_state(runtime_file, payload)

    def test_start_server_process_rejects_unmanaged_log_path(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_dir = repo_root / APP_RELATIVE_PATH
            (repo_root / 'learning').mkdir(parents=True)
            app_dir.mkdir(parents=True)
            unsafe_log_path = temp_path / 'outside.log'
            start_with_unsafe_log_path = lambda: self._start_server_process_with_unmanaged_log_path(repo_root, app_dir, unsafe_log_path)

            with self.assertRaises(launcher.LauncherError):
                start_with_unsafe_log_path()

    def test_validate_paths_rejects_app_dir_outside_repo_root(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_dir = temp_path / 'outside-app'
            (repo_root / 'learning').mkdir(parents=True)
            app_dir.mkdir(parents=True)
            validate_paths = lambda: launcher.validate_paths(repo_root, app_dir)

            with self.assertRaises(launcher.LauncherError):
                validate_paths()

    def test_validate_paths_accepts_explicit_learning_root_outside_repo_root(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_dir = repo_root / APP_RELATIVE_PATH
            learning_root = temp_path / 'external-learning'
            repo_root.mkdir(parents=True)
            app_dir.mkdir(parents=True)
            learning_root.mkdir(parents=True)

            launcher.validate_paths(repo_root, app_dir, learning_root=learning_root)

    def test_validate_progress_db_path_rejects_storage_outside_allowed_directories(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_dir = repo_root / APP_RELATIVE_PATH
            (repo_root / 'learning').mkdir(parents=True)
            app_dir.mkdir(parents=True)
            progress_db_path = temp_path / 'outside' / 'progress.sqlite3'

            with self.assertRaises(launcher.LauncherError):
                launcher.validate_progress_db_path(progress_db_path, app_dir)

    def test_validate_progress_db_path_allows_xdg_data_home_storage(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_dir = repo_root / APP_RELATIVE_PATH
            (repo_root / 'learning').mkdir(parents=True)
            app_dir.mkdir(parents=True)
            progress_db_path = temp_path / 'xdg-data' / 'ha-learning-web-app' / 'progress.sqlite3'

            with mock.patch.dict(os.environ, {'XDG_DATA_HOME': str(temp_path / 'xdg-data')}):
                validated_path = launcher.validate_progress_db_path(progress_db_path, app_dir)

        self.assertEqual(validated_path, progress_db_path.resolve())


if __name__ == '__main__':
    unittest.main()
