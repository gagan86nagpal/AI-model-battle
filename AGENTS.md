# Agent instructions — portable tank arena

## What this project is
A browser-playable tank arena and deterministic bot benchmark. The human wants agents in other workspaces (for example Opus 5.5) to unzip this project, add and improve their own bot, and return a ZIP that still runs independently.

**Read `README.md`, `docs/AGENT_BOT_WORKFLOW.md`, and `docs/BOT_API.md` before editing. For tournament runs, also read `docs/TOURNAMENTS.md`.**

## Bot-training scope
- Source/evidence edits belong only in `bots/<your-id>/`; generated ZIPs under `dist/` are also allowed. Do not overwrite another bot or rename a template as if a model trained it.
- Do not alter shared physics, rules, observations, action limits, match runner, tournament bracket/set/scoring logic, baseline opponents, tests, engine lock, or scoring to improve your score.
- `npm run engine:verify` must continue to pass. These restrictions apply to bot-training tasks; human-authorized arena infrastructure work is a separate task and must be reviewed/tested before updating the lock.
- Use the same starter as the first named-model competitor: `bots/prototype/bot.js`. The scaffolding command copies it for you. Do not inspect other named competitors' private strategy code for a blind comparison unless the human explicitly asks for that.
- You may read the shared engine/API and reference opponents (`baseline`, `guard`, `prototype`).
- Make real code/parameter improvements through feedback. Do not invent evaluations, model access, wins, or provenance. `model` is the actual authoring model, not an API connection made by this game.
- No network, filesystem, process execution, secrets, wall-clock time, or unseeded randomness in a controller. Keep it pure/deterministic and inexpensive enough to act at 10 Hz.
- Controllers are trusted local JavaScript, **not** an adversarial sandbox. Never place API keys or account credentials in the project or ZIP.

## Required completion workflow
1. Create a unique folder with `npm run bot:new -- --id opus-5-5-v2 --name "Opus 5.5 v2" --model "claude-opus-5.5"` (substitute your actual model/ID).
2. Implement `bot.js`, accurately set its exported metadata and manifest, and keep the status `draft` while developing.
3. Run repeated evaluations. Preserve revision snapshots and full results under your own bot folder. Training seeds and held-out seeds must not overlap.
4. Validate against reference opponents on every map, with paired spawn positions and both red/blue controller slots. New evaluations balance both by default.
5. Freeze the final candidate, then run `bot:holdout`, which creates fresh seed ranges only after writing a source freeze. Do not tune from a holdout result and keep calling it held-out evidence.
6. Write `bots/<id>/training/report.json` with the actual iterations, summary, final source SHA-256 and limitations. See the sample schema.
7. Run `npm run bot:validate -- --id <id> --ready`, `npm test`, and `npm run engine:verify`.
8. Start the game, verify your bot appears in **Watch duel** and **Play against bot**, and check for browser errors. If browser testing is unavailable, say so.
9. Run `npm run pack -- --out dist/agent-arena-with-<id>.zip`. Return the new ZIP and actual evaluation summary to the human. Preserve every existing ready bot and its evidence.

## Existing named models
- Astra was genuinely invoked in the original workspace and revised its controller through feedback. Its controller now lives in `bots/astra/`. Historical evidence remains included.
- Sol is **untrained** because its explicit launch was rejected in that workspace. `bots/sol/` is a disabled reserved slot, not a substitute model.
- Do not claim an Astra-versus-Sol or Astra-versus-Opus result until both real controllers are present and have actually been evaluated.
- Imported agents' model names are provenance declarations; the manifest is not cryptographic proof of model identity.

## Imported roster update
The newer website also includes six uploaded, agent-declared model controllers: Composer 2.5, Cursor Grok 4.6, Gemini 4 Neon, GPT 6.2 Sol, Grok 4.7 and Opus 5.5. They are ready after local validation. `gpt-6-2-sol` is distinct from the still-untrained generic `sol` placeholder. Do not claim this workspace invoked the external authoring models merely because their code was imported.

The December 14, 2026 archive also supplied `hybrid-gemini` and `hybrid-v2`, now validated and ready. Preserve both hybrid variants and their training evidence. The ready model-labelled roster now has nine controllers, including variants authored by the same declared model.

## Public website
- This source also builds the GitHub Pages site with `npm run build:site`.
- Keep browser asset, registry, report and module-worker URLs repository-prefix-safe. Do not restore domain-root `/src/...` or `/api/...` paths in browser modules.
- The builder generates `dist/site`; never hand-edit that output. The local server uses the dynamic registry, while the static site uses generated JSON.
- Never add credentials to source, media, reports or remote URLs. Publishing configuration belongs to the human's personal GitHub account, not company authentication.
- After authorized infrastructure changes, run the test suite, engine integrity check and static build. Do not change bot strategies or shared rule hashes as part of deployment.
