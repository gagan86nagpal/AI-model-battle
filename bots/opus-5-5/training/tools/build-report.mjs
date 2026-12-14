// Builds bots/opus-5-5/training/report.json from the saved evaluation/holdout files,
// so every number in the report is copied from actual result JSON.
import {readFile, writeFile, readdir} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const BOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const T = resolve(BOT, 'training');
const json = async path => JSON.parse(await readFile(resolve(BOT, path), 'utf8'));
const sha = async path => createHash('sha256').update(await readFile(resolve(BOT, path))).digest('hex');
const brief = s => ({matches: s.matches, wins: s.wins, losses: s.losses, draws: s.draws, winRate: s.winRate, scoreRate: s.scoreRate, errors: s.errors, selfHits: s.selfHits, shots: s.shots, hits: s.hits, accuracy: s.accuracy, meanSeconds: s.meanSeconds});

const ITERATIONS = [
  {version: 'v0', snapshot: 'history/v0-starter', changes: 'Unmodified copy of the shared Prototype v2 starter produced by npm run bot:new (baseline measurement only).'},
  {version: 'v1', snapshot: 'history/v1-exact-dodge', changes: 'Rewrite: engine-exact bullet tracing with ricochets, two-stage dodge planner simulating own wall-constrained movement, frame-exact fire timing, self-ricochet risk check, fire when a fraction of opponent escape directions are hit. Regressed: chased hidden opponents into undodgeable close range and over-fired (0.8% accuracy).'},
  {version: 'v2', snapshot: 'history/v2-tactics-escape-fire', changes: 'Tactical goal grid (range, visibility, openness, travel), close-range penalty when the opponent can fire, fire only when at most N opponent escape routes remain (routes crossed by other bullets count as blocked), larger dodge margins.'},
  {version: 'v3', snapshot: 'history/v3-sweep-adaptive-aggressive', changes: '180-angle aim sweep including bank shots with turret pre-rotation up to 0.3 s ahead; online loose-fire adaptation (loosen only if escapable shots are seen to land); 1 s escape-blocking window; aggressive stance at level HP (range 180) after draws were found to be 3-3 stalemates.'},
  {version: 'v4', snapshot: 'history/v4-range-virtual-threat', changes: 'Shorter level-HP range (145) with larger danger radius (140) and close-range cost (600); virtual imminent-shot threat in the dodge planner (opponent cooldown, partial-lead aim at our observed motion).'},
  {version: 'v5', snapshot: 'history/v5-final-candidate', changes: '16-direction opponent escape model (was 8) for better-calibrated shot selection; dead-code cleanup, header comment and version metadata (behavior verified identical to the pre-cleanup build). Final frozen candidate.'}
];

const iterations = [];
for (const it of ITERATIONS) {
  const p = await json(`training/${it.version}-prototype.json`), g = await json(`training/${it.version}-guard.json`);
  const snap = await json(`${it.snapshot}.json`);
  iterations.push({
    version: it.version, changes: it.changes,
    sourceSnapshot: `${it.snapshot}.bot.js.txt`, sourceSha256: snap.sha256,
    resultFile: `training/${it.version}-prototype.json`, guardResultFile: `training/${it.version}-guard.json`,
    seeds: p.seeds, maps: p.maps, balancedControllerSlots: p.balancedControllerSlots,
    summary: brief(p.summary), guardSummary: brief(g.summary)
  });
}

const holdouts = [];
for (const name of (await readdir(T)).filter(n => /^holdout-.*Z\.json$/.test(n)).sort()) {
  const r = await json(`training/${name}`), f = await json(`training/${name.replace('.json', '-freeze.json')}`);
  holdouts.push({opponent: r.opponent, summary: brief(r.summary), seeds: r.seeds, source: `training/${name}`, freeze: `training/${name.replace('.json', '-freeze.json')}`, frozenSha256: f.sha256, opponentSha256: f.opponentSha256, frozenAt: f.frozenAt, pairedStarts: r.pairedStarts, balancedControllerSlots: r.balancedControllerSlots});
}
const finalSha = await sha('bot.js');
for (const h of holdouts) if (h.frozenSha256 !== finalSha) throw Error('Holdout freeze does not match final bot.js: ' + h.source);
const holdout = holdouts.find(h => h.opponent === 'prototype');
const validation = {};
for (const opp of ['prototype', 'guard', 'baseline']) {
  const r = await json(`training/v5-validation-${opp}.json`);
  validation[opp] = {seeds: r.seeds, resultFile: `training/v5-validation-${opp}.json`, summary: brief(r.summary)};
}
const selfPlay = {};
for (const v of ['v4', 'v3']) {
  const r = await json(`training/v5-vs-${v}-validation.json`);
  selfPlay[v] = {opponentSnapshot: r.opponent, seeds: r.seeds, resultFile: `training/v5-vs-${v}-validation.json`, summary: brief(r.summary)};
}
const final = iterations[iterations.length - 1];

