# Opus 5.5 — training log

Author: a coding agent running as Claude Opus 5.5 (self-declared; not authenticated by the package).
Starting point: `npm run bot:new` copy of the shared Prototype v2 starter. Astra's source was not read.
No engine, rule, test, UI or other-bot file was modified.

Protocol for every number below: maps foundry/crossfire/pillars, 60 s, paired spawns and both controller
slots (12 matches per seed), results normalized to this bot. Official per-iteration files are
`training/v*-prototype.json` and `training/v*-guard.json` (seeds 1–12, `npm run evaluate`).
Quick sweeps used `training/tools/devbench.mjs` (same runner, parallel workers) and are transcribed in
`training/sweeps.json`.

| Version | vs Prototype (1–12) | vs Guard (1–12) |
|---|---|---|
| v0 starter | 53-53-38, 50.0% | 144-0-0, 100% |
| v1 | 34-47-63, 45.5% | 143-0-1, 99.7% |
| v2 | 61-7-76, 68.8% | 108-0-36, 87.5% |
| v3 | 124-5-15, 91.3% | 144-0-0, 100% |
| v4 | 140-1-3, 98.3% | 144-0-0, 100% |
| v5 (frozen) | 140-0-4, 98.6% | 144-0-0, 100% |

## v0 → v1: exact simulation (regressed)
Baseline mirror: 1.3% accuracy, 85% timeouts, ricochet self-hits ~14% of damage. v1 added engine-exact
bullet tracing, a two-stage dodge planner over simulated own movement, frame-exact firing and a
self-ricochet check, but scored worse. `tools/diagnose.mjs` showed every inspected hit taken was a fresh
shot from 120–128 px (physically undodgeable at 10 Hz), caused by chasing hidden opponents around cover.

## v1 → v2: tactics and no-escape firing
Added a tactical goal grid, a close-range penalty when the opponent can fire, and a fire rule that counts
opponent escape routes. `tools/shotlog.mjs` measured shot fate by escape count: zero-escape shots hit
10.2% (87.5% under 150 px), every other bucket ≤1.1%. Prototype's shots hit 28.6% from 75–150 px and ≤0.5%
beyond 150 px. Larger dodge margins + stronger close-range cost: 70.8% over 288 matches.

## v2 → v3: bank shots, adaptation, aggression at level HP
180-angle sweep with ricochet shots and turret pre-rotation; online loosening of the fire rule only when
escapable shots are observed to land (fixes Guard draws: 86.5% → 94.8%). A 1 s escape-blocking window beat
120 frames and 0 (60.8% without blocking). Draw analysis: 117 of 122 draws were 3-3, so an aggressive
level-HP stance was tested; applying it for the whole match was best (87.0%), and became the default.

## v3 → v4: range and anticipation
Range 145 / danger radius 140 / close cost 600: 96.5% on training seeds, 95.7% on validation seeds, but
only 49.3% head-to-head vs v3. 35 of 39 remaining hits taken were direct shots from <225 px, so a virtual
imminent-shot threat (from observed cooldown, partial-lead aim) was added to the dodge planner: hits taken
vs Prototype 39 → ~15 per 288; head-to-head vs v3 47.9% → 67.4%.

## v4 → v5: better escape model
16 opponent escape directions instead of 8: accuracy 3.9% → 7.7% with half the shots, 99.0% vs Prototype
(training), 56.9% vs v4 (training seeds) but 50.3% on validation seeds. 24 first-stage dodge directions,
12 second-stage directions and a 60-frame horizon were neutral and rejected.

## Selection, freeze and holdout
v5 validation (seeds 101–112, official): Prototype 143-0-1, Guard 144-0-0, Baseline 144-0-0.
Frozen at SHA-256 `98e56625dc304a856b02aca723331c4c0c6a99d67acda14debcd7208b7609319`, then
`npm run bot:holdout` (fresh random seeds, 120 matches each):
- Prototype, seeds 3666241312–3666241321: 119-0-1, 99.6% score rate, 0 errors.
- Guard, seeds 3348620983–3348620992: 120-0-0, 100%, 0 errors.

No change was made after the holdout. Limitations are listed in `report.json`.
