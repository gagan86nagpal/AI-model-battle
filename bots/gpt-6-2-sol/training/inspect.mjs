import { readFile } from 'node:fs/promises';
import { createMatch, lineClear, observation, step } from '../../../src/engine.js';
import { summarize } from '../../../src/runner.js';

const [version, opponent, mode, traceIndex] = process.argv.slice(2);
const read = async url => JSON.parse(await readFile(url, 'utf8'));
const result = await read(new URL(`./${version}-${opponent}.json`, import.meta.url));

for (const map of result.maps) {
  const games = result.matches.filter(g => g.map === map);
  const s = summarize(games);
  console.log(map, {
    record: [s.wins, s.losses, s.draws],
    hits: s.hits,
    shots: s.shots,
    selfHits: s.selfHits,
    timeouts: games.filter(g => g.reason === 'time').length,
  });
}

if (mode === 'trace') {
  const losses = result.matches.filter(m => m.winner === 1);
  const game = losses[Number(traceIndex ?? 0)];
  if (!game) throw new Error('No corresponding loss to trace.');
  const { candidateSlot, seed, map, swap } = game;
  const alreadyRead = await readFile(new URL(`../history/${version}.bot.js.txt`, import.meta.url), 'utf8');
  const engine = new URL('../../../src/engine.js', import.meta.url);
  const source = alreadyRead.replace('../../src/engine.js', engine.href);
  const snapshot = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const reference = await import(new URL(`../../${opponent}/bot.js`, import.meta.url));
  const state = createMatch({ seed, map, swap, duration: 60 });
  const controllers = [0, 1].map(id => (id === candidateSlot ? snapshot : reference).createController({ id, seed }));
  const bins = [0, 0, 0, 0, 0], shots = [0, 0, 0, 0, 0];
  const hits = [];
  let visible = 0, samples = 0, stalled = 0, actions, shotDistance;
  while (!state.done) {
    const [s, e] = state.tanks;
    const distance = Math.hypot(s.x - e.x, s.y - e.y);
    const bin = distance < 100 ? 0 : distance < 180 ? 1 : distance < 270 ? 2 : distance < 450 ? 3 : 4;
    if (state.frame % 6 === 0) {
      samples++;
      bins[bin]++;
      visible += Number(lineClear(s.x, s.y, e.x, e.y, state.walls, 4));
      const mine = state.tanks[candidateSlot];
      stalled += Number(Math.hypot(mine.vx, mine.vy) < 20);
      actions = controllers.map((createAction, id) => createAction(observation(state, id)));
    }
    const previousBullets = state.bullets.map(({ x, y, age, owner, bounces }) => ({ x, y, age, owner, bounces }));
    step(state, actions);
    for (const event of state.events) {
      if (event.type === 'fire' && event.owner === candidateSlot) {
        shots[bin]++;
        shotDistance = distance;
      } else if (event.type === 'hit') {
        const nearby = previousBullets.filter(b => b.owner === event.owner && Math.hypot(b.x - event.x, b.y - event.y) < 7.1);
        const bolt = nearby.length === 1 ? nearby[0] : null;
        hits.push({
          time: +state.time.toFixed(2), owner: event.owner, target: event.target,
          distance: Math.round(distance), previousAge: bolt ? +bolt.age.toFixed(2) : null,
          previousBounces: bolt?.bounces ?? null,
        });
      }
    }
  }
  if (state.winner !== game.rawWinner || state.frame !== game.frames) throw new Error('Trace does not reproduce the benchmark.');
  console.log({ game, distanceBuckets: ['<100', '100–179', '180–269', '270–449', '450+'], bins, shots, samples, visible, stalled, lastCandidateShotRange: shotDistance === undefined ? null : Math.round(shotDistance), hits });
}
