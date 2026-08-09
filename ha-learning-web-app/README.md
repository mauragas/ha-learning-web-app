# HA Learning Web App add-on

Serve markdown-based study content from Home Assistant OS over your local network.

## Runtime contract

- Direct LAN access on port `8765`
- Learning content mounted from `/share/ha-learning-web-app/learning`
- Progress stored in `/data/progress.sqlite3`
- Optional `${learning_root}/.ha-learning-web-app.json` content config for aliases, exams, and path-icon overrides
- Installed through a Home Assistant add-on repository, not through HACS
- No Home Assistant Ingress in version 1

See `DOCS.md` for setup, sync, and troubleshooting details.
