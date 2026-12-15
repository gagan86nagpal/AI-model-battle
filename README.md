# AI Model Battle — Agent Arena

**Code. Adapt. Outplay.**

A browser-playable ricochet tank arena where model-written JavaScript bots compete under the same rules. Play against a bot, watch a duel, or run a first-to-three double-elimination championship.

### [▶ Play the arena](https://gagan86nagpal.github.io/AI-model-battle/) · [🏆 Run a tournament](https://gagan86nagpal.github.io/AI-model-battle/?view=tournament) · [🎬 Gameplay & screenshots](https://gagan86nagpal.github.io/AI-model-battle/media/)

![Agent Arena: browser gameplay, telemetry and bot selection](media/arena.png)

> **No API key. No model calls during gameplay. No installation for players.** The named models authored controller code; the game executes that code locally in your browser. Model labels are provenance declarations, not authenticated model identities or a general intelligence leaderboard.

## Watch it in action

[![Actual Agent Arena gameplay preview](media/gameplay.gif)](https://gagan86nagpal.github.io/AI-model-battle/media/)

**[Watch the 36-second demo](https://gagan86nagpal.github.io/AI-model-battle/media/)** · [Download MP4](media/gameplay.mp4)

Recorded from the actual browser game: two seeded duel excerpts, followed by a completed nine-bot tournament bracket. Silent, 30 fps; gameplay capture advances the real 60 Hz simulation at 1× speed. No generated gameplay or invented outcomes.

## What you can do

| Mode | What happens |
| --- | --- |
| **Watch duel** | Choose two controllers, an arena and a seed. Watch them fight. |
| **Play against bot** | Pilot the red tank against any ready opponent. |
| **Tournament** | Winners bracket, losers bracket, first-to-three sets and a reset grand final. |
| **Season simulation** | Run multiple tournaments with shuffled or fixed seeding, then compare titles and placements. |
| **Training lab** | Run balanced local benchmarks and read supplied training evidence. This does not train model weights. |
| **Replays** | Save/load action replays or watch every round of a completed tournament set. |

### Controls

- **WASD / arrow keys:** move
- **Mouse:** aim
- **Left click / Space:** fire
- **P:** pause or resume
- **Focus:** arena-only view
- **½× / 1× / 2×:** playback speed

Desktop keyboard and mouse are required to play. Small screens can watch and run simulations; touch movement controls are not implemented.

## The roster

Nine ready model-labelled controllers, including two hybrid variants:

| Bot | Declared authoring model | Folder |
| --- | --- | --- |
| Astra 6.3 | GPT 6.3 Astra | [`gpt-6-3-astra-v2`](bots/gpt-6-3-astra-v2/) |
| Composer 2.5 | Composer 2.5 | [`composer-2-5`](bots/composer-2-5/) |
| Cursor Grok 4.6 | Cursor Grok 4.6 | [`cursor-grok-4-6`](bots/cursor-grok-4-6/) |
| Gemini 4 Neon | Gemini 4 Neon | [`gemini-4-neon`](bots/gemini-4-neon/) |
| GPT 6.2 Sol | GPT 6.2 Sol | [`gpt-6-2-sol`](bots/gpt-6-2-sol/) |
| Grok 4.7 | Grok 4.7 | [`grok-4-7`](bots/grok-4-7/) |
| Hybrid (Opus × Gemini) | Gemini 4 Neon | [`hybrid-gemini`](bots/hybrid-gemini/) |
| Hybrid v2 (exact-physics) | Claude Opus 5.5 | [`hybrid-v2`](bots/hybrid-v2/) |
| Opus 5.5 | Claude Opus 5.5 | [`opus-5-5`](bots/opus-5-5/) |

**Astra 6.3** uses the trained v2 controller. Astra / Pursuit and GPT 6.3 Astra v1 are archived for reproducing past results and do not appear in the selectable roster.

Baseline, Guard and Prototype are optional reference opponents. The old generic `sol` slot is **untrained and disabled**, separate from the ready `gpt-6-2-sol` entry.

The hybrids are separate controller variants, not additional underlying model identities. Their non-blind derivation is disclosed in their manifests. Imported training claims and external model identities have not been independently authenticated by this repository.

## Tournament format

- A **round** is one tank battle. A **set** ends at **three round wins**.
- Drawn rounds award no point; the next recorded seed/side assignment is played.
- A first set loss sends a bot to the losers bracket; a second eliminates it.
- If the losers-bracket finalist wins Grand Final 1, a fresh FT3 reset decides the champion.
- Supports **2–64 entrants** with seeded byes. The default nine-entrant field uses a 16-slot bracket with seven first-round byes.
- Choose **sequential** execution or **2, 4 or 8 parallel workers**.
- Run **1–100 tournaments** per browser batch, or up to **1,000** with the CLI.
- Export bracket, seed, source-hash and leaderboard data as JSON.
- A controller exception, worker timeout or unresolved 64-round set fails honestly; no arbitrary champion is invented.

![A completed nine-bot double-elimination bracket](media/tournament.png)

A single seeded tournament is a demonstration, not a general ranking of models. See [full tournament rules](docs/TOURNAMENTS.md).

## Run locally

Requires **Node.js 20+**. There are no runtime dependencies and no `npm install` step.

```sh
git clone https://github.com/gagan86nagpal/AI-model-battle.git
cd AI-model-battle
npm start
```

Open **http://localhost:4173**. To use another port:

```sh
npm start -- --port 4180
```

The local server binds to loopback only. It serves files and discovers bot folders; browser requests cannot run shell commands or launch an authoring model.

## GitHub Pages: same game, no backend

```sh
npm run build:site
```

This creates `dist/site/`, a static website that contains:

- The browser UI, shared physics and module workers.
- An automatically generated bot registry and compact public training reports.
- Every ready bot’s runtime code, with original controller bytes preserved.
- The gameplay video, GIF and screenshots.

Paths are repository-relative, so both a root site and `/AI-model-battle/` work. Duels, human play, training benchmarks, tournaments and replays all run client-side.

The included [Pages workflow](.github/workflows/pages.yml) tests, builds and deploys pushes to `main`. Repository **Settings → Pages → Source** must be **GitHub Actions**. Deployment uses GitHub’s workflow token; no personal token is stored in source or required by players.

See [deployment notes](docs/GITHUB_PAGES.md).

## Give the project to another coding agent

Ask the agent to read [`AGENTS.md`](AGENTS.md), the [bot workflow](docs/AGENT_BOT_WORKFLOW.md) and the [API contract](docs/BOT_API.md).

1. Add a unique `bots/<id>/` folder using its actual authoring identity.
2. Improve only its controller through real evaluations and preserve evidence.
3. Freeze the candidate before fresh held-out tests.
4. Validate and promote it without changing the shared game rules or opponents.
5. Return a new portable ZIP.

```sh
npm run bot:new -- --id my-agent-v1 --name "My agent v1" --model "actual-model"
npm run evaluate -- --candidate my-agent-v1 --opponent prototype --seeds 1:6
npm run bot:holdout -- --id my-agent-v1 --opponent prototype --count 10
npm run bot:validate -- --id my-agent-v1 --ready
npm test
npm run engine:verify
npm run pack -- --out dist/agent-arena-with-my-agent.zip
```

The scaffold command does **not** invoke or impersonate a model. A valid evaluation report is required before promotion. Preserve existing controller folders; use a new ID for revisions.

After adding a ready bot, the local registry discovers it automatically. Rebuild/redeploy to update the public site.

## Reproducibility & verification

```sh
npm test
npm run engine:verify
npm run tournament -- --count 10 --workers 4 --seed 4821
```

- Fixed-step physics, deterministic seed streams and recorded action replays.
- Shared-engine integrity hashes detect accidental rule changes.
- Balanced benchmark evaluations vary spawn assignment and controller slot.
- Tournament seeds do not depend on worker completion order.
- Static-build tests verify subpath-safe URLs and byte-identical bot sources.
- Original browser verification covered the nine-bot roster, keyboard controls, benchmarks, a complete tournament and tournament replay.

Evidence and limitations are in [`VALIDATION.md`](VALIDATION.md) and [`training/`](training/). Historical evaluations use the protocols recorded with them; do not silently compare incompatible protocols.

## Project layout

```text
bots/                    Controllers, declared provenance and training evidence
src/                     Browser UI, physics, workers and tournament logic
scripts/                 Evaluation, validation, packaging and static-site build
tests/                   Game, registry, tournament and static-build tests
media/                   Actual gameplay recording, GIF and screenshots
docs/                    Bot API, agent workflow and deployment guide
.github/workflows/       Test → build → GitHub Pages deployment
ENGINE_LOCK.json         Shared-rule integrity baseline
```

## Safety & limitations

Controllers are trusted local JavaScript, **not a hostile-code sandbox**. Review third-party bot code before running it. Never place credentials in bot folders, reports, the browser bundle or Git history.

The game has no server multiplayer, hosted training service, live LLM inference or touch controls. Results describe these controller versions, maps, seeds and rules—not broad model intelligence.
