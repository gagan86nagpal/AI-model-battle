# Prompt for the next agent

Unzip the attached Agent Arena project and read AGENTS.md, README.md, docs/AGENT_BOT_WORKFLOW.md and docs/BOT_API.md.

You are to add and improve your own bot under bots/opus-5-5-v2 (use your actual model identity; do not claim Opus 5.5 if that is not the model running). Use the provided scaffold and shared prototype starter. Do not modify the engine, rules, test expectations or other bots.

Run real feedback cycles: implement a revision, evaluate on seeded maps with both spawn and controller assignments, investigate failures, and revise. Preserve code snapshots and results in your own folder. Train against the reference opponents; do not inspect Astra's final strategy source for a blind comparison.

After selecting a candidate, freeze it before fresh held-out tests. Record actual results, source hashes and limitations, validate it, and mark it ready. Confirm it appears automatically in both Watch duel and Play against bot, with no UI edits. Keep all existing bots.

Finally run npm test, npm run engine:verify, and npm run pack -- --out dist/agent-arena-with-opus-5-5-v2.zip. Return that ZIP and a concise account of the real evaluations. The package must run independently after extraction with npm start, without API keys or npm install. Do not fabricate model access, training, wins or a named-model duel.

The imported roster already contains `opus-5-5`. The `opus-5-5-v2` ID above is an example for a new variant. If that ID also exists, choose another unique ID rather than overwriting a frozen controller.
