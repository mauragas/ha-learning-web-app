from __future__ import annotations

import os
import subprocess
import tempfile
import textwrap
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
INSTALL_SCRIPT_PATH = REPO_ROOT / "ha-learning-web-app" / "app" / "install.sh"
APP_ID = "ha-learning-web-app"


class InstallScriptTests(unittest.TestCase):
    def test_installer_creates_lan_service_and_progress_storage_configuration(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_home = Path(temp_dir) / "home"
            bin_dir = temp_home / "bin"
            install_log_path = Path(temp_dir) / "install-commands.log"
            temp_home.mkdir(parents=True)
            bin_dir.mkdir(parents=True)

            self._write_stub_command(
                bin_dir,
                "xdg-user-dir",
                "printf '%s\n' \"${HOME}/Desktop\"\n",
            )
            self._write_stub_command(bin_dir, "gio", "exit 0\n")
            self._write_stub_command(bin_dir, "update-desktop-database", "exit 0\n")
            self._write_stub_command(
                bin_dir,
                "systemctl",
                "printf 'systemctl %s\n' \"$*\" >> \"${INSTALL_TEST_LOG}\"\nexit 0\n",
            )
            self._write_stub_command(
                bin_dir,
                "loginctl",
                "printf 'loginctl %s\n' \"$*\" >> \"${INSTALL_TEST_LOG}\"\nexit 0\n",
            )

            env = os.environ.copy()
            env["HOME"] = str(temp_home)
            env["PATH"] = f"{bin_dir}:{env['PATH']}"
            env["INSTALL_TEST_LOG"] = str(install_log_path)

            result = subprocess.run(
                ["bash", str(INSTALL_SCRIPT_PATH)],
                cwd=REPO_ROOT,
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )

            self.assertEqual(result.returncode, 0, msg=result.stderr)

            wrapper_path = temp_home / ".local" / "bin" / APP_ID
            desktop_entry_path = temp_home / ".local" / "share" / "applications" / f"{APP_ID}.desktop"
            service_path = temp_home / ".config" / "systemd" / "user" / f"{APP_ID}.service"
            progress_db_path = temp_home / ".local" / "share" / APP_ID / "progress.sqlite3"

            self.assertTrue(wrapper_path.is_file())
            self.assertTrue(desktop_entry_path.is_file())
            self.assertTrue(service_path.is_file())

            wrapper_text = wrapper_path.read_text(encoding="utf-8")
            desktop_entry_text = desktop_entry_path.read_text(encoding="utf-8")
            service_text = service_path.read_text(encoding="utf-8")
            install_log = install_log_path.read_text(encoding="utf-8")

            self.assertIn(f"--progress-db {progress_db_path}", wrapper_text)
            self.assertIn("ExecStart=", service_text)
            self.assertIn("--host 0.0.0.0", service_text)
            self.assertIn("--access lan", service_text)
            self.assertIn(str(progress_db_path), service_text)
            self.assertIn(f"Exec={wrapper_path}", desktop_entry_text)
            self.assertIn("systemctl --user enable --now", install_log)
            self.assertIn("systemctl --user restart", install_log)
            self.assertIn("systemctl --user daemon-reload", install_log)
            self.assertIn("loginctl enable-linger", install_log)
            self.assertIn("Private LAN URL", result.stdout)
            self.assertIn("trusted networks", result.stdout)

    def _write_stub_command(self, bin_dir: Path, name: str, body: str) -> None:
        command_path = bin_dir / name
        command_path.write_text(
            textwrap.dedent(
                f"""\
                #!/usr/bin/env bash
                set -euo pipefail
                {body}
                """,
            ),
            encoding="utf-8",
        )
        command_path.chmod(0o755)


if __name__ == "__main__":
    unittest.main()
