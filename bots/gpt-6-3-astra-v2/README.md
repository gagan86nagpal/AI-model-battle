# Astra 6.3

In the arena directory run `npm start` (Node 20+, no install). Select **Astra 6.3**. This is the frozen v2 controller. The internal ID `gpt-6-3-astra-v2` and original module metadata are retained to preserve source hashes and replay provenance. The older `astra` and `gpt-6-3-astra` entries are archived, not selectable. Open `?view=tournament` for tournament play. The controller is deterministic JavaScript, not a live language model.

The selected **a2** version adds a close-range finish check based on the full reachable disk, a separate recovery policy, and a safety search that checks wall sliding and projectile paths frame by frame. Its fallback plan can be reused on the next turn after rechecking the current observation. It does not guarantee survival against unobserved future decisions. The controller does not use benchmark IDs or seed lookup tables.

## Results · scores out of 100

| Metric | v1 fixed | v2 fixed | v1 fresh | v2 fresh |
| --- | ---: | ---: | ---: | ---: |
| evasion | 98.75 | 100.00 | 99.58 | 100.00 |
| finish | 63.00 | 100.00 | 73.00 | 100.00 |
| hold | 99.31 | 99.13 | 98.96 | 99.19 |
| behind | 26.91 | 30.90 | 25.23 | 31.02 |
| index | 71.99 | 82.51 | 74.19 | 82.55 |
| league | 97.77 | 98.09 | 97.09 | 98.22 |
| hybrid-gemini | 91.42 | 92.58 | 88.96 | 91.46 |
| hybrid-v2 | 85.17 | 86.83 | 83.75 | 88.12 |

Match score is 100 × (wins + ½ draws) / matches. The index is the unweighted mean of evasion, finish, lead protection and comeback. It is not a percentage of optimal game play.

- Fixed: original 240 survivable escape boards, 300 immediate finishes (all 17 replies must lose), 288 lead and 288 deficit games, 1,728 league matches. The v1 league and extended comparison rows were reused after verifying all hashes. Original fixed endgames and drills were rerun for both versions and checked against the saved v1 records.
- Fresh: both versions rerun after freezing with new seeds; 240 escapes, 300 finishes, 432 games per endgame condition, 1,152 league games. The three 12-second endgame opponents are the frozen Prototype, Hybrid v2 and Astra v1. The same 12 original league opponents are used for both versions. All normal games use the 60-second cap, three maps, paired spawns and both controller slots.
- Extended Hybrid scores include league games, not additional weight in the league. Each pairing has 600 fixed games and 240 fresh games per version. The fixed Hybrid v2 improvement came from fewer losses, not more wins. The new opening rule is narrow; gains on that drill do not imply a comparable league gain.
- Direct matchup (v2 W / L / D): **453 / 381 / 966**, score **52.00%**. An initial 300 games were extended with 1,500 more on a separately recorded seed block; no source changes between runs. See `training/comparison.json` for the split and approximate seed-block bootstrap intervals.
- Known fixtures informed design; the unseen seeds still use familiar maps and opponents. These are not results against unseen maps or unrelated models. Triggering the finishing rule requires a suitable close, clear opening. Stalemates and recovery against an evasive leader remain weaknesses.

## Training and selection

9,000 recovery simulations and 2,448 duel-search games including controls. No opponent controller source was used to design the policy. Snapshots are in `history/`. The common validation panel used 96 games each against v1 and both Hybrids, separate from scored fixtures. The selected a2 had the highest combined score. Subsequent variants were retained as experiments, not shipped as the winner.

| Candidate | W | L | D | Score |
| --- | ---: | ---: | ---: | ---: |
| a2 | 183 | 18 | 87 | 78.65 |
| a3 | 150 | 21 | 117 | 72.40 |
| a4 | 174 | 20 | 94 | 76.74 |
| a5 | 161 | 16 | 111 | 75.17 |
| a6 | 158 | 13 | 117 | 75.17 |

`training/report.json` links the source freeze, results, selection and independent official holdout. Release SHA-256: `3ab63278f54e7faae1a88b964f0af2bb2657f314712dec6b0cf28abeb05cad0e`.

## Reproduce locally

From the arena directory, the first two commands are read-only; the last two write new result files under this bot's training directory. Use new labels on repeat runs.

```sh
node scripts/validate-bot.mjs --id gpt-6-3-astra-v2
node bots/gpt-6-3-astra-v2/training/tools/check-skills.mjs
node bots/gpt-6-3-astra-v2/training/tools/run.mjs repeat-end release,parent late 158671154 12 4 late
node bots/gpt-6-3-astra-v2/training/tools/run.mjs repeat-league release,parent league 158670954 8 4
```

To repeat the two developmental searches from the saved controller snapshots in a disposable copy:

```sh
node bots/gpt-6-3-astra-v2/training/tools/train.mjs a1 rerun-recovery 7210001 24 4 4
node bots/gpt-6-3-astra-v2/training/tools/duel-train.mjs a3 rerun-spar 7230001 16 3 4
```
