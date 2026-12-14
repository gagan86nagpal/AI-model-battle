// Opus 5.5 tank controller.
// Movement: two-stage dodge planner that simulates our own wall-constrained motion frame by frame
// against exactly traced (ricocheting) bullets, plus a virtual shot the opponent could fire next tick.
// Firing: sweeps direct and bank-shot angles and fires only when few opponent escape routes remain,
// loosening that rule only if this opponent is observed failing to dodge.
// Pure and deterministic: no I/O, clock or unseeded randomness. `config` is a development hook used by
// training/tools; the engine never passes it.
import {lineClear, validPosition, rayRect, circleRect, wrap, clamp, rng} from '../../src/engine.js';

export const metadata = {name: 'Opus 5.5', author: 'Claude Opus 5.5 coding agent (agent-declared)', model: 'claude-opus-5.5', version: '5.0.0'};

export const CONFIG = Object.freeze({
  horizonFrames: 48,
  firstDirections: 16,
  secondDirections: 8,
  escapeDirections: 16,
  sampleStep: 2,
  hitRadius: 20,
  safety: 5,
  nearMiss: 24,
  hitCost: 1000,
  nearMissCost: 150,
  flexCost: 40,
  navWeight: 45,
  range: 145,
  dangerRange: 140,
  maxEscapes: 3,
  rangeAhead: 380,
  dangerAhead: 190,
  maxEscapesAhead: 1,
  rangeBehind: 180,
  dangerBehind: 140,
  maxEscapesBehind: 3,
  minDistanceHard: 90,
  closeCost: 600,
  wRange: 1.0,
  wClose: 4,
  wVis: 0.6,
  wVisAhead: -0.2,
  wOpen: 0.8,
  wTravel: 0.6,
  wStick: 0.35,
  strafe: 0.6,
  goalInterval: 0.25,
  lead: 1,
  virtual: true,
  virtualLead: 0.75,
  virtualWeight: 0.75,
  virtualRange: 300,
  escapeMargin: 4,
  blockFrames: 60,
  selfRiskRadius: 60,
  selfRiskWindow: 1.5,
  maxShotTime: 1.6,
  aimLookahead: 18,
  sweep: true,
  sweepSteps: 180,
  adaptive: true,
  loosePrior: 0.01,
  loosePriorShots: 20,
  looseRate: 0.035,
  looseEscapes: 4,
  exploreShots: 6,
  exploreEscapes: 2
});

const FRAME = 1 / 60;
const TICK = 6;
const BORDER = 8;
const MUZZLE = 8;

const ring = count => Array.from({length: count}, (_, i) => [Math.cos(i * 2 * Math.PI / count), Math.sin(i * 2 * Math.PI / count)]);

function rectDistance(x, y, w) {
  const dx = Math.max(w.x - x, 0, x - (w.x + w.w)), dy = Math.max(w.y - y, 0, y - (w.y + w.h));
  return Math.hypot(dx, dy);
}

function buildWorld(o) {
  const rules = o.rules, walls = o.walls.map(w => ({...w}));
  const br = rules.bulletRadius, tr = rules.tankRadius, lo = tr + BORDER;
  const bulletWalls = walls.map(w => ({x: w.x - br, y: w.y - br, w: w.w + 2 * br, h: w.h + 2 * br}));
  const pad = tr + 10, nodes = [];
  for (const w of walls) for (const x of [w.x - pad, w.x + w.w + pad]) for (const y of [w.y - pad, w.y + w.h + pad]) if (validPosition(x, y, walls)) nodes.push({x, y});
  const visible = nodes.map(a => nodes.map(b => a !== b && lineClear(a.x, a.y, b.x, b.y, walls, tr + 2)));
  const grid = [];
  for (let x = 40; x <= o.width - 40; x += 40) for (let y = 40; y <= o.height - 40; y += 40) {
    if (!validPosition(x, y, walls, tr + 6)) continue;
    let open = Math.min(x - BORDER, o.width - BORDER - x, y - BORDER, o.height - BORDER - y);
    for (const w of walls) open = Math.min(open, rectDistance(x, y, w));
    grid.push({x, y, open: open - tr});
  }
  return {
    rules, walls, bulletWalls, nodes, visible, grid, width: o.width, height: o.height,
    lo, hiX: o.width - lo, hiY: o.height - lo,
    bulletLo: BORDER + br, bulletHiX: o.width - BORDER - br, bulletHiY: o.height - BORDER - br,
    step: rules.tankSpeed * FRAME
  };
}

