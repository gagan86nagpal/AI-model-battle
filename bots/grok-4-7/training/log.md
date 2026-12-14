# Grok 4.7 training log

Authoring model: Grok 4.7. The controller is local deterministic JavaScript. No model API was called during matches.

Protocol for every counted match: maps foundry, crossfire, and pillars; both spawn swaps; both controller slots; 60 seconds. Score rate counts a draw as half. Results are normalized so the candidate is side 0.

## v1 — escape solver and ambush

Replaced the shared starter with pathing, close-range ambush, and a multi-angle escape check. Official files: `v1-prototype.json`, `v1-guard.json`. Seeds 1–6 (72 matches).

| Opponent | W | L | D | Score rate | Errors |
| --- | --- | --- | --- | --- | --- |
| Prototype | 13 | 55 | 4 | 0.208 | 0 |
| Guard | 55 | 14 | 3 | 0.785 | 0 |

Accuracy vs Prototype was 0.037 (56 hits / 1520 shots) with 31 self-hits. The dodge was weaker than the starter, and the solver fired shots Prototype could step around.

## v2 — offset aim and banks

Kept a Prototype-style dodge and added pre-dodge, aim offsets, and bank shots. Smoke test only, seeds 1–3 (36 matches). Per-match rows were not saved; aggregates are in `v2-smoke-summary.json`.

| Opponent | W | L | D | Score rate | Errors |
| --- | --- | --- | --- | --- | --- |
| Prototype | 7 | 24 | 5 | 0.264 | 0 |
| Guard | 36 | 0 | 0 | 1.000 | 0 |

Vs Prototype this sprayed (1979 shots, 23 hits, 21 self-hits). Rejected.

## Search on the starter

A faithful starter clone scored 0.500 vs Prototype on seeds 1–6 (23/23/26) and on seeds 1–8 (33/33/30). Prototype vs Guard on seeds 1–4 was 48/0/0.

One-change trials vs Prototype, seeds 1–8 (96 matches), score rate:

| Change | Score | W-L-D | Hits taken |
| --- | --- | --- | --- |
| Open-ground penalty 1.4 / 78px | 0.656 | 43-13-40 | 74 / 36 |
| Open-ground penalty 2.2 / 84px | 0.630 | 38-13-45 | 61 / 38 |
| Open-ground penalty 3.0 / 84px | 0.708 | 51-11-34 | 70 / 20 |
| Penalty 2.2 / 84px, strafe period faster | 0.672 | 47-14-35 | 73 / 33 |
| Penalty 2.2 / 84px, late push | 0.677 | 48-14-34 | 67 / 38 |
| Wider dodge only | 0.453 | 29-38-29 | 77 / 104 |
| Wall-simulated dodge only | 0.500 | 34-34-28 | 68 / 86 |
| Preferred range 150 | 0.354 | 23-44-5 | 83 / 128 |
| Lead 0.9 only | 0.347 | 8-30-34 | 25 / 60 |

Hits in starter-vs-starter play landed at a mean distance of about 194px, and 82 of 129 hits were within 50px of a wall. Staying in open ground cut damage taken. Closing range, raising lead, and the wide dodge all lost on this set.

## Selection check, seeds 101–112

These seeds were not used to invent the penalty. They were used to choose among the stronger development settings. 144 matches each.

| Config | Vs Prototype | Vs Guard |
| --- | --- | --- |
| 2.2 / 84px | 66/17/61, score 0.670 | (dev seeds 1–6: 71/0/1) |
| 3.0 / 84px | 63/23/58, score 0.639 | 141/0/3, score 0.990 |
| 2.2 / 84px + late push | 69/21/54, score 0.667 | not the selected bot |
| 1.4 / 78px | 52/32/60, score 0.569 | not selected |

Selected **clearance weight 2.2, minimum 84px**, with the starter's aim, lead, range, and dodge otherwise unchanged. The 3.0 weight looked best on seeds 1–8 and worse on 101–112, so it was not kept.

Official evaluator files: `v4-prototype-dev.json` (seeds 1–12: 53/22/69, score 0.608), `v4-prototype-validation.json` (66/17/61, score 0.670), `v4-guard-dev.json` (143/0/1, score 0.997), `v4-guard-validation.json` (141/0/3, score 0.990). Zero controller errors.

## Frozen holdouts

Source was frozen before these runs and was not edited afterward.

| Opponent | Seeds | W | L | D | Score rate | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| Prototype | 36987089–36987098 | 44 | 17 | 59 | 0.6125 | 0 |
| Guard | 1083431439–1083431448 | 119 | 0 | 1 | 0.9958 | 0 |

Prototype holdout by map (40 matches each): foundry 15/6/19, crossfire 15/6/19, pillars 14/5/21.

## Limitations

- Against Prototype, most matches are draws. The holdout score rate is 61.3%, not a sweep.
- Accuracy against Prototype stays near 1%. The edge is fewer hits taken, not a better hit rate.
- Guard is a weaker reference. A near-sweep there does not say the bot is strong in general.
- No match was played against Astra or Sol. This is not a named-model duel.
- The model name records authorship. Matches do not call a model API.
