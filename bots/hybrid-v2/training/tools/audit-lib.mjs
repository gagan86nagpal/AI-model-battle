// Physics-grounded match auditor. Replays a recorded match with the shared engine and asks, using exact
// bullet physics and a search over the victim's 10 Hz movement choices:
//   - for every hit taken: could the victim still have escaped once the bullet was visible?
//   - for every shot fired: was it a forced shot (no escape for the victim, while one existed without it)?
//   - for every decision tick with a ready gun: did any reachable aim angle produce a forced shot?
// Escape search is conservative: 16 compass moves + stop (confirmed with 32 + stop before declaring "no
// escape"), positions merged on a small grid, future bullets ignored, opponent replayed open-loop.
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export const ROOT = resolve(process.env.ARENA_ROOT || fileURLToPath(new URL('../../../../', import.meta.url)));
const E = await import(pathToFileURL(resolve(ROOT, 'src/engine.js')).href);
const {WIDTH, HEIGHT, DT, RULES, circleRect, rayCircle, createMatch, step} = E;

const TICK = 6;
const R = RULES.tankRadius;
const BR = RULES.bulletRadius;
const HIT = R + BR;
const SPEED = RULES.tankSpeed;
const STEP = SPEED * DT;
const LO_X = R + 8, HI_X = WIDTH - R - 8, LO_Y = R + 8, HI_Y = HEIGHT - R - 8;
const TURRET_STEP = RULES.turretSpeed * DT;
const MUZZLE = R + 8;
export const SHOT_HORIZON = 120;
const AIM_STEP = 0.03;

const dirs = n => [...Array.from({length: n}, (_, i) => [Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n)]), [0, 0]];
const DIRS_FAST = dirs(16);
const DIRS_FINE = dirs(32);

const MOVED = [0, 0];
function moveTank(x, y, mx, my, walls) {
  const ox = x, oy = y;
  x = Math.max(LO_X, Math.min(HI_X, x + mx * SPEED * DT));
  for (const w of walls) if (circleRect(x, y, R, w)) { x = ox; break; }
  y = Math.max(LO_Y, Math.min(HI_Y, y + my * SPEED * DT));
  for (const w of walls) if (circleRect(x, y, R, w)) { y = oy; break; }
  MOVED[0] = x; MOVED[1] = y;
}

const expandWalls = walls => walls.map(w => { const lo = [w.x - BR, w.y - BR]; return [lo[0], lo[1], lo[0] + (w.w + 2 * BR), lo[1] + (w.h + 2 * BR)]; });

// Same slab test as the engine's rayRect, without allocations. Returns t or -1 and sets HNX/HNY.
let HNX = 0, HNY = 0;
function rayBox(x, y, dx, dy, b) {
  let enter = -Infinity, exit = Infinity, nx = 0, ny = 0;
  if (Math.abs(dx) < 1e-12) { if (x < b[0] || x > b[2]) return -1; }
  else {
    let a = (b[0] - x) / dx, c = (b[2] - x) / dx, sign = -1;
    if (a > c) { const t = a; a = c; c = t; sign = 1; }
    if (a > enter) { enter = a; nx = sign || 0; ny = 0; }
    if (c < exit) exit = c;
    if (enter > exit) return -1;
  }
  if (Math.abs(dy) < 1e-12) { if (y < b[1] || y > b[3]) return -1; }
  else {
    let a = (b[1] - y) / dy, c = (b[3] - y) / dy, sign = -1;
    if (a > c) { const t = a; a = c; c = t; sign = 1; }
    if (a > enter) { enter = a; nx = 0; ny = sign || 0; }
    if (c < exit) exit = c;
    if (enter > exit) return -1;
  }
  if (exit < 0 || enter > 1) return -1;
  HNX = nx; HNY = ny;
  return Math.max(0, enter);
}

