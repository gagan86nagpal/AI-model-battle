import { DT, circleRect, clamp, lineClear, rayRect, validPosition, wrap } from '../../src/engine.js';

export const metadata = { name: 'GPT 6.2 Sol', model: 'gpt-6.2-sol', version: '0.7.0' };

const lookahead = 0.81;
const controllerTick = 0.1;
const clearance = 47;
const directions = Array.from({ length: 24 }, (_, i) => {
  const angle = i * Math.PI / 12;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}).concat({ x: 0, y: 0 });

function route(o) {
  const pad = o.rules.tankRadius + 9;
  const nodes = [o.self, o.opponent];
  for (const w of o.walls) {
    for (const x of [w.x - pad, w.x + w.w + pad]) {
      for (const y of [w.y - pad, w.y + w.h + pad]) {
        if (validPosition(x, y, o.walls)) nodes.push({ x, y });
      }
    }
  }
  const distances = Array(nodes.length).fill(Infinity);
  const previous = Array(nodes.length).fill(-1);
  const visited = Array(nodes.length).fill(false);
  distances[0] = 0;
  for (let k = 0; k < nodes.length; k++) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited[i] && (u < 0 || distances[i] < distances[u])) u = i;
    }
    if (u < 0 || !Number.isFinite(distances[u]) || u === 1) break;
    visited[u] = true;
    for (let v = 0; v < nodes.length; v++) {
      if (visited[v] || v === u) continue;
      const a = nodes[u], b = nodes[v];
      if (!lineClear(a.x, a.y, b.x, b.y, o.walls, o.rules.tankRadius + 2)) continue;
      const distance = distances[u] + Math.hypot(a.x - b.x, a.y - b.y);
      if (distance < distances[v]) {
        distances[v] = distance;
        previous[v] = u;
      }
    }
  }
  if (previous[1] < 0) return null;
  let u = 1;
  while (previous[u] > 0) u = previous[u];
  return nodes[u];
}

function forecast(o) {
  const segments = [];
  const radius = o.rules.bulletRadius;
  for (const bullet of o.bullets) {
    let { x, y, vx, vy, bounces } = bullet;
    let start = 0;
    const end = Math.min(lookahead, o.rules.bulletLifetime - bullet.age);
    for (let k = 0; k <= o.rules.maxBounces && start < end; k++) {
      const length = end - start, dx = vx * length, dy = vy * length;
      let hit = null;
      const add = h => { if (h && h.t >= 0 && h.t <= 1 && (!hit || h.t < hit.t)) hit = h; };
      if (dx < 0) add({ t: (8 + radius - x) / dx, nx: 1, ny: 0 });
      if (dx > 0) add({ t: (o.width - 8 - radius - x) / dx, nx: -1, ny: 0 });
      if (dy < 0) add({ t: (8 + radius - y) / dy, nx: 0, ny: 1 });
      if (dy > 0) add({ t: (o.height - 8 - radius - y) / dy, nx: 0, ny: -1 });
      for (const w of o.walls) {
        add(rayRect(x, y, dx, dy, { x: w.x - radius, y: w.y - radius, w: w.w + 2 * radius, h: w.h + 2 * radius }));
      }
      const finish = hit ? start + length * hit.t : end;
      if (bullet.owner !== o.self.id || bounces > 0) {
        const rx = x - o.self.x, ry = y - o.self.y;
        const time = clamp(-(rx * vx + ry * vy) / (vx * vx + vy * vy || 1), 0, finish - start);
        const reach = o.rules.tankSpeed * finish + clearance;
        if ((rx + vx * time) ** 2 + (ry + vy * time) ** 2 < reach * reach) {
          segments.push({ x, y, vx, vy, start, end: finish });
        }
      }
      if (!hit) break;
      x += dx * hit.t + hit.nx * 0.02;
      y += dy * hit.t + hit.ny * 0.02;
      const dot = vx * hit.nx + vy * hit.ny;
      vx -= 2 * dot * hit.nx;
      vy -= 2 * dot * hit.ny;
      start = finish;
      if (++bounces > o.rules.maxBounces) break;
    }
  }
  return segments;
}

