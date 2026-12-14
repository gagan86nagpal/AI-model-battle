// Parallel round-robin judge. Usage:
//   node judge.mjs <arenaRoot> id1,id2,... seedStart:seedEnd [workers] [outFile]
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';

const MAPS = ['foundry', 'crossfire', 'pillars'];

if (isMainThread) {
  const root = resolve(process.argv[2]);
  const entrants = process.argv[3].split(',');
  const [seedStart, seedEnd] = process.argv[4].split(':').map(Number);
  const workerCount = Number(process.argv[5] || 80);
  const outFile = process.argv[6] || 'judge-results.json';
  const {summarize} = await import(pathToFileURL(resolve(root, 'src/runner.js')).href);

  const sha = {};
  for (const id of entrants) sha[id] = createHash('sha256').update(await readFile(resolve(root, 'bots', id, 'bot.js'))).digest('hex');

  const jobs = [];
  for (let i = 0; i < entrants.length; i++) for (let j = i + 1; j < entrants.length; j++)
    for (const map of MAPS) for (let seed = seedStart; seed <= seedEnd; seed++) jobs.push({a: entrants[i], b: entrants[j], map, seed});

  const byPair = {};
  let next = 0, done = 0;
  const started = Date.now();
  await Promise.all(Array.from({length: Math.min(workerCount, jobs.length)}, () => new Promise((ok, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), {workerData: {root}});
    const feed = () => { if (next < jobs.length) worker.postMessage(jobs[next++]); else { worker.terminate(); ok(); } };
    worker.on('message', ({job, results}) => {
      (byPair[`${job.a}|${job.b}`] ||= []).push(...results);
      if (++done % 20 === 0) process.stderr.write(`${done}/${jobs.length} jobs, ${Math.round((Date.now() - started) / 1000)}s\n`);
      feed();
    });
    worker.on('error', fail);
    feed();
  })));

  const pairs = Object.entries(byPair).map(([key, results]) => {
    const [a, b] = key.split('|');
    const s = summarize(results);
    return {a, b, matches: s.matches, winsA: s.wins, winsB: s.losses, draws: s.draws, scoreRateA: s.scoreRate, errors: s.errors};
  });
  for (const p of pairs) console.log(`${p.a} vs ${p.b}: ${p.winsA}-${p.winsB}-${p.draws} (${(p.scoreRateA * 100).toFixed(1)}% for ${p.a}), errors ${p.errors}`);
  const table = Object.fromEntries(entrants.map(id => [id, {id, played: 0, wins: 0, losses: 0, draws: 0, points: 0}]));
  for (const p of pairs) for (const [me, w, l] of [[p.a, p.winsA, p.winsB], [p.b, p.winsB, p.winsA]]) {
    Object.assign(table[me], {played: table[me].played + p.matches, wins: table[me].wins + w, losses: table[me].losses + l, draws: table[me].draws + p.draws, points: table[me].points + w + p.draws / 2});
  }
  const standings = Object.values(table).map(r => ({...r, scoreRate: +(r.points / r.played).toFixed(4)})).sort((x, y) => y.scoreRate - x.scoreRate);
  console.table(standings);
  await writeFile(outFile, JSON.stringify({createdAt: new Date().toISOString(), seeds: [seedStart, seedEnd], maps: MAPS, duration: 60, entrants, sha256: sha, pairs, standings, elapsedMs: Date.now() - started}, null, 2));
} else {
  const {root} = workerData;
  const {loadBot} = await import(pathToFileURL(resolve(root, 'scripts/lib/bots.mjs')).href);
  const {playCandidateMatch} = await import(pathToFileURL(resolve(root, 'src/runner.js')).href);
  const cache = {};
  const get = async id => (cache[id] ||= (await loadBot(id, {root})).create);
  parentPort.on('message', async job => {
    const [createCandidate, createOpponent] = [await get(job.a), await get(job.b)];
    const results = [];
    for (const swap of [false, true]) for (const candidateSlot of [0, 1])
      results.push(playCandidateMatch({createCandidate, createOpponent, candidateSlot, seed: job.seed, map: job.map, swap, duration: 60}));
    parentPort.postMessage({job, results});
  });
}
