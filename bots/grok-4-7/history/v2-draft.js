import {lineClear, validPosition, rayRect, circleRect, wrap, clamp} from '../../src/engine.js';

export const metadata = {name: 'Grok 4.7', model: 'grok-4.7', version: '0.2.0'};

const CONFIG = {
  range: 178,
  horizon: 1.5,
  dodgeWeight: 1750,
  wallLookahead: 36,
  strafe: 0.82
};

function route(o) {
  const s = o.self, e = o.opponent, pad = o.rules.tankRadius + 9;
  const nodes = [{x: s.x, y: s.y}, {x: e.x, y: e.y}];
  for (const w of o.walls) for (const x of [w.x - pad, w.x + w.w + pad]) for (const y of [w.y - pad, w.y + w.h + pad]) if (validPosition(x, y, o.walls)) nodes.push({x, y});
  const n = nodes.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false);
  dist[0] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || !Number.isFinite(dist[u]) || u === 1) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      const a = nodes[u], b = nodes[v];
      if (!lineClear(a.x, a.y, b.x, b.y, o.walls, o.rules.tankRadius + 2)) continue;
      const d = dist[u] + Math.hypot(a.x - b.x, a.y - b.y);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  if (prev[1] < 0) return null;
  let u = 1;
  while (prev[u] > 0) u = prev[u];
  return nodes[u];
}

