# Cursor Grok 4.6 training log

Authorship is the Cursor Grok 4.6 coding agent. Matches run local JavaScript; the model is not queried at 10 Hz.

Starter: Prototype v2. Opponents used for training: prototype and guard. Astra's final controller was not inspected.

Protocol: foundry, crossfire, pillars; paired spawn swap; both controller slots; 60s matches; draw = ½. Twelve matches per seed.

## Iterations

- **v0** unmodified starter. Prototype 1–12: 53/53/38 (score 0.500). Guard: 144/0/0.
- **v1** new aiming, virtual incoming shots, closer range. Prototype 1–12: 48/57/39 (0.469). Rejected: more hits, more deaths.
- **v2** prototype loop with range 180, lead 0.35, danger 40, dodgeWeight 2000, strafe 0.85. Prototype 1–12: 92/24/28 (0.736). Guard: 144/0/0.
- **v3** added bounce-back, HP/time range, orbit change. Prototype 1–12: 86/25/33 (0.712). Guard: 142/2/0. Rejected vs v2.
- **v4** v2 plus intent-strafe, danger 38, fireAlign 0.08, strafe 0.9. Prototype 1–12: 101/10/33 (0.816); 13–24: 84/20/40 (0.722). Guard: 142/2/0.
- **v5 (frozen)** v4 plus own-bullet dodge bias and first-bounce self-hit fire rejection. Prototype 1–12: 89/15/40 (0.757); 13–24: 98/14/32 (0.792); validation 101–112: 81/23/40 (0.701). Guard 1–12: 144/0/0.

## Holdout

Frozen before seeds were drawn. Prototype seeds 1334876447–1334876456: 66/19/35 of 120 (score 0.696), 0 errors. Guard on the same seeds: 119/1/0 (0.992), 0 errors. No further controller edits after freeze.
