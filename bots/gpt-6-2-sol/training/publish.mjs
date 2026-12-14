import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { summarize } from '../../../src/runner.js';

const controllerId = 'gpt-6-2-sol', model = 'gpt-6.2-sol';
const maps = ['foundry', 'crossfire', 'pillars'];
const opponents = ['prototype', 'guard'];
const developmentSeeds = [1, 24], validationSeeds = [101, 112];
const selected = process.argv[2];
const changes = [
  'Unchanged shared Prototype v2 policy; the scaffold changed only its draft metadata.',
  'Aimed from the predicted launch position, with muzzle offset, turret slew, and target wall clipping. Kept the starter movement policy.',
  'Tried close-range pressure, backing off slightly when the opposing turret could soon fire.',
  'Restored midrange spacing and scored imminent impacts along wall-clipped movement legs, including ricochets.',
  'Used health and remaining time to protect a lead behind cover or press when behind.',
  'Tried short single-bank shots against occluded targets and screened for immediate return paths.',
  'Removed the bank-shot experiment, reduced distant velocity lead, and approached when the opposing gun was cooling.',
  'Forecast ricochets farther out, increased safety clearance, and partially combined costs from multiple paths.',
];

const url = path => new URL(path, import.meta.url);
const read = async path => JSON.parse(await readFile(url(path), 'utf8'));
const hash = async path => createHash('sha256').update(await readFile(url(path))).digest('hex');
const sha256 = await hash('../bot.js');
const paths = await readdir(url('.'));
const manifest = await read('../manifest.json');
assert.equal(manifest.id, controllerId);
assert.equal(manifest.model, model);
assert.equal(manifest.version, (await import('../bot.js')).metadata.version);

async function evaluate(file, opponent, suite, seeds) {
  const result = await read(file);
  assert.equal(result.candidate, controllerId);
  assert.equal(result.opponent, opponent);
  assert.equal(result.suite, suite);
  assert.deepEqual(result.seeds, seeds);
  assert.deepEqual(result.maps, maps);
  assert.equal(result.pairedStarts, true);
  assert.equal(result.balancedControllerSlots, true);
  assert.equal(result.resultsNormalizedToCandidate, true);

  const expected = new Set();
  for (const map of maps) {
    for (let seed = seeds[0]; seed <= seeds[1]; seed++) {
      for (const swap of [false, true]) {
        for (const slot of [0, 1]) expected.add(`${map}/${seed}/${swap}/${slot}`);
      }
    }
  }
  assert.equal(result.matches.length, expected.size);
  for (const match of result.matches) {
    assert.ok(expected.delete(`${match.map}/${match.seed}/${match.swap}/${match.candidateSlot}`));
    assert.ok(match.frames > 0 && match.frames <= 3600);
    if (match.reason === 'time') assert.equal(match.frames, 3600);
    assert.ok(match.tanks.every(tank => tank.errors === 0));
  }
  assert.equal(expected.size, 0);
  assert.deepEqual(result.summary, summarize(result.matches));
  return { source: `training/${file}`, createdAt: result.createdAt, seeds, summary: result.summary };
}

const iterations = [];
for (const [index, description] of changes.entries()) {
  const version = `v${index}`;
  const snapshot = `history/${version}.bot.js.txt`;
  const sourceHash = await hash(`../${snapshot}`);
  assert.equal(sourceHash, (await read(`../history/${version}.json`)).sha256);
  const results = {};
  for (const opponent of opponents) {
    results[opponent] = await evaluate(`${version}-${opponent}.json`, opponent, 'development', developmentSeeds);
  }
  iterations.push({
    version, changes: description, snapshot, sha256: sourceHash,
    resultFile: results.prototype.source, results,
  });
}
assert.equal(iterations.find(i => i.version === selected)?.sha256, sha256, 'Release must equal its evaluated snapshot');

const validation = {}, heldOut = [];
const freezes = [];
const engine = await read('../../../ENGINE_LOCK.json');
for (const file of paths.filter(path => /^holdout-.*-freeze\.json$/.test(path))) {
  const freeze = await read(file);
  if (freeze.sha256 === sha256) freezes.push({ file, freeze });
}
for (const opponent of opponents) {
  validation[opponent] = await evaluate(`validation-${selected}-${opponent}.json`, opponent, 'validation', validationSeeds);
  const matching = freezes.filter(({ freeze }) => freeze.opponent === opponent);
  assert.equal(matching.length, 1);
  const [{ file, freeze }] = matching;
  assert.equal(freeze.id, controllerId);
  assert.equal(freeze.model, model);
  assert.deepEqual(freeze.codeFiles, [{ path: 'bot.js', sha256 }]);
  assert.deepEqual(freeze.engine, engine);
  assert.equal(freeze.pairedStarts, true);
  assert.equal(freeze.balancedControllerSlots, true);
  assert.equal(freeze.opponentSha256, await hash(`../../${opponent}/bot.js`));
  assert.ok(freeze.seeds[0] > validationSeeds[1]);
  assert.ok(heldOut.every(
    other => freeze.seeds[0] > other.seeds[1] || freeze.seeds[1] < other.seeds[0],
  ));
  const result = await evaluate(file.replace('-freeze.json', '.json'), opponent, 'held-out', freeze.seeds);
  assert.ok(Date.parse(freeze.frozenAt) <= Date.parse(result.createdAt));
  heldOut.push({ opponent, ...result, freeze: `training/${file}`, opponentSha256: freeze.opponentSha256 });
}

const report = {
  controllerId, model, stage: 'Frozen candidate evaluated', sha256, selectedRevision: selected,
  protocol: { maps, durationSeconds: 60, pairedSpawns: true, controllerSlots: [0, 1], drawScore: 0.5 },
  iterations, validation, summary: heldOut[0].summary,
  holdout: heldOut[0], additionalHoldouts: heldOut.slice(1),
  notes: [
    'Only the three bundled maps and the two reference opponents were evaluated. No Astra strategy source was inspected and no named-model duel was run.',
    'Repeated development seeds informed design and selection. Validation is not a holdout; the fresh disjoint held-out ranges were generated by the freeze workflow.',
    'Some rounds finish on time or draw, and the controller can still take direct or ricochet hits. Results do not establish strength against humans or other controllers.',
    'This is deterministic local JavaScript, not model weight training or live model inference. The authoring model label is declared provenance.',
  ],
};
await writeFile(url('./report.json'), JSON.stringify(report, null, 2) + '\n');
console.log({ sha256, selected, validation, heldOut });