function muzzle(tank, angle, rules) {
  return {x: tank.x + Math.cos(angle) * (rules.tankRadius + 8), y: tank.y + Math.sin(angle) * (rules.tankRadius + 8)};
}
function muzzleClear(p, o) {
  return p.x > 14 && p.y > 14 && p.x < o.width - 14 && p.y < o.height - 14 && !o.walls.some(w => circleRect(p.x, p.y, 4, w));
}
function stepVelocity(x, y, vx, vy, walls, dt, radius) {
  let px = x + vx * dt;
  if (!validPosition(px, y, walls, radius)) px = x;
  let py = y + vy * dt;
  if (!validPosition(px, py, walls, radius)) py = y;
  return {x: px, y: py};
}
function traceSegments(x, y, vx, vy, o, maxTime, bounce0, timeOffset, ownerIsSelf) {
  const segs = [];
  const radius = o.rules.bulletRadius;
  let bounces = bounce0 || 0;
  let t = 0;
  for (let n = 0; n < 6 && t < maxTime && bounces <= o.rules.maxBounces; n++) {
    const remain = maxTime - t, dx = vx * remain, dy = vy * remain;
    let hit = null;
    const add = h => { if (h && h.t >= 0 && h.t <= 1 && (!hit || h.t < hit.t)) hit = h; };
    if (dx < 0) add({t: (8 + radius - x) / dx, nx: 1, ny: 0});
    if (dx > 0) add({t: (o.width - 8 - radius - x) / dx, nx: -1, ny: 0});
    if (dy < 0) add({t: (8 + radius - y) / dy, nx: 0, ny: 1});
    if (dy > 0) add({t: (o.height - 8 - radius - y) / dy, nx: 0, ny: -1});
    for (const w of o.walls) {
      const h = rayRect(x, y, dx, dy, {x: w.x - radius, y: w.y - radius, w: w.w + 2 * radius, h: w.h + 2 * radius});
      if (h) add(h);
    }
    const finish = hit ? t + remain * hit.t : maxTime;
    if (!ownerIsSelf || bounces > 0) segs.push({x, y, vx, vy, t0: t + timeOffset, t1: finish + timeOffset, bounce: bounces});
    if (!hit) break;
    const dt = remain * hit.t;
    x += dx * hit.t; y += dy * hit.t;
    const dot = vx * hit.nx + vy * hit.ny;
    vx -= 2 * dot * hit.nx; vy -= 2 * dot * hit.ny;
    x += hit.nx * 0.03; y += hit.ny * 0.03;
    t = finish; bounces += 1;
  }
  return segs;
}
function forecast(o) {
  const segments = [];
  const s = o.self, e = o.opponent, radius = o.rules.bulletRadius;
  const push = bullet => {
    let x = bullet.x, y = bullet.y, vx = bullet.vx, vy = bullet.vy, start = bullet.delay || 0, bounces = bullet.bounces || 0;
    const life = o.rules.bulletLifetime - (bullet.age || 0);
    const end = Math.min(CONFIG.horizon, start + Math.max(0, life));
    for (let k = 0; k < 6 && start < end; k++) {
      const length = end - start, dx = vx * length, dy = vy * length;
      let hit = null;
      const add = h => { if (h && h.t >= 0 && h.t <= 1 && (!hit || h.t < hit.t)) hit = h; };
      if (dx < 0) add({t: (8 + radius - x) / dx, nx: 1, ny: 0});
      if (dx > 0) add({t: (o.width - 8 - radius - x) / dx, nx: -1, ny: 0});
      if (dy < 0) add({t: (8 + radius - y) / dy, nx: 0, ny: 1});
      if (dy > 0) add({t: (o.height - 8 - radius - y) / dy, nx: 0, ny: -1});
      for (const w of o.walls) {
        const h = rayRect(x, y, dx, dy, {x: w.x - radius, y: w.y - radius, w: w.w + 2 * radius, h: w.h + 2 * radius});
        if (h) add(h);
      }
      const finish = hit ? start + length * hit.t : end;
      if (bullet.owner !== s.id || bounces > 0) segments.push({x, y, vx, vy, start, end: finish});
      if (!hit) break;
      x += dx * hit.t; y += dy * hit.t;
      const dot = vx * hit.nx + vy * hit.ny;
      vx -= 2 * dot * hit.nx; vy -= 2 * dot * hit.ny;
      x += hit.nx * 0.03; y += hit.ny * 0.03;
      start = finish; bounces += 1;
      if (bounces > o.rules.maxBounces) break;
    }
  };
  for (const bullet of o.bullets) push(bullet);
  if (e.cooldown <= 0.11 && lineClear(e.x, e.y, s.x, s.y, o.walls, 4)) {
    const ax = Math.cos(e.angle), ay = Math.sin(e.angle);
    const dx = s.x - e.x, dy = s.y - e.y;
    const along = dx * ax + dy * ay;
    const lat = Math.hypot(dx - ax * along, dy - ay * along);
    const leadX = s.x + s.vx * 0.28, leadY = s.y + s.vy * 0.28;
    const ldx = leadX - e.x, ldy = leadY - e.y;
    const alongL = ldx * ax + ldy * ay;
    const latL = Math.hypot(ldx - ax * alongL, ldy - ay * alongL);
    if ((along > 40 && lat < 58) || (alongL > 40 && latL < 58)) {
      const m = muzzle(e, e.angle, o.rules);
      if (muzzleClear(m, o)) push({x: m.x, y: m.y, vx: ax * o.rules.bulletSpeed, vy: ay * o.rules.bulletSpeed, bounces: 0, age: 0, owner: e.id, delay: Math.max(0, e.cooldown)});
    }
  }
  return segments;
}
function interceptPoint(s, e, speed, lead) {
  const dx = e.x - s.x, dy = e.y - s.y, vx = e.vx * lead, vy = e.vy * lead;
  const a = vx * vx + vy * vy - speed * speed, b = 2 * (dx * vx + dy * vy), c = dx * dx + dy * dy, D = b * b - 4 * a * c;
  let t = Math.hypot(dx, dy) / speed;
  if (D >= 0 && Math.abs(a) > 1e-6) {
    const r1 = (-b - Math.sqrt(D)) / (2 * a), r2 = (-b + Math.sqrt(D)) / (2 * a);
    const roots = [r1, r2].filter(x => x > 0);
    if (roots.length) t = Math.min(...roots);
  }
  t = Math.min(t, 2);
  return {x: e.x + vx * t, y: e.y + vy * t, t};
}
function escapeSep(o, segs) {
  const e = o.opponent, r = o.rules;
  const sp = Math.hypot(e.vx, e.vy);
  const fx = sp > 8 ? e.vx / sp : 0, fy = sp > 8 ? e.vy / sp : 0;
  const options = [[fx, fy], [-fx, -fy], [-fy, fx], [fy, -fx], [0, 0]];
  let best = 0;
  for (const [mx, my] of options) {
    let x = e.x, y = e.y, min = Infinity;
    for (let i = 1; i <= 10; i++) {
      const t = i * 0.09;
      const vx = t <= 0.1 ? e.vx : mx * r.tankSpeed;
      const vy = t <= 0.1 ? e.vy : my * r.tankSpeed;
      const n = stepVelocity(x, y, vx, vy, o.walls, 0.09, r.tankRadius);
      x = n.x; y = n.y;
      for (const seg of segs) {
        if (t < seg.t0 || t > seg.t1) continue;
        const d = Math.hypot(seg.x + seg.vx * (t - seg.t0) - x, seg.y + seg.vy * (t - seg.t0) - y);
        if (d < min) min = d;
      }
    }
    if (min > best) best = min;
  }
  return best;
}
function ownSegs(o) {
  const segs = [];
  for (const b of o.bullets) if (b.owner === o.self.id) segs.push(...traceSegments(b.x, b.y, b.vx, b.vy, o, 1.35, b.bounces, 0, false));
  return segs;
}
function refineAim(o, base) {
  const s = o.self, e = o.opponent, r = o.rules;
  const dx = e.x - s.x, dy = e.y - s.y, d = Math.hypot(dx, dy) || 1;
  const px = -dy / d, py = dx / d;
  let left = 0, right = 0;
  for (let dist = 18; dist <= 120; dist += 18) {
    if (validPosition(e.x + px * dist, e.y + py * dist, o.walls)) left = dist; else break;
  }
  for (let dist = 18; dist <= 120; dist += 18) {
    if (validPosition(e.x - px * dist, e.y - py * dist, o.walls)) right = dist; else break;
  }
  const pinch = (left < right ? 1 : -1) * clamp((84 - Math.min(left, right)) / 84, 0, 1) * 0.26;
  const existing = ownSegs(o);
  const offsets = [-0.24, -0.12, 0, 0.12, 0.24, pinch];
  let best = {angle: base, sep: Infinity};
  for (const off of offsets) {
    const angle = wrap(base + off);
    const reach = Math.min(d, 420);
    if (!lineClear(s.x, s.y, s.x + Math.cos(angle) * reach, s.y + Math.sin(angle) * reach, o.walls, 4)) continue;
    const m = muzzle(s, angle, r);
    if (!muzzleClear(m, o)) continue;
    const shot = traceSegments(m.x, m.y, Math.cos(angle) * r.bulletSpeed, Math.sin(angle) * r.bulletSpeed, o, 1.2, 0, 0, false);
    const sep = escapeSep(o, existing.length ? existing.concat(shot) : shot);
    if (sep < best.sep) best = {angle, sep};
  }
  return best.angle;
}
function pickBank(o) {
  const s = o.self, e = o.opponent, r = o.rules;
  const existing = ownSegs(o);
  let best = null;
  for (let k = 0; k < 16; k++) {
    const angle = (k * Math.PI) / 8;
    const m = muzzle(s, angle, r);
    if (!muzzleClear(m, o)) continue;
    const shot = traceSegments(m.x, m.y, Math.cos(angle) * r.bulletSpeed, Math.sin(angle) * r.bulletSpeed, o, 1.7, 0, 0, true);
    if (!shot.some(seg => seg.bounce > 0)) continue;
    let selfMin = Infinity;
    for (const seg of shot) {
      if (seg.bounce === 0) continue;
      const dt = seg.t1 - seg.t0;
      const t = clamp(((s.x - seg.x) * seg.vx + (s.y - seg.y) * seg.vy) / (seg.vx * seg.vx + seg.vy * seg.vy || 1), 0, dt);
      selfMin = Math.min(selfMin, Math.hypot(seg.x + seg.vx * t - s.x, seg.y + seg.vy * t - s.y));
    }
    if (selfMin < 34) continue;
    const sep = escapeSep(o, existing.length ? existing.concat(shot) : shot);
    if (sep <= 30 && (!best || sep < best.sep)) best = {angle, sep};
  }
  return best;
}
function chooseMove(o, desired) {
  const s = o.self, e = o.opponent, r = o.rules;
  const dangers = forecast(o);
  let best = {score: -Infinity, x: 0, y: 0};
  for (let i = 0; i < 25; i++) {
    const angle = (i * Math.PI) / 12;
    const mx = i === 24 ? 0 : Math.cos(angle), my = i === 24 ? 0 : Math.sin(angle);
    if ((mx || my) && !validPosition(s.x + mx * CONFIG.wallLookahead, s.y + my * CONFIG.wallLookahead, o.walls)) continue;
    let score = (mx * desired.x + my * desired.y) * 55;
    if ((mx || my) && !validPosition(s.x + mx * 90, s.y + my * 90, o.walls)) score -= 18;
    for (const b of dangers) {
      const rx = b.x - s.x - mx * r.tankSpeed * b.start;
      const ry = b.y - s.y - my * r.tankSpeed * b.start;
      const vx = b.vx - mx * r.tankSpeed, vy = b.vy - my * r.tankSpeed;
      const t = clamp(-(rx * vx + ry * vy) / (vx * vx + vy * vy || 1), 0, b.end - b.start);
      const closest = Math.hypot(rx + vx * t, ry + vy * t);
      if (closest < 64) score -= CONFIG.dodgeWeight * ((64 - closest) / 64) ** 2 * Math.exp(-(t + b.start) * 1.22);
    }
    const future = Math.hypot(s.x + mx * 65 - e.x, s.y + my * 65 - e.y);
    if (!desired.allowClose && future < 78) score -= 190;
    if (desired.mode === 'kite') score += future * 0.12;
    if (score > best.score) best = {score, x: mx, y: my};
  }
  return {x: best.x, y: best.y};
}

