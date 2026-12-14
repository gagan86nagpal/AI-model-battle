// Hybrid v2: the hybrid-gemini controller (Opus 5.5 x Gemini 4 Neon) plus an exact-physics layer.
// - Exact dodge check: every bullet is traced frame by frame with the engine's own reflection rules, and
//   the heuristic move is accepted only if a 10 Hz escape plan still exists afterwards; otherwise the
//   best-scoring move that keeps an escape plan is used.
// - Exact checkmate finder: candidate shots are verified by searching every opponent movement plan
//   (16 compass moves + stop at 10 Hz, opponent free from the current tick); a shot that leaves no
//   escape is fired immediately.
// Pure, deterministic, zero external I/O. `config` is a development hook for tuning tools; the engine
// never passes it.
import {
  WIDTH,
  HEIGHT,
  DT,
  lineClear,
  validPosition,
  circleRect,
  rayRect,
  rayCircle,
  wrap,
  clamp,
  rng,
} from '../../src/engine.js';

export const metadata = {
  name: 'Hybrid v2 (exact-physics)',
  author: 'Claude Opus 5.5 coding agent (agent-declared), derived from hybrid-gemini by Gemini 4 Neon',
  model: 'claude-opus-5.5',
  version: '2.0.0',
};

export const CONFIG = Object.freeze({
  rangeBase: 136,
  rangeUrgent: 116,
  rangeCornered: 124,
  rangeAhead: 340,
  rangeAheadTempo: 260,
  rangeTempoAdv: 114,
  rangeTempoAdvUrgent: 104,
  rangeTempoDis: 185,
  rangeTempoDisUrgent: 155,
  strafeAhead: 0.92,
  strafeTempoAdv: 0.14,
  strafeTempoDis: 0.9,
  strafeFar: 0.25,
  strafeNear: 0.62,
  goalWeight: 78,
  goalWeightTempo: 88,
  herdWeight: 16,
  minSepBase: 114,
  minSepAhead: 195,
  minSepDisReady: 165,
  minSepDisReadyUrgent: 148,
  minSepTempo: 92,
  minSepReady: 136,
  minSepUrgent: 100,
  minSepWeight: 7.2,
  virtAhead: 3400,
  virtDis: 2900,
  virtUrgent: 1100,
  virtBase: 1900,
  virtRange: 330,
  safeCountWeight: 20,
  centerWeight: 0.025,
  allowedAhead: 1,
  allowedBehind: 2,
  allowedBehindUrgent: 4,
  allowedEven: 2,
  allowedEvenUrgent: 3,
  looseRate: 0.035,
  exactDodge: true,
  dodgeHorizon: 66,
  dodgeBudget: 2500,
  mateSearch: true,
  mateFreeFirstTick: false,
  mateHorizon: 84,
  mateCandidates: 6,
  mateSweepStep: 0.025,
  mateBudget: 1500,
  mateTotalBudget: 6000,
});

const TICK = 6;
const BORDER = 8;
const MUZZLE = 8;
const HIT_RADIUS = 20;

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

const ESCAPE_16 = Array.from({ length: 16 }, (_, i) => {
  const a = (i * Math.PI) / 8;
  return { mx: Math.cos(a), my: Math.sin(a) };
});

const SWEEP_90 = Array.from({ length: 90 }, (_, i) => -Math.PI + ((i + 0.5) * 2 * Math.PI) / 90);
const PHASE2_DURATIONS = [0.25, 0.35, 0.65];

function hypot2(dx, dy) {
  return Math.sqrt(dx * dx + dy * dy);
}

function rectDistance(x, y, w) {
  const dx = x < w.x ? w.x - x : x > w.x + w.w ? x - (w.x + w.w) : 0;
  const dy = y < w.y ? w.y - y : y > w.y + w.h ? y - (w.y + w.h) : 0;
  return Math.sqrt(dx * dx + dy * dy);
}

function blocked(walls, x, y, r) {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (x + r > w.x && x - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h) {
      if (circleRect(x, y, r, w)) return true;
    }
  }
  return false;
}

// Engine-exact per-frame tank movement (axis-separated clamp + wall revert).
function advanceFrame(world, pos, mx, my) {
  const r = world.rules.tankRadius;
  const ox = pos.x;
  let nx = ox + mx * world.step;
  if (nx < world.lo) nx = world.lo;
  else if (nx > world.hiX) nx = world.hiX;
  if (!blocked(world.walls, nx, pos.y, r)) pos.x = nx;

  const oy = pos.y;
  let ny = oy + my * world.step;
  if (ny < world.lo) ny = world.lo;
  else if (ny > world.hiY) ny = world.hiY;
  if (!blocked(world.walls, pos.x, ny, r)) pos.y = ny;
}

function simTankStep(world, x, y, mx, my, dt) {
  const m2 = mx * mx + my * my;
  if (m2 > 1) {
    const inv = 1 / Math.sqrt(m2);
    mx *= inv;
    my *= inv;
  }
  const r = world.rules.tankRadius;
  const speed = world.rules.tankSpeed;
  let nx = x + mx * speed * dt;
  if (nx < world.lo) nx = world.lo;
  else if (nx > world.hiX) nx = world.hiX;
  if (blocked(world.walls, nx, y, r)) nx = x;

  let ny = y + my * speed * dt;
  if (ny < world.lo) ny = world.lo;
  else if (ny > world.hiY) ny = world.hiY;
  if (blocked(world.walls, nx, ny, r)) ny = y;
  return { x: nx, y: ny };
}

function localClearance(x, y, walls, r) {
  const pad = r + BORDER;
  let minD = Math.min(x - pad, WIDTH - pad - x, y - pad, HEIGHT - pad - y);
  for (let i = 0; i < walls.length; i++) {
    const d = rectDistance(x, y, walls[i]) - r;
    if (d < minD) minD = d;
  }
  return minD;
}

function buildWorld(o) {
  const rules = o.rules;
  const walls = o.walls.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h }));
  const br = rules.bulletRadius;
  const tr = rules.tankRadius;
  const lo = tr + BORDER;

  const expandedBullet = walls.map((w) => ({
    x: w.x - br,
    y: w.y - br,
    w: w.w + 2 * br,
    h: w.h + 2 * br,
  }));

  const surfaces = [
    { type: 'v', pos: BORDER + br, min: BORDER + br, max: HEIGHT - BORDER - br, nx: 1, ny: 0 },
    { type: 'v', pos: WIDTH - BORDER - br, min: BORDER + br, max: HEIGHT - BORDER - br, nx: -1, ny: 0 },
    { type: 'h', pos: BORDER + br, min: BORDER + br, max: WIDTH - BORDER - br, nx: 0, ny: 1 },
    { type: 'h', pos: HEIGHT - BORDER - br, min: BORDER + br, max: WIDTH - BORDER - br, nx: 0, ny: -1 },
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
        if (validPosition(x, y, walls, tr)) nodes.push({ x, y });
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

  const grid = [];
  for (let x = 40; x <= WIDTH - 40; x += 40) {
    for (let y = 40; y <= HEIGHT - 40; y += 40) {
      if (!validPosition(x, y, walls, tr + 6)) continue;
      const open = localClearance(x, y, walls, tr);
      grid.push({ x, y, open });
    }
  }

  return {
    rules,
    walls,
    expandedBullet,
    surfaces,
    nodes,
    adj,
    grid,
    lo,
    hiX: WIDTH - lo,
    hiY: HEIGHT - lo,
    bMin: BORDER + br,
    bMaxX: WIDTH - BORDER - br,
    bMaxY: HEIGHT - BORDER - br,
    step: rules.tankSpeed * DT,
  };
}

