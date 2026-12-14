import {
  WIDTH,
  HEIGHT,
  DT,
  lineClear,
  validPosition,
  circleRect,
  rayRect,
  wrap,
  clamp,
  rng,
} from '../../src/engine.js';

export const metadata = {
  name: 'Gemini 4 Neon',
  author: 'Gemini 4 Neon',
  model: 'gemini-4-neon',
  version: '1.0.0',
};

const COMPASS_16 = Array.from({ length: 16 }, (_, i) => {
  const a = (i * Math.PI) / 8;
  return { mx: Math.cos(a), my: Math.sin(a) };
});
const MOVE_CANDIDATES = [...COMPASS_16, { mx: 0, my: 0 }];

const CONT_DIRS = [
  ...Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return { mx: Math.cos(a), my: Math.sin(a) };
  }),
  { mx: 0, my: 0 },
];

const FAN_24 = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
const PHASE2_DURATIONS = [0.25, 0.35, 0.55];

function hypot2(dx, dy) {
  return Math.sqrt(dx * dx + dy * dy);
}

function simTankStep(x, y, mx, my, dt, walls, r, speed) {
  const m2 = mx * mx + my * my;
  if (m2 > 1) {
    const inv = 1 / Math.sqrt(m2);
    mx *= inv;
    my *= inv;
  }
  const dx = mx * speed * dt;
  const dy = my * speed * dt;
  const lo = r + 8;
  const hiX = WIDTH - lo;
  const hiY = HEIGHT - lo;
  let nx = x + dx;
  if (nx < lo) nx = lo;
  else if (nx > hiX) nx = hiX;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (nx + r > w.x && nx - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h) {
      if (circleRect(nx, y, r, w)) {
        nx = x;
        break;
      }
    }
  }
  let ny = y + dy;
  if (ny < lo) ny = lo;
  else if (ny > hiY) ny = hiY;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (nx + r > w.x && nx - r < w.x + w.w && ny + r > w.y && ny - r < w.y + w.h) {
      if (circleRect(nx, ny, r, w)) {
        ny = y;
        break;
      }
    }
  }
  return { x: nx, y: ny };
}

function localClearance(x, y, walls, r) {
  const pad = r + 8;
  let minD = Math.min(x - pad, WIDTH - pad - x, y - pad, HEIGHT - pad - y);
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const cx = x < w.x ? w.x : x > w.x + w.w ? w.x + w.w : x;
    const cy = y < w.y ? w.y : y > w.y + w.h ? w.y + w.h : y;
    const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) - r;
    if (d < minD) minD = d;
  }
  return minD;
}

function buildMapCache(walls, rules) {
  const br = rules.bulletRadius;
  const tr = rules.tankRadius;
  const expandedBullet = walls.map((w) => ({
    x: w.x - br,
    y: w.y - br,
    w: w.w + 2 * br,
    h: w.h + 2 * br,
  }));

  const surfaces = [
    { type: 'v', pos: 8 + br, min: 8 + br, max: HEIGHT - 8 - br, nx: 1, ny: 0 },
    { type: 'v', pos: WIDTH - 8 - br, min: 8 + br, max: HEIGHT - 8 - br, nx: -1, ny: 0 },
    { type: 'h', pos: 8 + br, min: 8 + br, max: WIDTH - 8 - br, nx: 0, ny: 1 },
    { type: 'h', pos: HEIGHT - 8 - br, min: 8 + br, max: WIDTH - 8 - br, nx: 0, ny: -1 },
  ];
  for (const w of expandedBullet) {
    surfaces.push({ type: 'v', pos: w.x, min: w.y, max: w.y + w.h, nx: -1, ny: 0 });
    surfaces.push({ type: 'v', pos: w.x + w.w, min: w.y, max: w.y + w.h, nx: 1, ny: 0 });
    surfaces.push({ type: 'h', pos: w.y, min: w.x, max: w.x + w.w, nx: 0, ny: -1 });
    surfaces.push({ type: 'h', pos: w.y + w.h, min: w.x, max: w.x + w.w, nx: 0, ny: 1 });
  }

  const pad = tr + 11;
  const nodes = [];
  for (const w of walls) {
    for (const x of [w.x - pad, w.x + w.w + pad]) {
      for (const y of [w.y - pad, w.y + w.h + pad]) {
        if (validPosition(x, y, walls, tr)) {
          nodes.push({ x, y });
        }
      }
    }
  }
  const n = nodes.length;
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (lineClear(nodes[i].x, nodes[i].y, nodes[j].x, nodes[j].y, walls, tr + 1.5)) {
        const d = hypot2(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        adj[i].push({ to: j, d });
        adj[j].push({ to: i, d });
      }
    }
  }

  return { expandedBullet, surfaces, nodes, adj };
}

function findNextWaypoint(sx, sy, tx, ty, walls, rules, cache) {
  const tr = rules.tankRadius;
  if (lineClear(sx, sy, tx, ty, walls, tr + 1.5)) {
    return { x: tx, y: ty, dist: hypot2(tx - sx, ty - sy) };
  }
  const nodes = cache.nodes;
  const n = nodes.length;
  const total = n + 2;
  const dist = new Float64Array(total).fill(Infinity);
  const prev = new Int32Array(total).fill(-1);
  const done = new Uint8Array(total);
  dist[n] = 0;

  const startEdges = [];
  const goalVis = new Uint8Array(n);
  const goalDist = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const nd = nodes[i];
    if (lineClear(sx, sy, nd.x, nd.y, walls, tr + 1.5)) {
      startEdges.push({ to: i, d: hypot2(nd.x - sx, nd.y - sy) });
    }
    if (lineClear(tx, ty, nd.x, nd.y, walls, tr + 1.5)) {
      goalVis[i] = 1;
      goalDist[i] = hypot2(nd.x - tx, nd.y - ty);
    }
  }

  for (let k = 0; k < total; k++) {
    let u = -1;
    let bestD = Infinity;
    for (let i = 0; i < total; i++) {
      if (!done[i] && dist[i] < bestD) {
        bestD = dist[i];
        u = i;
      }
    }
    if (u < 0 || u === n + 1) break;
    done[u] = 1;

    if (u === n) {
      for (let j = 0; j < startEdges.length; j++) {
        const e = startEdges[j];
        const nd = bestD + e.d;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = u;
        }
      }
    } else if (u < n) {
      const edges = cache.adj[u];
      for (let j = 0; j < edges.length; j++) {
        const e = edges[j];
        if (done[e.to]) continue;
        const nd = bestD + e.d;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = u;
        }
      }
      if (goalVis[u]) {
        const nd = bestD + goalDist[u];
        if (nd < dist[n + 1]) {
          dist[n + 1] = nd;
          prev[n + 1] = u;
        }
      }
    }
  }

  if (prev[n + 1] < 0) {
    return { x: tx, y: ty, dist: hypot2(tx - sx, ty - sy) };
  }
  let cur = n + 1;
  while (prev[cur] !== n && prev[cur] >= 0) {
    cur = prev[cur];
  }
  if (cur < n) {
    return { x: nodes[cur].x, y: nodes[cur].y, dist: dist[n + 1] };
  }
  return { x: tx, y: ty, dist: dist[n + 1] };
}

