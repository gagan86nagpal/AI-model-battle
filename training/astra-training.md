# Astra controller training

## Scope and provenance
Genuine gpt-6-astra code-level refinement, not neural model-weight training. The shared prototype-v2 supplied the visibility-graph routing, interception and ricochet-forecast scaffolding. Astra authored/refined these candidate configurations, implemented the bank-shot experiment, evaluated failures, and selected the final controller. This is not an independently invented engine or a live model call during gameplay. Sol access was blocked and no named-model duel has run.

## Frozen candidate
- Controller: src/bots/astra.js
- Metadata: Astra / Pursuit, gpt-6-astra, version1.0.0
- SHA-256: 1cbf2677f45d6232ac6768a2427b29b23860fe2ad32ac762ac98acd8199b6b53
- Selected behavior: astra-v2c; the final file only changes metadata and documentation.
- Status: Astra candidate — holdout pending. No seed >=10000 was used by this agent.

## Protocol
All matches use unchanged engine rules, 60 Hz physics and10 Hz controller actions. Training seeds1–24; preliminary cycle1/2 comparisons use1–8. Validation101–112 was run once after candidate selection and freezing. Foundry, crossfire and pillars each use both paired spawn positions. Matches last up to60 simulated seconds. Score counts a draw as half a win. All candidates are deterministic, use only observations and controller ID, and contain no seed table or opponent identity check.

## Iteration evidence
Four substantive development cycles; nine revision snapshots and ten prototype comparison result files.

| Candidate | Seeds | W/L/D | Score | Self-hits |
|---|---|---|---|---|
| astra-v1 | 1–8 | 13/28/7 | 34.38% | 8 |
| astra-v2a | 1–8 | 15/20/13 | 44.79% | 13 |
| astra-v2b | 1–8 | 22/19/7 | 53.13% | 10 |
| astra-v2c | 1–8 | 44/2/2 | 93.75% | 5 |
| astra-v2d | 1–8 | 16/25/7 | 40.63% | 10 |
| astra-v3 | 1–24 | 111/22/11 | 80.90% | 26 |
| astra-v2c | 1–24 | 120/13/11 | 87.15% | 16 |
| astra-v4a | 1–24 | 61/82/1 | 42.71% | 7 |
| astra-v4b | 1–24 | 101/41/2 | 70.83% | 12 |
| astra-v4c | 1–24 | 76/66/2 | 53.47% | 10 |

Cycle1 aggressive pursuit with high lead was rejected. Cycle2 tested narrower collision margins and different spacing/aim combinations; low-lead close pursuit with a36-pixel danger corridor won. Cycle3 added reflected-target single-bank candidates, verified against actual wall geometry, with near-return rejection. It performed worse and increased self-hits, so production does not fire intentional bank shots. Cycle4 compared still closer spacing and larger own-bullet margins; all underperformed v2c. No validation-driven tuning followed.

## Final validation
| Opponent | Matches | W/L/D | Score | Self-hits | Errors |
|---|---:|---|---:|---:|---:|
| Prototype v2 | 72 | 59/12/1 | 82.64% | 3 | 0 |
| Guard | 72 | 71/1/0 | 98.61% | 1 | 0 |
| Baseline | 72 | 72/0/0 | 100.00% | 0 | 0 |

Additional final-vs-Guard training:141 wins /3 losses /0 draws across144 matches. Weak reference victories alone were not used to establish strength: final selection was against prototype-v2.

## Losing-match inspection
training/astra-loss-investigation.json preserves all13 v2c training losses and full hit-event positions/actions for the first five. Examples: foundry seed3 swapped lost by three opponent hits at8.45,23.65 and36.08 seconds; foundry seed18 normal had two opponent hits then a fatal self-ricochet at32.62 seconds; seed18 swapped suffered an opponent hit at20.13 seconds and self-hit at20.42 seconds near the top edge. Thus remaining failures include both enemy fire and self-return near constrained geometry, not just lack of damage output. The final-cycle larger own-projectile safety margins reduced self-hits but hurt overall score, and were rejected.

## Reproduction
Run from project root:

```sh
node scripts/evaluate.mjs --candidate astra-v2c --opponent prototype-v2 --seeds 1:24 --maps foundry,crossfire,pillars --out training/astra-v2c-full-vs-prototype.json
node scripts/evaluate.mjs --candidate astra --opponent prototype-v2 --seeds 101:112 --maps foundry,crossfire,pillars --suite validation --out training/astra-validation-prototype.json
node scripts/evaluate.mjs --candidate astra --opponent guard --seeds 101:112 --maps foundry,crossfire,pillars --suite validation --out training/astra-validation-guard.json
node scripts/evaluate.mjs --candidate astra --opponent baseline --seeds 101:112 --maps foundry,crossfire,pillars --suite validation --out training/astra-validation-baseline.json
npm test
shasum -a 256 src/bots/astra.js
```

Per-experiment result JSON and source hashes are recorded in astra-report.json. Each revision is a self-contained static module.

## Checks and limitations
- npm test:14 passed,0 failed. Repeating a final-controller match with identical seed7/foundry/swapped produced byte-identical summarized outcomes (true).
- All evaluation suites reported zero controller errors.
- Finite24-direction search plus stationary action, short ricochet forecasts and periodically refreshed small visibility graph keep work bounded. Parent measures decision latency separately.
- Motion prediction assumes a constant command over the danger horizon; wall sliding and future enemy decisions are not fully simulated.
- Intentional bank-shot offense is absent because its measured performance was worse. Bounce-aware defense remains enabled.
- Strong validation against these references is not evidence of general superiority or results against an unbuilt Sol bot.
- Parent owns unseen holdout results; this document contains validation only.
