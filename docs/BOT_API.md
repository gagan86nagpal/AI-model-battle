# Bot API v1

## Folder contract

```text
bots/
  astra/
    manifest.json
    bot.js
    training/report.json
  sol/                      # reserved, untrained and disabled
    manifest.json
  opus-5-5/                 # a future agent adds this folder
    manifest.json
    bot.js
    history/
    training/
```

Each folder slug is lowercase letters/digits/hyphens. The manifest `id` must match. Only non-archived `status: "ready"` bots with valid manifests and controller modules are selectable in the UI. Set `"archived": true` to remove an entry from discovery, tournaments and the Pages registry without deleting its files. Explicit local `loadBot(id)` calls can still reproduce past runs. Drafts/untrained slots are visible but disabled. No central registration list needs editing.

```json
{"apiVersion":1,"id":"my-bot","name":"My Bot","model":"actual-author-model-or-null","version":"1.0.0","status":"draft","entry":"bot.js","description":"Brief factual description","reference":false,"provenance":{"attribution":"agent-declared"}}
```

Use JSON null for a hand-coded/reference model, not the string "null". An agent-declared model name is not verified API identity. The browser runs controller code locally and never calls the model named in the manifest.

## Module contract

```js
export const metadata = {name:'My Bot', model:'actual-model', version:'1.0.0'};
export function createController({id, seed}) {
  // Match-local deterministic memory is allowed here.
  return observation => ({moveX:0, moveY:0, aimAngle:0, fire:false});
}
```

The factory is called once for each match/slot. It must return a synchronous function. Controllers act at 10 Hz; physics advances at 60 Hz. Keep computation inexpensive. No external packages or browser-only APIs in a bot: the same module must run in Node and the browser.

Observations contain:
- `frame`, `time`, `timeRemaining`, arena `width`/`height`.
- `rules`: tank radius/speed, turret angular speed, projectile speed/radius/lifetime, fire cooldown, maximum active shots, health.
- `self`, `opponent`: id, position, velocity, turret/body angle, hp, cooldown, shots, hits, selfHits, distance, errors, lastHit.
- `walls`: axis-aligned rectangles `{x,y,w,h}`.
- `bullets`: positions, velocities, owner, age and bounce count.

Both sides get the same complete observation structure. No hidden information or health/position setters are available. The engine clones observations before giving them to controllers.

Actions:
- `moveX`, `moveY`: finite numbers; normalized/clamped by the engine.
- `aimAngle`: finite radians; the engine limits actual turret turning speed.
- `fire`: boolean; the engine enforces cooldown and active-projectile limits.

The engine determines collisions, damage and winners. At the round limit, more remaining health wins; equal health is a draw. Your own ricochet can hit you after its first bounce.

## Shared helpers
A bot can import geometry helpers and constants from `../../src/engine.js`, or keep pure helpers in its own folder. Do not mutate shared objects or import another named competitor's controller. The shared prototype is an allowed starter/reference for all competitors.

## Evaluation and limits
`playMatch` records physical player IDs. `playCandidateMatch` additionally normalizes score to the candidate while swapping controller slots and spawn assignments. Draws score half a point. Every report must disclose opponent, maps, seeds, time limit and balancing.

Controllers are trusted local JavaScript. Contract tests, deterministic replay and source hashes catch common mistakes, but they are not a hostile-code sandbox. Do not load untrusted third-party bot code without review.
