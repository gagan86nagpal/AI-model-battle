// Parallel development benchmark for bots/opus-5-5.
// Uses the shared runner (playCandidateMatch) with the same suite layout as
// scripts/evaluate.mjs: maps x seeds x paired spawns x both controller slots.
// It only reads shared code; official iteration evidence is produced with
// `npm run evaluate`, this tool is for quick sweeps and diagnostics.
//
// Usage:
//   node bots/opus-5-5/training/tools/devbench.mjs --candidate opus-5-5 \
//     --opponent prototype --seeds 1:12 [--config '{"range":260}'] \
//     [--workers 12] [--maps foundry,crossfire,pillars] [--out file.json]
// A candidate/opponent may be a bot id or a path to a source file
// (e.g. a history snapshot *.bot.js.txt).
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve, dirname, basename} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

async function materialize(spec) {
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spec)) return resolve(ROOT, 'bots', spec, 'bot.js');
  const source = await readFile(resolve(spec), 'utf8');
  const engineUrl = pathToFileURL(resolve(ROOT, 'src/engine.js')).href;
  const rewritten = source.replaceAll("'../../src/engine.js'", `'${engineUrl}'`);
  const hash = createHash('sha256').update(rewritten).digest('hex').slice(0, 12);
  const dir = resolve(tmpdir(), 'opus-5-5-devbench');
  await mkdir(dir, {recursive: true});
  const file = resolve(dir, `${basename(spec).replace(/[^a-zA-Z0-9_-]/g, '_')}-${hash}.mjs`);
  await writeFile(file, rewritten);
  return file;
}

if (isMainThread) {
  const args = {};
  const raw = process.argv.slice(2);
  for (let i = 0; i < raw.length; i++) if (raw[i].startsWith('--')) args[raw[i].slice(2)] = raw[i + 1] && !raw[i + 1].startsWith('--') ? raw[++i] : 'true';
  const candidate = args.candidate || 'opus-5-5';
  const opponent = args.opponent || 'prototype';
  const maps = (args.maps || 'foundry,crossfire,pillars').split(',');
  const [first, last = first] = (args.seeds || '1:12').split(':').map(Number);
  const duration = Number(args.duration) || 60;
  const config = args.config ? JSON.parse(args.config) : undefined;
  const opponentConfig = args['opponent-config'] ? JSON.parse(args['opponent-config']) : undefined;
  const workers = Math.max(1, Number(args.workers) || 12);
  const jobs = [];
  for (const map of maps) for (let seed = first; seed <= last; seed++) for (const swap of [false, true]) for (const candidateSlot of [0, 1]) jobs.push({map, seed, swap, candidateSlot, duration});
  const candidateFile = await materialize(candidate);
  const opponentFile = await materialize(opponent);
  const started = Date.now();
  const chunks = Array.from({length: Math.min(workers, jobs.length)}, () => []);
  jobs.forEach((job, i) => chunks[i % chunks.length].push({...job, index: i}));
  const results = new Array(jobs.length);
  await Promise.all(chunks.map(chunk => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), {workerData: {candidateFile, opponentFile, config, opponentConfig, jobs: chunk, root: ROOT}});
    worker.on('message', list => { for (const r of list) results[r.index] = r.match; });
    worker.on('error', fail);
    worker.on('exit', code => code === 0 ? done() : fail(Error('worker exit ' + code)));
  })));
  const {summarize} = await import(pathToFileURL(resolve(ROOT, 'src/runner.js')).href);
  const summary = summarize(results);
  const group = key => {
    const out = {};
    for (const m of results) {
      const k = key(m);
      out[k] ??= [];
      out[k].push(m);
    }
    return Object.fromEntries(Object.entries(out).map(([k, list]) => {
      const s = summarize(list);
      return [k, `${s.wins}-${s.losses}-${s.draws} score ${(s.scoreRate * 100).toFixed(1)}%`];
    }));
  };
  const opp = results.reduce((a, m) => ({shots: a.shots + m.tanks[1].shots, hits: a.hits + m.tanks[1].hits, selfHits: a.selfHits + m.tanks[1].selfHits}), {shots: 0, hits: 0, selfHits: 0});
  const timeouts = results.filter(m => m.reason === 'time').length;
  const losses = results.filter(m => m.winner === 1).map(m => `${m.map}:${m.seed}:${m.swap ? 's' : 'n'}:${m.candidateSlot}`);
  const report = {
    tool: 'devbench', candidate, opponent, config: config || null, maps, seeds: [first, last], duration,
    pairedStarts: true, balancedControllerSlots: true, resultsNormalizedToCandidate: true,
    summary, byMap: group(m => m.map), bySlot: group(m => 'slot' + m.candidateSlot),
    opponentStats: {...opp, accuracy: opp.shots ? opp.hits / opp.shots : 0}, timeouts,
    elapsedMs: Date.now() - started
  };
  const brief = `${args.label ? args.label + ' ' : ''}${candidate} vs ${opponent} seeds ${first}:${last} => ${summary.wins}-${summary.losses}-${summary.draws} score ${(summary.scoreRate * 100).toFixed(1)}% | err ${summary.errors} | shots ${summary.shots} hits ${summary.hits} acc ${(summary.accuracy * 100).toFixed(1)}% self ${summary.selfHits} | opp shots ${opp.shots} hits ${opp.hits} self ${opp.selfHits} | timeouts ${timeouts} | ${report.elapsedMs} ms`;
  if (args.json === 'true') console.log(JSON.stringify(report, null, 2));
  else {
    console.log(brief);
    console.log('  byMap', JSON.stringify(report.byMap), ' bySlot', JSON.stringify(report.bySlot));
    if (args.losses === 'true') console.log('  losses', losses.join(' '));
  }
  if (args.out) {
    await mkdir(dirname(resolve(args.out)), {recursive: true});
    await writeFile(args.out, JSON.stringify({...report, createdAt: new Date().toISOString(), matches: results}, null, 2));
  }
} else {
  const {candidateFile, opponentFile, config, opponentConfig, jobs, root} = workerData;
  const {playCandidateMatch} = await import(pathToFileURL(resolve(root, 'src/runner.js')).href);
  const a = await import(pathToFileURL(candidateFile).href);
  const b = await import(pathToFileURL(opponentFile).href);
  const createCandidate = config ? o => a.createController({...o, config}) : a.createController;
  const createOpponent = opponentConfig ? o => b.createController({...o, config: opponentConfig}) : b.createController;
  const out = [];
  for (const job of jobs) {
    const {index, ...options} = job;
    out.push({index, match: playCandidateMatch({createCandidate, createOpponent, ...options})});
  }
  parentPort.postMessage(out);
}