function findNextWaypoint(world, sx, sy, tx, ty) {
  const tr = world.rules.tankRadius;
  if (lineClear(sx, sy, tx, ty, world.walls, tr + 1.5)) {
    return { x: tx, y: ty, dist: hypot2(tx - sx, ty - sy) };
  }
  const nodes = world.nodes;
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
    if (lineClear(sx, sy, nd.x, nd.y, world.walls, tr + 1.5)) {
      startEdges.push({ to: i, d: hypot2(nd.x - sx, nd.y - sy) });
    }
    if (lineClear(tx, ty, nd.x, nd.y, world.walls, tr + 1.5)) {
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
      const edges = world.adj[u];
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

  if (prev[n + 1] < 0) return { x: tx, y: ty, dist: hypot2(tx - sx, ty - sy) };
  let cur = n + 1;
  while (prev[cur] !== n && prev[cur] >= 0) cur = prev[cur];
  if (cur < n) return { x: nodes[cur].x, y: nodes[cur].y, dist: dist[n + 1] };
  return { x: tx, y: ty, dist: dist[n + 1] };
}

function traceRaySegments(world, x0, y0, vx0, vy0, startBounces, maxTime, maxBounces, startTime = 0) {
  const segs = [];
  const expWalls = world.expandedBullet;
  let x = x0;
  let y = y0;
  let vx = vx0;
  let vy = vy0;
  let start = startTime;
  const endLimit = startTime + maxTime;
  let bounces = startBounces;
  const xMin = world.bMin;
  const xMax = world.bMaxX;
  const yMin = world.bMin;
  const yMax = world.bMaxY;

  for (let k = 0; k <= maxBounces - startBounces + 1 && start < endLimit - 1e-6; k++) {
    const len = endLimit - start;
    const dx = vx * len;
    const dy = vy * len;
    let bestT = 2;
    let nx = 0;
    let ny = 0;

    if (dx < -1e-9) {
      const t = (xMin - x) / dx;
      if (t >= -1e-7 && t < bestT) { bestT = t; nx = 1; ny = 0; }
    } else if (dx > 1e-9) {
      const t = (xMax - x) / dx;
      if (t >= -1e-7 && t < bestT) { bestT = t; nx = -1; ny = 0; }
    }
    if (dy < -1e-9) {
      const t = (yMin - y) / dy;
      if (t >= -1e-7 && t < bestT) { bestT = t; nx = 0; ny = 1; }
    } else if (dy > 1e-9) {
      const t = (yMax - y) / dy;
      if (t >= -1e-7 && t < bestT) { bestT = t; nx = 0; ny = -1; }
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
    const finish = hit ? start + len * clampedT : endLimit;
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

function interceptAngle(fx, fy, tx, ty, tvx, tvy, speed, lead) {
  const dx = tx - fx;
  const dy = ty - fy;
  const vx = tvx * lead;
  const vy = tvy * lead;
  const a = vx * vx + vy * vy - speed * speed;
  const b = 2 * (dx * vx + dy * vy);
  const c = dx * dx + dy * dy;
  let t = Math.sqrt(c) / speed;
  const disc = b * b - 4 * a * c;
  if (disc >= 0 && Math.abs(a) > 1e-6) {
    const sq = Math.sqrt(disc);
    const r1 = (-b - sq) / (2 * a);
    const r2 = (-b + sq) / (2 * a);
    let best = Infinity;
    if (r1 > 0 && r1 < best) best = r1;
    if (r2 > 0 && r2 < best) best = r2;
    if (best < Infinity) t = best;
  }
  if (t > 2) t = 2;
  return Math.atan2(dy + vy * t, dx + vx * t);
}

function muzzleValid(world, sx, sy, angle) {
  const r = world.rules.tankRadius;
  const mx = sx + Math.cos(angle) * (r + MUZZLE);
  const my = sy + Math.sin(angle) * (r + MUZZLE);
  if (mx <= 12 || mx >= WIDTH - 12 || my <= 12 || my >= HEIGHT - 12) return null;
  for (let i = 0; i < world.walls.length; i++) {
    if (circleRect(mx, my, 4, world.walls[i])) return null;
  }
  return { x: mx, y: my };
}

function penaltyForDistSq(d2, t, softWeight) {
  if (softWeight > 0) {
    // Virtual / imminent muzzle threat: strong deterrent against walking into an undodgeable lead cone,
    // strictly smaller than real-bullet lethal hits (120000).
    if (d2 >= 2500) return 0; // 50px
    const d = Math.sqrt(d2);
    if (d < 24.5) {
      return softWeight * (1.0 + (24.5 - d) * 0.08) * Math.exp(-t * 1.1);
    }
    const f = (50 - d) / 25.5;
    return softWeight * 0.28 * f * f * Math.exp(-t * 1.25);
  }
  if (d2 >= 3600) return 0; // 60px
  const d = Math.sqrt(d2);
  if (d < 24.5) {
    return (120000 + (24.5 - d) * 4200) * Math.exp(-t * 0.68);
  }
  if (d < 36) {
    const f = (36 - d) / 11.5;
    return 7200 * f * f * Math.exp(-t * 0.82);
  }
  const f = (60 - d) / 24;
  return 560 * f * f * Math.exp(-t * 1.1);
}

function evalPathDangerFast(world, x0, y0, clr0, mx, my, t0, segments, cutoffPen) {
  const speed = world.rules.tankSpeed;
  const totalDt = 1.25;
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
        if (seg.soft === 0 && res.d2 < 600.25) hit = true; // 24.5^2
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
        const p = simTankStep(world, tx, ty, mx, my, subDt);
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
        if (seg.soft === 0 && res.d2 < 600.25) hit = true;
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

function checkShotSelfSafe(segs, sx, sy, svx, svy, strictAhead) {
  const win = strictAhead ? 3.5 : 3.1;
  const closeR = strictAhead ? 42 : 38;
  const farR = strictAhead ? 30 : 26;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.bounces >= 1 && seg.start < win) {
      const r0 = segMinDistSq(seg, sx, sy, 0, 0, 0, win);
      const r1 = segMinDistSq(seg, sx, sy, svx * 0.65, svy * 0.65, 0, 2.3);
      const d0 = r0 ? Math.sqrt(r0.d2) : 999;
      const d1 = r1 ? Math.sqrt(r1.d2) : 999;
      const minD = d0 < d1 ? d0 : d1;
      const minT = Math.min(r0 ? r0.t : 99, r1 ? r1.t : 99);
      if ((minD < closeR && minT < 1.45) || (minD < farR && minT < win - 0.1)) {
        return false;
      }
    }
  }
  return true;
}

// Build 17 exact piecewise-linear opponent escape branches (cur + 16 compass directions)
// for reaction delay `reactFrames` (6, 12, or 18 frames), with bullet-blocking over 1.05s!
function buildOpponentEscapes(world, e, enemyDangers, reactFrames) {
  const eSpd = hypot2(e.vx, e.vy);
  const curX = eSpd > 1 ? e.vx / eSpd : 0;
  const curY = eSpd > 1 ? e.vy / eSpd : 0;

  const pReact = { x: e.x, y: e.y };
  for (let f = 0; f < reactFrames; f++) advanceFrame(world, pReact, curX, curY);
  const t1 = reactFrames * DT;
  const vx0 = (pReact.x - e.x) / t1;
  const vy0 = (pReact.y - e.y) / t1;

  // Sub-intervals after reaction: 18 frames (0.3s), 24 frames (0.4s), 36 frames (0.6s) => 1.3s post-react
  const fA = 18;
  const fB = 24;
  const fC = 36;
  const dtA = fA * DT;
  const dtB = fB * DT;
  const dtC = fC * DT;
  const t2 = t1 + dtA;
  const t3 = t2 + dtB;
  const t4 = t3 + dtC;
  const blockEnd = t1 + 1.05;

  const branches = new Array(17);
  let unblockedCompass = 0;

  for (let k = 0; k < 17; k++) {
    const mx = k === 0 ? curX : ESCAPE_16[k - 1].mx;
    const my = k === 0 ? curY : ESCAPE_16[k - 1].my;

    const p1 = { x: pReact.x, y: pReact.y };
    for (let f = 0; f < fA; f++) advanceFrame(world, p1, mx, my);
    const vx1 = (p1.x - pReact.x) / dtA;
    const vy1 = (p1.y - pReact.y) / dtA;

    const p2 = { x: p1.x, y: p1.y };
    for (let f = 0; f < fB; f++) advanceFrame(world, p2, mx, my);
    const vx2 = (p2.x - p1.x) / dtB;
    const vy2 = (p2.y - p1.y) / dtB;

    const p3 = { x: p2.x, y: p2.y };
    for (let f = 0; f < fC; f++) advanceFrame(world, p3, mx, my);
    const vx3 = (p3.x - p2.x) / dtC;
    const vy3 = (p3.y - p2.y) / dtC;

    // Check if an existing bullet ALREADY blocks this escape branch within [t1, blockEnd]
    let isBlocked = false;
    let baseMinD2 = 999999;
    for (let i = 0; i < enemyDangers.length; i++) {
      const seg = enemyDangers[i];
      if (seg.start > blockEnd || seg.end < t1) continue;
      const r1 = segMinDistSq(seg, pReact.x, pReact.y, vx1, vy1, t1, t2);
      if (r1 && r1.d2 < baseMinD2) baseMinD2 = r1.d2;
      const r2 = segMinDistSq(seg, p1.x, p1.y, vx2, vy2, t2, t3);
      if (r2 && r2.d2 < baseMinD2) baseMinD2 = r2.d2;
      const r3 = segMinDistSq(seg, p2.x, p2.y, vx3, vy3, t3, blockEnd);
      if (r3 && r3.d2 < baseMinD2) baseMinD2 = r3.d2;
      if (baseMinD2 < 420.25) { // 20.5^2
        isBlocked = true;
        break;
      }
    }
    if (k > 0 && !isBlocked) unblockedCompass++;

    branches[k] = {
      x0: e.x, y0: e.y, vx0, vy0, t1,
      x1: pReact.x, y1: pReact.y, vx1, vy1, t2,
      x2: p1.x, y2: p1.y, vx2, vy2, t3,
      x3: p2.x, y3: p2.y, vx3, vy3, t4,
      blocked: isBlocked,
    };
  }
  return { branches, unblockedCompass, eRefX: pReact.x, eRefY: pReact.y, t1, t4 };
}

function minDistToBranch(segs, maxFlight, br) {
  let minD2 = 999999;
  let hitT = 99;
  let hitBounces = 99;
  let hitImpactAngle = 0;

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.start > maxFlight || seg.start > br.t4) break;
    const sEnd = seg.end < maxFlight ? seg.end : maxFlight;
    if (sEnd <= seg.start) continue;

    const r0 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, seg.start, sEnd, br.x0, br.y0, br.vx0, br.vy0, 0, br.t1);
    if (r0 && r0.d2 < minD2) {
      minD2 = r0.d2;
      if (r0.d2 < 400 && r0.t < hitT) { hitT = r0.t; hitBounces = seg.bounces; hitImpactAngle = Math.atan2(seg.vy, seg.vx); }
    }
    const r1 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, seg.start, sEnd, br.x1, br.y1, br.vx1, br.vy1, br.t1, br.t2);
    if (r1 && r1.d2 < minD2) {
      minD2 = r1.d2;
      if (r1.d2 < 400 && r1.t < hitT) { hitT = r1.t; hitBounces = seg.bounces; hitImpactAngle = Math.atan2(seg.vy, seg.vx); }
    }
    const r2 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, seg.start, sEnd, br.x2, br.y2, br.vx2, br.vy2, br.t2, br.t3);
    if (r2 && r2.d2 < minD2) {
      minD2 = r2.d2;
      if (r2.d2 < 400 && r2.t < hitT) { hitT = r2.t; hitBounces = seg.bounces; hitImpactAngle = Math.atan2(seg.vy, seg.vx); }
    }
    const r3 = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, seg.start, sEnd, br.x3, br.y3, br.vx3, br.vy3, br.t3, br.t4);
    if (r3 && r3.d2 < minD2) {
      minD2 = r3.d2;
      if (r3.d2 < 400 && r3.t < hitT) { hitT = r3.t; hitBounces = seg.bounces; hitImpactAngle = Math.atan2(seg.vy, seg.vx); }
    }
  }
  return { minD2, hitT, hitBounces, hitImpactAngle };
}

