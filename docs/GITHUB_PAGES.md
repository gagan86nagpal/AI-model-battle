# GitHub Pages deployment

The intended public site is `https://gagan86nagpal.github.io/AI-model-battle/`.

## Architecture

The developer server dynamically scans `bots/*/manifest.json`. GitHub Pages cannot run that Node server, so `npm run build:site` generates a static registry in `dist/site/data/bots.json` and one compact report per bot.

`src/data-source.js` resolves paths against the module’s site root. The build writes `STATIC_BUILD = true` only inside its output; the source tree remains configured for the local API. Module-worker URLs are relative to their importing modules, not the domain root.

The static build deploys runtime code and media. Raw training histories, authoring scripts and the Node HTTP server are not needed by the public website.

## Automatic deployment

1. In the repository, select **Settings → Pages → Build and deployment → Source → GitHub Actions**.
2. Push to `main`, or manually run **Deploy playable arena to GitHub Pages**.
3. The build job runs tests, verifies the shared engine, builds the site and uploads the Pages artifact.
4. The deploy job publishes that artifact to the `github-pages` environment.

The workflow uses `contents: read`, `pages: write` and `id-token: write` as needed. It does not require a PAT secret in the repository.

## Manual local preview

```sh
npm run build:site
cd dist/site
python3 -m http.server 4181 --bind 127.0.0.1
```

Open `http://127.0.0.1:4181/`. The build also works beneath a project prefix such as `/AI-model-battle/`; no source rewrite or custom domain is required.

## Updating bots and media

Add and locally validate new bots following the agent workflow, then commit their source/evidence. A new build regenerates the static roster. There is no central hard-coded roster to edit.

Screenshots and the demonstration recording live under `media/`. The README uses a GIF preview; `media/index.html` provides an MP4 player and full-resolution PNGs.

## Authentication hygiene

- Use a personal GitHub account with access to the intended repository.
- Do not use a company-specific CLI wrapper or credential helper for a personal publication.
- Never commit a personal token or add one to a remote URL.
- A PAT used to publish needs the relevant repository permissions: contents write, workflows write for workflow-file updates, and Pages write to configure Pages through the API.
- Revoke any token pasted into a chat or other unintended location. Future Actions deployments use GitHub’s workflow credentials, not that PAT.

Repository ownership and local Git identity should be verified before pushing. The deployment workflow itself contains no machine-specific paths or credentials.