function traceRaySegments(x0, y0, vx0, vy0, startBounces, maxTime, maxBounces, rules, expWalls) {
  const segs = [];
  const br = rules.bulletRadius;
  let x = x0;
  let y = y0;
  let vx = vx0;
  let vy = vy0;
  let start = 0;
  let bounces = startBounces;
  const xMin = 8 + br;
  const xMax = WIDTH - 8 - br;
  const yMin = 8 + br;
  const yMax = HEIGHT - 8 - br;

  for (let k = 0; k <= maxBounces - startBounces + 1 && start < maxTime - 1e-6; k++) {
    const len = maxTime - start;
    const dx = vx * len;
    const dy = vy * len;
    let bestT = 2;
    let nx = 0;
    let ny = 0;

    if (dx < -1e-9) {
      const t = (xMin - x) / dx;
      if (t >= -1e-7 && t < bestT) {
        bestT = t;
        nx = 1;
        ny = 0;
      }
    } else if (dx > 1e-9) {
      const t = (xMax - x) / dx;
      if (t >= -1e-7 && t < bestT) {
        bestT = t;
        nx = -1;
        ny = 0;
      }
    }
    if (dy < -1e-9) {
      const t = (yMin - y) / dy;
      if (t >= -1e-7 && t < bestT) {
        bestT = t;
        nx = 0;
        ny = 1;
      }
    } else if (dy > 1e-9) {
      const t = (yMax - y) / dy;
      if (t >= -1e-7 && t < bestT) {
        bestT = t;
        nx = 0;
        ny = -1;
      }
    }
    for (let i = 0; i < expWalls.length; i++) {
      const h = rayRect(x, y, dx, dy, expWalls[i]);
      if (h && h.t < bestT) {
        bestT = h.t;
        nx = h.nx;
        ny = h.ny;
      }
    }

    const hit = bestT <= 1;
    const clampedT = hit ? (bestT < 0 ? 0 : bestT) : 1;
    const finish = hit ? start + len * clampedT : maxTime;
    segs.push({ x, y, vx, vy, start, end: finish, bounces });
    if (!hit) break;
    x += dx * clampedT;
    y += dy * clampedT;
    const dot = vx * nx + vy * ny;
    vx -= 2 * dot * nx;
    vy -= 2 * dot * ny;
    x += nx * 0.02;
    y += ny * 0.02;
    start = finish;
    bounces++;
    if (bounces > maxBounces) break;
  }
  return segs;
}

function forecastAllBullets(o, horizon, expWalls) {
  const dangers = [];
  const enemyDangers = []; // Bullets dangerous to the OPPONENT (all our bullets + enemy bounces>=1)
  const r = o.rules;
  const sid = o.self.id;
  for (let i = 0; i < o.bullets.length; i++) {
    const b = o.bullets[i];
    const maxT = Math.min(horizon, r.bulletLifetime - b.age);
    if (maxT <= 0.005) continue;
    const segs = traceRaySegments(b.x, b.y, b.vx, b.vy, b.bounces, maxT, r.maxBounces, r, expWalls);
    for (let j = 0; j < segs.length; j++) {
      const seg = segs[j];
      if (b.owner !== sid || seg.bounces > 0) {
        dangers.push({ ...seg, owner: b.owner, soft: 0 });
      }
      if (b.owner === sid || seg.bounces > 0) {
        enemyDangers.push({ ...seg, owner: b.owner });
      }
    }
  }
  return { dangers, enemyDangers };
}

function segMinDistSqSpan(sx, sy, svx, svy, sStart, sEnd, tx, ty, tvx, tvy, tStart, tEnd) {
  const lo = sStart > tStart ? sStart : tStart;
  const hi = sEnd < tEnd ? sEnd : tEnd;
  if (hi < lo) return null;
  const dtB = lo - sStart;
  const dtT = lo - tStart;
  const rx = sx + svx * dtB - (tx + tvx * dtT);
  const ry = sy + svy * dtB - (ty + tvy * dtT);
  const rvx = svx - tvx;
  const rvy = svy - tvy;
  const vv = rvx * rvx + rvy * rvy;
  let dt = 0;
  if (vv > 1e-6) {
    dt = -(rx * rvx + ry * rvy) / vv;
    if (dt < 0) dt = 0;
    else if (dt > hi - lo) dt = hi - lo;
  }
  const ex = rx + rvx * dt;
  const ey = ry + rvy * dt;
  return { d2: ex * ex + ey * ey, t: lo + dt };
}

function segMinDistSq(seg, tx, ty, tvx, tvy, tStart, tEnd) {
  return segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, seg.start, seg.end, tx, ty, tvx, tvy, tStart, tEnd);
}

function penaltyForDistSq(d2, t, softWeight) {
  if (softWeight > 0) {
    if (d2 >= 2916) return 0;
    const d = Math.sqrt(d2);
    const f = (54 - d) / 54;
    return softWeight * f * f * Math.exp(-t * 1.2);
  }
  if (d2 >= 3364) return 0;
  const d = Math.sqrt(d2);
  if (d < 23.5) {
    return (120000 + (23.5 - d) * 4000) * Math.exp(-t * 0.72);
  }
  if (d < 34) {
    const f = (34 - d) / 10.5;
    return 6800 * f * f * Math.exp(-t * 0.85);
  }
  const f = (58 - d) / 24;
  return 540 * f * f * Math.exp(-t * 1.15);
}