function blocked(world, x, y) {
  for (const w of world.walls) if (circleRect(x, y, world.rules.tankRadius, w)) return true;
  return false;
}

// Mirrors the engine's per-frame tank movement (axis-separated, revert on wall overlap).
function advance(world, pos, mx, my) {
  const ox = pos.x;
  pos.x = clamp(pos.x + mx * world.step, world.lo, world.hiX);
  if (blocked(world, pos.x, pos.y)) pos.x = ox;
  const oy = pos.y;
  pos.y = clamp(pos.y + my * world.step, world.lo, world.hiY);
  if (blocked(world, pos.x, pos.y)) pos.y = oy;
}

// Piecewise-linear bullet path with the engine's reflection rules.
function traceBullet(world, x, y, vx, vy, age, bounces, horizon, startTime = 0) {
  const rules = world.rules, segments = [];
  const end = startTime + Math.min(horizon, rules.bulletLifetime - age);
  let t = startTime;
  for (let k = 0; k < 12 && t < end - 1e-9; k++) {
    const length = end - t, dx = vx * length, dy = vy * length;
    let hit = null;
    const consider = (ht, nx, ny) => { if (ht >= -1e-9 && ht <= 1 && (!hit || ht < hit.t)) hit = {t: ht, nx, ny}; };
    if (dx < 0) consider((world.bulletLo - x) / dx, 1, 0);
    if (dx > 0) consider((world.bulletHiX - x) / dx, -1, 0);
    if (dy < 0) consider((world.bulletLo - y) / dy, 0, 1);
    if (dy > 0) consider((world.bulletHiY - y) / dy, 0, -1);
    for (const w of world.bulletWalls) {
      const h = rayRect(x, y, dx, dy, w);
      if (h) consider(h.t, h.nx, h.ny);
    }
    const finish = hit ? t + length * Math.max(0, hit.t) : end;
    segments.push({x, y, vx, vy, t0: t, t1: finish, bounces});
    if (!hit) break;
    x += dx * Math.max(0, hit.t);
    y += dy * Math.max(0, hit.t);
    const dot = vx * hit.nx + vy * hit.ny;
    vx -= 2 * dot * hit.nx;
    vy -= 2 * dot * hit.ny;
    x += hit.nx * 0.02;
    y += hit.ny * 0.02;
    bounces++;
    t = finish;
    if (bounces > rules.maxBounces) break;
  }
  return segments;
}

// Positions of a traced bullet at the given times; `live` is 0 where it cannot hit the tank in question.
function sampleSegments(segments, times, skipUnbounced) {
  const xs = new Float64Array(times.length), ys = new Float64Array(times.length), live = new Uint8Array(times.length);
  let si = 0;
  for (let j = 0; j < times.length; j++) {
    const t = times[j];
    while (si < segments.length && segments[si].t1 < t) si++;
    if (si >= segments.length) break;
    const s = segments[si];
    if (t < s.t0 || (skipUnbounced && s.bounces === 0)) continue;
    xs[j] = s.x + s.vx * (t - s.t0);
    ys[j] = s.y + s.vy * (t - s.t0);
    live[j] = 1;
  }
  return {xs, ys, live};
}

