# HA Learning Web App

Home Assistant add-on repository for serving markdown-based study material as a LAN-only web app.

> **Important:** HACS does not install Home Assistant add-ons. This repository is prepared for the Home Assistant **Add-on Store repository** flow instead.

## What this repository contains

- `ha-learning-web-app/` — the add-on folder discovered by Home Assistant.
- `ha-learning-web-app/app/` — the browser UI, Python server, tests, and local-run tooling.
- root metadata files for public open-source publishing, including licensing, support, and security guidance.

## Install in Home Assistant

1. Open **Settings** -> **Add-ons** -> **Add-on Store** in Home Assistant.
2. Open the add-on store menu and add this repository URL:
   - `https://github.com/mauragas/ha-learning-web-app`
3. Refresh the add-on store if needed.
4. Install **HA Learning Web App**.
5. Sync your markdown content into `/share/ha-learning-web-app/learning`.
6. Start the add-on and open `http://homeassistant.local:8765` or `http://<your-ha-host>:8765` from your LAN.

Detailed operator documentation lives in `ha-learning-web-app/DOCS.md`.

## Learning content model

This repository packages the app itself. Your markdown study content can stay in a separate repository or private storage location and be mirrored into Home Assistant at:

- `/share/ha-learning-web-app/learning`

That keeps the app open-source-friendly while letting you manage private notes separately.

## Optional local runtime config

For local desktop/server use, you can point the app at a separate learning repository without committing machine-specific paths.

1. Copy `ha-learning-web-app.local.example.json` to `ha-learning-web-app.local.json`.
2. Set `learningRoot` to your own learning folder.
3. Keep `ha-learning-web-app.local.json` untracked; it is ignored by Git.

Example local setup:

```json
{
   "learningRoot": "/path/to/your/learning",
   "contentConfig": "/path/to/your/learning/.ha-learning-web-app.json"
}
```

If `contentConfig` is omitted, the app auto-discovers `.ha-learning-web-app.json` inside the configured learning root when that file exists.

## Local development

From the repository root:

```bash
node --test ha-learning-web-app/app/tests/*.js
python3 -m unittest discover -s ha-learning-web-app/app/tests
python3 ha-learning-web-app/app/server.py --repo-root "$PWD" --app-dir "$PWD/ha-learning-web-app/app"
```

Optional desktop/local-LAN tooling is still available via `ha-learning-web-app/app/install.sh` and `ha-learning-web-app/app/launcher.py`.

For custom content locations you can either:

- use `ha-learning-web-app.local.json`, or
- pass `--learning-root /path/to/your/learning` directly to `server.py` or `launcher.py`.

## Public release cleanup

This repository was cleaned up for public publishing by:

- removing generated add-on output from version control,
- removing duplicate internal staging templates and planning notes,
- adding `LICENSE`, `SECURITY.md`, `SUPPORT.md`, `.gitignore`, and `.editorconfig`,
- and checking the copied application files for obvious hard-coded secrets or machine-specific paths.

You should still review any separate `learning/` content before publishing it.

## License

This project is licensed under the MIT License. See `LICENSE`.