// Fast rejection: does ANY segment of `segs` enter the opponent's reachable disk (radius = 142*t + 32)?
function rayNearEnemyDisk(segs, maxFlight, ex, ey, tankSpeed) {
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.start > maxFlight) break;
    const sEnd = seg.end < maxFlight ? seg.end : maxFlight;
    const res = segMinDistSqSpan(seg.x, seg.y, seg.vx, seg.vy, seg.start, sEnd, ex, ey, 0, 0, seg.start, sEnd);
    if (res) {
      const maxR = tankSpeed * res.t + 34;
      if (res.d2 <= maxR * maxR) return true;
    }
  }
  return false;
}

// --- Exact physics layer -------------------------------------------------------------------------------

const ESCAPE_MOVES = [...COMPASS_16, { mx: 0, my: 0 }];

function expandBulletWalls(walls, br) {
  return walls.map((w) => {
    const x0 = w.x - br;
    const y0 = w.y - br;
    return [x0, y0, x0 + (w.w + 2 * br), y0 + (w.h + 2 * br)];
  });
}

// Same slab test as the engine's rayRect, without allocations. Returns t or -1; sets RB_NX/RB_NY.
let RB_NX = 0;
let RB_NY = 0;
function rayBoxExact(x, y, dx, dy, b) {
  let enter = -Infinity;
  let exit = Infinity;
  let nx = 0;
  let ny = 0;
  if (Math.abs(dx) < 1e-12) {
    if (x < b[0] || x > b[2]) return -1;
  } else {
    let a = (b[0] - x) / dx;
    let c = (b[2] - x) / dx;
    let sign = -1;
    if (a > c) { const t = a; a = c; c = t; sign = 1; }
    if (a > enter) { enter = a; nx = sign; ny = 0; }
    if (c < exit) exit = c;
    if (enter > exit) return -1;
  }
  if (Math.abs(dy) < 1e-12) {
    if (y < b[1] || y > b[3]) return -1;
  } else {
    let a = (b[1] - y) / dy;
    let c = (b[3] - y) / dy;
    let sign = -1;
    if (a > c) { const t = a; a = c; c = t; sign = 1; }
    if (a > enter) { enter = a; nx = 0; ny = sign; }
    if (c < exit) exit = c;
    if (enter > exit) return -1;
  }
  if (exit < 0 || enter > 1) return -1;
  RB_NX = nx;
  RB_NY = ny;
  return enter > 0 ? enter : 0;
}