function evalPathDangerFast(x0, y0, clr0, mx, my, t0, segments, walls, r, speed, cutoffPen) {
  // Fast open-space shortcut: if clr0 > total possible travel distance (1.15 * 142 = 163.3u), single linear path!
  const totalDt = 1.15;
  if (clr0 > speed * totalDt + 2 || (mx === 0 && my === 0)) {
    const vx = mx * speed;
    const vy = my * speed;
    const en = t0 + totalDt;
    let pen = 0;
    let hit = false;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.end < t0 || seg.start > en) continue;
      const res = segMinDistSq(seg, x0, y0, vx, vy, t0, en);
      if (res) {
        if (seg.soft === 0 && res.d2 < 552.25) hit = true;
        pen += penaltyForDistSq(res.d2, res.t, seg.soft);
        if (pen > cutoffPen) return { pen, hit: true };
      }
    }
    return { pen, hit };
  }

  let cx = x0;
  let cy = y0;
  let pen = 0;
  let hit = false;
  let st = t0;
  let remClr = clr0;

  for (let s = 0; s < 3; s++) {
    const dt = PHASE2_DURATIONS[s];
    const en = st + dt;
    const stepDist = speed * dt;
    let nx, ny;
    if (remClr > stepDist + 1) {
      nx = cx + mx * stepDist;
      ny = cy + my * stepDist;
      remClr -= stepDist;
    } else {
      const nSub = s === 2 ? 3 : 2;
      const subDt = dt / nSub;
      let tx = cx;
      let ty = cy;
      for (let q = 0; q < nSub; q++) {
        const p = simTankStep(tx, ty, mx, my, subDt, walls, r, speed);
        tx = p.x;
        ty = p.y;
      }
      nx = tx;
      ny = ty;
      remClr = 0;
    }
    const vx = (nx - cx) / dt;
    const vy = (ny - cy) / dt;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.end < st || seg.start > en) continue;
      const res = segMinDistSq(seg, cx, cy, vx, vy, st, en);
      if (res) {
        if (seg.soft === 0 && res.d2 < 552.25) hit = true;
        pen += penaltyForDistSq(res.d2, res.t, seg.soft);
        if (pen > cutoffPen) return { pen, hit: true };
      }
    }
    cx = nx;
    cy = ny;
    st = en;
  }
  return { pen, hit };
}

function buildEnemyPredTable(e, walls, r, leadScale) {
  const pts = new Array(22);
  let x = e.x;
  let y = e.y;
  const vx = e.vx * leadScale;
  const vy = e.vy * leadScale;
  const spd = hypot2(vx, vy);
  pts[0] = { x, y };
  if (spd < 1) {
    for (let i = 1; i < 22; i++) pts[i] = { x, y };
    return pts;
  }
  const ux = vx / spd;
  const uy = vy / spd;
  for (let i = 1; i < 22; i++) {
    const p = simTankStep(x, y, ux, uy, 0.1, walls, r, spd);
    x = p.x;
    y = p.y;
    pts[i] = { x, y };
  }
  return pts;
}

function samplePredTable(table, t) {
  if (t <= 0) return table[0];
  const idx = t * 10;
  if (idx >= 21) return table[21];
  const i0 = idx | 0;
  const frac = idx - i0;
  const a = table[i0];
  const b = table[i0 + 1];
  return { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
}

function muzzleValid(sx, sy, angle, walls, r) {
  const mx = sx + Math.cos(angle) * (r + 8);
  const my = sy + Math.sin(angle) * (r + 8);
  if (mx <= 12 || mx >= WIDTH - 12 || my <= 12 || my >= HEIGHT - 12) return null;
  for (let i = 0; i < walls.length; i++) {
    if (circleRect(mx, my, 4, walls[i])) return null;
  }
  return { x: mx, y: my };
}

function checkShotSelfSafe(segs, sx, sy, svx, svy) {
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.bounces >= 1 && seg.start < 3.0) {
      const r0 = segMinDistSq(seg, sx, sy, 0, 0, 0, 3.0);
      const r1 = segMinDistSq(seg, sx, sy, svx * 0.65, svy * 0.65, 0, 2.2);
      const d0 = r0 ? Math.sqrt(r0.d2) : 999;
      const d1 = r1 ? Math.sqrt(r1.d2) : 999;
      const minD = d0 < d1 ? d0 : d1;
      const minT = Math.min(r0 ? r0.t : 99, r1 ? r1.t : 99);
      if ((minD < 38 && minT < 1.35) || (minD < 26 && minT < 2.85)) {
        return false;
      }
    }
  }
  return true;
}

// Build enemy's 9 escape trajectories (modeling 0.05s reaction delay at current velocity, then moving along CONT_DIRS)
// and evaluate baseline danger from ALL existing active bullets on each of the 9 escape branches!
function buildEnemyEscapeModel(e, enemyDangers, horizon, walls, rules) {
  const reactDt = 0.05;
  const eSpd = hypot2(e.vx, e.vy);
  const rx = eSpd > 1 ? e.vx / eSpd : 0;
  const ry = eSpd > 1 ? e.vy / eSpd : 0;
  const p0 = eSpd > 1 ? simTankStep(e.x, e.y, rx, ry, reactDt, walls, rules.tankRadius, Math.min(eSpd, rules.tankSpeed)) : { x: e.x, y: e.y };
  const vx0 = (p0.x - e.x) / reactDt;
  const vy0 = (p0.y - e.y) / reactDt;

  const subT1 = clamp(horizon * 0.45, 0.18, 0.45);
  const subT2 = clamp(horizon - reactDt - subT1, 0.18, 0.65);

  const branches = new Array(CONT_DIRS.length);
  for (let k = 0; k < CONT_DIRS.length; k++) {
    const d = CONT_DIRS[k];
    const p1a = simTankStep(p0.x, p0.y, d.mx, d.my, subT1 * 0.5, walls, rules.tankRadius, rules.tankSpeed);
    const p1 = simTankStep(p1a.x, p1a.y, d.mx, d.my, subT1 * 0.5, walls, rules.tankRadius, rules.tankSpeed);
    const vx1 = (p1.x - p0.x) / subT1;
    const vy1 = (p1.y - p0.y) / subT1;

    const p2a = simTankStep(p1.x, p1.y, d.mx, d.my, subT2 * 0.5, walls, rules.tankRadius, rules.tankSpeed);
    const p2 = simTankStep(p2a.x, p2a.y, d.mx, d.my, subT2 * 0.5, walls, rules.tankRadius, rules.tankSpeed);
    const vx2 = (p2.x - p1.x) / subT2;
    const vy2 = (p2.y - p1.y) / subT2;

    const t1 = reactDt;
    const t2 = reactDt + subT1;
    const t3 = t2 + subT2;

    // Minimum distance from existing active bullets on this branch
    let baseMinD = 999;
    for (let i = 0; i < enemyDangers.length; i++) {
      const seg = enemyDangers[i];
      if (seg.start > t3) continue;
      const r0 = segMinDistSq(seg, e.x, e.y, vx0, vy0, 0, t1);
      if (r0 && r0.d2 < baseMinD * baseMinD) baseMinD = Math.sqrt(r0.d2);
      const r1 = segMinDistSq(seg, p0.x, p0.y, vx1, vy1, t1, t2);
      if (r1 && r1.d2 < baseMinD * baseMinD) baseMinD = Math.sqrt(r1.d2);
      const r2 = segMinDistSq(seg, p1.x, p1.y, vx2, vy2, t2, t3);
      if (r2 && r2.d2 < baseMinD * baseMinD) baseMinD = Math.sqrt(r2.d2);
    }

    // Weight by how likely enemy is to take this branch (wall clearance + momentum alignment)
    const endClr = localClearance(p2.x, p2.y, walls, rules.tankRadius);
    const align = eSpd > 20 ? (d.mx * rx + d.my * ry) : (k === 8 ? 0.5 : 0);
    // Branches that barely moved because they walked straight into a wall are duplicate/inferior escapes
    const moved = hypot2(p2.x - p0.x, p2.y - p0.y);
    const weight = (1.0 + 0.35 * align) * (endClr < 12 ? 0.72 : 1.0) * (k < 8 && moved < 18 ? 0.4 : 1.0);

    branches[k] = {
      x0: e.x, y0: e.y, vx0, vy0, t1,
      x1: p0.x, y1: p0.y, vx1, vy1, t2,
      x2: p1.x, y2: p1.y, vx2, vy2, t3,
      baseMinD,
      weight,
      isCurrentVel: eSpd > 20 ? align > 0.78 : k === 8,
    };
  }
  return branches;
}

