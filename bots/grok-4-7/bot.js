import {lineClear, validPosition, rayRect, circleRect, wrap, clamp} from '../../src/engine.js';

export const metadata = {name: 'Grok 4.7', model: 'grok-4.7', version: '1.0.0'};

// Retained after measured iterations: same aim and dodge as the shared starter,
// plus a penalty for moving into open-ground clearance below clearMin.
// clearWeight 2.2 / clearMin 84 won validation seeds 101–112 against Prototype.
// Other switches stayed off because those trials did not improve the score.
export const CONFIG = {
  range: 220,
  lead: 0.65,
  horizon: 1.0,
  dodgeWeight: 1550,
  dodgeRadius: 62,
  wallLookahead: 38,
  strafe: 0.75,
  strafeFreq: 0.42,
  closePenalty: 110,
  preDodge: false,
  preDodgeWindow: 0.11,
  preDodgeLat: 56,
  kiteSeconds: 0,
  pinch: 0,
  burst: 0,
  clearWeight: 2.2,
  clearMin: 84,
  wallAware: false,
  latePush: false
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

function stepVelocity(x, y, vx, vy, walls, dt, radius) {
  let px = x + vx * dt;
  if (!validPosition(px, y, walls, radius)) px = x;
  let py = y + vy * dt;
  if (!validPosition(px, py, walls, radius)) py = y;
  return {x: px, y: py};
}
function clearance(x, y, o) {
  let m = Math.min(x - 8, y - 8, o.width - 8 - x, o.height - 8 - y);
  for (const w of o.walls) {
    const cx = Math.max(w.x, Math.min(x, w.x + w.w));
    const cy = Math.max(w.y, Math.min(y, w.y + w.h));
    const d = Math.hypot(x - cx, y - cy);
    if (d < m) m = d;
  }
  return m;
}
function muzzle(tank, angle, rules) {
  return {x: tank.x + Math.cos(angle) * (rules.tankRadius + 8), y: tank.y + Math.sin(angle) * (rules.tankRadius + 8)};
}
function muzzleBlocked(p, o) {
  return p.x <= 14 || p.y <= 14 || p.x >= o.width - 14 || p.y >= o.height - 14 || o.walls.some(w => circleRect(p.x, p.y, 4, w));
}
function pushBullet(segments, o, bullet) {
  let x = bullet.x, y = bullet.y, vx = bullet.vx, vy = bullet.vy;
  let start = bullet.delay || 0, bounces = bullet.bounces || 0;
  const radius = o.rules.bulletRadius;
  const end = Math.min(CONFIG.horizon, start + Math.max(0, o.rules.bulletLifetime - (bullet.age || 0)));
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
    if (bullet.owner !== o.self.id || bounces > 0) segments.push({x, y, vx, vy, start, end: finish});
    if (!hit) break;
    x += dx * hit.t; y += dy * hit.t;
    const dot = vx * hit.nx + vy * hit.ny;
    vx -= 2 * dot * hit.nx; vy -= 2 * dot * hit.ny;
    x += hit.nx * 0.03; y += hit.ny * 0.03;
    start = finish;
    bounces += 1;
    if (bounces > o.rules.maxBounces) break;
  }
}
function forecast(o) {
  const segments = [];
  for (const bullet of o.bullets) pushBullet(segments, o, bullet);
  if (!CONFIG.preDodge) return segments;
  const s = o.self, e = o.opponent;
  if (e.cooldown > CONFIG.preDodgeWindow || !lineClear(e.x, e.y, s.x, s.y, o.walls, 4)) return segments;
  const ax = Math.cos(e.angle), ay = Math.sin(e.angle);
  const dx = s.x + s.vx * 0.22 - e.x, dy = s.y + s.vy * 0.22 - e.y;
  const along = dx * ax + dy * ay;
  if (along < 30) return segments;
  const lat = Math.hypot(dx - ax * along, dy - ay * along);
  if (lat > CONFIG.preDodgeLat) return segments;
  const m = muzzle(e, e.angle, o.rules);
  if (muzzleBlocked(m, o)) return segments;
  pushBullet(segments, o, {x: m.x, y: m.y, vx: ax * o.rules.bulletSpeed, vy: ay * o.rules.bulletSpeed, bounces: 0, age: 0, owner: e.id, delay: Math.max(0, e.cooldown)});
  return segments;
}
function intercept(s, e, speed, lead) {
  const dx = e.x - s.x, dy = e.y - s.y, vx = e.vx * lead, vy = e.vy * lead;
  const a = vx * vx + vy * vy - speed * speed, b = 2 * (dx * vx + dy * vy), c = dx * dx + dy * dy, D = b * b - 4 * a * c;
  let t = Math.hypot(dx, dy) / speed;
  if (D >= 0 && Math.abs(a) > 1e-6) {
    const r1 = (-b - Math.sqrt(D)) / (2 * a), r2 = (-b + Math.sqrt(D)) / (2 * a);
    const roots = [r1, r2].filter(x => x > 0);
    if (roots.length) t = Math.min(...roots);
  }
  t = Math.min(t, 2);
  return {x: e.x + vx * t, y: e.y + vy * t};
}
function pinchOffset(o) {
  if (!(CONFIG.pinch > 0)) return 0;
  const s = o.self, e = o.opponent;
  const dx = e.x - s.x, dy = e.y - s.y, d = Math.hypot(dx, dy) || 1;
  const px = -dy / d, py = dx / d;
  let left = 0, right = 0;
  for (let dist = 16; dist <= 112; dist += 16) {
    if (validPosition(e.x + px * dist, e.y + py * dist, o.walls)) left = dist; else break;
  }
  for (let dist = 16; dist <= 112; dist += 16) {
    if (validPosition(e.x - px * dist, e.y - py * dist, o.walls)) right = dist; else break;
  }
  const sign = left < right ? 1 : -1;
  const tight = clamp((80 - Math.min(left, right)) / 80, 0, 1);
  return sign * tight * CONFIG.pinch;
}

