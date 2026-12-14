// Replays one match with the shared engine and prints the context of every hit
// (which bullet, its age/bounces/owner, and the victim's recent actions).
// Usage: node diagnose.mjs --candidate opus-5-5 --opponent prototype --map pillars --seed 3 [--swap] [--slot 1]
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const {createMatch, step, observation} = await import(pathToFileURL(resolve(ROOT, 'src/engine.js')).href);
const args = {};
const raw = process.argv.slice(2);
for (let i = 0; i < raw.length; i++) if (raw[i].startsWith('--')) args[raw[i].slice(2)] = raw[i + 1] && !raw[i + 1].startsWith('--') ? raw[++i] : 'true';
const load = async spec => (await import(pathToFileURL(resolve(ROOT, 'bots', spec, 'bot.js')).href)).createController;
const candidate = await load(args.candidate || 'opus-5-5'), opponent = await load(args.opponent || 'prototype');
const slot = Number(args.slot || 0), seed = Number(args.seed || 1), map = args.map || 'foundry', swap = args.swap === 'true';
const config = args.config ? JSON.parse(args.config) : undefined;
const trace = [];
const create = [candidate, opponent];
const names = ['CAND', 'OPP'];
const bySlot = slot === 0 ? [0, 1] : [1, 0];
const state = createMatch({seed, map, duration: Number(args.duration) || 60, swap});
const bots = bySlot.map((who, i) => who === 0 ? create[0]({id: i, seed, config: {...config, debug: info => trace.push({frame: state.frame, ...info})}}) : create[1]({id: i, seed}));
const actions = [{}, {}], history = [[], []];
while (!state.done) {
  if (state.frame % 6 === 0) for (let i = 0; i < 2; i++) {
    actions[i] = bots[i](observation(state, i)) || {};
    history[i].push({frame: state.frame, x: state.tanks[i].x, y: state.tanks[i].y, ...actions[i]});
  }
  const before = new Map(state.bullets.map(b => [b.id, {...b}]));
  step(state, actions);
  for (const ev of state.events) {
    if (ev.type !== 'hit') continue;
    const after = new Set(state.bullets.map(b => b.id));
    const gone = [...before.values()].filter(b => !after.has(b.id)).sort((a, b) => Math.hypot(a.x - ev.x, a.y - ev.y) - Math.hypot(b.x - ev.x, b.y - ev.y))[0];
    const victim = state.tanks[ev.target];
    const shooter = state.tanks[ev.owner];
    const who = i => names[bySlot[i]];
    console.log(`t=${state.time.toFixed(2)} ${who(ev.owner)} hits ${who(ev.target)} | bullet age ${gone?.age.toFixed(2)} bounces ${gone?.bounces} | victim (${victim.x.toFixed(0)},${victim.y.toFixed(0)}) hp ${victim.hp} | shooter dist ${Math.hypot(shooter.x - victim.x, shooter.y - victim.y).toFixed(0)}`);
    const recent = history[ev.target].slice(-5).map(h => `${h.frame}:(${h.moveX?.toFixed(2)},${h.moveY?.toFixed(2)})`).join(' ');
    console.log('   victim recent moves', recent);
    if (bySlot[ev.target] === 0) for (const t of trace.filter(t => t.frame > state.frame - 40)) console.log('   cand debug', JSON.stringify(t));
  }
}
console.log(`result winner=${state.winner === null ? 'draw' : names[bySlot[state.winner]]} reason=${state.reason} time=${state.time.toFixed(1)} hp=${state.tanks.map(t => t.hp)} shots=${state.tanks.map(t => t.shots)}`);