// Evaluate a candidate shot angle using BOTH exact intercept AND minimax escape-minimization against enemy's 9 branches!
function scoreCandidateShotMinimax(sx, sy, svx, svy, angle, branches, predTable, walls, rules, expWalls, maxBouncesAllowed, maxFlight, fireDelay) {
  const muz = muzzleValid(sx, sy, angle, walls, rules.tankRadius);
  if (!muz) return null;
  const bvx = Math.cos(angle) * rules.bulletSpeed;
  const bvy = Math.sin(angle) * rules.bulletSpeed;
  const safetyHorizon = maxFlight > 3.0 ? maxFlight : 3.0;
  const segs = traceRaySegments(muz.x, muz.y, bvx, bvy, 0, safetyHorizon, rules.maxBounces, rules, expWalls);

  if (!checkShotSelfSafe(segs, sx, sy, svx, svy)) return null;

  // Compute minimax kill pressure over enemy's 9 escape branches
  let worstBranchSafety = -1; // Higher = enemy has an easy safe escape; Lower = enemy is CHECKMATED!
  let killedBranches = 0;
  let newKilledBranches = 0;
  let weightedThreat = 0;
  let velBranchMinD = 999;
  let bestHitT = 99;
  let bestBounces = 99;
  let impactAngle = angle;

  for (let k = 0; k < branches.length; k++) {
    const br = branches[k];
    let shotMinD = 999;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg.bounces > maxBouncesAllowed || seg.start > maxFlight) continue;
      const sStart = seg.start + fireDelay;
      const sEnd = (seg.end < maxFlight ? seg.end : maxFlight) + fireDelay;
      if (sStart > br.t3 || sEnd < 0) continue;

      const r0 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, sStart, sEnd, br.x0, br.y0, br.vx0, br.vy0, 0, br.t1);
      if (r0 && r0.d2 < shotMinD * shotMinD) {
        shotMinD = Math.sqrt(r0.d2);
        if (shotMinD < 21 && r0.t < bestHitT) { bestHitT = r0.t; bestBounces = seg.bounces; impactAngle = Math.atan2(seg.vy, seg.vx); }
      }
      const r1 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, sStart, sEnd, br.x1, br.y1, br.vx1, br.vy1, br.t1, br.t2);
      if (r1 && r1.d2 < shotMinD * shotMinD) {
        shotMinD = Math.sqrt(r1.d2);
        if (shotMinD < 21 && r1.t < bestHitT) { bestHitT = r1.t; bestBounces = seg.bounces; impactAngle = Math.atan2(seg.vy, seg.vx); }
      }
      const r2 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, sStart, sEnd, br.x2, br.y2, br.vx2, br.vy2, br.t2, br.t3);
      if (r2 && r2.d2 < shotMinD * shotMinD) {
        shotMinD = Math.sqrt(r2.d2);
        if (shotMinD < 21 && r2.t < bestHitT) { bestHitT = r2.t; bestBounces = seg.bounces; impactAngle = Math.atan2(seg.vy, seg.vx); }
      }
    }

    const combinedD = shotMinD < br.baseMinD ? shotMinD : br.baseMinD;
    if (combinedD > worstBranchSafety) worstBranchSafety = combinedD;
    if (combinedD < 20.5) {
      killedBranches++;
      if (br.baseMinD >= 20.5) newKilledBranches++;
    }
    if (shotMinD < 34) {
      const f = (34 - shotMinD) / 34;
      weightedThreat += f * f * br.weight * (br.baseMinD >= 22 ? 1.45 : 0.45);
    }
    if (br.isCurrentVel && shotMinD < velBranchMinD) velBranchMinD = shotMinD;
  }

  // Also check linear intercept error for longer-horizon shots (like bank shots beyond branch horizon)
  let predErr = 999;
  let predT = 99;
  let predBounces = 99;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.bounces > maxBouncesAllowed || seg.start > maxFlight) continue;
    const segEnd = seg.end < maxFlight ? seg.end : maxFlight;
    if (segEnd <= seg.start) continue;
    const eStart = samplePredTable(predTable, seg.start);
    const eEnd = samplePredTable(predTable, segEnd);
    const segDur = segEnd - seg.start;
    const invDur = segDur > 1e-4 ? 1 / segDur : 0;
    const res = segMinDistSq(seg, eStart.x, eStart.y, (eEnd.x - eStart.x) * invDur, (eEnd.y - eStart.y) * invDur, seg.start, segEnd);
    if (res && res.d2 < 324) {
      const eEx = samplePredTable(predTable, res.t);
      const bx = seg.x + seg.vx * (res.t - seg.start);
      const by = seg.y + seg.vy * (res.t - seg.start);
      const err = hypot2(bx - eEx.x, by - eEx.y);
      if (err < 16 && res.t < predT) {
        predErr = err;
        predT = res.t;
        predBounces = seg.bounces;
        if (bestHitT > 50) impactAngle = Math.atan2(seg.vy, seg.vx);
      }
    }
  }

  const hitsSomething = bestHitT < 50 || predT < 50;
  if (!hitsSomething) return null;

  const tEff = bestHitT < 50 ? bestHitT : predT;
  const bouncesEff = bestHitT < 50 ? bestBounces : predBounces;

  // Minimax checkmate score: massive reward if opponent's safest escape drops below 24u (forced hit / checkmate!)
  let minimaxScore = 0;
  if (worstBranchSafety < 20.5) minimaxScore += 180; // TRUE CHECKMATE!
  else if (worstBranchSafety < 28) minimaxScore += (28 - worstBranchSafety) * 14;
  minimaxScore += newKilledBranches * 16 + killedBranches * 4 + weightedThreat * 18;
  if (velBranchMinD < 20) minimaxScore += 20;
  if (predErr < 14) minimaxScore += (14 - predErr) * 1.4;

  return {
    angle,
    t: tEff,
    bounces: bouncesEff,
    impactAngle,
    minimaxScore,
    worstBranchSafety,
    newKilledBranches,
    predErr,
  };
}

