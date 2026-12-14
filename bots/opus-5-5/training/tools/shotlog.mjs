// Logs every candidate shot with the features the controller computed when it
// fired (via the optional config.debug hook) and the bullet's actual fate.
// Usage: node shotlog.mjs --opponent prototype --seeds 1:12 [--config '{...}'] [--key escapes]
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

if (isMainThread) {
  const args = {};
  const raw = process.argv.slice(2);
  for (let i = 0; i < raw.length; i++) if (raw[i].startsWith('--')) args[raw[i].slice(2)] = raw[i + 1] && !raw[i + 1].startsWith('--') ? raw[++i] : 'true';
  const [first, last = first] = (args.seeds || '1:12').split(':').map(Number);
  const jobs = [];
  for (const map of (args.maps || 'foundry,crossfire,pillars').split(',')) for (let seed = first; seed <= last; seed++) for (const swap of [false, true]) for (const slot of [0, 1]) jobs.push({map, seed, swap, slot});
  const workers = Number(args.workers) || 16, chunks = Array.from({length: workers}, () => []);
  jobs.forEach((j, i) => chunks[i % workers].push(j));
  const shots = [];
  await Promise.all(chunks.map(chunk => new Promise((done, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), {workerData: {jobs: chunk, opponent: args.opponent || 'prototype', victim: args.victim === 'true', config: args.config ? JSON.parse(args.config) : {}}});
    w.on('message', list => shots.push(...list));
    w.on('error', fail);
    w.on('exit', done);
  })));
  const keys = (args.key || 'escapes').split(',');
  const bins = new Map();
  for (const s of shots) {
    const k = keys.map(key => key === 'dist' ? Math.min(600, Math.floor(s.dist / 75) * 75) : s[key]).join('|');
    const b = bins.get(k) || {n: 0, hit: 0, self: 0};
    b.n++;
    if (s.fate === 'hit') b.hit++;
    if (s.fate === 'self') b.self++;
    bins.set(k, b);
  }
  console.log(`shots ${shots.length}, hits ${shots.filter(s => s.fate === 'hit').length}, self ${shots.filter(s => s.fate === 'self').length}`);
  for (const [k, b] of [...bins].sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, {numeric: true}))) console.log(`${keys.join('|')}=${k}\tn=${b.n}\thit=${b.hit}\trate=${(b.hit / b.n * 100).toFixed(1)}%\tself=${b.self}`);
} else {
  const {createMatch, step, observation} = await import(pathToFileURL(resolve(ROOT, 'src/engine.js')).href);
  const cand = (await import(pathToFileURL(resolve(ROOT, 'bots/opus-5-5/bot.js')).href)).createController;
  const opp = (await import(pathToFileURL(resolve(ROOT, 'bots', workerData.opponent, 'bot.js')).href)).createController;
  const out = [];
  for (const job of workerData.jobs) {
    const state = createMatch({seed: job.seed, map: job.map, duration: 60, swap: job.swap});
    let pending = null;
    const me = job.slot, them = 1 - me;
    const bots = [0, 1].map(i => i === me ? cand({id: i, seed: job.seed, config: {...workerData.config, debug: info => { if (info.fire && info.shot) pending = info.shot; }}}) : opp({id: i, seed: job.seed}));
    const actions = [{}, {}], tracked = new Map();
    while (!state.done) {
      if (state.frame % 6 === 0) {
        pending = null;
        for (let i = 0; i < 2; i++) actions[i] = bots[i](observation(state, i)) || {};
      }
      const before = new Map(state.bullets.map(b => [b.id, {...b}]));
      step(state, actions);
      const shooter = workerData.victim ? them : me;
      for (const b of state.bullets) {
        if (b.owner !== shooter || before.has(b.id)) continue;
        if (workerData.victim) {
          const a = state.tanks[them], v = state.tanks[me];
          tracked.set(b.id, {dist: Math.hypot(a.x - v.x, a.y - v.y), bounces: 0, map: job.map, fate: 'miss', hpDiff: v.hp - a.hp, visible: 1});
        } else if (pending) { tracked.set(b.id, {...pending, map: job.map, fate: 'miss'}); pending = null; }
      }
      const after = new Set(state.bullets.map(b => b.id));
      for (const ev of state.events) {
        if (ev.type !== 'hit' || ev.owner !== shooter) continue;
        const gone = [...before.values()].filter(b => b.owner === shooter && !after.has(b.id)).sort((a, b) => Math.hypot(a.x - ev.x, a.y - ev.y) - Math.hypot(b.x - ev.x, b.y - ev.y))[0];
        if (gone && tracked.has(gone.id)) {
          const rec = tracked.get(gone.id);
          rec.fate = ev.target !== shooter ? 'hit' : 'self';
          rec.bouncesAtHit = gone.bounces;
          rec.ageAtHit = Math.round(gone.age * 10) / 10;
        }
      }
    }
    out.push(...tracked.values());
  }
  parentPort.postMessage(out);
}