// One engine frame of bullet motion (walls and borders only), appending flat sub-segments
// [x, y, dx, dy, bounces] to `out`.
function stepBulletExact(b, ew, rules, out) {
  let remaining = DT;
  const r = rules.bulletRadius;
  for (let it = 0; it < 5 && remaining > 1e-7; it++) {
    let ht = Infinity;
    let hnx = 0;
    let hny = 0;
    const dx = b.vx * remaining;
    const dy = b.vy * remaining;
    let t;
    if (dx < 0) { t = (8 + r - b.x) / dx; if (t >= -1e-8 && t <= 1 && t < ht) { ht = t; hnx = 1; hny = 0; } }
    if (dx > 0) { t = (WIDTH - 8 - r - b.x) / dx; if (t >= -1e-8 && t <= 1 && t < ht) { ht = t; hnx = -1; hny = 0; } }
    if (dy < 0) { t = (8 + r - b.y) / dy; if (t >= -1e-8 && t <= 1 && t < ht) { ht = t; hnx = 0; hny = 1; } }
    if (dy > 0) { t = (HEIGHT - 8 - r - b.y) / dy; if (t >= -1e-8 && t <= 1 && t < ht) { ht = t; hnx = 0; hny = -1; } }
    for (let i = 0; i < ew.length; i++) {
      t = rayBoxExact(b.x, b.y, dx, dy, ew[i]);
      if (t >= 0 && t < ht) { ht = t; hnx = RB_NX; hny = RB_NY; }
    }
    const hit = ht !== Infinity;
    const segT = hit ? Math.max(0, ht) : 1;
    out.push(b.x, b.y, dx * segT, dy * segT, b.bounces);
    if (!hit) { b.x += dx; b.y += dy; break; }
    b.x += dx * ht;
    b.y += dy * ht;
    const dot = b.vx * hnx + b.vy * hny;
    b.vx -= 2 * dot * hnx;
    b.vy -= 2 * dot * hny;
    b.x += hnx * 0.02;
    b.y += hny * 0.02;
    b.bounces++;
    remaining *= Math.max(0, 1 - ht);
    if (b.bounces > rules.maxBounces) { b.dead = true; break; }
  }
  b.age += DT;
  if (b.age > rules.bulletLifetime) b.dead = true;
}

// Trajectory {owner, start, segs}: segs[k] holds the sub-segments of engine frame `start + k`
// (frame 0 is the step that follows the current observation).
function traceExact(b, owner, start, frames, ew, rules) {
  const live = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, age: b.age, bounces: b.bounces, dead: false };
  const segs = [];
  for (let k = 0; k < frames && !live.dead; k++) {
    const out = [];
    stepBulletExact(live, ew, rules, out);
    segs.push(out);
  }
  return { owner, start, segs };
}

function exactHit(trajs, f, x, y, victimId, hitR) {
  for (let i = 0; i < trajs.length; i++) {
    const t = trajs[i];
    const k = f - t.start;
    if (k < 0 || k >= t.segs.length) continue;
    const s = t.segs[k];
    const own = t.owner === victimId;
    for (let j = 0; j < s.length; j += 5) {
      if (own && s[j + 4] === 0) continue;
      if (rayCircle(s[j], s[j + 1], s[j + 2], s[j + 3], x, y, hitR) !== null) return true;
    }
  }
  return false;
}

function trajThreatens(t, x, y, victimId, speed, hitR) {
  const own = t.owner === victimId;
  for (let k = 0; k < t.segs.length; k++) {
    const reach = speed * (t.start + k + 1) * DT + hitR + 2;
    const s = t.segs[k];
    for (let j = 0; j < s.length; j += 5) {
      if (own && s[j + 4] === 0) continue;
      const l2 = s[j + 2] * s[j + 2] + s[j + 3] * s[j + 3];
      let u = l2 > 0 ? ((x - s[j]) * s[j + 2] + (y - s[j + 1]) * s[j + 3]) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ddx = s[j] + s[j + 2] * u - x;
      const ddy = s[j + 1] + s[j + 3] * u - y;
      if (ddx * ddx + ddy * ddy <= reach * reach) return true;
    }
  }
  return false;
}

// Depth-first search over 10 Hz movement plans (16 compass moves + stop) from frame f0 to `horizon`.
// Returns true if some plan avoids every traced bullet, false if none does, null if the node budget
// (shared through budget.left) runs out.
function escapeExists(world, x0, y0, trajs, victimId, f0, horizon, budget, hitR) {
  if (f0 >= horizon) return true;
  const visited = new Set();
  const ticks = Math.ceil((horizon - f0) / TICK);
  const pos = { x: 0, y: 0 };
  let exhausted = false;
  function dfs(tick, x, y) {
    if (tick >= ticks) return true;
    const key = tick * 1e6 + Math.round(x / 3) * 1000 + Math.round(y / 3);
    if (visited.has(key)) return false;
    visited.add(key);
    if (--budget.left < 0) { exhausted = true; return false; }
    const fs = f0 + tick * TICK;
    const fe = Math.min(horizon, fs + TICK);
    for (let i = 0; i < ESCAPE_MOVES.length; i++) {
      const c = ESCAPE_MOVES[i];
      pos.x = x;
      pos.y = y;
      let ok = true;
      for (let f = fs; f < fe; f++) {
        advanceFrame(world, pos, c.mx, c.my);
        if (exactHit(trajs, f, pos.x, pos.y, victimId, hitR)) { ok = false; break; }
      }
      if (ok && dfs(tick + 1, pos.x, pos.y)) return true;
      if (exhausted) return false;
    }
    return false;
  }
  const found = dfs(0, x0, y0);
  if (found) return true;
  return exhausted ? null : false;
}