export function createController({ id = 0, seed = 1 } = {}) {
  const random = rng((seed ^ (id * 0x9e3779b9)) >>> 0);
  let cache = null;
  let orbit = random() < 0.5 ? 1 : -1;
  let lastFlipTime = 0;
  let prevEnemyCooldown = 0;
  let prevEnemyVx = 0;
  let prevEnemyVy = 0;
  let enemyStability = 0.7;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let holdTicks = 0;
  let lastBankSetupTime = -99;
  let anchorX = -1;
  let anchorY = -1;
  let pinnedTime = 0;
  let prevShots = 0;
  let unstickUntil = -1;

  return (o) => {
    const s = o.self;
    const e = o.opponent;
    const r = o.rules;
    if (!cache) cache = buildMapCache(o.walls, r);

    const dx = e.x - s.x;
    const dy = e.y - s.y;
    const dist = hypot2(dx, dy) || 1;
    const visible = lineClear(s.x, s.y, e.x, e.y, o.walls, 4);
    const directAngle = Math.atan2(dy, dx);

    // Displacement-pinned behind-pillar deadlock detector (only triggers if truly stuck <36u behind a wall for >=2.5s)
    if (visible || s.shots > prevShots || dist > 180 || s.hp > e.hp || anchorX < 0 || hypot2(s.x - anchorX, s.y - anchorY) > 36) {
      anchorX = s.x;
      anchorY = s.y;
      pinnedTime = 0;
    } else {
      pinnedTime += 0.1;
      if (pinnedTime >= 2.5) {
        unstickUntil = o.time + 2.0;
        orbit = -orbit;
        lastFlipTime = o.time;
        pinnedTime = 0;
        anchorX = s.x;
        anchorY = s.y;
      }
    }
    prevShots = s.shots;

    const eSpd = hypot2(e.vx, e.vy);
    const pSpd = hypot2(prevEnemyVx, prevEnemyVy);
    if (eSpd > 25 && pSpd > 25) {
      const cosA = (e.vx * prevEnemyVx + e.vy * prevEnemyVy) / (eSpd * pSpd);
      enemyStability = clamp(enemyStability * 0.62 + clamp((cosA + 0.2) / 1.2, 0.2, 1.0) * 0.38, 0.25, 0.98);
    } else if (eSpd < 15) {
      enemyStability = clamp(enemyStability * 0.7 + 0.3, 0.3, 0.95);
    }
    prevEnemyVx = e.vx;
    prevEnemyVy = e.vy;

    const enemyJustFired = e.cooldown > prevEnemyCooldown + 0.2;
    const enemyAboutToFire = visible && e.cooldown <= 0.12 && prevEnemyCooldown > 0.12;
    if (enemyJustFired) holdTicks = 0;
    if ((enemyJustFired || enemyAboutToFire) && o.time - lastFlipTime > 0.42) {
      orbit = -orbit;
      lastFlipTime = o.time;
    } else if (o.time - lastFlipTime > 2.2 + (id === 0 ? 0.35 : 0.0)) {
      orbit = -orbit;
      lastFlipTime = o.time;
    }
    prevEnemyCooldown = e.cooldown;

    // 1. Forecast all bullets up to 1.6s
    const { dangers, enemyDangers } = forecastAllBullets(o, 1.6, cache.expandedBullet);

    const hpDiff = s.hp - e.hp;
    const urgent = (hpDiff < 0 && o.timeRemaining < 26) || (hpDiff === 0 && o.timeRemaining < 16);
    const enemyReady = e.cooldown <= 0.20;
    const tempoAdvantage = e.cooldown > 0.20 && s.cooldown <= 0.26;
    const tempoDisadvantage = e.cooldown <= 0.20 && s.cooldown > 0.17;
    const enemyClr = localClearance(e.x, e.y, o.walls, r.tankRadius);
    const selfClrNow = localClearance(s.x, s.y, o.walls, r.tankRadius);

    // Imminent enemy shot soft threat
    if (visible && enemyReady && dist < 500) {
      const angleToUs = Math.atan2(s.y - e.y, s.x - e.x);
      const aimOff = Math.abs(wrap(angleToUs - e.angle));
      if (aimOff < 0.42) {
        const emx = e.x + Math.cos(e.angle) * (r.tankRadius + 8);
        const emy = e.y + Math.sin(e.angle) * (r.tankRadius + 8);
        const delay = Math.max(0, e.cooldown);
        let softWeight = dist < 170 ? 1200 : 260;
        if (hpDiff > 0 || tempoDisadvantage || selfClrNow < 20) {
          softWeight = dist < 180 ? 2800 : dist < 245 ? 700 : 260;
        } else if (urgent && s.cooldown <= 0.15) {
          softWeight = dist < 140 ? 750 : 180;
        }
        dangers.push({
          x: emx,
          y: emy,
          vx: Math.cos(e.angle) * r.bulletSpeed,
          vy: Math.sin(e.angle) * r.bulletSpeed,
          start: delay,
          end: delay + Math.min(0.95, (dist + 70) / r.bulletSpeed),
          bounces: 0,
          owner: e.id,
          soft: softWeight,
        });
      }
    }

    const maxReach = r.tankSpeed * 1.35 + 85;
    const nearbyDangers = [];
    for (let i = 0; i < dangers.length; i++) {
      const seg = dangers[i];
      const segDt = seg.end - seg.start;
      const ex = seg.x + seg.vx * segDt;
      const ey = seg.y + seg.vy * segDt;
      const minX = (seg.x < ex ? seg.x : ex) - maxReach;
      const maxX = (seg.x > ex ? seg.x : ex) + maxReach;
      const minY = (seg.y < ey ? seg.y : ey) - maxReach;
      const maxY = (seg.y > ey ? seg.y : ey) + maxReach;
      if (s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY) {
        nearbyDangers.push(seg);
      }
    }

    // 2. Tactical movement: Championship defense when ahead; Hit-and-fade + ring-cutting when tied/behind
    let desiredRange = 145;
    let strafeW = 0.42;
    let goalWeight = 78;
    if (hpDiff > 0) {
      desiredRange = tempoAdvantage ? 235 : 290;
      strafeW = 0.92;
    } else if (tempoAdvantage) {
      // ENEMY ON COOLDOWN! Surge straight into lethal range!
      desiredRange = urgent ? 102 : 112;
      strafeW = 0.12;
      goalWeight = 88;
    } else if (tempoDisadvantage) {
      // WE JUST FIRED, ENEMY READY! Step out of point-blank danger without losing too much ground!
      desiredRange = urgent ? 152 : 182;
      strafeW = 0.92;
    } else {
      desiredRange = urgent ? 115 : enemyClr < 55 ? 124 : 134;
      strafeW = dist > desiredRange + 20 ? 0.24 : 0.62;
    }

    let effectiveOrbit = orbit;
    if (visible && hpDiff <= 0 && dist < 340 && enemyClr < 135) {
      const toCenterX = WIDTH * 0.5 - e.x;
      const toCenterY = HEIGHT * 0.5 - e.y;
      const dotPlus = -dy * toCenterX + dx * toCenterY;
      if (Math.abs(dotPlus) > 3000) {
        effectiveOrbit = dotPlus > 0 ? 1 : -1;
      }
    }

    let goalX = 0;
    let goalY = 0;
    if (visible) {
      const ux = dx / dist;
      const uy = dy / dist;
      const radial = clamp((dist - desiredRange) / 58, -1, 1);
      goalX = ux * radial - uy * effectiveOrbit * strafeW;
      goalY = uy * radial + ux * effectiveOrbit * strafeW;
    } else {
      const closeBehindCorner = dist < 190 && enemyReady && (hpDiff > 0 || tempoDisadvantage) && !(urgent && s.cooldown <= 0.12);
      if (closeBehindCorner && dist < 168) {
        const ux = dx / dist;
        const uy = dy / dist;
        goalX = -ux * 0.65 - uy * orbit * 0.75;
        goalY = -uy * 0.65 + ux * orbit * 0.75;
      } else {
        const wp = findNextWaypoint(s.x, s.y, e.x, e.y, o.walls, r, cache);
        goalX = wp.x - s.x;
        goalY = wp.y - s.y;
      }
    }
    const gLen = hypot2(goalX, goalY) || 1;
    goalX /= gLen;
    goalY /= gLen;

    const toCenterX = WIDTH * 0.5 - e.x;
    const toCenterY = HEIGHT * 0.5 - e.y;
    const tcLen = hypot2(toCenterX, toCenterY) || 1;
    const herdX = toCenterX / tcLen;
    const herdY = toCenterY / tcLen;

    // 3. Evaluate 17 candidate moves with fast clearance-aware 2-stage lookahead
    const hasDanger = nearbyDangers.length > 0;
    const tickDt = 6 * DT;
    let bestMove = { score: -Infinity, mx: 0, my: 0, nextX: s.x, nextY: s.y, vx: 0, vy: 0 };

    // Dynamic minimum safe separation (fixes both wall-pin deaths AND empty-gun urgent deaths!)
    let minSep = 114;
    if (hpDiff > 0) minSep = 175;
    else if (enemyReady && tempoDisadvantage) minSep = urgent ? 146 : 162;
    else if (tempoAdvantage) minSep = 92;
    else if (enemyReady && !urgent) minSep = 132;
    else if (urgent) minSep = 95;
    // Never pin ourselves close to a wall while enemy is ready to fire!
    if (enemyReady && selfClrNow < 20 && hpDiff >= 0) minSep += 22;

    for (let i = 0; i < MOVE_CANDIDATES.length; i++) {
      const c = MOVE_CANDIDATES[i];
      const mid1 = simTankStep(s.x, s.y, c.mx, c.my, tickDt * 0.5, o.walls, r.tankRadius, r.tankSpeed);
      const p1 = simTankStep(mid1.x, mid1.y, c.mx, c.my, tickDt * 0.5, o.walls, r.tankRadius, r.tankSpeed);
      const vx1 = (p1.x - s.x) / tickDt;
      const vy1 = (p1.y - s.y) / tickDt;
      const clr = localClearance(p1.x, p1.y, o.walls, r.tankRadius);

      let pen1 = 0;
      for (let j = 0; j < nearbyDangers.length; j++) {
        const seg = nearbyDangers[j];
        if (seg.start > tickDt) continue;
        const res = segMinDistSq(seg, s.x, s.y, vx1, vy1, 0, tickDt);
        if (res) {
          pen1 += penaltyForDistSq(res.d2, res.t, seg.soft);
        }
      }

      let bestContPen = 0;
      let safeCount = CONT_DIRS.length;
      if (hasDanger) {
        bestContPen = Infinity;
        safeCount = 0;
        for (let k = 0; k < CONT_DIRS.length; k++) {
          const cd = CONT_DIRS[k];
          const res2 = evalPathDangerFast(
            p1.x,
            p1.y,
            clr,
            cd.mx,
            cd.my,
            tickDt,
            nearbyDangers,
            o.walls,
            r.tankRadius,
            r.tankSpeed,
            bestContPen + 260
          );
          if (!res2.hit && res2.pen < 260) safeCount++;
          if (res2.pen < bestContPen) bestContPen = res2.pen;
        }
      }

      let score = -pen1 - bestContPen;
      if (hasDanger) score += safeCount * 18;

      const actualSpeed = hypot2(vx1, vy1);
      if (actualSpeed > 1) {
        score += ((vx1 * goalX + vy1 * goalY) / r.tankSpeed) * goalWeight;
        if (visible && hpDiff <= 0) {
          score += ((vx1 * herdX + vy1 * herdY) / r.tankSpeed) * 14;
        }
      } else if (c.mx !== 0 || c.my !== 0) {
        score -= 22;
      }

      // Stronger anti-wall-pin penalty when enemy is armed & nearby (prevents pillar/wall traps!)
      const wallPinThresh = enemyReady && dist < 210 ? 36 : 28;
      const wallPinMult = enemyReady && dist < 210 ? 2.6 : 1.7;
      if (clr < wallPinThresh) score -= (wallPinThresh - clr) * wallPinMult;

      const centerD = hypot2(p1.x - WIDTH * 0.5, p1.y - HEIGHT * 0.5);
      score -= centerD * 0.024;

      const nextEnemyDist = hypot2(p1.x - e.x, p1.y - e.y);
      if (nextEnemyDist < minSep) {
        const unstickingBehindWall = o.time < unstickUntil && !visible && hpDiff <= 0 && !lineClear(p1.x, p1.y, e.x, e.y, o.walls, 4);
        if (!unstickingBehindWall) {
          score -= (minSep - nextEnemyDist) * 6.8;
        }
      }

      if (!hasDanger) {
        score += (c.mx * lastMoveX + c.my * lastMoveY) * 6;
      }

      if (score > bestMove.score) {
        bestMove = { score, mx: c.mx, my: c.my, nextX: p1.x, nextY: p1.y, vx: vx1, vy: vy1 };
      }
    }

    lastMoveX = bestMove.mx;
    lastMoveY = bestMove.my;

    // 4. Offensive Targeting: Minimax Escape-Minimizing Aim + Simultaneous-Arrival Bank Crossfire!
    let ownBulletCount = 0;
    for (let i = 0; i < o.bullets.length; i++) {
      if (o.bullets[i].owner === s.id) ownBulletCount++;
    }
    const canFireWindow = s.cooldown <= 6 * DT + 1e-8 && ownBulletCount < r.maxBullets;
    const fireFrames = canFireWindow ? Math.max(1, Math.ceil((s.cooldown - 1e-8) / DT)) : 1;
    const fireDelay = canFireWindow ? fireFrames * DT : 0;
    let firePos = { x: s.x, y: s.y };
    for (let f = 0; f < fireFrames; f++) {
      firePos = simTankStep(firePos.x, firePos.y, bestMove.mx, bestMove.my, DT, o.walls, r.tankRadius, r.tankSpeed);
    }
    const maxTurnBeforeFire = fireFrames * r.turretSpeed * DT;

    const baseLead = clamp(0.45 + 0.5 * enemyStability, 0.42, 0.94);
    const predTableMain = buildEnemyPredTable(e, o.walls, r.tankRadius, baseLead);
    const predTableBank = buildEnemyPredTable(e, o.walls, r.tankRadius, clamp(baseLead * 0.72, 0.3, 0.75));
    const estDirectT = Math.max(0.05, (dist - 25) / r.bulletSpeed);

    // Precompute enemy's 9 escape branches ONCE per tick (only when firing or pre-aiming soon)
    const evalHorizon = clamp(estDirectT + 0.25, 0.45, 1.15);
    const branches = buildEnemyEscapeModel(e, enemyDangers, evalHorizon, o.walls, r);

    // Count if enemy is ALREADY pressured by an active bullet (at least 1 branch endangered)
    let enemyAlreadyPressured = false;
    for (let k = 0; k < branches.length; k++) {
      if (branches[k].baseMinD < 30) {
        enemyAlreadyPressured = true;
        break;
      }
    }

    let bestShot = null;
    const considerShot = (shot, bonus, isBankSetup = false) => {
      if (!shot) return;
      const turnErr = Math.abs(wrap(shot.angle - s.angle));
      const score = bonus + shot.minimaxScore - shot.t * 44 - turnErr * 10;
      if (!bestShot || score > bestShot.score) {
        bestShot = { ...shot, score, isBankSetup };
      }
    };

    // 4a. Direct & Bracket Candidate Angles (evaluated via exact minimax escape-minimization!)
    if (visible || dist < 400) {
      const directAngles = [];
      // Core intercept leads
      for (const ld of [baseLead, baseLead * 0.55, 0.0]) {
        const tbl = ld === baseLead ? predTableMain : buildEnemyPredTable(e, o.walls, r.tankRadius, ld);
        let tEst = estDirectT;
        let pred = samplePredTable(tbl, tEst);
        tEst = Math.max(0.04, (hypot2(pred.x - firePos.x, pred.y - firePos.y) - 25) / r.bulletSpeed);
        pred = samplePredTable(tbl, tEst);
        directAngles.push(Math.atan2(pred.y - firePos.y, pred.x - firePos.x));
      }
      // Perpendicular bracket angles (crucial when an active bullet or wall forces enemy sideways!)
      const spread = clamp(32 / Math.max(dist, 90), 0.07, 0.26);
      const centerAim = directAngles[0];
      if (enemyAlreadyPressured || enemyClr < 60) {
        directAngles.push(
          wrap(centerAim + spread),
          wrap(centerAim - spread),
          wrap(centerAim + spread * 1.8),
          wrap(centerAim - spread * 1.8)
        );
      } else {
        directAngles.push(wrap(centerAim + spread * 0.7), wrap(centerAim - spread * 0.7));
      }

      for (let i = 0; i < directAngles.length; i++) {
        const shot = scoreCandidateShotMinimax(
          firePos.x,
          firePos.y,
          bestMove.vx,
          bestMove.vy,
          directAngles[i],
          branches,
          predTableMain,
          o.walls,
          r,
          cache.expandedBullet,
          0,
          1.55,
          fireDelay
        );
        if (shot) {
          const directBase = dist < 168 ? 115 : 96;
          considerShot(shot, directBase, false);
        }
      }
    }

    // 4b. 1-Bounce Bank Shots (both cover-breaking AND deliberate simultaneous-arrival crossfire combos!)
    const maxBankTime = visible ? 1.45 : 2.05;
    const targetComboT = r.fireCooldown + estDirectT; // Ideal bank time so NEXT direct shot arrives simultaneously!
    const wantBankSetup = visible && dist > 180 && !enemyAlreadyPressured && o.time - lastBankSetupTime > 1.35;

    for (let i = 0; i < cache.surfaces.length; i++) {
      const sf = cache.surfaces[i];
      if (sf.type === 'v') {
        if ((firePos.x - sf.pos) * sf.nx <= 6 || (e.x - sf.pos) * sf.nx <= 6) continue;
      } else {
        if ((firePos.y - sf.pos) * sf.ny <= 6 || (e.y - sf.pos) * sf.ny <= 6) continue;
      }

      let target = { x: e.x, y: e.y };
      let rx = 0;
      let ry = 0;
      let bx = 0;
      let by = 0;
      let ok = false;
      for (let it = 0; it < 2; it++) {
        if (sf.type === 'v') {
          rx = 2 * sf.pos - target.x;
          ry = target.y;
          const denom = rx - firePos.x;
          if (Math.abs(denom) < 1e-3) { ok = false; break; }
          const frac = (sf.pos - firePos.x) / denom;
          by = firePos.y + (ry - firePos.y) * frac;
          bx = sf.pos + sf.nx * 0.5;
          ok = frac > 0.02 && frac < 0.98 && by >= sf.min && by <= sf.max;
        } else {
          rx = target.x;
          ry = 2 * sf.pos - target.y;
          const denom = ry - firePos.y;
          if (Math.abs(denom) < 1e-3) { ok = false; break; }
          const frac = (sf.pos - firePos.y) / denom;
          bx = firePos.x + (rx - firePos.x) * frac;
          by = sf.pos + sf.ny * 0.5;
          ok = frac > 0.02 && frac < 0.98 && bx >= sf.min && bx <= sf.max;
        }
        if (!ok) break;
        const travelT = Math.max(0.05, (hypot2(rx - firePos.x, ry - firePos.y) - 25) / r.bulletSpeed);
        if (travelT > maxBankTime) { ok = false; break; }
        target = samplePredTable(predTableBank, travelT);
      }
      if (!ok) continue;
      if (!lineClear(firePos.x, firePos.y, bx, by, o.walls, 2.5)) continue;
      if (!lineClear(bx, by, target.x, target.y, o.walls, 2.5)) continue;

      const aimAngle = Math.atan2(ry - firePos.y, rx - firePos.x);
      const shot = scoreCandidateShotMinimax(
        firePos.x,
        firePos.y,
        bestMove.vx,
        bestMove.vy,
        aimAngle,
        branches,
        predTableBank,
        o.walls,
        r,
        cache.expandedBullet,
        1,
        maxBankTime,
        fireDelay
      );
      if (shot) {
        const crossAngle = Math.abs(wrap((shot.impactAngle ?? aimAngle) - directAngle));
        let bankBonus = visible ? 82 : 112;
        let isSetup = false;
        if (visible && dist > 180 && crossAngle > 0.65) {
          // Simultaneous-arrival bank-first setup! Compensate for longer flight time so we actually fire it!
          if (wantBankSetup && Math.abs(shot.t - targetComboT) < 0.34) {
            bankBonus = 128 + shot.t * 36;
            isSetup = true;
          } else if (enemyClr < 55 && shot.t < estDirectT + 0.22) {
            bankBonus = 114;
          }
        }
        considerShot(shot, bankBonus, isSetup);
      }
    }

    // 4c. 2-Bounce Fan Discovery when behind cover
    if (!visible && (!bestShot || bestShot.t > 1.35)) {
      let bestFanAngle = null;
      let bestFanErr = 34;
      for (let i = 0; i < FAN_24.length; i++) {
        const a = FAN_24[i];
        const muz = muzzleValid(firePos.x, firePos.y, a, o.walls, r.tankRadius);
        if (!muz) continue;
        const segs = traceRaySegments(
          muz.x,
          muz.y,
          Math.cos(a) * r.bulletSpeed,
          Math.sin(a) * r.bulletSpeed,
          0,
          1.95,
          2,
          r,
          cache.expandedBullet
        );
        for (let j = 0; j < segs.length; j++) {
          const seg = segs[j];
          if (seg.bounces === 0) continue;
          const ePt = samplePredTable(predTableBank, 0.5 * (seg.start + seg.end));
          const res = segMinDistSq(seg, ePt.x, ePt.y, 0, 0, seg.start, seg.end);
          if (res) {
            const d = Math.sqrt(res.d2);
            if (d < bestFanErr) {
              bestFanErr = d;
              bestFanAngle = a;
            }
          }
        }
      }
      if (bestFanAngle !== null) {
        for (let k = -3; k <= 3; k++) {
          const a = wrap(bestFanAngle + k * 0.04);
          const shot = scoreCandidateShotMinimax(
            firePos.x,
            firePos.y,
            bestMove.vx,
            bestMove.vy,
            a,
            branches,
            predTableBank,
            o.walls,
            r,
            cache.expandedBullet,
            2,
            1.95,
            fireDelay
          );
          considerShot(shot, 98, false);
        }
      }
    }

    // 5. Final aimAngle & Fire Decision
    let aimAngle;
    let shouldFire = false;

    if (bestShot) {
      aimAngle = bestShot.angle;
      if (canFireWindow) {
        const diff = Math.abs(wrap(aimAngle - s.angle));
        if (diff <= maxTurnBeforeFire + 0.025) {
          const actualFireAngle = wrap(s.angle + clamp(wrap(aimAngle - s.angle), -maxTurnBeforeFire, maxTurnBeforeFire));
          if (Math.abs(wrap(actualFireAngle - aimAngle)) <= 0.03) {
            const isCheckmate = bestShot.worstBranchSafety < 24 || enemyAlreadyPressured;
            const shouldBaitHold =
              hpDiff <= 0 &&
              visible &&
              !isCheckmate &&
              !bestShot.isBankSetup &&
              bestShot.bounces === 0 &&
              dist > 155 &&
              dist < 245 &&
              e.cooldown <= 0.12 &&
              holdTicks < 3;
            if (shouldBaitHold) {
              holdTicks++;
              shouldFire = false;
            } else {
              holdTicks = 0;
              shouldFire = true;
              if (bestShot.isBankSetup) lastBankSetupTime = o.time;
            }
          }
        }
      }
    } else {
      holdTicks = 0;
      const tPre = Math.min(1.1, dist / r.bulletSpeed);
      const pre = samplePredTable(predTableMain, tPre);
      aimAngle = Math.atan2(pre.y - s.y, pre.x - s.x);
    }

    return {
      moveX: Number.isFinite(bestMove.mx) ? bestMove.mx : 0,
      moveY: Number.isFinite(bestMove.my) ? bestMove.my : 0,
      aimAngle: Number.isFinite(aimAngle) ? wrap(aimAngle) : s.angle,
      fire: shouldFire === true,
    };
  };
}
