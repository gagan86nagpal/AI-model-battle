// Measures controller decision time (mean / p99 / max) over a few full matches.
// Usage: node profile.mjs [--opponent prototype] [--seeds 1:3]
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const {playMatch} = await import(pathToFileURL(resolve(ROOT, 'src/runner.js')).href);
const args = {};
const raw = process.argv.slice(2);
for (let i = 0; i < raw.length; i++) if (raw[i].startsWith('--')) args[raw[i].slice(2)] = raw[i + 1] && !raw[i + 1].startsWith('--') ? raw[++i] : 'true';
const cand = (await import(pathToFileURL(resolve(ROOT, 'bots/opus-5-5/bot.js')).href)).createController;
const opp = (await import(pathToFileURL(resolve(ROOT, 'bots', args.opponent || 'prototype', 'bot.js')).href)).createController;
const [first, last = first] = (args.seeds || '1:3').split(':').map(Number);
const times = [];
for (const map of ['foundry', 'crossfire', 'pillars']) for (let seed = first; seed <= last; seed++) {
  const timed = o => {
    const act = cand(o);
    return obs => { const t0 = performance.now(); const a = act(obs); times.push(performance.now() - t0); return a; };
  };
  playMatch({createA: timed, createB: opp, seed, map, duration: 60});
}
times.sort((a, b) => a - b);
const mean = times.reduce((a, b) => a + b, 0) / times.length;
console.log(`decisions ${times.length} mean ${mean.toFixed(2)} ms p50 ${times[times.length >> 1].toFixed(2)} p99 ${times[Math.floor(times.length * 0.99)].toFixed(2)} max ${times[times.length - 1].toFixed(2)} ms`);