function route(world, from, to) {
  const {nodes, visible, walls, rules} = world, pad = rules.tankRadius + 2;
  if (lineClear(from.x, from.y, to.x, to.y, walls, pad)) return to;
  const n = nodes.length, dist = new Float64Array(n + 1).fill(Infinity), prev = new Int32Array(n + 1).fill(-1), done = new Uint8Array(n + 1);
  const toVisible = nodes.map(p => lineClear(p.x, p.y, to.x, to.y, walls, pad));
  for (let i = 0; i < n; i++) if (lineClear(from.x, from.y, nodes[i].x, nodes[i].y, walls, pad)) dist[i] = Math.hypot(nodes[i].x - from.x, nodes[i].y - from.y);
  for (;;) {
    let u = -1;
    for (let i = 0; i <= n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === n) break;
    done[u] = 1;
    const a = nodes[u];
    for (let v = 0; v < n; v++) {
      if (done[v] || !visible[u][v]) continue;
      const d = dist[u] + Math.hypot(a.x - nodes[v].x, a.y - nodes[v].y);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
    if (toVisible[u]) {
      const d = dist[u] + Math.hypot(a.x - to.x, a.y - to.y);
      if (d < dist[n]) { dist[n] = d; prev[n] = u; }
    }
  }
  if (prev[n] < 0) return to;
  let u = prev[n];
  while (prev[u] >= 0) u = prev[u];
  return nodes[u];
}

function interceptAngle(from, target, speed, lead) {
  const dx = target.x - from.x, dy = target.y - from.y, vx = target.vx * lead, vy = target.vy * lead;
  const a = vx * vx + vy * vy - speed * speed, b = 2 * (dx * vx + dy * vy), c = dx * dx + dy * dy;
  let t = Math.sqrt(c) / speed;
  const disc = b * b - 4 * a * c;
  if (disc >= 0 && Math.abs(a) > 1e-6) {
    const r1 = (-b - Math.sqrt(disc)) / (2 * a), r2 = (-b + Math.sqrt(disc)) / (2 * a);
    const roots = [r1, r2].filter(r => r > 0);
    if (roots.length) t = Math.min(...roots);
  }
  t = Math.min(t, 2);
  return Math.atan2(dy + vy * t, dx + vx * t);
}

export function createController({id = 0, seed = 0, config} = {}) {
  const cfg = {...CONFIG, ...config};
  const random = rng((seed * 7919 + id * 104729 + 17) >>> 0);
  const FIRST_MOVES = [...ring(cfg.firstDirections), [0, 0]];
  const SECOND_MOVES = [...ring(cfg.secondDirections), [0, 0]];
  const ESCAPES = [...ring(cfg.escapeDirections), [0, 0]];
  const samples = cfg.horizonFrames / cfg.sampleStep;
  const sampleTimes = Array.from({length: samples}, (_, j) => (j + 1) * cfg.sampleStep * FRAME);
  const shotFrames = cfg.aimLookahead + Math.ceil(cfg.maxShotTime / FRAME);
  const shotTimes = Array.from({length: shotFrames}, (_, k) => (k + 1) * FRAME);
  let world = null, orbit = id ? -1 : 1, nextFlip = 0, goal = null, nextGoal = 0;

  function threatsFor(o) {
    const me = o.self, horizon = cfg.horizonFrames * FRAME, reach = o.rules.tankSpeed;
    const threats = [];
    for (const b of o.bullets) {
      const path = traceBullet(world, b.x, b.y, b.vx, b.vy, b.age, b.bounces, horizon);
      const s = sampleSegments(path, sampleTimes, b.owner === me.id);
      let relevant = false;
      for (let j = 0; j < samples && !relevant; j++) {
        if (s.live[j] && Math.hypot(s.xs[j] - me.x, s.ys[j] - me.y) < reach * sampleTimes[j] + cfg.hitRadius + cfg.safety + cfg.nearMiss) relevant = true;
      }
      if (relevant) threats.push({...s, weight: 1});
    }
    return threats;
  }

  // A shot the opponent could fire soon, aimed with partial lead at where it observes us.
  function virtualThreat(o, fireFrame, target, velocity) {
    const e = o.opponent, r = o.rules;
    const sx = e.x + e.vx * fireFrame * FRAME, sy = e.y + e.vy * fireFrame * FRAME;
    if (!lineClear(sx, sy, target.x, target.y, world.walls, 3)) return null;
    const angle = interceptAngle({x: sx, y: sy}, {x: target.x, y: target.y, vx: velocity.x, vy: velocity.y}, r.bulletSpeed, cfg.virtualLead);
    const mx = sx + Math.cos(angle) * (r.tankRadius + MUZZLE), my = sy + Math.sin(angle) * (r.tankRadius + MUZZLE);
    const path = traceBullet(world, mx, my, Math.cos(angle) * r.bulletSpeed, Math.sin(angle) * r.bulletSpeed, 0, 0, cfg.horizonFrames * FRAME, (fireFrame - 1) * FRAME);
    return {...sampleSegments(path, sampleTimes, false), weight: cfg.virtualWeight};
  }

  function trajectoryCost(px, py, threats) {
    let cost = 0, hits = 0;
    for (const th of threats) {
      let minClear = Infinity;
      for (let j = 0; j < samples; j++) {
        if (!th.live[j]) continue;
        const clear = Math.hypot(px[j] - th.xs[j], py[j] - th.ys[j]) - cfg.hitRadius;
        if (clear < cfg.safety) {
          cost += cfg.hitCost * th.weight * (1 + (samples - j) / samples);
          if (th.weight >= 1) hits++;
          minClear = Infinity;
          break;
        }
        if (clear < minClear) minClear = clear;
      }
      if (minClear < cfg.nearMiss) cost += cfg.nearMissCost * th.weight * ((cfg.nearMiss - minClear) / cfg.nearMiss) ** 2;
    }
    return {cost, hits};
  }

  function chooseMove(o, desired) {
    const me = o.self, e = o.opponent, threats = threatsFor(o), px = new Float64Array(samples), py = new Float64Array(samples);
    const enemyNext = {x: e.x + e.vx * TICK * FRAME, y: e.y + e.vy * TICK * FRAME};
    const readiness = e.cooldown < 0.25 ? 1 : 0.5;
    const oppFrame = Math.max(1, Math.ceil(e.cooldown / FRAME - 1e-6));
    const useVirtual = cfg.virtual && oppFrame <= 2 * TICK && Math.hypot(e.x - me.x, e.y - me.y) < cfg.virtualRange;
    const virtualNow = useVirtual && oppFrame <= TICK ? virtualThreat(o, oppFrame, me, {x: me.vx, y: me.vy}) : null;
    let best = null;
    for (const [ax, ay] of FIRST_MOVES) {
      const pos = {x: me.x, y: me.y}, path = [];
      for (let f = 1; f <= TICK; f++) {
        advance(world, pos, ax, ay);
        path.push({x: pos.x, y: pos.y});
        if (f % cfg.sampleStep === 0) { px[f / cfg.sampleStep - 1] = pos.x; py[f / cfg.sampleStep - 1] = pos.y; }
      }
      let danger = 0, hitPlans = 0, active = threats;
      if (useVirtual) {
        const extra = oppFrame <= TICK ? virtualNow : virtualThreat(o, oppFrame, pos, {x: (pos.x - me.x) / (TICK * FRAME), y: (pos.y - me.y) / (TICK * FRAME)});
        if (extra) active = [...threats, extra];
      }
      if (active.length) {
        danger = Infinity;
        for (const [bx, by] of SECOND_MOVES) {
          const p = {x: pos.x, y: pos.y};
          for (let f = TICK + 1; f <= cfg.horizonFrames; f++) {
            advance(world, p, bx, by);
            if (f % cfg.sampleStep === 0) { px[f / cfg.sampleStep - 1] = p.x; py[f / cfg.sampleStep - 1] = p.y; }
          }
          const result = trajectoryCost(px, py, active);
          if (result.hits) hitPlans++;
          if (result.cost < danger) danger = result.cost;
        }
      }
      const along = ((pos.x - me.x) * desired.x + (pos.y - me.y) * desired.y) / (world.step * TICK);
      let score = cfg.navWeight * along - danger - cfg.flexCost * hitPlans / SECOND_MOVES.length;
      const dE = Math.hypot(pos.x - enemyNext.x, pos.y - enemyNext.y);
      if (dE < cfg.minDistanceHard) score -= cfg.closeCost * 2;
      if (dE < stance.danger && lineClear(pos.x, pos.y, enemyNext.x, enemyNext.y, world.walls, 2)) score -= cfg.closeCost * readiness * (1 - dE / stance.danger);
      if (!best || score > best.score) best = {score, x: ax, y: ay, path, danger, hitPlans, threats: threats.length};
    }
    return best;
  }

  function pickGoal(o) {
    const me = o.self, e = o.opponent;
    const pref = stance.range, wVis = me.hp > e.hp ? cfg.wVisAhead : cfg.wVis;
    let best = null;
    for (const p of world.grid) {
      const dE = Math.hypot(p.x - e.x, p.y - e.y);
      let s = -Math.abs(dE - pref) / 100 * cfg.wRange;
      if (dE < stance.danger) s -= cfg.wClose * (stance.danger - dE) / stance.danger;
      if (lineClear(p.x, p.y, e.x, e.y, world.walls, 6)) s += wVis;
      s += Math.min(p.open, 90) / 90 * cfg.wOpen;
      s -= Math.hypot(p.x - me.x, p.y - me.y) / 300 * cfg.wTravel;
      if (goal && Math.hypot(p.x - goal.x, p.y - goal.y) < 50) s += cfg.wStick;
      if (!best || s > best.s) best = {x: p.x, y: p.y, s};
    }
    return best;
  }

  function opponentEscapes(o, react) {
    const e = o.opponent, paths = [];
    const speed = Math.hypot(e.vx, e.vy), cur = speed > 1 ? [e.vx / speed, e.vy / speed] : [0, 0];
    const options = [cur, ...ESCAPES];
    for (let k = 0; k < options.length; k++) {
      const pos = {x: e.x, y: e.y}, xs = new Float64Array(shotFrames), ys = new Float64Array(shotFrames);
      for (let f = 0; f < shotFrames; f++) {
        const [mx, my] = f < react ? cur : options[k];
        advance(world, pos, mx, my);
        xs[f] = pos.x;
        ys[f] = pos.y;
      }
      paths.push({xs, ys, blocked: false});
    }
    // Escape routes already crossed by existing bullets (any owner may hit after a bounce).
    for (const s of bulletSamples(o)) {
      for (const path of paths) {
        if (path.blocked) continue;
        for (let f = react, last = Math.min(shotFrames, react + cfg.blockFrames); f < last; f += 2) {
          if (s.live[f] && (s.owner !== e.id || s.bounced[f]) && Math.hypot(s.xs[f] - path.xs[f], s.ys[f] - path.ys[f]) < cfg.hitRadius) { path.blocked = true; break; }
        }
      }
    }
    return paths;
  }

  let sampledFrame = -1, sampledBullets = null;
  function bulletSamples(o) {
    if (sampledFrame === o.frame) return sampledBullets;
    sampledFrame = o.frame;
    sampledBullets = o.bullets.map(b => {
      const path = traceBullet(world, b.x, b.y, b.vx, b.vy, b.age, b.bounces, shotFrames * FRAME);
      const s = sampleSegments(path, shotTimes, false), bounced = new Uint8Array(shotFrames);
      let si = 0;
      for (let f = 0; f < shotFrames; f++) {
        while (si < path.length && path[si].t1 < shotTimes[f]) si++;
        if (si < path.length && path[si].bounces > 0) bounced[f] = 1;
      }
      return {...s, bounced, owner: b.owner};
    });
    return sampledBullets;
  }

  function evaluateShot(o, myPath, fireFrame, angle, escapePaths) {
    const me = o.self, r = o.rules;
    const origin = myPath[fireFrame - 1];
    const sx = origin.x + Math.cos(angle) * (r.tankRadius + MUZZLE), sy = origin.y + Math.sin(angle) * (r.tankRadius + MUZZLE);
    if (sx <= 12 || sx >= o.width - 12 || sy <= 12 || sy >= o.height - 12) return null;
    for (const w of world.walls) if (circleRect(sx, sy, 4, w)) return null;
    const vx = Math.cos(angle) * r.bulletSpeed, vy = Math.sin(angle) * r.bulletSpeed;
    const path = traceBullet(world, sx, sy, vx, vy, 0, 0, cfg.maxShotTime, (fireFrame - 1) * FRAME);
    const s = sampleSegments(path, shotTimes, false);
    const cur = escapePaths[0];
    let minCur = Infinity, when = 0;
    for (let f = fireFrame - 1; f < shotFrames; f++) {
      if (!s.live[f]) continue;
      const c = Math.hypot(s.xs[f] - cur.xs[f], s.ys[f] - cur.ys[f]) - cfg.hitRadius;
      if (c < minCur) { minCur = c; when = f; }
    }
    if (minCur >= -1) return null;
    let escapes = 0;
    for (let k = 1; k < escapePaths.length; k++) {
      const esc = escapePaths[k];
      if (esc.blocked) continue;
      let minClear = Infinity;
      for (let f = fireFrame - 1; f < shotFrames; f++) {
        if (!s.live[f]) continue;
        const c = Math.hypot(s.xs[f] - esc.xs[f], s.ys[f] - esc.ys[f]) - cfg.hitRadius;
        if (c < minClear) minClear = c;
      }
      if (minClear >= cfg.escapeMargin) escapes++;
    }
    let risk = 0;
    for (const seg of path) {
      if (seg.bounces === 0 || seg.t0 > cfg.selfRiskWindow) continue;
      const t1 = Math.min(seg.t1, cfg.selfRiskWindow);
      const rx = me.x - seg.x, ry = me.y - seg.y, vv = seg.vx * seg.vx + seg.vy * seg.vy;
      const tc = clamp((rx * seg.vx + ry * seg.vy) / vv, 0, Math.max(0, t1 - seg.t0));
      const d = Math.hypot(seg.x + seg.vx * tc - me.x, seg.y + seg.vy * tc - me.y);
      if (d < cfg.selfRiskRadius) risk = Math.max(risk, 1 - d / cfg.selfRiskRadius);
    }
    const impact = (when + 1) * FRAME;
    return {angle, fireFrame, escapes, risk, impact, bounces: Math.max(0, path.findIndex(seg => seg.t1 >= impact))};
  }

  // Finds the best shot reachable within the aim look-ahead, firing only at exact turret angles.
  function planShot(o, move, baseAim) {
    const me = o.self, r = o.rules;
    const cdFrames = Math.max(1, Math.ceil(me.cooldown / FRAME - 1e-6));
    if (cdFrames > cfg.aimLookahead) return null;
    if (o.bullets.filter(b => b.owner === me.id).length >= r.maxBullets && cdFrames <= TICK) return null;
    const myPath = move.path.slice();
    const pos = {...myPath[myPath.length - 1]};
    while (myPath.length < cfg.aimLookahead) { advance(world, pos, move.x, move.y); myPath.push({x: pos.x, y: pos.y}); }
    const escapeSets = new Map();
    const omega = r.turretSpeed * FRAME;
    const angles = [baseAim, baseAim - 0.04, baseAim + 0.04, baseAim - 0.09, baseAim + 0.09];
    if (cfg.sweep) for (let i = 0; i < cfg.sweepSteps; i++) angles.push(-Math.PI + (i + 0.5) * 2 * Math.PI / cfg.sweepSteps);
    let best = null;
    for (const raw of angles) {
      const angle = wrap(raw);
      const rot = Math.ceil(Math.abs(wrap(angle - me.angle)) / omega - 1e-9);
      let tick = 0;
      while (Math.max(cdFrames, TICK * tick + 1) < rot) tick++;
      const fireFrame = Math.max(cdFrames, TICK * tick + 1);
      if (fireFrame > cfg.aimLookahead) continue;
      const react = TICK * (tick + 1);
      if (!escapeSets.has(react)) escapeSets.set(react, opponentEscapes(o, react));
      const shot = evaluateShot(o, myPath, fireFrame, angle, escapeSets.get(react));
      if (!shot || shot.risk >= 0.25) continue;
      if (!best || shot.escapes < best.escapes || (shot.escapes === best.escapes && (shot.fireFrame < best.fireFrame || (shot.fireFrame === best.fireFrame && shot.risk < best.risk)))) best = shot;
    }
    return best;
  }

  let looseShots = 0, looseHits = 0, stance = null;
  const pending = [];

  return function act(o) {
    if (!world) world = buildWorld(o);
    const me = o.self, e = o.opponent, r = o.rules;
    const dx = e.x - me.x, dy = e.y - me.y, d = Math.hypot(dx, dy) || 1;
    const visible = lineClear(me.x, me.y, e.x, e.y, world.walls, 4);

    for (let i = pending.length - 1; i >= 0; i--) {
      if (o.time < pending[i].resolveAt) continue;
      if (e.hp < pending[i].hp) looseHits++;
      pending.splice(i, 1);
    }

    if (me.hp > e.hp) stance = {range: cfg.rangeAhead, danger: cfg.dangerAhead, escapes: cfg.maxEscapesAhead};
    else if (me.hp < e.hp) stance = {range: cfg.rangeBehind, danger: cfg.dangerBehind, escapes: cfg.maxEscapesBehind};
    else stance = {range: cfg.range, danger: cfg.dangerRange, escapes: cfg.maxEscapes};

    if (!goal || o.time >= nextGoal) {
      goal = pickGoal(o) || {x: me.x, y: me.y};
      nextGoal = o.time + cfg.goalInterval;
    }
    const waypoint = route(world, me, goal);
    const gx = waypoint.x - me.x, gy = waypoint.y - me.y, gd = Math.hypot(gx, gy);
    if (o.time >= nextFlip || !validPosition(me.x - dy / d * orbit * 50, me.y + dx / d * orbit * 50, world.walls)) {
      if (o.time >= nextFlip) nextFlip = o.time + 1.2 + random() * 2.5;
      orbit = -orbit;
    }
    const pull = gd > 1 ? Math.min(1, gd / 50) : 0;
    const strafe = visible ? cfg.strafe : cfg.strafe * 0.3;
    const desired = {x: (gd > 1 ? gx / gd : 0) * pull - dy / d * orbit * strafe, y: (gd > 1 ? gy / gd : 0) * pull + dx / d * orbit * strafe};
    const len = Math.hypot(desired.x, desired.y) || 1;
    desired.x /= len;
    desired.y /= len;

    const move = chooseMove(o, desired);
    const baseAim = interceptAngle(me, e, r.bulletSpeed, cfg.lead);
    let aim = baseAim, fire = false, shotInfo = null;
    let allowed = stance.escapes;
    if (cfg.adaptive) {
      const rate = (looseHits + cfg.loosePrior * cfg.loosePriorShots) / (looseShots + cfg.loosePriorShots);
      if (rate >= cfg.looseRate) allowed = Math.max(allowed, cfg.looseEscapes);
      else if (looseShots < cfg.exploreShots) allowed = Math.max(allowed, cfg.exploreEscapes);
    }
    const shot = planShot(o, move, baseAim);
    if (shot && shot.escapes <= allowed) {
      aim = shot.angle;
      if (shot.fireFrame <= TICK) {
        fire = true;
        if (shot.escapes > 0) {
          looseShots++;
          pending.push({resolveAt: o.time + shot.impact + 0.15, hp: e.hp});
        }
        shotInfo = {escapes: shot.escapes, dist: d, impact: Math.round(shot.impact * 10) / 10, bounces: shot.bounces, risk: shot.risk > 0 ? 1 : 0, hpDiff: me.hp - e.hp, visible: visible ? 1 : 0};
      }
    }
    if (cfg.debug) cfg.debug({t: +o.time.toFixed(2), move: [+move.x.toFixed(2), +move.y.toFixed(2)], danger: Math.round(move.danger), threats: move.threats, fire, shot: shotInfo, visible, d: Math.round(d)});
    return {moveX: move.x, moveY: move.y, aimAngle: aim, fire};
  };
}