function dangerOnLeg(segments, from, to, start, end, hitRadius) {
  const vx = (to.x - from.x) / (end - start), vy = (to.y - from.y) / (end - start);
  let worst = 0, total = 0;
  for (const b of segments) {
    const lo = Math.max(start, b.start), hi = Math.min(end, b.end);
    if (hi <= lo) continue;
    const rx = b.x + b.vx * (lo - b.start) - from.x - vx * (lo - start);
    const ry = b.y + b.vy * (lo - b.start) - from.y - vy * (lo - start);
    const dx = b.vx - vx, dy = b.vy - vy;
    const time = clamp(-(rx * dx + ry * dy) / (dx * dx + dy * dy || 1), 0, hi - lo);
    const closestSquared = (rx + dx * time) ** 2 + (ry + dy * time) ** 2;
    if (closestSquared >= clearance * clearance) continue;
    const future = lo + time;
    const gap = Math.sqrt(closestSquared);
    const immediateHit = gap < hitRadius && future <= controllerTick;
    const nearHit = gap < hitRadius + 3 && future < 0.25;
    // A hit before the next decision is costlier than a path we can still change.
    const cost = 4 * (clearance - gap) ** 2 / (1 + 11 * future + 48 * future * future) +
      (immediateHit ? 1300 : nearHit ? 320 * (1 - future / 0.25) : 0);
    worst = Math.max(worst, cost);
    total += cost;
  }
  return worst + 0.23 * (total - worst);
}

