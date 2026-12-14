// Round-robin with physics audit. Usage:
//   node run-audit.mjs id1,id2,... seedStart:seedEnd [workers] [out.json] [--no-opportunities]
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {writeFile, readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {ROOT, replay, audit} from './audit-lib.mjs';

const MAPS = ['foundry', 'crossfire', 'pillars'];
const FIELDS = ['hitsDealt', 'hitsTaken', 'selfHits', 'takenUnreactable', 'takenForced', 'takenAvoidable', 'takenUnknown', 'shots', 'forcedShots', 'forcedShotsUnknown', 'readyTicks', 'opportunities', 'captured', 'doomedTicks'];

if (isMainThread) {
  const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const opportunities = !process.argv.includes('--no-opportunities');
  const entrants = args[0].split(',');
  const [s0, s1] = args[1].split(':').map(Number);
  const workerCount = Number(args[2] || 88);
  const out = args[3] || 'audit-results.json';
  const sha = {};
  for (const id of entrants) sha[id] = createHash('sha256').update(await readFile(resolve(ROOT, 'bots', id, 'bot.js'))).digest('hex');
  const jobs = [];
  for (let i = 0; i < entrants.length; i++) for (let j = i + 1; j < entrants.length; j++)
    for (const map of MAPS) for (let seed = s0; seed <= s1; seed++) for (const swap of [false, true]) for (const flip of [false, true])
      jobs.push({a: flip ? entrants[j] : entrants[i], b: flip ? entrants[i] : entrants[j], map, seed, swap});
  const perBot = Object.fromEntries(entrants.map(id => [id, {matches: 0, wins: 0, losses: 0, draws: 0, ...Object.fromEntries(FIELDS.map(f => [f, 0]))}]));
  const perPair = {};
  let next = 0, done = 0;
  const started = Date.now();
  await Promise.all(Array.from({length: Math.min(workerCount, jobs.length)}, () => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), {workerData: {opportunities}, resourceLimits: {maxOldGenerationSizeMb: 900, maxYoungGenerationSizeMb: 48}});
    const feed = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else { w.terminate(); ok(); } };
    w.on('message', ({job, winner, sides}) => {
      [job.a, job.b].forEach((id, slot) => {
        const p = perBot[id];
        p.matches++;
        if (winner === null) p.draws++; else if (winner === slot) p.wins++; else p.losses++;
        for (const f of FIELDS) p[f] += sides[slot][f];
      });
      const [x, y] = [job.a, job.b].sort();
      const pr = perPair[`${x}|${y}`] ||= {a: x, b: y, matches: 0, winsA: 0, winsB: 0, draws: 0};
      pr.matches++;
      const w0 = winner === null ? null : [job.a, job.b][winner];
      if (w0 === null) pr.draws++; else if (w0 === x) pr.winsA++; else pr.winsB++;
      if (++done % 100 === 0) process.stderr.write(`${done}/${jobs.length} matches, ${Math.round((Date.now() - started) / 1000)}s\n`);
      feed();
    });
    w.on('error', fail);
    feed();
  })));
  const table = entrants.map(id => {
    const p = perBot[id], n = p.matches;
    const per = v => +(v / n).toFixed(3);
    return {
      id, matches: n, scoreRate: +((p.wins + p.draws / 2) / n).toFixed(4), wins: p.wins, losses: p.losses, draws: p.draws,
      hitsDealtPerMatch: per(p.hitsDealt), hitsTakenPerMatch: per(p.hitsTaken), selfHitsPerMatch: per(p.selfHits),
      avoidableHitsTakenPerMatch: per(p.takenAvoidable), avoidableShareOfHitsTaken: p.hitsTaken ? +(p.takenAvoidable / p.hitsTaken).toFixed(3) : 0,
      forcedHitsTakenPerMatch: per(p.takenForced + p.takenUnreactable),
      shotsPerMatch: per(p.shots), forcedShotsPerMatch: per(p.forcedShots), forcedShotShare: p.shots ? +(p.forcedShots / p.shots).toFixed(4) : 0,
      opportunitiesPerMatch: per(p.opportunities), captureRate: p.opportunities ? +(p.captured / p.opportunities).toFixed(3) : null,
      missedCheckmatesPerMatch: per(p.opportunities - p.captured),
      regretPerMatch: per(p.takenAvoidable + p.selfHits + (p.opportunities - p.captured)),
      unknownChecks: p.takenUnknown + p.forcedShotsUnknown,
      raw: p,
    };
  }).sort((x, y) => y.scoreRate - x.scoreRate);
  await writeFile(out, JSON.stringify({createdAt: new Date().toISOString(), seeds: [s0, s1], maps: MAPS, duration: 60, opportunities, entrants, sha256: sha, table, pairs: Object.values(perPair), elapsedMs: Date.now() - started}, null, 2));
  console.table(table.map(({raw, ...r}) => r));
} else {
  const {loadBot} = await import(pathToFileURL(resolve(ROOT, 'scripts/lib/bots.mjs')).href);
  const {playMatch} = await import(pathToFileURL(resolve(ROOT, 'src/runner.js')).href);
  const cache = {};
  const get = async id => (cache[id] ||= (await loadBot(id, {root: ROOT})).create);
  parentPort.on('message', async job => {
    const m = playMatch({createA: await get(job.a), createB: await get(job.b), seed: job.seed, map: job.map, duration: 60, swap: job.swap, record: true});
    const r = replay(m.replay);
    if (r.winner !== m.winner) throw Error(`replay mismatch ${JSON.stringify(job)}`);
    parentPort.postMessage({job, winner: m.winner, sides: audit(r, {opportunities: workerData.opportunities})});
  });
}
