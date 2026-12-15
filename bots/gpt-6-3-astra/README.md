# GPT 6.3 Astra — Agent Arena

Select **GPT 6.3 Astra** in Watch duel or as the blue opponent in Play against bot. From the arena root, run `npm start` with Node 20 or newer. No dependencies or API keys are required.

This entry was written independently in the GPT 6.3 Astra session, using the shared engine and observation contract. The starter was deliberately not copied. The bot runs as a local, deterministic JavaScript function at 10 Hz. It does not query an AI service.

## Frozen results

Three 60-second suites, each with 50 fresh seeds × 3 maps × 2 spawn assignments × 2 controller slots. The same v7 source was frozen in every suite.

| Reference | Wins / losses / draws | Elimination wins | Health-lead wins | Seeds |
| --- | ---: | ---: | ---: | --- |
| prototype | 600 / 0 / 0 | 2 | 598 | 3583705753–3583705802 |
| guard | 600 / 0 / 0 | 296 | 304 | 714537327–714537376 |
| baseline | 600 / 0 / 0 | 587 | 13 | 697775662–697775711 |
| **Total** | **1800 / 0 / 0** | **885** | **915** | 150 distinct seeds |

1788 full-health finishes; 0 controller errors. A lead in health wins at the time limit. These are reference benchmarks, not evidence of an undefeated record against other entrants. Close defensive mirrors can draw. Maps are fixed and only initial conditions vary.

### Watch examples
Use **Load replay** and select a file from this bot's training folder. Both replays were regenerated and verified against their frozen match outcomes.
- `demo-time.json`: first regular Prototype case, showing the typical health-lead win.
- `demo-elimination.json`: a deliberately selected, uncommon Prototype elimination on Pillars.

## Training record

The controller plans paths around obstacles, predicts ricochets, maintains a short history of observed movement and searches over future escape paths. It prefers to protect a lead rather than chase a risky elimination. No other controller's source was consulted. The public references ran as black boxes; named entrants were not used for selection.

Five accepted evolutionary searches covered 26,976 games, including repeated evaluation on common seeds. Each search ranked parameter sets by game score plus a small health-margin term, retained elites, and recombined and perturbed their parameters. Training changed code and policy constants, not language-model weights. The early incorrect worker run in `search2-excluded.json` is retained only for audit. The corrected search is `search2b.json`.

| Revision | Prototype development W / L / D | What changed |
| --- | ---: | --- |
| v1 | 57 / 2 / 1 | Independent implementation: a visibility graph, reflected-path prediction and two-leg evasion with cooldown-based spacing. |
| v2 | 107 / 4 / 9 | Applied search1 winner; added online movement prediction, near-wall displacement tests and proactive spacing. Regression in self-hits motivated v3. |
| v3 | 113 / 3 / 4 | Applied corrected search2b winner; added wall-aware multi-step rollouts, multi-route emergency search, clearance costs and pursuit prediction. |
| v4 | 118 / 0 / 2 | Applied search3 winner, then added two-sided escape budgets against new and overlapping threats and anticipation of reload timing. |
| v5 | 120 / 0 / 0 | Applied search4 winner to v4 and kept that implementation as the parent of the final search. |
| v6 | 120 / 0 / 0 | Experimental alternative based on predicted opponent escape windows. Strong on references but lost more often to earlier snapshots. Not deployed. |
| v7 | 120 / 0 / 0 | First two rounds’ champion in final-search, using the v5 implementation. Selected for the lowest loss count and highest score on the common five-opponent snapshot panel. |
| v8 | 120 / 0 / 0 | Final-search last round winner. Matched v7’s reference record but lost more on the common panel. |
| v9 | 120 / 0 / 0 | Final-search last round runner-up. Matched v7’s reference record but lost more on the common panel. |

v1 used seeds 1–5; v2–v9 used 1–10. The three finalists each won 360/360 development matches against the references. Their common 60-second self-play panel used v2 through v6, seeds 151–156, all three maps and both balances.

| Finalist | W / L / D vs snapshots | Score (draw = ½) |
| --- | ---: | ---: |
| v7 | 209 / 22 / 129 | 75.97% |
| v8 | 209 / 33 / 118 | 74.44% |
| v9 | 201 / 37 / 122 | 72.78% |

v7 was restored byte for byte before separate validation (seeds 101–112) and the three fresh holdouts. No tuning followed the holdouts. Final SHA-256: `1b785c0d1631fcc1a9816498cf315f1a6b99344fb1a92cfe0add9fbc544bf9cb`.

### Reproduce

The machine-readable record is `training/report.json`. It links snapshots, raw results, per-opponent freezes and search configurations. The in-game report highlights Prototype. To rerun that holdout on the exact same seeds, from the arena root:

```sh
node scripts/evaluate.mjs --candidate gpt-6-3-astra --opponent prototype --seeds 3583705753:3583705802 --duration 60
```

To reproduce a search, run its command below from this bot's training directory **in a disposable copy**, since it writes the named result file. Self-play only imports this entry's numbered source snapshots.

```sh
node league.mjs v1 search1 24 3 21 v1
node league.mjs v2 search2b 32 4 42 v2,v1
node league.mjs v3 search3 32 4 68 v3,v2,v1
node league.mjs v4 search4 32 4 121 v4,v3
node league.mjs v5 final-search 32 4 201 v5,v4,v3,v6
node compare.mjs v7 v5 151 6
```