export function createController({id = 0, seed = 1} = {}) {
  let waypoint = null, nextPath = 0, lastPos = null, stuck = 0;
  const phase = id * 1.7;
  return o => {
    const s = o.self, e = o.opponent, r = o.rules;
    const dx = e.x - s.x, dy = e.y - s.y, d = Math.hypot(dx, dy) || 1;
    const visible = lineClear(s.x, s.y, e.x, e.y, o.walls, 4);
    if (lastPos && Math.hypot(s.x - lastPos.x, s.y - lastPos.y) < 2) stuck += 1; else stuck = 0;
    lastPos = {x: s.x, y: s.y};
    if (!visible && (o.time >= nextPath || !waypoint || Math.hypot(s.x - waypoint.x, s.y - waypoint.y) < 30 || stuck > 4)) {
      waypoint = route(o);
      nextPath = o.time + 0.4;
    }
    const kite = CONFIG.kiteSeconds > 0 && s.hp > e.hp && o.timeRemaining < CONFIG.kiteSeconds;
    const urgent = CONFIG.latePush && o.timeRemaining < 12 && s.hp <= e.hp;
    const range = urgent ? Math.min(CONFIG.range, 150) : CONFIG.range;
    const clearWeight = urgent ? CONFIG.clearWeight * 0.4 : CONFIG.clearWeight;
    const orbit = Math.sin(o.time * CONFIG.strafeFreq + phase) > 0 ? 1 : -1;
    let px, py;
    if (kite) { px = -dx / d; py = -dy / d; }
    else if (visible) {
      const radial = clamp((d - range) / 90, -1, 1);
      px = dx / d * radial - dy / d * orbit * CONFIG.strafe;
      py = dy / d * radial + dx / d * orbit * CONFIG.strafe;
    } else {
      px = (waypoint?.x ?? e.x) - s.x;
      py = (waypoint?.y ?? e.y) - s.y;
    }
    const plen = Math.hypot(px, py) || 1;
    px /= plen; py /= plen;
    let best = {score: -Infinity, x: 0, y: 0};
    const dangers = forecast(o);
    for (let i = 0; i < 25; i++) {
      const angle = i * Math.PI / 12;
      const mx = i === 24 ? 0 : Math.cos(angle), my = i === 24 ? 0 : Math.sin(angle);
      if ((mx || my) && !validPosition(s.x + mx * CONFIG.wallLookahead, s.y + my * CONFIG.wallLookahead, o.walls)) continue;
      let score = (mx * px + my * py) * 55;
      if ((mx || my) && !validPosition(s.x + mx * 90, s.y + my * 90, o.walls)) score -= 18;
      for (const b of dangers) {
        const rx = b.x - s.x - mx * r.tankSpeed * b.start;
        const ry = b.y - s.y - my * r.tankSpeed * b.start;
        const vx = b.vx - mx * r.tankSpeed, vy = b.vy - my * r.tankSpeed;
        const t = clamp(-(rx * vx + ry * vy) / (vx * vx + vy * vy || 1), 0, b.end - b.start);
        const closest = Math.hypot(rx + vx * t, ry + vy * t);
        if (closest < CONFIG.dodgeRadius) score -= CONFIG.dodgeWeight * ((CONFIG.dodgeRadius - closest) / CONFIG.dodgeRadius) ** 2 * Math.exp(-(t + b.start) * 1.3);
      }
      if (CONFIG.wallAware && (mx || my)) {
        let x = s.x, y = s.y;
        for (let step = 1; step <= 8; step++) {
          const t = step * 0.14;
          const n = stepVelocity(x, y, mx * r.tankSpeed, my * r.tankSpeed, o.walls, 0.14, r.tankRadius);
          x = n.x; y = n.y;
          for (const b of dangers) {
            if (t < b.start || t > b.end) continue;
            const dist = Math.hypot(b.x + b.vx * (t - b.start) - x, b.y + b.vy * (t - b.start) - y);
            if (dist < CONFIG.dodgeRadius) score -= CONFIG.dodgeWeight * 0.45 * ((CONFIG.dodgeRadius - dist) / CONFIG.dodgeRadius) ** 2 * Math.exp(-t * 1.15);
          }
        }
      }
      if (clearWeight) {
        const c = clearance(s.x + mx * 86, s.y + my * 86, o);
        if (c < CONFIG.clearMin) score -= (CONFIG.clearMin - c) * clearWeight;
      }
      const future = Math.hypot(s.x + mx * 65 - e.x, s.y + my * 65 - e.y);
      if (!kite && future < CONFIG.closePenalty) score -= 200;
      if (kite) score += future * 0.08;
      if (score > best.score) best = {score, x: mx, y: my};
    }
    const target = intercept(s, e, r.bulletSpeed, CONFIG.lead);
    let aim = Math.atan2(target.y - s.y, target.x - s.x);
    if (visible && !kite) aim = wrap(aim + pinchOffset(o) + (Math.floor(o.time / 0.58) % 2 === 0 ? CONFIG.burst : -CONFIG.burst));
    const aimPoint = {x: s.x + Math.cos(aim) * Math.min(d, 520), y: s.y + Math.sin(aim) * Math.min(d, 520)};
    const clear = lineClear(s.x, s.y, (CONFIG.pinch || CONFIG.burst) ? aimPoint.x : target.x, (CONFIG.pinch || CONFIG.burst) ? aimPoint.y : target.y, o.walls, 5);
    const aligned = Math.abs(wrap(aim - s.angle)) < 0.1;
    return {moveX: best.x, moveY: best.y, aimAngle: aim, fire: !kite && clear && aligned};
  };
}
