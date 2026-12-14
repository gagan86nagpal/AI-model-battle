# GPT 6.2 Sol — training log

The runnable controller started as the scaffolded, unmodified Prototype v2
policy (`v0`). `../history/` contains each tested `bot.js` and its SHA-256.
`report.json` indexes the complete per-match results, validation sets, and
fresh held-out suites. Every benchmark includes all three maps, both spawn
assignments, both controller slots, and a 60-second limit. Draws count half.

- **v0–v1:** In the seed 1 Foundry `v0` loss, 59 shots landed no hits and a
  single late hit changed the result. Accounting for the muzzle and walls in
  `v1` reduced self-hits but did not solve low accuracy against Prototype.
- **v2:** Close pressure improved hit frequency but exposed the tank to
  short-flight replies. Prototype won 216 of the 288 development matches.
- **v3–v4:** Earlier, wall-aware dodging improved survivability. Using cover
  when ahead and pressing when behind improved the score again, with most
  Prototype matches still reaching the time limit.
- **v5:** Single-bank shots and short self-return checks did not pay off
  overall. Crossfire and Pillars regressed, so `v6` dropped the experiment.
- **v6–v7:** Approaching during cooldown windows helped at midrange. Two
  `v6` Foundry losses involved self-ricochets about 5.45 and 2.07 seconds old;
  refusing only quick returns would not address those cases. Earlier evasion
  of existing projectiles in `v7` reduced development self-hits against
  Prototype from 25 to 11 and raised its score rate from 69.62% to 71.88%.

The selected `v7` source was validated on seeds 101–112, then frozen before
the fresh suites. No strategy changes were made after freezing. Development
results share seeds and were used for selection. The holdouts test unseen
spawns on familiar maps against the same references, not unseen opponents or
human players. No Astra strategy was inspected or named-model duel run.

To reproduce a sampled development loss or verify/rebuild the report from
the packaged evidence, run from the project root:

```sh
node bots/gpt-6-2-sol/training/inspect.mjs v6 prototype trace 4
node bots/gpt-6-2-sol/training/publish.mjs v7
```
