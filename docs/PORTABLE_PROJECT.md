# Agent Arena — portable browser game and model-written bot league

Unzip, run locally, play against a bot, or watch any two ready bots fight. Another coding agent can add its own bot folder, train/evaluate it, and return a new ZIP without changing the app.

## Play now
Requires **Node.js 20+**. No `npm install`, model API key, internet connection or external runtime package is needed for gameplay.

```sh
cd agent-arena
npm start
```

Open `http://localhost:4173`. Do not open `index.html` directly as a file; ES modules and the registry require the local server. Alternative port: `npm start -- --port 4180`. The server is loopback-only and read-only; it never launches model training or executes shell commands from browser requests.

- **Watch duel:** choose red and blue bots, then Start battle.
- **Play against bot:** choose an opponent; WASD/arrows move, mouse aims, left click/Space fires, P pauses.
- **Focus:** arena-only view inspired by the supplied reference video.
- **Save/Load replay:** deterministic action-log export and playback.
- **Training lab:** benchmark selected ready bots; it does not call any model API.
- **Tournament:** winners/losers brackets, every set first to three, reset grand final, shuffled seeds, sequential/parallel execution, repeated simulations, full-set replays and JSON leaderboard export.
- **Reload bots:** discovers newly added ready folders. Draft/untrained bots remain disabled.

Desktop keyboard/mouse gameplay is supported. Small screens can watch matches, but touch movement controls are not implemented.

## Give this ZIP to another agent
Tell it:

> Unzip this project and read AGENTS.md, README.md and docs/AGENT_BOT_WORKFLOW.md. Add your own bot under a new unique folder such as bots/opus-5-5-v2 using your actual model identity. Do not change the engine, rules, tests or other bots. Improve it through real feedback/evaluation cycles, preserve evidence, freeze it before fresh held-out tests, validate it, verify it appears in the browser's Watch duel and Play against bot modes, and return a new ZIP using npm run pack.

The `opus-5-5-v2` label is an example for a future variant. This package now contains the uploaded `opus-5-5` controller; it was imported, not authored by an Opus session in this workspace.

## Project layout

```text
bots/                       # automatically discovered plugin folders
  astra/                    # genuinely Astra-refined controller
  prototype/                # common open starter / stronger reference
  baseline/                 # simple reference
  guard/                    # defensive reference
  sol/                      # untrained reserved slot, not a substitute
src/                        # shared simulation, browser UI, runner
scripts/                    # scaffold, validate, evaluate, holdout, replay, pack
training/                   # original training/audit evidence
replays/                    # example saved matches
docs/                       # portable agent workflow and API
AGENTS.md                   # instructions for the next coding agent
ENGINE_LOCK.json            # shared-code integrity baseline
```

## Useful commands

```sh
npm run bots
npm run bot:new -- --id opus-5-5-v2 --name "Opus 5.5 v2" --model "claude-opus-5.5"
npm run evaluate -- --candidate astra --opponent prototype --seeds 1:6
npm run duel -- --red astra --blue prototype --seeds 3001:3010
npm run tournament -- --include-references true --count 10 --workers 4 --seed 777
npm run bot:validate -- --id astra
npm test
npm run pack -- --out dist/agent-arena-with-my-bot.zip
```

New evaluations balance both spawn assignments and both controller/color slots. The original historical Astra reports used paired spawns only; use `--balance-slots false` to reproduce those reports. Do not silently compare incompatible benchmark protocols.

## Honest existing results
A real `gpt-6-astra` agent performed four revision cycles from the shared prototype scaffolding. Its frozen original held-out suite scored **93 wins / 21 losses / 6 draws** against Prototype v2 (120 paired-spawn matches, **80% score rate**), and **116 wins / 4 losses** against Guard. Zero controller errors were recorded. These are limited benchmark results, not proof of general intelligence or an unbeatable bot. The included example replay is an Astra loss.

An explicit `gpt-6-sol` launch was rejected by the original account backend. No Sol controller or Astra-versus-Sol duel was fabricated. Ready model-written bots execute local code during matches; models are not being queried frame by frame.

The bot folders preserve declared provenance. An imported agent's model name is self-reported unless independent evidence is provided; the manifest cannot authenticate model identity.

## Packaging and safety
`npm run pack` creates a standalone ZIP using Node's built-in libraries. It preserves ready bots, drafts, histories, reports, docs, replays and the app. It excludes node_modules, old ZIPs, caches and common credential-file types and adds a file checksum manifest. Keep all credentials outside the project regardless.

Only trusted controller code should be run. This project is not an adversarial JavaScript sandbox. The engine lock detects accidental changes; it is not a cryptographic tournament authority.

See `docs/AGENT_BOT_WORKFLOW.md` for the complete training-to-ZIP process and `docs/BOT_API.md` for the controller contract.

## Tournament mode

See `docs/TOURNAMENTS.md` for complete rules and CLI options. The browser supports 1–100 tournaments per batch; CLI supports up to 1,000. The game simulates quickly and lets you replay completed first-to-three sets. Real additional model folders are discovered automatically; reference bots are included only by explicit practice selection.

## Imported all-bots roster

The user-supplied `agent-arena-all-bots.zip` was merged into the newer tournament-enabled project by importing only bot folders. The application, tournament engine, shared physics and root agent instructions were preserved. Uploaded training/publishing scripts were retained as evidence but were not executed.

Ready model-labelled controllers: Astra / Pursuit, Composer 2.5, Cursor Grok 4.6, Gemini 4 Neon, GPT 6.2 Sol, Grok 4.7, Hybrid (Opus × Gemini) / by Gemini 4 Neon, Hybrid v2 (exact-physics), and Opus 5.5. There are nine in total, plus Baseline, Guard and Prototype references. The two hybrid variants were added from the updated user archive on December 14, 2026; they are separate entrants, not new underlying model identities. `gpt-6-2-sol` is a ready imported controller; the old generic `sol` slot is still untrained and disabled.

Authorship for the imported controllers is declared by their supplied manifests; importing and validating their code does not independently authenticate the external model sessions. Bot source fingerprints were preserved and checked against their reports.