export function createController({id = 0, seed = 1} = {}) {
  const memory = {waypoint: null, nextPath: 0, lastPos: null, stuck: 0, prev: null, lock: null, phase: id * 1.7 + (seed % 89) * 0.011};
  return o => {
    const s = o.self, e = o.opponent, r = o.rules;
    const moved = memory.lastPos ? Math.hypot(s.x - memory.lastPos.x, s.y - memory.lastPos.y) : 12;
    memory.stuck = moved < 2.2 ? memory.stuck + 1 : 0;
    memory.lastPos = {x: s.x, y: s.y};
    const stable = memory.prev && Math.hypot(e.vx - memory.prev.x, e.vy - memory.prev.y) < 36;
    memory.prev = {x: e.vx, y: e.vy};
    const dx = e.x - s.x, dy = e.y - s.y, dist = Math.hypot(dx, dy) || 1;
    const visible = lineClear(s.x, s.y, e.x, e.y, o.walls, 4);
    const kite = s.hp > e.hp && o.timeRemaining < 15;
    if (!visible && (o.time >= memory.nextPath || !memory.waypoint || Math.hypot(s.x - memory.waypoint.x, s.y - memory.waypoint.y) < 30 || memory.stuck > 4)) {
      memory.waypoint = route(o);
      memory.nextPath = o.time + 0.4;
    }
    let range = CONFIG.range;
    if (s.hp < e.hp) range = 146;
    if (o.timeRemaining < 12 && s.hp <= e.hp) range = 128;
    const orbit = Math.sin(o.time * 1.35 + memory.phase) > 0 ? 1 : -1;
    let desired;
    if (kite) desired = {x: -dx / dist, y: -dy / dist, mode: 'kite', allowClose: false};
    else if (visible) {
      const radial = clamp((dist - range) / 90, -1, 1);
      desired = {x: (dx / dist) * radial - (dy / dist) * orbit * CONFIG.strafe, y: (dy / dist) * radial + (dx / dist) * orbit * CONFIG.strafe, mode: 'fight', allowClose: range < 160};
    } else {
      const wx = (memory.waypoint?.x ?? e.x) - s.x, wy = (memory.waypoint?.y ?? e.y) - s.y, wl = Math.hypot(wx, wy) || 1;
      desired = {x: wx / wl, y: wy / wl, mode: 'path', allowClose: false};
    }
    const plen = Math.hypot(desired.x, desired.y) || 1;
    desired = {...desired, x: desired.x / plen, y: desired.y / plen};
    const move = chooseMove(o, desired);
    const lead = stable ? 0.96 : 0.66;
    const target = interceptPoint(s, e, r.bulletSpeed, lead);
    let aim = Math.atan2(target.y - s.y, target.x - s.x);
    let bank = false;
    if (!kite && s.cooldown <= 0.2) {
      if (!memory.lock || o.time - memory.lock.at > 0.42) {
        if (visible) memory.lock = {at: o.time, angle: refineAim(o, aim), bank: false};
        else {
          const picked = pickBank(o);
          memory.lock = picked ? {at: o.time, angle: picked.angle, bank: true} : {at: o.time, angle: aim, bank: false};
        }
      }
      aim = memory.lock.angle;
      bank = memory.lock.bank;
    } else if (s.cooldown > 0.2) memory.lock = null;
    const aligned = Math.abs(wrap(aim - s.angle)) < 0.1;
    const mouth = muzzle(s, s.angle, r);
    const directClear = lineClear(s.x, s.y, target.x, target.y, o.walls, 5);
    const aimClear = lineClear(s.x, s.y, s.x + Math.cos(s.angle) * Math.min(dist, 380), s.y + Math.sin(s.angle) * Math.min(dist, 380), o.walls, 4);
    const fire = !kite && aligned && muzzleClear(mouth, o) && (visible ? (directClear || aimClear) : bank);
    return {moveX: move.x, moveY: move.y, aimAngle: aim, fire};
  };
}