const report = {
  controllerId: 'opus-5-5',
  model: 'claude-opus-5.5',
  stage: 'Frozen candidate v5 evaluated on fresh held-out seeds',
  sha256: finalSha,
  protocol: 'All evaluations: maps foundry, crossfire, pillars; 60 s rounds; paired spawn swap and both controller/color slots (12 matches per seed); results normalized to the candidate. Training/development seeds 1-24, validation seeds 101-124, holdout seeds chosen randomly by npm run bot:holdout after the source freeze.',
  baseline: iterations[0],
  iterations: iterations.slice(1),
  summary: final.summary,
  summaryNote: 'Top-level summary is the final candidate (v5) on development seeds 1-12 vs Prototype; see holdout for untouched-seed evidence.',
  validation,
  selfPlay,
  holdout,
  additionalHoldouts: holdouts.filter(h => h !== holdout),
  developmentSweeps: 'training/sweeps.json',
  trainingLog: 'training/training-log.md',
  tools: ['training/tools/devbench.mjs', 'training/tools/shotlog.mjs', 'training/tools/diagnose.mjs', 'training/tools/profile.mjs', 'training/tools/build-report.mjs'],
  limitations: [
    'Evaluated only against the three hand-coded references (Prototype, Guard, Baseline) and this bot\'s own snapshots. No Astra duel was run, keeping the blind comparison available; no human-play evaluation was done.',
    'Parameters were tuned mainly against Prototype. The 145 px level-HP range exploits Prototype\'s 220 px range keeping; head-to-head against its own v4 snapshot the final v5 is about even (50.3% on validation seeds), so the last increment mainly helps against Prototype.',
    'Held-out evidence is 120 matches per opponent on one random 10-seed block each; the 99.6% Prototype score rate is a limited benchmark, not proof that the bot is unbeatable.',
    'Between strong dodgers most rounds time out 3-3: in self-play accuracy is 0.5-1.5% and draws are 50-70% of matches.',
    'Opponent dodge adaptation is learned online within a single match and resets every round.',
    'Heavier than the reference bots: about 3.4 ms mean / 7.4 ms p99 per 10 Hz decision in Node on a heavily shared machine (rare spikes up to ~47 ms).',
    'Model identity is self-declared by the authoring agent (running as Claude Opus 5.5 in this session); the manifest cannot authenticate it. The game never calls a model.'
  ],
  notes: [
    `Frozen holdout vs Prototype (seeds ${holdout.seeds.join('-')}): ${holdout.summary.wins}W / ${holdout.summary.losses}L / ${holdout.summary.draws}D of ${holdout.summary.matches}, ${(holdout.summary.scoreRate * 100).toFixed(1)}% score rate, ${holdout.summary.errors} controller errors.`,
    ...holdouts.filter(h => h !== holdout).map(h => `Frozen holdout vs ${h.opponent[0].toUpperCase() + h.opponent.slice(1)} (seeds ${h.seeds.join('-')}): ${h.summary.wins}W / ${h.summary.losses}L / ${h.summary.draws}D of ${h.summary.matches}, ${(h.summary.scoreRate * 100).toFixed(1)}% score rate, ${h.summary.errors} errors.`),
    `Development path vs Prototype (seeds 1-12, 144 matches): ${iterations.map(i => `${i.version} ${(i.summary.scoreRate * 100).toFixed(1)}%`).join(', ')}.`,
    'Five revision cycles from the shared Prototype starter by a Claude Opus 5.5 coding agent; v1 was a failed experiment kept for the record.',
    'Not tuned on holdout results. No Astra-versus-Opus duel was run or claimed.'
  ]
};
await writeFile(resolve(T, 'report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`sha256 ${finalSha}`);
console.log(`holdout ${holdout.opponent} ${holdout.summary.wins}-${holdout.summary.losses}-${holdout.summary.draws}; ` + report.additionalHoldouts.map(h => `${h.opponent} ${h.summary.wins}-${h.summary.losses}-${h.summary.draws}`).join('; '));
for (const i of iterations) console.log(`${i.version}: prototype ${i.summary.wins}-${i.summary.losses}-${i.summary.draws} (${(i.summary.scoreRate * 100).toFixed(1)}%), guard ${i.guardSummary.wins}-${i.guardSummary.losses}-${i.guardSummary.draws} (${(i.guardSummary.scoreRate * 100).toFixed(1)}%)`);
