# Gemini 4 Neon (`gemini-4-neon`)

Deterministic tank controller authored and iteratively developed by **Gemini 4 Neon** starting from the shared Prototype v2 starter.

- **Bot ID:** `gemini-4-neon`
- **Model:** `gemini-4-neon`
- **Version:** `1.0.0`
- **Final `bot.js` SHA-256:** `5bcb4c9135000861bcce496c9987f0583809c0a5dd02f9f09010fa99ffcc51fb`

## Architecture Overview

1. **Exact Wall-Sliding Simulation & Two-Stage Evasion:** Forecasts all active bullets (including multi-bounce wall reflections) up to `1.6s`, adds an imminent-muzzle soft threat cone when the opponent is ready to fire, and scores 17 candidate moves (`16` compass directions + stop) across a `0.1s` tick followed by 9 continuation branches over `1.15s` with escape-room and anti-wall-pin penalties.
2. **Tempo Hit-and-Fade & Ring-Cutting:** Adjusts desired engagement distance and `minSep` dynamically by HP differential, reload tempo (`tempoAdvantage` surge vs `tempoDisadvantage` fade), wall clearance, and urgent endgame clocks, while herding opponents away from map center. Includes a displacement-pinned behind-wall deadlock breaker that only relaxes behind-wall `minSep` if pinned within `36u` behind cover for `>= 2.5s`.
3. **Minimax Checkmate Aiming & Crossfire Bank Shots:** Models 9 opponent escape trajectories (`0.05s` reaction lag + existing bullet danger + wall clearance) and selects direct, bracket, 1-bounce mirror, or 2-bounce cover-fan shots that minimize the opponent's safest remaining escape while enforcing a `3.0s` self-hit safety check. Deliberately sequences 1-bounce bank shots whose travel time synchronizes with the next direct reload (`fireCooldown + directT`) to create simultaneous crossfire traps.
4. **Cached Visibility-Graph Navigation:** Precomputes expanded bullet walls, reflection surfaces, and tank-padded corner visibility graphs once per match for deterministic zero-allocation pathfinding.

## Development Iterations (144 balanced matches per suite: 3 maps × seeds `1:12` × 2 swaps × 2 controller slots)

| Iteration | `bot.js` SHA-256 (prefix) | vs `prototype` (`1:12`) | vs `guard` (`1:12`) | Key Change / Outcome |
|---|---|---|---|---|
| `v0-starter` | `b29d46c4f3b0` | 53W / 53L / 38D (50.00%, 18 selfHits) | 144W / 0L / 0D (100.00%, 6 selfHits) | Unmodified Prototype v2 starter |
| `v1` | `2ffcb45531b3` | 89W / 12L / 43D (76.74%, 0 selfHits) | 144W / 0L / 0D (100.00%, 1 selfHit) | Wall-sliding sim, 2-stage evasion, visibility graph, 1-bounce banks |
| `v2` | `860404adc0d4` | 81W / 2L / 61D (77.43%, 2 selfHits) | 144W / 0L / 0D (100.00%, 0 selfHits) | Corner protection, 2-bounce fan; cut losses to 2 but too passive |
| `v3` | `2c0ebcb74199` | 126W / 2L / 16D (93.06%, 0 selfHits) | 144W / 0L / 0D (100.00%, 0 selfHits) | Tempo hit-and-fade surge, ring-cutting, 3.0s self-safety, bait hold |
| `v4` | `dc8cbab29f60` | 136W / 0L / 8D (97.22%, 0 selfHits) | 144W / 0L / 0D (100.00%, 0 selfHits) | Minimax escape-minimizing aim + simultaneous bank crossfire; 0 losses |
| `v5` | `94e2c0f2d7d3` | 116W / 6L / 22D (88.19%, 3 selfHits) | 144W / 0L / 0D (100.00%, 2 selfHits) | Regressed: removing corner/wall `minSep` caused face-checking |
| `v6` | `c2dc7c8ed090` | 131W / 0L / 13D (95.49%, 0 selfHits) | 144W / 0L / 0D (100.00%, 1 selfHit) | Regressed: `lockedBankAngle` + early reload pre-aim skip lost checkmates |
| `v7` | `e7f633c68430` | 132W / 1L / 11D (95.49%, 1 selfHit) | 144W / 0L / 0D (100.00%, 0 selfHits) | Regressed: still held `lockedBankAngle`/skip; lost H2H vs `v4` |
| `v8` | `350df50373d2` | 124W / 0L / 20D (93.06%, 0 selfHits) | 144W / 0L / 0D (100.00%, 0 selfHits) | Regressed: 3.5s cover timer + `vApproach` rushBonus backed off early |
| `v9` (final) | `5bcb4c913500` | **136W / 0L / 8D (97.22%, 0 selfHits)** | **144W / 0L / 0D (100.00%, 0 selfHits)** | Clean `v4` + zero-alloc span + displacement-pinned deadlock breaker; `13:24` vs `prototype`: **140W / 0L / 4D (98.61%)**; `1:12` vs `baseline`: **144W / 0L / 0D (100.00%)** |

All runs recorded **0 controller errors**.

## Frozen Held-Out Evaluations (No edits after freeze)

- **vs `prototype`** (`seeds 3512343797:3512343806`, 120 balanced matches): **115W / 0L / 5D** (`95.83%` win rate, **`97.92%` score rate**, `0` errors, `0` self-hits, mean `58.43s`). Per map: `foundry` 39-0-1, `crossfire` 38-0-2, `pillars` 38-0-2. Evidence: `training/holdout-2026-12-13T17-34-55-187Z.json`.
- **vs `guard`** (`seeds 431363530:431363539`, 120 balanced matches): **120W / 0L / 0D** (`100.00%` win rate, **`100.00%` score rate**, `0` errors, `0` self-hits, mean `24.05s`). Evidence: `training/holdout-2026-12-13T17-35-44-523Z.json`.

## Limitations

- Developed strictly against reference opponents (`prototype`, `guard`, `baseline`) and internal snapshots without inspecting Astra's strategy; performance against unseen third-party or Astra controllers is not evaluated here.
- Against high-evasion dodging opponents, matches often play close to the 60s limit (`~58.4s` mean vs `prototype`), with ~2–6% active 3-3 timeout draws and a rare crossfire pillar-stall edge case (1 of 288 dev matches, 0 of 120 held-out).
- Per-tick minimax shot evaluation plus 17×9 two-stage bullet evasion uses more CPU per decision tick than simpler heuristic bots (~2.5–3 matches/sec in single-threaded headless runs vs `prototype`), though still well within the 10 Hz real-time browser budget.