function chooseMove(o, px, py, dangers, protectLead) {
  const s = o.self, e = o.opponent, speed = o.rules.tankSpeed;
  const hitRadius = o.rules.tankRadius + o.rules.bulletRadius;
  const coverTime = 0.32;
  const coverTarget = protectLead && projectTank(o, e, e.vx, e.vy, coverTime);
  const length = Math.hypot(px, py) || 1;
  px /= length;
  py /= length;
  let best = directions.at(-1), bestScore = -Infinity;
  for (const move of directions) {
    const { x, y } = move;
    const vx = x * speed, vy = y * speed;
    const next = projectTank(o, s, vx, vy, controllerTick, DT);
    const mx = (next.x - s.x) / (speed * controllerTick), my = (next.y - s.y) / (speed * controllerTick);
    let score = (mx * px + my * py) * 55;
    if (!validPosition(s.x + x * 76, s.y + y * 76, o.walls)) score -= 14;
    if (dangers.length) {
      const midTime = 0.34;
      const mid = projectTank(o, next, vx, vy, midTime - controllerTick);
      const end = projectTank(o, mid, vx, vy, lookahead - midTime);
      score -= dangerOnLeg(dangers, s, next, 0, controllerTick, hitRadius) +
        0.77 * dangerOnLeg(dangers, next, mid, controllerTick, midTime, hitRadius) +
        0.46 * dangerOnLeg(dangers, mid, end, midTime, lookahead, hitRadius);
    }
    if (coverTarget) {
      const cover = projectTank(o, next, vx, vy, coverTime - controllerTick);
      if (!lineClear(cover.x, cover.y, coverTarget.x, coverTarget.y, o.walls, 3)) score += 21;
    }
    const spacing = Math.hypot(s.x + mx * 54 - e.x, s.y + my * 54 - e.y);
    if (spacing < 117) score -= (117 - spacing) * 3.5;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function projectTank(o, tank, vx, vy, time, maxStep = DT * 3) {
  const r = o.rules.tankRadius, edge = r + 8;
  let { x, y } = tank;
  const tx = clamp(x + vx * time, edge, o.width - edge);
  const ty = clamp(y + vy * time, edge, o.height - edge);
  if (lineClear(x, y, tx, ty, o.walls, r)) return { x: tx, y: ty };
  // Clip or slide in small steps near obstacles; never aim inside a solid wall.
  const steps = Math.max(1, Math.ceil(time / maxStep));
  const dx = vx * time / steps, dy = vy * time / steps;
  for (let i = 0; i < steps; i++) {
    const nextX = clamp(x + dx, edge, o.width - edge);
    if (!o.walls.some(w => circleRect(nextX, y, r, w))) x = nextX;
    const nextY = clamp(y + dy, edge, o.height - edge);
    if (!o.walls.some(w => circleRect(x, nextY, r, w))) y = nextY;
  }
  return { x, y };
}

function chooseShot(o, move, distance) {
  const s = o.self, e = o.opponent, r = o.rules;
  const delay = clamp(s.cooldown, DT, controllerTick);
  const origin = projectTank(o, s, move.x * r.tankSpeed, move.y * r.tankSpeed, delay);
  const muzzle = r.tankRadius + 8;
  // Short flights can use full lead. Discount distant extrapolation, where a
  // single velocity sample is less predictive of the position at impact.
  const lead = clamp(1 - (distance - 85) / 540, 0.64, 1);
  const vx = e.vx * lead, vy = e.vy * lead;
  let travel = Math.max(0, (distance - muzzle) / r.bulletSpeed);
  let target;
  for (let k = 0; k < 4; k++) {
    target = projectTank(o, e, vx, vy, delay + travel);
    travel = Math.max(0, (Math.hypot(target.x - origin.x, target.y - origin.y) - muzzle) / r.bulletSpeed);
  }

  const dx = target.x - origin.x, dy = target.y - origin.y;
  const aimAngle = Math.atan2(dy, dx);
  const turn = r.turretSpeed * delay;
  const launch = s.angle + clamp(wrap(aimAngle - s.angle), -turn, turn);
  const ux = Math.cos(launch), uy = Math.sin(launch);
  const along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
  if (along < muzzle - 5 || across > (r.tankRadius + r.bulletRadius) * 0.55) return { aimAngle, fire: false };
  const mx = origin.x + ux * muzzle, my = origin.y + uy * muzzle;
  const fire = mx > 12 && mx < o.width - 12 && my > 12 && my < o.height - 12 &&
    !o.walls.some(w => circleRect(mx, my, r.bulletRadius + 1, w)) &&
    lineClear(mx, my, origin.x + ux * along, origin.y + uy * along, o.walls, r.bulletRadius);
  return { aimAngle, fire };
}

export function createController({ id = 0 } = {}) {
  let waypoint = null, nextPath = 0, lastPos = null, stuck = 0;
  return o => {
    const s = o.self, e = o.opponent, dx = e.x - s.x, dy = e.y - s.y;
    const distance = Math.hypot(dx, dy) || 1;
    const visible = lineClear(s.x, s.y, e.x, e.y, o.walls, 4);
    const protectLead = s.hp > e.hp && (e.hp > 1 || o.timeRemaining < 16);
    stuck = lastPos && Math.hypot(s.x - lastPos.x, s.y - lastPos.y) < 2 ? stuck + 1 : 0;
    lastPos = s;
    if (!visible && !protectLead && (o.time >= nextPath || !waypoint || Math.hypot(s.x - waypoint.x, s.y - waypoint.y) < 30 || stuck > 4)) {
      waypoint = route(o);
      nextPath = o.time + 0.4;
    }
    let px, py;
    if (visible || protectLead) {
      const orbit = Math.sin(o.time * 0.42 + id * 1.7) > 0 ? 1 : -1;
      let range = 230;
      let strafe = 0.75;
      if (protectLead) {
        range = o.timeRemaining < 16 ? 365 : 300;
        if (!visible) range = Math.max(range, distance + 55);
      } else if (s.hp < e.hp) {
        range = o.timeRemaining < 12 ? 172 : 207;
      } else if (s.hp === e.hp && e.cooldown > 0.26 && s.cooldown < 0.24) {
        // Gain ground during the opposing cooldown, then recover spacing.
        range = 173;
        strafe = 0.49;
      }
      const radial = clamp((distance - range) / 90, -1, 1);
      px = dx / distance * radial - dy / distance * orbit * strafe;
      py = dy / distance * radial + dx / distance * orbit * strafe;
    } else {
      px = (waypoint?.x ?? e.x) - s.x;
      py = (waypoint?.y ?? e.y) - s.y;
    }
    const move = chooseMove(o, px, py, forecast(o), protectLead);
    return { moveX: move.x, moveY: move.y, ...chooseShot(o, move, distance) };
  };
}
