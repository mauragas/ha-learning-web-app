# HA Learning Web App

Run the HA Learning Web App as a Home Assistant add-on and open it from any device on the same LAN.

## What this add-on does

- serves the browser UI on port `8765`,
- reads markdown content from a mounted share directory,
- stores progress in `/data/progress.sqlite3`,
- and keeps LAN access restricted with the server's `--access lan` mode.

## Important installation note

This project is a **Home Assistant add-on repository**, not a HACS repository.

- Add the GitHub repository URL in the Home Assistant **Add-on Store**.
- Do not add it in HACS.

## Prerequisites

- Home Assistant OS or Home Assistant Supervised with Supervisor support.
- Access to the Home Assistant `share/` folder.
- Markdown content mirrored into `/share/ha-learning-web-app/learning`.

## Add the repository

1. Open **Settings** -> **Add-ons** -> **Add-on Store**.
2. Open the add-on store menu.
3. Add this repository URL:
   - `https://github.com/mauragas/ha-learning-web-app`
4. Refresh or use **Check for updates** if the add-on does not appear immediately.

## Configure the content path

The add-on expects the following option by default:

- `learning_root`: `/share/ha-learning-web-app/learning`

The configured directory must exist and contain your markdown study files.

## Install and start

1. Open **HA Learning Web App** from the add-on store.
2. Confirm `learning_root` points at `/share/ha-learning-web-app/learning`.
3. Install the add-on.
4. Start the add-on.
5. Open `http://homeassistant.local:8765` or `http://<your-ha-ip>:8765` from your LAN.

## Update your content

This repository packages the app, while your markdown content can live elsewhere.

When you change your content source, sync only the markdown mirror into:

- `/share/ha-learning-web-app/learning`

Then refresh the browser.

## Optional content config

If you want custom practice exams, document aliases for moved files, or path-specific icon overrides, add an optional JSON file alongside your markdown content:

- `${learning_root}/.ha-learning-web-app.json`

Supported keys:

- `documentAliases` — map an old relative markdown path to a new relative markdown path.
- `exams` — define practice exams from any set of source documents.
- `pathIcons` — override the generated path icon label and colors for a specific path id.

Example:

```json
{
    "documentAliases": {
        "old-topic.md": "security/01-security-basics.md"
    },
    "exams": [
        {
            "examId": "sample-exam",
            "title": "Sample practice exam",
            "description": "Mixed questions from a few selected modules.",
            "sessionQuestionCount": 20,
            "documentPaths": [
                "security/01-security-basics.md",
                "testing/01-testing.md"
            ]
        }
    ],
    "pathIcons": {
        "security": {
            "label": "SEC",
            "start": "#0f766e",
            "end": "#1d4ed8",
            "accent": "#a7f3d0"
        }
    }
}
```

## Runtime details

| Purpose | Path |
| --- | --- |
| Add-on app files | `/app/` |
| Learning content | `/share/ha-learning-web-app/learning` |
| Progress database | `/data/progress.sqlite3` |
| Web UI | `http://[HOST]:8765/` |

## Verification

After startup, the add-on logs should show:

- the selected learning root,
- `0.0.0.0:8765`,
- access mode `lan`,
- and `/data/progress.sqlite3`.

## Troubleshooting

### The add-on does not appear

- Re-run **Check for updates** in the add-on store.
- Refresh the Home Assistant browser tab.
- Check Supervisor logs for `repository.yaml` or `config.yaml` validation errors.

### The add-on exits immediately

- Confirm `learning_root` is not empty.
- Confirm `/share/ha-learning-web-app/learning` exists.
- Confirm the folder contains the markdown files you expect.

### The app opens but content is missing

- Re-sync your markdown into `/share/ha-learning-web-app/learning`.
- Check the add-on logs for the resolved content path.
- Refresh the browser after syncing.

## Architecture

```mermaid
flowchart LR
    Browser[Browser on LAN] --> UI[HA Learning Web App UI]
    UI -->|GET/PUT API| Server[Python server.py]
    Server --> Learning[/share/ha-learning-web-app/learning]
    Server --> Progress[(SQLite /data/progress.sqlite3)]
```
