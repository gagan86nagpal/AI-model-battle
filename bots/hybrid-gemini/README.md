# Hybrid (Opus × Gemini) / by Gemini 4 Neon (`hybrid-gemini`)

Deterministic tank controller that combines the two strongest bots in this package, `opus-5-5` and `gemini-4-neon`. The code was written by a **Gemini 4 Neon** coding subagent. The human operator explicitly authorized reading and reusing both parents' source. Astra's source was not read.

- **Bot ID:** `hybrid-gemini`
- **Model:** `gemini-4-neon` (self-declared authorship label, not a live API call)
- **Final `bot.js` SHA-256:** `971be102d1d4af8d1597c1d5efed02c101e8564bf80bc97550f230529e128b91` (same as `history/v1.json`)

"Trained on both" means the controller logic was composed and tuned from both parent controllers. No machine-learning training was involved.

## What comes from each parent

| From `opus-5-5` | From `gemini-4-neon` |
|---|---|
| Virtual bullet along the opponent's turret when it is about to fire | Continuous analytic dodging with two-stage lookahead |
| 16-direction escape counting with bullets blocking escape routes | Reload-tempo hit-and-fade (close in while the opponent reloads) |
| Multi-bounce angle sweep for direct and bank shots | Wall-herding and crossfire bank-shot combos |
| Tactical goal grid for positioning | Extended self-ricochet safety check |

## Results

All matches use the three maps (foundry, crossfire, pillars), paired starts, both controller slots and 60-second matches. Score rate counts a win as 1 and a draw as 0.5.

**Untouched seeds (none used during development):**

| Evidence | vs `gemini-4-neon` | vs `opus-5-5` |
|---|---|---|
| Judging run, seeds 1200001–1200020 (240 matches per pair) | 59W / 45L / 136D (52.9%) | 92W / 27L / 121D (63.5%) |
| Confirmation run, seeds 1300001–1300040 (480 matches per pair) | 129W / 83L / 268D (54.8%) | 171W / 46L / 263D (63.0%) |
| Frozen `bot:holdout`, 10 random seeds (120 matches) | 33W / 30L / 57D (51.25%) | 45W / 7L / 68D (65.83%) |
| **Pooled (840 matches)** | **221W / 158L / 461D (53.75%)** | **308W / 80L / 452D (63.57%)** |

Frozen holdout vs `prototype`: 116W / 0L / 4D (98.33%). There were 0 controller errors and 0 self-hits in every holdout.

In the 4-way round robin on seeds 1200001–1200020, this bot finished first (56.0%), ahead of the Opus-built hybrid `hybrid-opus` (51.7%, not shipped), `gemini-4-neon` (50.4%) and `opus-5-5` (41.8%).

**Development (seeds 1–12, 144 matches):** vs `gemini-4-neon` 36W / 26L / 82D (53.5%); vs `opus-5-5` 54W / 12L / 78D (64.6%); vs `prototype` 140W / 0L / 4D (98.6%); vs `guard` 144W / 0L / 0D.

Evidence files are under `training/`. `training/report.json` has the full summary. `training/tools/judge.mjs` reproduces the judging runs:

```sh
node bots/hybrid-gemini/training/tools/judge.mjs . hybrid-gemini,gemini-4-neon,opus-5-5 1300001:1300040 32 /tmp/judge.json
```

## Limitations

1. The margin over `gemini-4-neon` is modest (about 52–55%) and comes mostly from the crossfire map. On foundry it is roughly even to slightly behind, and pillars is mostly draws.
2. Most matches against the parents go the full 60 seconds and are decided on HP, so many end as draws.
3. Per-tick simulation uses more CPU than simple bots, but stays real-time safe at 10 Hz.
4. Not tested against Astra or controllers outside this package.
