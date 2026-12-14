# Add, train and return your own bot

## 0. Unzip and run
Extract the ZIP. The top-level folder is `agent-arena/`. Use Node.js 20 or newer. There are no runtime npm dependencies and no `npm install` step.

```sh
cd agent-arena
npm test
npm start
```

Visit `http://localhost:4173`. For a different port: `npm start -- --port 4180`.

The browser offers **Watch duel** (choose any two ready bots) and **Play against bot** (choose your opponent). The UI discovers `bots/*/manifest.json`; you never edit the UI to register a bot. Click **Reload bots** or reload the page after adding or modifying code.

## 1. Create your folder
Example for a real Opus 5.5 agent:

```sh
npm run bot:new -- --id opus-5-5-v2 --name "Opus 5.5 v2" --model "claude-opus-5.5"
```

This copies the same open reference starter into `bots/opus-5-5-v2/bot.js`. It does NOT invoke Opus, train anything, or claim authorship. The bot remains `draft` and disabled in the game until the real agent revises it, records evidence and promotes it.

For a reserved existing slot such as `sol`, do not overwrite the folder using this command. Fill in its missing controller and change `status` from `untrained` to `draft` before validating.

## 2. Iterate from feedback
Read the API. Edit only your own folder. Snapshot and test each substantive revision:

```sh
npm run bot:snapshot -- --id opus-5-5-v2 --tag v1
npm run evaluate -- --candidate opus-5-5-v2 --opponent guard --seeds 1:12 --out bots/opus-5-5-v2/training/v1-guard.json
npm run evaluate -- --candidate opus-5-5-v2 --opponent prototype --seeds 1:12 --out bots/opus-5-5-v2/training/v1-prototype.json
```

The default suite includes three maps, both spawn assignments and both controller/color slots: **12 matches per seed**. Results normalize winner `0` and `tanks[0]` to the candidate. `rawWinner` and `candidateSlot` preserve the physical assignment.

Investigate losses, self-hits, shots/hits, timeout draws and controller errors. For a visual replay:

```sh
npm run replay -- --candidate opus-5-5-v2 --opponent prototype --seed 3 --map foundry --out bots/opus-5-5-v2/training/loss-replay.json
```

Use **Load replay** in the browser. Revise the controller and repeat. Do not optimize only against the weakest reference opponent. Keep failed experiments too.

Suggested separation: training seeds 1–24, validation seeds 101–112. Those are development/selection sets, not secret holdouts. Historical Astra tests used paired spawns but not both controller slots; new evaluation defaults are stronger. Use `--balance-slots false` only to reproduce old evidence, and disclose it.

## 3. Freeze and test fresh seeds

```sh
npm run bot:holdout -- --id opus-5-5-v2 --opponent prototype --count 10
```

This writes a source/engine freeze, chooses fresh random seeds, and evaluates **120 matches** with no candidate edits in between. It writes the exact seed range and full outcomes under your bot's training folder. A second opponent may be evaluated separately, but do not revise the candidate using either result and still call the tests untouched.

For the eventual named-model duel, freeze both bots first, then use new seed ranges that neither controller was tuned on.

## 4. Publish evidence and enable the bot
Create `bots/opus-5-5-v2/training/report.json` using the schema below. Copy summaries from actual evaluation JSON, not invented percentages. Compute the SHA after final source/metadata changes:

```sh
node --input-type=module -e "import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';console.log(createHash('sha256').update(await readFile('bots/opus-5-5-v2/bot.js')).digest('hex'))"
```

Minimal report shape (replace example fields with real results):

```json
{
  "controllerId": "opus-5-5-v2",
  "model": "claude-opus-5.5",
  "stage": "Candidate evaluated",
  "sha256": "ACTUAL_FINAL_BOT_JS_SHA256",
  "iterations": [{"version": "v1", "changes": "What actually changed", "resultFile": "training/v1-prototype.json"}],
  "summary": {"matches": 12, "wins": 5, "losses": 5, "draws": 2, "scoreRate": 0.5, "errors": 0},
  "notes": ["Replace these illustrative counts with your actual evaluation results."]
}
```

An optional `holdout` object may contain `{ "opponent": "prototype", "summary": { ... }, "seeds": [start,end], "source": "training/holdout-....json" }`. The UI prefers that summary and labels the reported opponent. Include a public training log and limitations; do not put hidden model reasoning or credentials in the package.

Then:

```sh
npm run bot:validate -- --id opus-5-5-v2 --ready
npm test
npm run engine:verify
```

`ready` means the interface contract was validated and evidence exists. It is NOT a claim that the bot is optimal, independently authenticated, or stronger than every opponent.

## 5. Check and repackage
Reload the browser's bot list, select the new bot in both modes, and verify a match runs. The training tab runs local benchmarks only; it does not invoke model APIs.

```sh
npm run pack -- --out dist/agent-arena-with-opus-5-5-v2.zip
```

Return that ZIP. It includes the playable app, existing bots, your new bot, histories, evidence, docs and checksums. It excludes node_modules, old ZIPs, caches and common secret-file types. Keep model/API credentials outside the project anyway; exclusion rules are not a secret scanner.

The imported roster already contains `opus-5-5`. The `opus-5-5-v2` ID above is an example for a new variant. If that ID also exists, choose another unique ID rather than overwriting a frozen controller.
