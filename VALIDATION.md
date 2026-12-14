# Validation and portability

## Browser and core checks
- 25/25 Node tests passed, including engine behavior, replay determinism, registry discovery, disabled untrained slots, canonical Astra equivalence and engine integrity.
- Human keyboard/mouse play, Watch duel, replays, Focus view and Web Worker benchmarks were tested in Chrome.
- 390px layout has no horizontal overflow; movement controls are desktop keyboard/mouse only.
- No JavaScript runtime exceptions were observed in the browser checks.

## Agent-to-agent ZIP handoff
- ZIP CRC and every packaged checksum verified after both extractions
- New bot scaffolded without editing registry or UI
- Revision snapshot saved
- Real balanced evaluation report created
- Validation promoted draft to ready
- Original bots and disabled Sol slot preserved after repackaging
- Fresh-seed holdout and source freeze command succeeded
- Added bot selectable and active in Watch duel
- Added bot selectable and active in Play against bot; real keyboard movement verified
- Added bot runs in Training lab Web Worker
- Both controller slots and spawn assignments balanced
- No browser runtime exceptions

The temporary test bot was added in a separate extracted workspace, not in the delivered project. It did not represent an Opus invocation. The actual user ZIP contains Astra, Prototype, Baseline, Guard and an untrained Sol slot. Another agent adds its own folder.

## Existing Astra evidence
The original paired-spawn held-out suite (before controller-slot balancing was added) scored 93 wins / 21 losses / 6 draws against Prototype v2: 80.0% score rate, zero controller errors. This is historical evidence under the disclosed protocol, not an Astra-versus-Sol or Astra-versus-Opus result.

Original frozen source SHA256: `1cbf2677f45d6232ac6768a2427b29b23860fe2ad32ac762ac98acd8199b6b53`.

Portable canonical source SHA256: `7843dfeb85c6ea3a9e0557cdc849a2119af55e747748f9f85b255f4d61c8cea2`. Only the relative engine import changed when the controller moved into bots/astra. Tests reproduce the same match outcomes from original and canonical controllers.

New evaluation/holdout commands balance both controller slots and spawn assignments. The browser's small 12-match balanced suite scored 8 wins / 3 losses / 1 draw for Astra against Prototype. Different seeds/protocols must not be silently treated as the same benchmark.

## Honest model status
Astra genuinely ran four revision cycles. Sol's original launch was rejected and no Sol controller was substituted. Opus has not been invoked in this workspace. Imported model labels are provenance declarations, not cryptographic authentication.

## Package checks
The Node-only packer was checked with an independent ZIP reader (CRC test) and every SHA-256 entry in PACKAGE-MANIFEST.json was verified after both test extractions. No install step, external runtime package, model API key or machine-specific path is needed to run the game. Controllers are trusted local JavaScript, not a hostile-code sandbox.

## Tournament extension (v0.3.0)

- 50 automated tests cover the existing game plus bracket construction, byes, two-loss elimination, reset finals, FT3 draws/scoring, cancellation, worker limits/timeouts, seeding and scheduling.
- Brackets were structurally checked for all sizes 2–32 and for 64 entrants; both reset and no-reset outcomes were exercised.
- Two actual practice tournaments had identical complete bracket/round states in sequential (1 worker) and parallel (4 workers) execution.
- Browser and CLI aggregates agreed for the same roster/seed.
- A whole completed FT3 grand final was replayed in the browser, round by round, reproducing its exact winners and frame counts.
- JSON export, cancellation, desktop/mobile layout and zero JavaScript runtime exceptions were verified.
- The practice roster was Astra plus Prototype, Guard and Baseline. At that earlier validation point the additional ZIP had not yet been supplied; those results were practice-only. See the imported-roster verification below.

See `training/tournament-browser-qa.json` and `training/tournament-determinism-qa.json`. Tournament source files were added to the shared integrity lock. Original tank physics and bot sources were not changed.

A final 20-tournament practice batch completed with 0 failures and 0 cancellations using four workers. This was a local reference-roster validation, not a result for the forthcoming seven additional models.

## All-bots archive import (v0.3.1)

- Imported six new controller folders from the user-supplied `agent-arena-all-bots.zip`, yielding seven ready model-labelled bots total, plus three references.
- Existing duplicate files were identical and preserved. Shared physics, tournament code and the engine lock were not replaced by files from the archive.
- All six new controllers passed API, finite-action, determinism and error checks. All runtime source hashes match their uploaded reports and were preserved byte-for-byte.
- Archive instructions and training/publishing scripts were not executed. Model authorship is as declared by the supplied manifests.
- All 50 regression tests passed.
- Each of the seven bots was tested as a watched-duel participant and human opponent in Chrome, with zero controller errors.
- One full seven-model FT3 double-elimination tournament completed in both Node (2 workers) and Chrome (4 workers); complete bracket and round states matched exactly.
- Desktop and mobile views had no horizontal overflow and no JavaScript runtime exceptions.
- The ready `gpt-6-2-sol` controller is separate from the disabled, untrained generic `sol` placeholder.

See `training/all-bots-import-audit.json`, `training/all-bots-browser-qa.json`, and `training/all-models-import-tournament.json`. A single seeded integration tournament is not a general model ranking.

## Hybrid roster import (v0.3.2)

- Imported only the new `hybrid-gemini` and `hybrid-v2` folders (57 files) from the updated user ZIP. Existing bot source, application code, tournament rules and engine lock were preserved.
- Both controllers passed local finite-action, determinism, report-fingerprint, authorship-field consistency and zero-error validation. The supplied model identities and historical performance claims remain agent-declared, not independently authenticated.
- All 50 regression tests and the shared-engine integrity check passed.
- Chrome verified all nine ready model-labelled controllers in watched duels and as human opponents, with zero controller errors.
- The default roster selected all nine; the 16-slot bracket had seven first-round byes. A full FT3 double-elimination tournament completed with four browser workers, zero failures and zero runtime exceptions.
- Desktop and 390px mobile layouts had no horizontal overflow.
- See `training/hybrid-bots-import-audit.json`, `training/nine-bots-browser-qa.json`, and `training/nine-bots-browser-tournament.json`. One seeded integration tournament is not a general model ranking.

## Static GitHub Pages build and media (v0.4.0)

- 54 automated tests pass, including repository-subpath URL resolution, static runtime inclusion, public-report projection and destructive-build-path rejection.
- All shared-engine integrity hashes are unchanged. Every ready bot's runtime source is byte-identical in the static output.
- A static-only HTTP server was tested at `/AI-model-battle/`, with no Node API endpoints. Browser gameplay made zero backend API requests.
- All nine model-labelled bots worked as watched-duel participants and human opponents. Real keyboard movement was checked.
- The training Web Worker completed 12 balanced matches with zero controller errors.
- A complete nine-bot, four-worker FT3 tournament reproduced the exact previously recorded local-server bracket/round states. The grand-final replay was regenerated and played.
- No browser runtime errors, failed application requests or mobile horizontal overflow were observed.
- Recorded a 36-second, 1600×1080, 30 fps H.264 MP4 from the real browser renderer, plus an animated GIF and PNG screenshots. The game uses two deterministic physics steps per recorded gameplay frame; this is frame-stepped capture rather than a real-time screen recorder. The recording is silent.
- See `training/github-pages-browser-qa.json`. Public hosting must also be checked after deployment; local static validation alone does not prove deployment succeeded.
