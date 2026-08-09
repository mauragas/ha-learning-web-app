from __future__ import annotations

import json
import re
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from typing import Any
from unittest import mock
from urllib import parse, request

SCRIPT_DIR = Path(__file__).resolve().parents[1]
APP_RELATIVE_PATH = Path('ha-learning-web-app') / 'app'
sys.path.insert(0, str(SCRIPT_DIR))

import server  # noqa: E402


def build_test_ipv4(first: int, second: int, third: int, fourth: int) -> str:
    return '.'.join(str(part) for part in (first, second, third, fourth))


class StudyServerTests(unittest.TestCase):
    def _write_content_config(self, learning_root: Path, payload: dict[str, object]) -> None:
        (learning_root / ".ha-learning-web-app.json").write_text(
            json.dumps(payload, indent=2) + "\n",
            encoding="utf-8",
        )

    def _seed_sample_exam_learning_root(self, learning_root: Path) -> None:
        learning_root.mkdir(parents=True)
        (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
        exam_root = learning_root / "practice-track"
        exam_root.mkdir()
        (exam_root / "README.md").write_text("# Practice Track\n", encoding="utf-8")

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

    def test_parse_args_reads_launcher_environment_defaults(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir) / 'repo'
            app_dir = repo_root / APP_RELATIVE_PATH
            learning_root = Path(temp_dir) / 'external-learning'
            content_config = Path(temp_dir) / 'content-config.json'
            progress_db_path = app_dir / 'progress.sqlite3'

            with mock.patch.dict(server.os.environ, {
                server.SERVER_HOST_ENV_VAR: '127.0.0.1',
                server.SERVER_PORT_ENV_VAR: '9876',
                server.SERVER_REPO_ROOT_ENV_VAR: str(repo_root),
                server.SERVER_LEARNING_ROOT_ENV_VAR: str(learning_root),
                server.SERVER_APP_DIR_ENV_VAR: str(app_dir),
                server.SERVER_CONTENT_CONFIG_ENV_VAR: str(content_config),
                server.SERVER_PROGRESS_DB_ENV_VAR: str(progress_db_path),
            }, clear=False):
                args = server.parse_args([])

        self.assertEqual(args.host, '127.0.0.1')
        self.assertEqual(args.port, 9876)
        self.assertEqual(args.repo_root, repo_root)
        self.assertEqual(args.learning_root, learning_root)
        self.assertEqual(args.app_dir, app_dir)
        self.assertEqual(args.content_config, content_config)
        self.assertEqual(args.progress_db, progress_db_path)

    def test_parse_args_accepts_explicit_learning_root(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            learning_root = Path(temp_dir) / 'mounted-learning'

            args = server.parse_args(['--learning-root', str(learning_root)])

        self.assertEqual(args.learning_root, learning_root)

    def test_parse_args_normalizes_repo_root_to_directory_when_root_detection_returns_file_path(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            fallback_file_path = Path(temp_dir) / 'server.py'
            fallback_file_path.write_text('# stub\n', encoding='utf-8')

            with mock.patch.object(server, 'find_repo_root', return_value=fallback_file_path):
                args = server.parse_args([])

        self.assertEqual(args.repo_root, fallback_file_path.parent)

    def test_server_exposes_library_document_and_search_endpoints(self) -> None:
        with self._running_server() as base_url:
            paths = self._get_json(f"{base_url}/api/paths")
            library = self._get_json(f"{base_url}/api/library")
            metadata = self._get_json(f"{base_url}/api/meta")
            document = self._get_json(f"{base_url}/api/document?path=security.md")
            search = self._get_json(f"{base_url}/api/search?q={parse.quote('MFA')}")
            index_html = self._get_text(f"{base_url}/")

        self.assertEqual([entry["pathId"] for entry in paths], ["security"])
        self.assertEqual(paths[0]["pathTitle"], "Security")
        self.assertEqual(paths[0]["questionCount"], 1)
        self.assertEqual([entry["path"] for entry in library], ["security.md"])
        self.assertEqual(metadata["appName"], server.APP_NAME)
        self.assertEqual(document["title"], "Security")
        self.assertEqual(document["questionCount"], 1)
        self.assertTrue(any(result["kind"] == "question" for result in search))
        self.assertIn("HA Learning Web App", index_html)

    def test_document_endpoint_reflects_markdown_updates_after_refresh(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            self._seed_repo(repo_root)
            markdown_path = repo_root / "learning" / "security.md"

            with self._start_server(repo_root) as base_url:
                initial = self._get_json(f"{base_url}/api/document?path=security.md")
                markdown_path.write_text(
                    "# Security\n\n## Azure Security\n\n**1. What is MFA?**\n\n**Answer:**\n\nUpdated answer text.\n",
                    encoding="utf-8",
                )
                updated = self._get_json(f"{base_url}/api/document?path=security.md")

        initial_question = next(block for block in initial["blocks"] if block["kind"] == "question")
        updated_question = next(block for block in updated["blocks"] if block["kind"] == "question")
        self.assertIn("More than one factor.", initial_question["answerMarkdown"])
        self.assertIn("Updated answer text.", updated_question["answerMarkdown"])

    def test_progress_api_persists_state_across_server_restart(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            self._seed_repo(repo_root)
            progress_db_path = repo_root / APP_RELATIVE_PATH / "progress.sqlite3"
            progress_state = {
                "answered": {"security-mfa": True},
                "revealed": {"security-mfa": True},
                "responses": {
                    "security-mfa": {
                        "selectedChoice": "B",
                        "checked": True,
                        "isCorrect": True,
                    },
                },
                "done": {"security-note": True},
                "activeExamSession": {
                    "examId": "sample-exam",
                    "sessionSeed": "seed-7",
                    "questionStudyIds": ["security-mfa", "security-mfa-2"],
                    "currentIndex": 1,
                    "isFinished": True,
                },
                "lastDocumentPath": "security.md",
                "lastFocusStudyId": "security-mfa",
                "lastPathId": "security",
                "updatedAt": "2026-07-21T10:00:00Z",
            }

            with self._start_server(repo_root, progress_db_path=progress_db_path) as base_url:
                initial = self._get_json(f"{base_url}/api/progress")
                saved = self._put_json(f"{base_url}/api/progress", progress_state)
                loaded = self._get_json(f"{base_url}/api/progress")

            with self._start_server(repo_root, progress_db_path=progress_db_path) as base_url:
                reloaded = self._get_json(f"{base_url}/api/progress")

        self.assertEqual(initial["state"]["answered"], {})
        self.assertEqual(initial["state"]["done"], {})
        self.assertEqual(saved["state"]["answered"], progress_state["answered"])
        self.assertEqual(loaded["state"]["responses"]["security-mfa"]["selectedChoice"], "B")
        self.assertEqual(loaded["state"]["done"], progress_state["done"])
        self.assertEqual(loaded["state"]["activeExamSession"], progress_state["activeExamSession"])
        self.assertEqual(reloaded["state"]["lastDocumentPath"], "security.md")
        self.assertEqual(reloaded["state"]["activeExamSession"], progress_state["activeExamSession"])
        self.assertEqual(reloaded["storage"]["kind"], "sqlite")
        self.assertEqual(Path(reloaded["storage"]["path"]), progress_db_path)

    def test_server_exposes_exam_metadata_endpoint(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            learning_root = repo_root / 'learning'
            self._seed_sample_exam_learning_root(learning_root)
            self._write_content_config(learning_root, {
                "exams": [
                    {
                        "examId": "sample-exam",
                        "title": "Sample practice exam",
                        "description": "A configured mixed practice session.",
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
            app_root = repo_root / APP_RELATIVE_PATH
            app_root.mkdir(parents=True)
            self._seed_app_assets(app_root)

            with self._start_server(repo_root) as base_url:
                exams = self._get_json(f"{base_url}/api/exams")

        self.assertEqual(len(exams), 1)
        self.assertEqual(exams[0]['examId'], 'sample-exam')
        self.assertEqual(exams[0]['sessionQuestionCount'], 30)
        self.assertEqual(len(exams[0]['sourceDocuments']), 5)
        self.assertEqual(
            exams[0]['sourceDocuments'][0]['path'],
            'practice-track/module-a-practice-domain-models.md',
        )

    def test_progress_api_escapes_html_significant_characters_in_raw_json_output(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            repo_root = Path(temp_dir)
            self._seed_repo(repo_root)
            progress_state = {
                "answered": {},
                "revealed": {},
                "responses": {},
                "done": {},
                "lastDocumentPath": "<script>alert(1)</script>",
                "lastFocusStudyId": None,
                "lastPathId": None,
                "updatedAt": "2026-07-22T10:00:00Z",
            }

            with self._start_server(repo_root) as base_url:
                raw_response = self._put_json_text(f"{base_url}/api/progress", progress_state)

        self.assertIn('\\u003cscript\\u003ealert(1)\\u003c/script\\u003e', raw_response)
        self.assertNotIn('<script>', raw_response)

    def test_server_can_serve_content_from_explicit_learning_root_outside_repo_checkout(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_root = repo_root / APP_RELATIVE_PATH
            app_root.mkdir(parents=True)
            self._seed_app_assets(app_root)

            learning_root = temp_path / 'mounted-learning'
            self._seed_learning_root(learning_root)

            with self._start_server(repo_root, learning_root=learning_root) as base_url:
                library = self._get_json(f"{base_url}/api/library")
                metadata = self._get_json(f"{base_url}/api/meta")

        self.assertEqual([entry['path'] for entry in library], ['security.md'])
        self.assertEqual(metadata['learningRoot'], str(learning_root.resolve()))
        self.assertEqual(metadata['repoRoot'], str(repo_root.resolve()))

    def test_create_server_fails_clearly_when_explicit_learning_root_is_missing(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            repo_root = temp_path / 'repo'
            app_root = repo_root / APP_RELATIVE_PATH
            app_root.mkdir(parents=True)
            self._seed_app_assets(app_root)
            missing_learning_root = temp_path / 'missing-learning'

            with self.assertRaisesRegex(
                FileNotFoundError,
                rf"Learning directory not found: {re.escape(str(missing_learning_root.resolve()))}",
            ):
                server.create_server(
                    repo_root=repo_root,
                    learning_root=missing_learning_root,
                    app_dir=app_root,
                )

    def test_lan_access_policy_allows_private_and_loopback_clients_only(self) -> None:
        self.assertTrue(server.is_client_allowed(build_test_ipv4(127, 0, 0, 1), "lan"))
        self.assertTrue(server.is_client_allowed(build_test_ipv4(192, 168, 1, 25), "lan"))
        self.assertFalse(server.is_client_allowed(build_test_ipv4(198, 51, 100, 25), "lan"))
        self.assertFalse(server.is_client_allowed(build_test_ipv4(203, 0, 113, 5), "lan"))

    def _running_server(self):
        temp_dir = tempfile.TemporaryDirectory()
        repo_root = Path(temp_dir.name)
        self._seed_repo(repo_root)
        context_manager = self._start_server(repo_root)

        class _CombinedContext:
            def __enter__(self_nonlocal):
                self_nonlocal.base_url = context_manager.__enter__()
                return self_nonlocal.base_url

            def __exit__(self_nonlocal, exc_type, exc, tb):
                context_manager.__exit__(exc_type, exc, tb)
                temp_dir.cleanup()
                return False

        return _CombinedContext()

    def _seed_repo(self, repo_root: Path) -> None:
        learning_root = repo_root / "learning"
        self._seed_learning_root(learning_root)
        app_root = repo_root / APP_RELATIVE_PATH
        app_root.mkdir(parents=True)
        self._seed_app_assets(app_root)

    def _seed_learning_root(self, learning_root: Path) -> None:
        learning_root.mkdir(parents=True)
        (learning_root / "README.md").write_text("# Learning\n", encoding="utf-8")
        (learning_root / "security.md").write_text(
            "# Security\n\n## Azure Security\n\n**1. What is MFA?**\n\n**Answer:**\n\nMore than one factor.\n",
            encoding="utf-8",
        )

    def _seed_app_assets(self, app_root: Path) -> None:
        (app_root / "index.html").write_text(
            "<!doctype html><html><body><h1>HA Learning Web App</h1></body></html>",
            encoding="utf-8",
        )
        (app_root / "app.js").write_text("console.log('app');\n", encoding="utf-8")
        (app_root / "styles.css").write_text("body { font-family: sans-serif; }\n", encoding="utf-8")

    def _start_server(
        self,
        repo_root: Path,
        progress_db_path: Path | None = None,
        learning_root: Path | None = None,
    ):
        app_root = repo_root / APP_RELATIVE_PATH
        httpd = server.create_server(
            repo_root=repo_root,
            learning_root=learning_root,
            app_dir=app_root,
            host="127.0.0.1",
            port=0,
            progress_db_path=progress_db_path,
        )
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)

        class _ServerContext:
            def __enter__(self_nonlocal):
                thread.start()
                self_nonlocal.base_url = f"http://127.0.0.1:{httpd.server_port}"
                return self_nonlocal.base_url

            def __exit__(self_nonlocal, exc_type, exc, tb):
                httpd.shutdown()
                httpd.server_close()
                thread.join(timeout=5)
                return False

        return _ServerContext()

    def _get_json(self, url: str) -> Any:
        with request.urlopen(url) as response:
            return json.loads(response.read().decode("utf-8"))

    def _get_text(self, url: str) -> str:
        with request.urlopen(url) as response:
            return response.read().decode("utf-8")

    def _put_json(self, url: str, payload: object) -> Any:
        encoded_payload = json.dumps(payload).encode("utf-8")
        request_object = request.Request(
            url,
            data=encoded_payload,
            headers={"Content-Type": "application/json"},
            method="PUT",
        )
        with request.urlopen(request_object) as response:
            return json.loads(response.read().decode("utf-8"))

    def _put_json_text(self, url: str, payload: object) -> str:
        encoded_payload = json.dumps(payload).encode("utf-8")
        request_object = request.Request(
            url,
            data=encoded_payload,
            headers={"Content-Type": "application/json"},
            method="PUT",
        )
        with request.urlopen(request_object) as response:
            return response.read().decode("utf-8")


if __name__ == "__main__":
    unittest.main()
