# julianhasse.com — Minimal Redesign

Zero-dependency HTML, CSS, and vanilla JavaScript personal website inspired by [shud.in](https://shud.in/), built to upload directly to any static host.

## Files

- `index.html` — Main layout with nav: `about`, `writing`, `projects`, `experience`
- `styles.css` — Monochrome editorial styling, light/dark mode, and case-study styles
- `script.js` — Theme toggle, active nav highlighting, Substack RSS sync, and `projects.json` renderer
- `projects.json` — Single file to add, reorder, link, or lock projects
- `projects/_template.html` — Reusable visual case-study template (supports wide images, charts, and diagrams)
- `_snapshot_v1/` — Backup copy of the previous version before adding `projects.json` and the template

## Managing Projects

Edit `projects.json`. Each row becomes clickable and opens in a new tab:

- **Own visual case study:** Duplicate `projects/_template.html` (e.g., `projects/my-project.html`), drop images into `projects/images/`, and set `"url": "projects/my-project.html"`.
- **Substack / external link:** Point `"url"` to a Substack post, Figma deck, Notion page, or live demo (`"locked": false` shows `↗`).
- **Confidential / NDA work:** Set `"locked": true` to display a subtle `🔒` icon and point `"url"` to a password-protected Figma/Pitch/server-auth link, or keep a pre-filled `mailto:` access request.

*(Note: Keep `FALLBACK_PROJECTS` in `script.js` aligned if you want offline/`file://` previews to reflect changes immediately.)*

## How Substack Sync Works

`script.js` fetches your RSS feed (`https://julianhasse.substack.com/feed`) automatically via `api.rss2json.com` (needed because browsers block direct Substack RSS XML via CORS) and caches results in `localStorage` for 1 hour.

If the feed is unreachable, it falls back to `FALLBACK_ARTICLES` in `script.js`. Optionally, replace `RSS_API_URL` with a tiny server-side proxy on your host.

## Reverting to Snapshot v1

To restore the previous version, copy the files from `_snapshot_v1/` back into the root of `test/`:

```bash
cp _snapshot_v1/* .
```

## Deploy

Upload `index.html`, `styles.css`, `script.js`, `projects.json`, and `projects/` to your hosting root (you don't need to upload `_snapshot_v1/` or `README.md`). No build step or dependencies required.

## Local Preview

Run a simple local server so `fetch("projects.json")` works:

```bash
python3 -m http.server
```
