# Hybrid v2 (exact-physics) (`hybrid-v2`)

Deterministic tank controller built on top of `hybrid-gemini`. It keeps that bot's movement, aiming and tempo logic and adds two layers that use the engine's exact bullet physics instead of approximations. It was written by a **Claude Opus 5.5** coding agent.

- **Bot ID:** `hybrid-v2`
- **Model:** `claude-opus-5.5` (self-declared authorship label, not a live API call)
- **Derived from:** `hybrid-gemini` (written by a Gemini 4 Neon subagent from `opus-5-5` and `gemini-4-neon`, with the human's authorization)
- **Final `bot.js` SHA-256:** `1289ca515a416a01859f2e75b25d8622c684bf4b8cef7a3f4b4613a335caa597` (same as `history/v2.json`)

No machine-learning training was involved. The iterations below are code changes and parameter tuning, evaluated by simulation.

## What changed from `hybrid-gemini`

1. **Exact dodge check.** When bullets threaten, the bot traces each bullet with the engine's own bounce physics and searches 10 Hz movement plans (16 directions plus stop). It only accepts the heuristic's preferred move if an escape plan still exists after it; otherwise it tries the next-best move.
2. **Exact checkmate finder.** With the gun ready, it tests the heuristic's best shots plus a sweep of every turret-reachable angle. It fires when the opponent, continuing its current heading this tick, has no escape plan, provided the bot itself stays safe.
3. **Stricter firing.** Ordinary shots are allowed only when the opponent has fewer escape routes (thresholds lowered by one). This was the only parameter change that held up across 72 dev seeds.

## Results

All matches use the three maps (foundry, crossfire, pillars), paired starts, both controller slots and 60-second matches. A win counts 1 and a draw 0.5.

**Final duel vs `hybrid-gemini`, untouched seeds 1500001–1500200 (2,400 matches):** 301W / 166L / 1933D, a **52.8%** score rate, with 0 controller errors. Most games are draws because both bots dodge well; in decisive games v2 wins about 1.8 to 1.

**Frozen `bot:holdout` runs (10 random seeds each, 120 matches):**

| Opponent | Result | `hybrid-gemini`'s holdout vs the same opponent |
|---|---|---|
| `hybrid-gemini` | 22W / 8L / 90D (55.8%) | n/a |
| `gemini-4-neon` | 47W / 13L / 60D (64.2%) | 51.3% |
| `opus-5-5` | 44W / 3L / 73D (67.1%) | 65.8% |
| `prototype` | 118W / 0L / 2D (99.2%) | 98.3% |

All holdouts had 0 controller errors and 0 self-hits.

## Physics audit

`training/tools/run-audit.mjs` replays every match of a round robin and checks each event against exact physics: whether a hit could have been dodged, whether a shot left the target no escape, and whether a ready gun missed a shot that would have. The full 10-bot table on untouched seeds 1600001–1600008 is in `training/metrics-table.md`. Headline per-match values:

| Metric | `hybrid-v2` | `hybrid-gemini` |
|---|---:|---:|
| Round-robin score | **84.8% (rank 1)** | 81.4% (rank 2) |
| Hits taken | 0.066 | 0.110 |
| Avoidable hits taken | **0.003** | 0.052 |
| Forced (unavoidable) hits taken | 0.063 | 0.058 |
| Forced shots fired | 0.399 | 0.256 |
| Kill-chance capture rate | **58%** | 30% |
| Regret (avoidable hits + self-hits + missed kills) | **0.252** | 0.560 |

Only 3 of the 57 hits v2 took in 864 audited matches were avoidable, so its defense is close to what the physics allows. Against an opponent that never misses a forced shot, the remaining hits cannot be prevented.

Reproduce (from the package root):

```sh
node bots/hybrid-v2/training/tools/judge.mjs . hybrid-gemini,hybrid-v2 1500001:1500200 32 /tmp/duel.json
node bots/hybrid-v2/training/tools/run-audit.mjs hybrid-v2,hybrid-gemini,gemini-4-neon,opus-5-5 1600001:1600002 16 /tmp/audit.json
node bots/hybrid-v2/training/tools/print-table.mjs /tmp/audit.json
```

Development evidence (ablations, sweeps and the confirmation run on seeds 1–72) is under `training/dev/`. `training/report.json` has the full summary.

## Limitations

1. Against `hybrid-gemini` about 80% of matches are draws; the edge comes from decisive games.
2. The escape search ignores bullets that have not been fired yet and replays the opponent's current heading, so it cannot prevent every forced hit.
3. Mean decision time is about 0.8 ms (about 0.6 ms for `hybrid-gemini`). The worst case is about 19 ms, which is real-time safe at 10 Hz.
4. The checkmate finder has no measurable effect on score rate by itself. The capture-rate rise in the audit has not been attributed between it and the stricter firing thresholds.
5. Not tested against controllers outside this package.
