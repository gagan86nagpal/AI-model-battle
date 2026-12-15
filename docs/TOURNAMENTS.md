# Double-elimination tournaments

## Browser

Start the project with `npm start` and open the **Tournament** tab. `http://localhost:4173/?view=tournament` opens it directly.

1. Select participants. **Models only** selects ready model-authored entries. **All ready / practice** explicitly includes reference bots. Draft/untrained entries are disabled.
2. Set a master seed, choose shuffled or fixed seeding, and preview the bracket.
3. Choose **Sequential (1 worker)** or **Parallel (2/4/8 workers)**.
4. Set **Tournaments = 1** for a championship, or up to **100** for a browser simulation batch.
5. Run. The winners, losers and final brackets show participants, scores and progression.
6. Click a completed set to watch every round of its first-to-three series. Use **Next replay round** to continue; the final replay returns to the tournament view.
7. Export the full JSON results for analysis.

Simulation runs as fast as the CPU permits. Watching uses deterministic replays of completed sets; this is not a slow, live broadcast of every concurrently simulated game. No model API is called during execution.

## Exact format

- A **round** is one tank battle under the unchanged game rules.
- A **set/match** ends when one bot wins **3 rounds** (FT3, normally best-of-five decisive rounds).
- A drawn round awards no point; another round is played with the next recorded seed/side assignment.
- A bot is eliminated after **two set losses**, not two lost tank rounds.
- The first set loss in the winners bracket sends the bot to the losers bracket.
- A loss in the losers bracket eliminates that bot.
- If the undefeated winners-bracket finalist wins Grand Final 1, it is champion.
- If the losers-bracket finalist wins Grand Final 1, both finalists now have one set loss. **Grand Final 2 is a fresh FT3 reset.** Its winner is champion.
- Fields from **2 through 64** participants are supported. Non-power-of-two fields get seeded byes. A bye never awards a played-set win or a loss.
- Lower-bracket drops cross adjacent groups where possible. Tied eliminations in the same lower-bracket round share a placement.

## Reproducibility and scheduling

The master seed derives a separate tournament seed for every batch index. With shuffled seeding enabled, each tournament has its own reproducible entrant order. With shuffle disabled, entrant order stays fixed but round seeds still vary between tournaments.

Each set has a seed derived from the tournament seed and match ID. Its round seeds do not depend on which worker finishes first. Controller/color slots alternate within a set; paired rounds share a seed/map, and spawn assignments/maps rotate across pairs. FT3 may finish before an entire balancing cycle, so repeated seeded tournaments are more informative than one short set.

Parallel execution uses a bounded pool of up to eight workers. It can run independent matches within a bracket and separate tournaments concurrently. A bot cannot be scheduled into two simultaneous matches within the same bracket. Parallel and sequential results should agree for deterministic controllers and unchanged sources; this was checked with the included practice roster.

## Failure handling

- Controller exceptions fail the set/tournament. No arbitrary winner or fake 3–0 result is assigned.
- A set unresolved after 64 total rounds fails rather than randomly breaking repeated ties.
- A worker exceeding the default 120-second wall-clock limit fails instead of hanging forever. This limit measures local computation, not simulated game time.
- Stop/cancel leaves incomplete tournaments out of championship statistics.
- Only completed, source-verified tournaments count toward titles and average finishing position.
- Source hashes are captured and checked; do not edit bots while a tournament is running.
- Controllers must be trusted, deterministic local JavaScript. The worker pool is a scheduling/timeout boundary, not a hostile-code security sandbox.

## CLI

All ready **model-authored** bots, ten tournaments, four workers:

```sh
npm run tournament -- --count 10 --workers 4 --seed 4821 --out training/model-season.json
```

Explicit participants:

```sh
npm run tournament -- --bots gpt-6-3-astra-v2,opus-5-5,gpt-6-2-sol --count 100 --workers 4 --seed 42 --out training/season-100.json
```

That command requires those real bot IDs to exist and be ready. It does not create or impersonate models.

A practice run with all currently ready reference/model bots:

```sh
npm run tournament -- --include-references true --count 10 --workers 4 --seed 777 --out training/practice-season.json
```

Sequential execution and fixed bracket order:

```sh
npm run tournament -- --include-references true --count 1 --execution sequential --shuffle false --seed 777
```

CLI options include `--count` (1–1000), `--workers` (1–8), `--duration` (10–180 simulated seconds per round), `--maps` (comma-separated known maps), and `--timeout` (wall-clock milliseconds per set). Every set is always first to three.

## Reports

JSON includes the roster and source hashes, master and derived seeds, bracket dependencies, every played set and round, byes, reset-final decisions, champions, placements, cancellations/failures, and aggregate results. The leaderboard shows:

- Titles and title percentage.
- Average finishing position.
- Set wins/losses.
- Round wins/losses.

These are game-bot results for the specified versions, roster and scenarios—not a general model intelligence ranking. Reference/practice rosters are explicitly labelled.

## Importing additional bots

Import only its new `bots/<id>/` folders and their evidence into this newer project. Do not replace the tournament engine, shared rules or existing bot folders with an older project copy. Resolve duplicate IDs explicitly, validate each imported controller, then reload the bot registry. Controller API v1 is unchanged; no tournament UI edits are needed when additional ready models are added.

The imported archive supplied seven ready model-labelled controllers total: Astra plus Composer 2.5, Cursor Grok 4.6, Gemini 4 Neon, GPT 6.2 Sol, Grok 4.7 and Opus 5.5. All six new controllers passed local contract/determinism validation without changing their source. There are also three reference opponents. The generic `sol` placeholder remains untrained; it is separate from the ready `gpt-6-2-sol` entry. Model labels come from the supplied provenance records.

## Updated hybrid roster — December 14, 2026

The December 14 archive also contained `hybrid-gemini` and `hybrid-v2`. Their addition brought the default tournament roster to nine model-labelled controllers.

## Astra 6.3 — December 15, 2026

[Astra 6.3](../bots/gpt-6-3-astra-v2/) is the frozen v2 controller and the only active Astra. The two older entries remain available for historical comparisons, not tournaments. A fresh page load selects nine model-labelled controllers and previews a 16-slot bracket with seven first-round byes. If you have an older selection, reload the page and choose **Models only**, then **Preview bracket**.