// Mirrors the engine's moveBullet for one frame and returns the straight sub-segments as a flat array
// [x, y, dx, dy, bounces, ...]. `absorber` is the non-victim tank or null.
function stepBullet(b, ewalls, absorber) {
  const out = [];
  let remaining = DT;
  const r = BR;
  for (let it = 0; it < 5 && remaining > 1e-7; it++) {
    let ht = Infinity, hnx = 0, hny = 0, tank = false;
    const dx = b.vx * remaining, dy = b.vy * remaining;
    const consider = (t, nx, ny, isTank) => { if (t >= -1e-8 && t <= 1 && t < ht) { ht = t; hnx = nx; hny = ny; tank = isTank; } };
    if (dx < 0) consider((8 + r - b.x) / dx, 1, 0, false);
    if (dx > 0) consider((WIDTH - 8 - r - b.x) / dx, -1, 0, false);
    if (dy < 0) consider((8 + r - b.y) / dy, 0, 1, false);
    if (dy > 0) consider((HEIGHT - 8 - r - b.y) / dy, 0, -1, false);
    for (const w of ewalls) { const t = rayBox(b.x, b.y, dx, dy, w); if (t >= 0) consider(t, HNX, HNY, false); }
    if (absorber && !(absorber.id === b.owner && b.bounces === 0)) {
      const t = rayCircle(b.x, b.y, dx, dy, absorber.x, absorber.y, R + r);
      if (t !== null) consider(t, 0, 0, true);
    }
    const hit = ht !== Infinity;
    const segT = hit ? Math.max(0, ht) : 1;
    out.push(b.x, b.y, dx * segT, dy * segT, b.bounces);
    if (!hit) { b.x += dx; b.y += dy; break; }
    b.x += dx * ht; b.y += dy * ht;
    if (tank) { b.dead = true; break; }
    const dot = b.vx * hnx + b.vy * hny;
    b.vx -= 2 * dot * hnx; b.vy -= 2 * dot * hny;
    b.x += hnx * 0.02; b.y += hny * 0.02;
    b.bounces++;
    remaining *= Math.max(0, 1 - ht);
    if (b.bounces > RULES.maxBounces) { b.dead = true; break; }
  }
  b.age += DT;
  if (b.age > RULES.bulletLifetime) b.dead = true;
  if (!Number.isFinite(b.x + b.y)) b.dead = true;
  return out;
}

const snap = s => ({
  done: s.done,
  tanks: s.tanks.map(t => ({x: t.x, y: t.y, angle: t.angle, cooldown: t.cooldown, hp: t.hp})),
  bullets: s.bullets.map(b => ({id: b.id, owner: b.owner, x: b.x, y: b.y, vx: b.vx, vy: b.vy, age: b.age, bounces: b.bounces})),
});

export function replay({seed, map, duration, swap, actions}) {
  const state = createMatch({seed, map, duration, swap});
  const snaps = [snap(state)];
  const firstSeen = new Map();
  const hits = [];
  for (let f = 0; !state.done; f++) {
    const before = snaps[f];
    const nextBefore = state.nextBullet;
    step(state, actions[f] || [{}, {}]);
    const after = snap(state);
    snaps.push(after);
    for (const b of after.bullets) if (!firstSeen.has(b.id)) firstSeen.set(b.id, f + 1);
    const alive = new Set(after.bullets.map(b => b.id));
    const used = new Set();
    for (const e of state.events) {
      if (e.type !== 'hit') continue;
      let best = null, bestD = 14;
      for (const b of before.bullets) {
        if (b.owner !== e.owner || alive.has(b.id) || used.has(b.id)) continue;
        const d = Math.hypot(b.x - e.x, b.y - e.y);
        if (d < bestD) { best = b.id; bestD = d; }
      }
      if (best === null) for (let id = nextBefore; id < state.nextBullet; id++) if (!alive.has(id) && !used.has(id)) { best = id; firstSeen.set(id, f + 1); break; }
      if (best !== null) used.add(best);
      hits.push({frame: f, owner: e.owner, target: e.target, bullet: best});
    }
  }
  return {walls: state.walls, snaps, firstSeen, hits, winner: state.winner, reason: state.reason, frames: state.frame};
}

function segPointDist(x, y, dx, dy, px, py) {
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - x) * dx + (py - y) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x + dx * t - px, y + dy * t - py);
}

