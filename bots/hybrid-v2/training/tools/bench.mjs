// Parallel config benchmark for a bot that accepts createController({id, seed, config}).
//   node bench.mjs <root> <botId> <opponents,...> <seedStart:seedEnd> <workers> <jobs.json> [out.json]
// jobs.json: [{"label": "...", "config": {...}}]
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const MAPS = ['foundry', 'crossfire', 'pillars'];

export async function runBench({root, botId, opponents, seeds: [s0, s1], workers, candidates, maps = MAPS, onProgress}) {
  const jobs = [];
  candidates.forEach((c, ci) => { for (const opp of opponents) for (const map of maps) for (let seed = s0; seed <= s1; seed++) jobs.push({ci, opp, map, seed}); });
  const res = candidates.map(c => ({label: c.label, config: c.config, perOpponent: Object.fromEntries(opponents.map(o => [o, {matches: 0, wins: 0, losses: 0, draws: 0}]))}));
  let next = 0, done = 0;
  await Promise.all(Array.from({length: Math.min(workers, jobs.length)}, () => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), {workerData: {root, botId, candidates}, resourceLimits: {maxOldGenerationSizeMb: 700, maxYoungGenerationSizeMb: 32}});
    const feed = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else { w.terminate(); ok(); } };
    w.on('message', ({job, results}) => {
      const p = res[job.ci].perOpponent[job.opp];
      for (const r of results) { p.matches++; if (r === 0) p.wins++; else if (r === 1) p.losses++; else p.draws++; }
      if (onProgress && ++done % 50 === 0) onProgress(done, jobs.length);
      feed();
    });
    w.on('error', fail);
    feed();
  })));
  for (const r of res) {
    let m = 0, pts = 0;
    for (const p of Object.values(r.perOpponent)) { p.scoreRate = p.matches ? (p.wins + p.draws / 2) / p.matches : 0; m += p.matches; pts += p.wins + p.draws / 2; }
    r.scoreRate = m ? pts / m : 0;
    r.minScoreRate = Math.min(...Object.values(r.perOpponent).map(p => p.scoreRate));
  }
  return res;
}

if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const [root, botId, opps, seeds, workers, jobsFile, out] = process.argv.slice(2);
  const candidates = JSON.parse(await readFile(jobsFile, 'utf8'));
  const res = await runBench({root: resolve(root), botId, opponents: opps.split(','), seeds: seeds.split(':').map(Number), workers: Number(workers), candidates, onProgress: (d, n) => process.stderr.write(`${d}/${n}\n`)});
  for (const r of res) console.log(`${r.label.padEnd(28)} overall ${(r.scoreRate * 100).toFixed(1)}%  ` + Object.entries(r.perOpponent).map(([o, p]) => `${o} ${p.wins}-${p.losses}-${p.draws} ${(p.scoreRate * 100).toFixed(1)}%`).join('  '));
  if (out) await writeFile(out, JSON.stringify(res, null, 2));
} else if (!isMainThread) {
  const {root, botId, candidates} = workerData;
  const {loadBot} = await import(pathToFileURL(resolve(root, 'scripts/lib/bots.mjs')).href);
  const {playCandidateMatch} = await import(pathToFileURL(resolve(root, 'src/runner.js')).href);
  const mod = await import(pathToFileURL(resolve(root, 'bots', botId, 'bot.js')).href);
  const opp = {};
  parentPort.on('message', async job => {
    const config = candidates[job.ci].config;
    const createCandidate = config && Object.keys(config).length ? o => mod.createController({...o, config}) : mod.createController;
    const createOpponent = (opp[job.opp] ||= (await loadBot(job.opp, {root})).create);
    const results = [];
    for (const swap of [false, true]) for (const candidateSlot of [0, 1])
      results.push(playCandidateMatch({createCandidate, createOpponent, candidateSlot, seed: job.seed, map: job.map, swap, duration: 60}).winner);
    parentPort.postMessage({job, results});
  });
}