export function createController({ id = 0, seed = 1, config } = {}) {
  const cfg = config ? { ...CONFIG, ...config } : CONFIG;
  const random = rng((seed * 7919 + id * 104729 + 17) >>> 0);
  let world = null;
  let orbit = random() < 0.5 ? 1 : -1;
  let lastFlipTime = 0;
  let prevEnemyCooldown = 0;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let goal = null;
  let nextGoalTime = 0;
  let lastBankSetupTime = -99;

  // Online loose-fire adaptation (inspired by Opus 5.5)
  let looseShots = 0;
  let looseHits = 0;
  const pendingLoose = [];

  return function act(o) {
    if (!world) {
      world = buildWorld(o);
      world.ew = expandBulletWalls(world.walls, o.rules.bulletRadius);
    }
    const s = o.self;
    const e = o.opponent;
    const r = o.rules;

    // Resolve pending escapable shots for online opponent adaptation
    for (let i = pendingLoose.length - 1; i >= 0; i--) {
      if (o.time < pendingLoose[i].resolveAt) continue;
      if (e.hp < pendingLoose[i].hp) looseHits++;
      pendingLoose.splice(i, 1);
    }

    const dx = e.x - s.x;
    const dy = e.y - s.y;
    const dist = hypot2(dx, dy) || 1;
    const visible = lineClear(s.x, s.y, e.x, e.y, world.walls, 4);
    const directAngle = Math.atan2(dy, dx);

    const enemyJustFired = e.cooldown > prevEnemyCooldown + 0.2;
    const enemyAboutToFire = visible && e.cooldown <= 0.12 && prevEnemyCooldown > 0.12;
    if ((enemyJustFired || enemyAboutToFire) && o.time - lastFlipTime > 0.42) {
      orbit = -orbit;
      lastFlipTime = o.time;
    } else if (o.time - lastFlipTime > 2.0 + (id === 0 ? 0.35 : 0.0)) {
      orbit = -orbit;
      lastFlipTime = o.time;
    }
    prevEnemyCooldown = e.cooldown;

    const hpDiff = s.hp - e.hp;
    const urgent = (hpDiff < 0 && o.timeRemaining < 28) || (hpDiff === 0 && o.timeRemaining < 15);
    const enemyReady = e.cooldown <= 0.20;
    const tempoAdvantage = e.cooldown > 0.20 && s.cooldown <= 0.26;
    const tempoDisadvantage = e.cooldown <= 0.20 && s.cooldown > 0.17;
    const enemyClr = localClearance(e.x, e.y, world.walls, r.tankRadius);
    const selfClrNow = localClearance(s.x, s.y, world.walls, r.tankRadius);

    // 1. Forecast all live bullets up to 1.75s
    const dangers = [];
    const enemyDangers = [];
    let ownBulletCount = 0;
    for (let i = 0; i < o.bullets.length; i++) {
      const b = o.bullets[i];
      if (b.owner === s.id) ownBulletCount++;
      const maxT = Math.min(1.75, r.bulletLifetime - b.age);
      if (maxT <= 0.005) continue;
      const segs = traceRaySegments(world, b.x, b.y, b.vx, b.vy, b.bounces, maxT, r.maxBounces, 0);
      for (let j = 0; j < segs.length; j++) {
        const seg = segs[j];
        if (b.owner !== s.id || seg.bounces > 0) {
          dangers.push({ ...seg, owner: b.owner, soft: 0 });
        }
        if (b.owner === s.id || seg.bounces > 0) {
          enemyDangers.push({ ...seg, owner: b.owner });
        }
      }
    }

    // 2. Opus-upgraded Virtual Imminent-Shot Threat (lead-aimed + per-move tick-2 projection!)
    const oppFrame = Math.max(1, Math.ceil(e.cooldown / DT - 1e-6));
    const useVirtual = oppFrame <= 2 * TICK && dist < cfg.virtRange;
    let oppPosAtFire = null;
    if (useVirtual) {
      const eSpd = hypot2(e.vx, e.vy);
      const emx = eSpd > 1 ? e.vx / eSpd : 0;
      const emy = eSpd > 1 ? e.vy / eSpd : 0;
      oppPosAtFire = { x: e.x, y: e.y };
      for (let f = 0; f < oppFrame; f++) advanceFrame(world, oppPosAtFire, emx, emy);
    }

    const baseVirtWeight =
      hpDiff > 0 ? cfg.virtAhead : tempoDisadvantage || selfClrNow < 22 ? cfg.virtDis : urgent ? cfg.virtUrgent : cfg.virtBase;

    function buildVirtualSegs(targetX, targetY, tvx, tvy, weight) {
      if (!oppPosAtFire) return null;
      if (!lineClear(oppPosAtFire.x, oppPosAtFire.y, targetX, targetY, world.walls, 3)) return null;
      const ang = interceptAngle(oppPosAtFire.x, oppPosAtFire.y, targetX, targetY, tvx, tvy, r.bulletSpeed, 0.75);
      const muz = muzzleValid(world, oppPosAtFire.x, oppPosAtFire.y, ang);
      if (!muz) return null;
      const fireT = (oppFrame - 1) * DT;
      const dur = Math.min(0.95, (hypot2(targetX - oppPosAtFire.x, targetY - oppPosAtFire.y) + 85) / r.bulletSpeed);
      const segs = traceRaySegments(
        world,
        muz.x,
        muz.y,
        Math.cos(ang) * r.bulletSpeed,
        Math.sin(ang) * r.bulletSpeed,
        0,
        dur,
        1,
        fireT
      );
      const out = [];
      for (let i = 0; i < segs.length; i++) out.push({ ...segs[i], owner: e.id, soft: weight });
      return out;
    }

    if (useVirtual && oppFrame <= TICK) {
      const vSegs = buildVirtualSegs(s.x, s.y, s.vx, s.vy, baseVirtWeight);
      if (vSegs) {
        for (let i = 0; i < vSegs.length; i++) dangers.push(vSegs[i]);
      }
      // Also guard actual enemy barrel if already aimed at us along a different line
      if (visible) {
        const angleToUs = Math.atan2(s.y - e.y, s.x - e.x);
        if (Math.abs(wrap(angleToUs - e.angle)) < 0.36) {
          const muz = muzzleValid(world, e.x, e.y, e.angle);
          if (muz) {
            const delay = Math.max(0, e.cooldown);
            dangers.push({
              x: muz.x,
              y: muz.y,
              vx: Math.cos(e.angle) * r.bulletSpeed,
              vy: Math.sin(e.angle) * r.bulletSpeed,
              start: delay,
              end: delay + Math.min(0.85, (dist + 60) / r.bulletSpeed),
              bounces: 0,
              owner: e.id,
              soft: baseVirtWeight * 0.55,
            });
          }
        }
      }
    }

    const maxReach = r.tankSpeed * 1.45 + 90;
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

    // 3. Tactical Movement: Gemini tempo + herding when visible; Opus 40px open-space goal grid when out of sight!
    let desiredRange = cfg.rangeBase;
    let strafeW = 0.48;
    let goalWeight = cfg.goalWeight;
    if (hpDiff > 0) {
      desiredRange = tempoAdvantage ? cfg.rangeAheadTempo : cfg.rangeAhead;
      strafeW = cfg.strafeAhead;
    } else if (tempoAdvantage) {
      desiredRange = urgent ? cfg.rangeTempoAdvUrgent : cfg.rangeTempoAdv;
      strafeW = cfg.strafeTempoAdv;
      goalWeight = cfg.goalWeightTempo;
    } else if (tempoDisadvantage) {
      desiredRange = urgent ? cfg.rangeTempoDisUrgent : cfg.rangeTempoDis;
      strafeW = cfg.strafeTempoDis;
    } else {
      desiredRange = urgent ? cfg.rangeUrgent : enemyClr < 55 ? cfg.rangeCornered : cfg.rangeBase;
      strafeW = dist > desiredRange + 20 ? cfg.strafeFar : cfg.strafeNear;
    }

    let effectiveOrbit = orbit;
    if (visible && hpDiff <= 0 && dist < 340 && enemyClr < 135) {
      const toCenterX = WIDTH * 0.5 - e.x;
      const toCenterY = HEIGHT * 0.5 - e.y;
      const dotPlus = -dy * toCenterX + dx * toCenterY;
      if (Math.abs(dotPlus) > 3000) effectiveOrbit = dotPlus > 0 ? 1 : -1;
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
      // Opus's tactical 40px goal grid prevents pillar stalls and corner face-checking!
      if (!goal || o.time >= nextGoalTime) {
        const pref = hpDiff > 0 ? 350 : tempoAdvantage ? 120 : 145;
        const dangerR = hpDiff > 0 ? 200 : enemyReady ? 148 : 110;
        const wVis = hpDiff > 0 ? -0.25 : 0.72;
        let bestG = null;
        for (let i = 0; i < world.grid.length; i++) {
          const p = world.grid[i];
          const dE = hypot2(p.x - e.x, p.y - e.y);
          let gs = (-Math.abs(dE - pref) / 100) * 1.0;
          if (dE < dangerR) gs -= 4.0 * ((dangerR - dE) / dangerR);
          if (lineClear(p.x, p.y, e.x, e.y, world.walls, 6)) gs += wVis;
          gs += (Math.min(p.open, 90) / 90) * 0.85;
          gs -= (hypot2(p.x - s.x, p.y - s.y) / 300) * 0.6;
          if (goal && hypot2(p.x - goal.x, p.y - goal.y) < 50) gs += 0.35;
          if (!bestG || gs > bestG.gs) bestG = { x: p.x, y: p.y, gs };
        }
        goal = bestG || { x: e.x, y: e.y };
        nextGoalTime = o.time + 0.25;
      }
      const wp = findNextWaypoint(world, s.x, s.y, goal.x, goal.y);
      goalX = wp.x - s.x;
      goalY = wp.y - s.y;
    }
    const gLen = hypot2(goalX, goalY) || 1;
    goalX /= gLen;
    goalY /= gLen;

    const toCenterX = WIDTH * 0.5 - e.x;
    const toCenterY = HEIGHT * 0.5 - e.y;
    const tcLen = hypot2(toCenterX, toCenterY) || 1;
    const herdX = toCenterX / tcLen;
    const herdY = toCenterY / tcLen;

    // 4. Evaluate 17 candidate moves with engine-exact tick-1 + continuous 1.25s Phase-2 lookahead
    const tickDt = TICK * DT;
    const needTick2Virtual = useVirtual && oppFrame > TICK;
    const hasBaseDanger = nearbyDangers.length > 0;
    let bestMove = { score: -Infinity, mx: 0, my: 0, path: null, nextX: s.x, nextY: s.y, vx: 0, vy: 0 };

    let minSep = cfg.minSepBase;
    if (hpDiff > 0) minSep = cfg.minSepAhead;
    else if (enemyReady && tempoDisadvantage) minSep = urgent ? cfg.minSepDisReadyUrgent : cfg.minSepDisReady;
    else if (tempoAdvantage) minSep = cfg.minSepTempo;
    else if (enemyReady && !urgent) minSep = cfg.minSepReady;
    else if (urgent) minSep = cfg.minSepUrgent;
    if (enemyReady && selfClrNow < 24 && hpDiff >= 0) minSep += 20;

    const enemyNextX = e.x + e.vx * tickDt;
    const enemyNextY = e.y + e.vy * tickDt;
    const cands = [];

    for (let i = 0; i < MOVE_CANDIDATES.length; i++) {
      const c = MOVE_CANDIDATES[i];
      const pos = { x: s.x, y: s.y };
      const path = new Array(TICK);
      for (let f = 0; f < TICK; f++) {
        advanceFrame(world, pos, c.mx, c.my);
        path[f] = { x: pos.x, y: pos.y };
      }
      const p1 = pos;
      const vx1 = (p1.x - s.x) / tickDt;
      const vy1 = (p1.y - s.y) / tickDt;
      const clr = localClearance(p1.x, p1.y, world.walls, r.tankRadius);

      let activeDangers = nearbyDangers;
      if (needTick2Virtual) {
        const extra = buildVirtualSegs(p1.x, p1.y, vx1, vy1, baseVirtWeight * 0.85);
        if (extra) activeDangers = nearbyDangers.length ? nearbyDangers.concat(extra) : extra;
      }
      const hasDanger = hasBaseDanger || activeDangers !== nearbyDangers;

      let pen1 = 0;
      for (let j = 0; j < activeDangers.length; j++) {
        const seg = activeDangers[j];
        if (seg.start > tickDt) continue;
        const res = segMinDistSq(seg, s.x, s.y, vx1, vy1, 0, tickDt);
        if (res) pen1 += penaltyForDistSq(res.d2, res.t, seg.soft);
      }

      let bestContPen = 0;
      let safeCount = CONT_DIRS.length;
      if (hasDanger) {
        if (pen1 > 90000 && bestMove.score > -50000) {
          bestContPen = 120000;
          safeCount = 0;
        } else {
          bestContPen = Infinity;
          safeCount = 0;
          for (let k = 0; k < CONT_DIRS.length; k++) {
            const cd = CONT_DIRS[k];
            const res2 = evalPathDangerFast(world, p1.x, p1.y, clr, cd.mx, cd.my, tickDt, activeDangers, bestContPen + 260);
            if (!res2.hit && res2.pen < 260) safeCount++;
            if (res2.pen < bestContPen) bestContPen = res2.pen;
          }
        }
      }

      let score = -pen1 - bestContPen;
      if (hasDanger) score += safeCount * cfg.safeCountWeight;

      const actualSpeed = hypot2(vx1, vy1);
      if (actualSpeed > 1) {
        score += ((vx1 * goalX + vy1 * goalY) / r.tankSpeed) * goalWeight;
        if (visible && hpDiff <= 0) {
          score += ((vx1 * herdX + vy1 * herdY) / r.tankSpeed) * cfg.herdWeight;
        }
      } else if (c.mx !== 0 || c.my !== 0) {
        score -= 22;
      }

      // Anti-wall-pin repulsion (prevents backing into borders like Opus did in traces 3 & 4!)
      const wallPinThresh = enemyReady && dist < 240 ? 42 : 30;
      const wallPinMult = enemyReady && dist < 240 ? 2.8 : 1.8;
      if (clr < wallPinThresh) score -= (wallPinThresh - clr) * wallPinMult;

      const centerD = hypot2(p1.x - WIDTH * 0.5, p1.y - HEIGHT * 0.5);
      score -= centerD * cfg.centerWeight;

      const nextEnemyDist = hypot2(p1.x - enemyNextX, p1.y - enemyNextY);
      if (nextEnemyDist < 90) score -= 900;
      else if (nextEnemyDist < minSep && (visible || lineClear(p1.x, p1.y, enemyNextX, enemyNextY, world.walls, 2))) {
        score -= (minSep - nextEnemyDist) * cfg.minSepWeight;
      }

      if (!hasDanger) {
        score += (c.mx * lastMoveX + c.my * lastMoveY) * 6;
      }

      const cand = { score, mx: c.mx, my: c.my, path, nextX: p1.x, nextY: p1.y, vx: vx1, vy: vy1 };
      cands.push(cand);
      if (score > bestMove.score) bestMove = cand;
    }

    // 4b. Exact dodge check: keep the heuristic choice only if an escape plan still exists after it.
    if (cfg.exactDodge && o.bullets.length > 0) {
      const myTrajs = [];
      let threatened = false;
      for (let i = 0; i < o.bullets.length; i++) {
        const b = o.bullets[i];
        const t = traceExact(b, b.owner, 0, cfg.dodgeHorizon, world.ew, r);
        myTrajs.push(t);
        if (!threatened && trajThreatens(t, s.x, s.y, s.id, r.tankSpeed, HIT_RADIUS)) threatened = true;
      }
      if (threatened) {
        cands.sort((a, b) => b.score - a.score);
        const budget = { left: cfg.dodgeBudget };
        for (let i = 0; i < cands.length; i++) {
          const c = cands[i];
          let ok = true;
          for (let f = 0; f < TICK; f++) {
            if (exactHit(myTrajs, f, c.path[f].x, c.path[f].y, s.id, HIT_RADIUS)) { ok = false; break; }
          }
          if (!ok) continue;
          const res = escapeExists(world, c.nextX, c.nextY, myTrajs, s.id, TICK, cfg.dodgeHorizon, budget, HIT_RADIUS);
          if (res === true) { bestMove = c; break; }
          if (res === null) break;
        }
      }
    }

    lastMoveX = bestMove.mx;
    lastMoveY = bestMove.my;

    // 5. Offensive Planner: 16+1 Bullet-Blocked Escape Model + Multi-Bounce Sweep + Pre-Rotation + Forced-Dodge Checkmates!
    const baseAim = interceptAngle(s.x, s.y, e.x, e.y, e.vx, e.vy, r.bulletSpeed, 0.9);
    let aimAngle = baseAim;
    let shouldFire = false;

    const cdFrames = Math.max(1, Math.ceil(s.cooldown / DT - 1e-6));
    const aimLookahead = 18; // 0.3s turret pre-rotation
    const ammoFullNow = ownBulletCount >= r.maxBullets && cdFrames <= TICK;

    if (cdFrames <= aimLookahead && !ammoFullNow) {
      // Extend own path out to 18 frames
      const myPath = bestMove.path.slice();
      const tail = { x: myPath[myPath.length - 1].x, y: myPath[myPath.length - 1].y };
      while (myPath.length < aimLookahead) {
        advanceFrame(world, tail, bestMove.mx, bestMove.my);
        myPath.push({ x: tail.x, y: tail.y });
      }

      // Allowed escape budget + online loose-fire adaptation
      let allowed = hpDiff > 0 ? cfg.allowedAhead : hpDiff < 0 ? (urgent ? cfg.allowedBehindUrgent : cfg.allowedBehind) : urgent ? cfg.allowedEvenUrgent : cfg.allowedEven;
      const looseRate = (looseHits + 0.01 * 20) / (looseShots + 20);
      if (looseRate >= cfg.looseRate) allowed = Math.max(allowed, 5);
      else if (looseShots < 6 && hpDiff <= 0) allowed = Math.max(allowed, 3);

      const omega = r.turretSpeed * DT;
      const estDirectT = Math.max(0.05, (dist - 25) / r.bulletSpeed);
      const targetComboT = r.fireCooldown + estDirectT;
      const maxFlight = visible ? 1.55 : 1.85;
      const escapeSets = new Map();

      const getEscapes = (reactFrames) => {
        let es = escapeSets.get(reactFrames);
        if (!es) {
          es = buildOpponentEscapes(world, e, enemyDangers, reactFrames);
          escapeSets.set(reactFrames, es);
        }
        return es;
      };

      const strictSelf = hpDiff > 0;
      const thisTickShots = [];
      let bestKill = null;
      let bestBankSetup = null;
      let topSweepAngles = [];

      const evalAngle = (rawAngle, isSweep = false) => {
        const angle = wrap(rawAngle);
        const rot = Math.ceil(Math.abs(wrap(angle - s.angle)) / omega - 1e-9);
        let tick = 0;
        while (Math.max(cdFrames, TICK * tick + 1) < rot) tick++;
        const fireFrame = Math.max(cdFrames, TICK * tick + 1);
        if (fireFrame > aimLookahead) return null;

        const origin = myPath[fireFrame - 1];
        const muz = muzzleValid(world, origin.x, origin.y, angle);
        if (!muz) return null;

        const fireT = (fireFrame - 1) * DT;
        const bvx = Math.cos(angle) * r.bulletSpeed;
        const bvy = Math.sin(angle) * r.bulletSpeed;
        const segs = traceRaySegments(world, muz.x, muz.y, bvx, bvy, 0, Math.max(maxFlight, 3.2), r.maxBounces, fireT);

        const reactFrames = TICK * (tick + 1);
        const escSet = getEscapes(reactFrames);

        // Fast reachable-disk rejection (eliminates ~85% of sweep rays in nanoseconds!)
        if (!rayNearEnemyDisk(segs, fireT + maxFlight, e.x, e.y, r.tankSpeed)) return null;

        // Check self-ricochet safety out to 3.1-3.5s
        if (!checkShotSelfSafe(segs, origin.x, origin.y, bestMove.vx, bestMove.vy, strictSelf)) return null;

        const curRes = minDistToBranch(segs, fireT + maxFlight, escSet.branches[0]);
        const hitsCur = curRes.minD2 < 380.25; // 19.5^2
        const curAlreadyBlocked = escSet.branches[0].blocked;

        // Require either hitting continuing path OR trapping an opponent whose continuing path is already blocked!
        if (!hitsCur && !curAlreadyBlocked) return null;

        let remEscapes = 0;
        let newBlocked = 0;
        let bestImpactT = hitsCur ? curRes.hitT : 99;
        let bestBounces = hitsCur ? curRes.hitBounces : 99;
        let impactAngle = hitsCur ? curRes.hitImpactAngle : angle;

        for (let k = 1; k < 17; k++) {
          const br = escSet.branches[k];
          if (br.blocked) continue;
          const res = minDistToBranch(segs, fireT + maxFlight, br);
          if (res.minD2 >= 576) { // (20 + 4)^2 = 24^2
            remEscapes++;
          } else {
            newBlocked++;
            if (res.hitT < bestImpactT) {
              bestImpactT = res.hitT;
              bestBounces = res.hitBounces;
              impactAngle = res.hitImpactAngle;
            }
          }
        }

        if (!hitsCur && newBlocked < 2) return null;

        const shot = {
          angle,
          fireFrame,
          escapes: remEscapes,
          newBlocked,
          hitsCur,
          impact: bestImpactT < 50 ? bestImpactT : fireT + 0.8,
          bounces: bestBounces < 50 ? bestBounces : 1,
          impactAngle,
        };

        if (fireFrame <= TICK) {
          shot.muzzle = muz;
          thisTickShots.push(shot);
        }

        if (
          !bestKill ||
          shot.escapes < bestKill.escapes ||
          (shot.escapes === bestKill.escapes &&
            (shot.fireFrame < bestKill.fireFrame ||
              (shot.fireFrame === bestKill.fireFrame &&
                (shot.hitsCur !== bestKill.hitsCur ? shot.hitsCur : shot.impact < bestKill.impact))))
        ) {
          bestKill = shot;
        }

        // Track synchronized 1-bounce crossfire setup shots (Gemini's weapon!)
        if (
          visible &&
          hpDiff <= 0 &&
          dist > 175 &&
          ownBulletCount <= 3 &&
          shot.hitsCur &&
          shot.bounces === 1 &&
          Math.abs(wrap(shot.impactAngle - directAngle)) > 0.65 &&
          Math.abs(shot.impact - fireT - targetComboT) < 0.34
        ) {
          if (!bestBankSetup || shot.escapes < bestBankSetup.escapes || (shot.escapes === bestBankSetup.escapes && shot.fireFrame < bestBankSetup.fireFrame)) {
            bestBankSetup = shot;
          }
        }

        if (isSweep && shot.escapes <= allowed + 2) {
          topSweepAngles.push({ angle, escapes: shot.escapes });
        }
        return shot;
      };

      // 5a. Direct leads + perpendicular brackets
      const firePos0 = myPath[Math.min(cdFrames, aimLookahead) - 1];
      const directCandidates = [
        interceptAngle(firePos0.x, firePos0.y, e.x, e.y, e.vx, e.vy, r.bulletSpeed, 1.0),
        interceptAngle(firePos0.x, firePos0.y, e.x, e.y, e.vx, e.vy, r.bulletSpeed, 0.7),
        interceptAngle(firePos0.x, firePos0.y, e.x, e.y, e.vx, e.vy, r.bulletSpeed, 0.35),
        Math.atan2(e.y - firePos0.y, e.x - firePos0.x),
      ];
      const c0 = directCandidates[0];
      for (const off of [-0.04, 0.04, -0.09, 0.09, -0.16, 0.16]) {
        directCandidates.push(c0 + off);
      }
      for (let i = 0; i < directCandidates.length; i++) evalAngle(directCandidates[i], false);

      // 5b. Exact 1-bounce mirror surfaces
      for (let i = 0; i < world.surfaces.length; i++) {
        const sf = world.surfaces[i];
        if (sf.type === 'v') {
          if ((firePos0.x - sf.pos) * sf.nx <= 6 || (e.x - sf.pos) * sf.nx <= 6) continue;
        } else {
          if ((firePos0.y - sf.pos) * sf.ny <= 6 || (e.y - sf.pos) * sf.ny <= 6) continue;
        }
        let tx = e.x;
        let ty = e.y;
        let rx = 0;
        let ry = 0;
        let ok = false;
        for (let it = 0; it < 2; it++) {
          if (sf.type === 'v') {
            rx = 2 * sf.pos - tx;
            ry = ty;
            const denom = rx - firePos0.x;
            if (Math.abs(denom) < 1e-3) { ok = false; break; }
            const frac = (sf.pos - firePos0.x) / denom;
            const by = firePos0.y + (ry - firePos0.y) * frac;
            ok = frac > 0.02 && frac < 0.98 && by >= sf.min && by <= sf.max;
          } else {
            rx = tx;
            ry = 2 * sf.pos - ty;
            const denom = ry - firePos0.y;
            if (Math.abs(denom) < 1e-3) { ok = false; break; }
            const frac = (sf.pos - firePos0.y) / denom;
            const bx = firePos0.x + (rx - firePos0.x) * frac;
            ok = frac > 0.02 && frac < 0.98 && bx >= sf.min && bx <= sf.max;
          }
          if (!ok) break;
          const travelT = Math.max(0.05, (hypot2(rx - firePos0.x, ry - firePos0.y) - 25) / r.bulletSpeed);
          if (travelT > maxFlight) { ok = false; break; }
          tx = clamp(e.x + e.vx * travelT * 0.72, world.lo, world.hiX);
          ty = clamp(e.y + e.vy * travelT * 0.72, world.lo, world.hiY);
        }
        if (ok) evalAngle(Math.atan2(ry - firePos0.y, rx - firePos0.x), false);
      }

      // 5c. 90-angle full-circle multi-bounce sweep (skipped only if we already found a 0-escape immediate kill!)
      if (!bestKill || bestKill.escapes > 0 || bestKill.fireFrame > TICK) {
        for (let i = 0; i < SWEEP_90.length; i++) {
          evalAngle(SWEEP_90[i], true);
        }
        // Refine around best sweep hits (+-0.017, +-0.034 rad)
        if (topSweepAngles.length > 0) {
          topSweepAngles.sort((a, b) => a.escapes - b.escapes);
          const nRef = topSweepAngles.length < 3 ? topSweepAngles.length : 3;
          for (let i = 0; i < nRef; i++) {
            const ba = topSweepAngles[i].angle;
            evalAngle(ba - 0.018, false);
            evalAngle(ba + 0.018, false);
            evalAngle(ba - 0.035, false);
            evalAngle(ba + 0.035, false);
          }
        }
      }

      // 5c'. Exact checkmate finder: fire a shot that leaves the opponent no escape plan. During the
      // current tick the opponent either moves freely (strict) or keeps its current heading (its action
      // for this tick was chosen before it can see our bullet); afterwards it may react freely.
      let mate = null;
      if (cfg.mateSearch && cdFrames <= TICK) {
        const oppTrajs = [];
        for (let i = 0; i < o.bullets.length; i++) {
          const b = o.bullets[i];
          oppTrajs.push(traceExact(b, b.owner, 0, cfg.mateHorizon, world.ew, r));
        }
        const eSpd = hypot2(e.vx, e.vy);
        const emx = eSpd > 1 ? e.vx / eSpd : 0;
        const emy = eSpd > 1 ? e.vy / eSpd : 0;
        const oppPath = [];
        const op = { x: e.x, y: e.y };
        for (let f = 0; f < TICK; f++) { advanceFrame(world, op, emx, emy); oppPath.push({ x: op.x, y: op.y }); }
        const oppEscapes = (trajs, budget) => {
          if (cfg.mateFreeFirstTick) return escapeExists(world, e.x, e.y, trajs, e.id, 0, cfg.mateHorizon, budget, HIT_RADIUS);
          for (let f = 0; f < TICK; f++) if (exactHit(trajs, f, oppPath[f].x, oppPath[f].y, e.id, HIT_RADIUS)) return false;
          return escapeExists(world, op.x, op.y, trajs, e.id, TICK, cfg.mateHorizon, budget, HIT_RADIUS);
        };
        const total = { left: cfg.mateTotalBudget };
        if (oppEscapes(oppTrajs, { left: cfg.mateBudget }) === true) {
          const candidates = [];
          thisTickShots.sort((a, b) => a.escapes - b.escapes || (a.hitsCur === b.hitsCur ? a.impact - b.impact : a.hitsCur ? -1 : 1));
          for (let i = 0; i < Math.min(cfg.mateCandidates, thisTickShots.length); i++) candidates.push(thisTickShots[i]);
          if (cfg.mateSweepStep > 0) {
            const span = cdFrames * omega;
            const origin = myPath[cdFrames - 1];
            for (let d = -span; d <= span + 1e-9; d += cfg.mateSweepStep) {
              const angle = wrap(s.angle + d);
              const muz = muzzleValid(world, origin.x, origin.y, angle);
              if (muz) candidates.push({ angle, fireFrame: cdFrames, muzzle: muz });
            }
          }
          for (let i = 0; i < candidates.length && total.left > 0; i++) {
            const shot = candidates[i];
            const start = shot.fireFrame - 1;
            const nb = traceExact(
              { x: shot.muzzle.x, y: shot.muzzle.y, vx: Math.cos(shot.angle) * r.bulletSpeed, vy: Math.sin(shot.angle) * r.bulletSpeed, age: 0, bounces: 0 },
              s.id, start, cfg.mateHorizon - start, world.ew, r
            );
            if (!trajThreatens(nb, e.x, e.y, e.id, r.tankSpeed, HIT_RADIUS)) continue;
            const budget = { left: Math.min(cfg.mateBudget, total.left) };
            const res = oppEscapes(oppTrajs.concat([nb]), budget);
            total.left -= Math.min(cfg.mateBudget, total.left) - Math.max(0, budget.left);
            if (res !== false) continue;
            const selfTrajs = [nb];
            for (let k = 0; k < o.bullets.length; k++) selfTrajs.push(traceExact(o.bullets[k], o.bullets[k].owner, 0, cfg.dodgeHorizon, world.ew, r));
            let selfOk = true;
            for (let f = 0; f < TICK && selfOk; f++) if (exactHit(selfTrajs, f, bestMove.path[f].x, bestMove.path[f].y, s.id, HIT_RADIUS)) selfOk = false;
            if (selfOk) selfOk = escapeExists(world, bestMove.nextX, bestMove.nextY, selfTrajs, s.id, TICK, cfg.dodgeHorizon, { left: cfg.mateBudget }, HIT_RADIUS) !== false;
            if (selfOk) { mate = shot; break; }
          }
        }
      }

      // 5d. Final Aim & Fire Discipline
      if (mate) {
        aimAngle = mate.angle;
        shouldFire = true;
      } else if (bestKill && bestKill.escapes <= allowed) {
        aimAngle = bestKill.angle;
        if (bestKill.fireFrame <= TICK) {
          // Never cap out ammo on mediocre shots; always fire 0-1 escape killers!
          const ammoOk = bestKill.escapes <= 1 || ownBulletCount < 5;
          if (ammoOk) {
            shouldFire = true;
            if (bestKill.escapes > 0) {
              looseShots++;
              pendingLoose.push({ resolveAt: o.time + bestKill.impact + 0.15, hp: e.hp });
            }
          }
        }
      } else if (
        bestBankSetup &&
        o.time - lastBankSetupTime > 1.4 &&
        (tempoAdvantage || !enemyReady || dist > 235)
      ) {
        aimAngle = bestBankSetup.angle;
        if (bestBankSetup.fireFrame <= TICK) {
          shouldFire = true;
          lastBankSetupTime = o.time;
          looseShots++;
          pendingLoose.push({ resolveAt: o.time + bestBankSetup.impact + 0.15, hp: e.hp });
        }
      } else if (bestKill) {
        // Pre-rotate turret toward the best developing shot
        aimAngle = bestKill.angle;
      }
    }

    return {
      moveX: Number.isFinite(bestMove.mx) ? bestMove.mx : 0,
      moveY: Number.isFinite(bestMove.my) ? bestMove.my : 0,
      aimAngle: Number.isFinite(aimAngle) ? wrap(aimAngle) : s.angle,
      fire: shouldFire === true,
    };
  };
}