export function audit(match, {opportunities = true} = {}) {
  const {walls, snaps, firstSeen, hits} = match;
  const ewalls = expandWalls(walls);
  const last = snaps.length - 1;
  const absorberAt = (victim, f) => { const t = snaps[Math.min(f + 1, last)].tanks[1 - victim]; return t.hp > 0 ? {id: 1 - victim, x: t.x, y: t.y} : null; };

  // A trajectory is {owner, start, segs[]} where segs[k] is the flat sub-segment list for absolute frame start+k.
  function simulate(b, start, frames, victim) {
    const live = {...b};
    const segs = [];
    for (let k = 0; k < frames && !live.dead; k++) segs.push(stepBullet(live, ewalls, absorberAt(victim, start + k)));
    return {owner: b.owner, start, segs};
  }
  const trajCache = new Map();
  function trajectory(id, victim) {
    const key = id * 2 + victim;
    let t = trajCache.get(key);
    if (!t) {
      const f = firstSeen.get(id);
      const b = snaps[f]?.bullets.find(x => x.id === id);
      t = b ? simulate(b, f, Math.ceil(RULES.bulletLifetime / DT) + 2, victim) : {owner: -1, start: 0, segs: []};
      trajCache.set(key, t);
    }
    return t;
  }

  function hitAt(trajs, f, x, y, victim) {
    for (const t of trajs) {
      const k = f - t.start;
      if (k < 0 || k >= t.segs.length) continue;
      if (t.owner === victim) { const s = t.segs[k]; for (let i = 0; i < s.length; i += 5) if (s[i + 4] > 0 && rayCircle(s[i], s[i + 1], s[i + 2], s[i + 3], x, y, HIT) !== null) return true; continue; }
      const s = t.segs[k];
      for (let i = 0; i < s.length; i += 5) if (rayCircle(s[i], s[i + 1], s[i + 2], s[i + 3], x, y, HIT) !== null) return true;
    }
    return false;
  }

  function threatens(t, d, horizon, x, y) {
    for (let f = d; f < d + horizon; f++) {
      const k = f - t.start;
      if (k < 0) continue;
      if (k >= t.segs.length) return false;
      const reach = STEP * (f - d + 1) + HIT + 2;
      const s = t.segs[k];
      for (let i = 0; i < s.length; i += 5) if (segPointDist(s[i], s[i + 1], s[i + 2], s[i + 3], x, y) <= reach) return true;
    }
    return false;
  }

  function searchEscape(x0, y0, d, trajs, victim, horizon, directions, quantum, budget) {
    const ticks = Math.ceil(horizon / TICK);
    const visited = new Set();
    let nodes = 0;
    const live = trajs.filter(t => t.start + t.segs.length > d && t.start < d + horizon);
    function dfs(tick, x, y) {
      if (tick >= ticks) return true;
      const key = tick * 1e6 + Math.round(x / quantum) * 1000 + Math.round(y / quantum);
      if (visited.has(key)) return false;
      visited.add(key);
      if (++nodes > budget) throw budget;
      const f0 = d + tick * TICK, f1 = Math.min(d + horizon, f0 + TICK);
      for (const [mx, my] of directions) {
        let px = x, py = y, ok = true;
        for (let f = f0; f < f1; f++) {
          moveTank(px, py, mx, my, walls); px = MOVED[0]; py = MOVED[1];
          if (hitAt(live, f, px, py, victim)) { ok = false; break; }
        }
        if (ok && dfs(tick + 1, px, py)) return true;
      }
      return false;
    }
    try { return dfs(0, x0, y0); } catch (e) { if (e === budget) return null; throw e; }
  }

  const canEscape = (x, y, d, trajs, victim, horizon) => {
    if (searchEscape(x, y, d, trajs, victim, horizon, DIRS_FAST, 3, 40000) === true) return true;
    return searchEscape(x, y, d, trajs, victim, horizon, DIRS_FINE, 2, 150000);
  };
  const trajsAt = (d, victim, exclude = () => false) => snaps[d].bullets.filter(b => !exclude(b)).map(b => trajectory(b.id, victim));

  const sides = [0, 1].map(() => ({
    hitsDealt: 0, hitsTaken: 0, selfHits: 0,
    takenUnreactable: 0, takenForced: 0, takenAvoidable: 0, takenUnknown: 0,
    shots: 0, forcedShots: 0, forcedShotsUnknown: 0,
    readyTicks: 0, opportunities: 0, captured: 0, doomedTicks: 0,
  }));
  const hitByBullet = new Map(hits.filter(h => h.bullet !== null).map(h => [h.bullet, h]));
  const decisionAtOrAfter = f => Math.ceil(f / TICK) * TICK;

  for (const h of hits) {
    const victim = h.target;
    if (h.owner === victim) { sides[victim].selfHits++; continue; }
    sides[h.owner].hitsDealt++;
    sides[victim].hitsTaken++;
    const seen = h.bullet !== null ? firstSeen.get(h.bullet) : h.frame + 1;
    const d = decisionAtOrAfter(seen);
    if (d > h.frame) { sides[victim].takenUnreactable++; continue; }
    const horizon = Math.min(180, Math.max(12, h.frame - d + 30));
    const t = snaps[d].tanks[victim];
    const ok = canEscape(t.x, t.y, d, trajsAt(d, victim), victim, horizon);
    if (ok === true) sides[victim].takenAvoidable++;
    else if (ok === false) sides[victim].takenForced++;
    else sides[victim].takenUnknown++;
  }

  const forcedShotTicks = [new Set(), new Set()];
  for (const [id, seen] of firstSeen) {
    const b0 = snaps[seen]?.bullets.find(b => b.id === id);
    const owner = b0 ? b0.owner : hitByBullet.get(id)?.owner;
    if (owner === undefined) continue;
    const victim = 1 - owner;
    sides[owner].shots++;
    const tick = Math.floor((seen - 1) / TICK) * TICK;
    const d = decisionAtOrAfter(seen);
    const hit = hitByBullet.get(id);
    if (hit && hit.target === victim && hit.frame < d) { sides[owner].forcedShots++; forcedShotTicks[owner].add(tick); continue; }
    if (d > last || !snaps[d].bullets.some(b => b.id === id)) continue;
    const t = snaps[d].tanks[victim];
    if (t.hp <= 0 || !threatens(trajectory(id, victim), d, SHOT_HORIZON, t.x, t.y)) continue;
    const withShot = canEscape(t.x, t.y, d, trajsAt(d, victim), victim, SHOT_HORIZON);
    if (withShot === true) continue;
    if (withShot === null) { sides[owner].forcedShotsUnknown++; continue; }
    if (canEscape(t.x, t.y, d, trajsAt(d, victim, b => b.id === id), victim, SHOT_HORIZON) === true) { sides[owner].forcedShots++; forcedShotTicks[owner].add(tick); }
  }

  if (opportunities) {
    for (let d = 0; d + TICK <= last; d += TICK) {
      if (snaps[d].done) break;
      for (const shooter of [0, 1]) {
        const victim = 1 - shooter;
        const me = snaps[d].tanks[shooter], them = snaps[d + TICK].tanks[victim];
        if (me.hp <= 0 || them.hp <= 0) continue;
        if (snaps[d].bullets.filter(b => b.owner === shooter).length >= RULES.maxBullets) continue;
        let j0 = -1;
        for (let j = 0; j < TICK; j++) if (me.cooldown - (j + 1) * DT <= 1e-8) { j0 = j; break; }
        if (j0 < 0) continue;
        sides[shooter].readyTicks++;
        const after = d + TICK;
        const existing = trajsAt(after, victim, b => b.owner === shooter && firstSeen.get(b.id) > d);
        if (canEscape(them.x, them.y, after, existing, victim, SHOT_HORIZON) !== true) { sides[shooter].doomedTicks++; continue; }
        // With fire held for the tick, the engine fires on the first ready frame j0, after the turret has
        // turned at most (j0 + 1) frames toward the requested angle.
        let found = false;
        const j = j0;
        const span = (j0 + 1) * TURRET_STEP;
        for (let delta = -span; delta <= span + 1e-9 && !found; delta += AIM_STEP) {
          const angle = me.angle + delta;
          const pos = snaps[d + j + 1].tanks[shooter];
          const x = pos.x + Math.cos(angle) * MUZZLE, y = pos.y + Math.sin(angle) * MUZZLE;
          if (!(x > 12 && x < WIDTH - 12 && y > 12 && y < HEIGHT - 12) || walls.some(w => circleRect(x, y, 4, w))) continue;
          const b = {owner: shooter, x, y, vx: Math.cos(angle) * RULES.bulletSpeed, vy: Math.sin(angle) * RULES.bulletSpeed, age: 0, bounces: 0};
          let early = false;
          for (let f = d + j; f < after && !b.dead; f++) {
            const s = stepBullet(b, ewalls, absorberAt(victim, f));
            const v = snaps[f + 1].tanks[victim];
            for (let i = 0; i < s.length && !early; i += 5) if (rayCircle(s[i], s[i + 1], s[i + 2], s[i + 3], v.x, v.y, HIT) !== null) early = true;
            if (early) break;
          }
          if (early) { found = true; break; }
          if (b.dead) continue;
          const t = simulate(b, after, SHOT_HORIZON, victim);
          if (!threatens(t, after, SHOT_HORIZON, them.x, them.y)) continue;
          if (canEscape(them.x, them.y, after, [...existing, t], victim, SHOT_HORIZON) === false) found = true;
        }
        if (found) {
          sides[shooter].opportunities++;
          if (forcedShotTicks[shooter].has(d)) sides[shooter].captured++;
        }
      }
    }
  }
  return sides;
}
