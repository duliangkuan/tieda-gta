// Outdoor walking in the tour's local metres: +x east, +y north, camera +Y up.
export function createRoamer({ camera, buildings = [], site = [], bounds, boundary, onPose, hint }) {
  const radius = 0.28,
    cellSize = 27,
    cellOf = (n) => Math.floor(n / cellSize);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const keys = new Set(),
    obstacles = new Map(),
    entries = new Map();
  const isPoint = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const key = (i, j) => i + ',' + j;
  const flatSite = Array.isArray(site) ? site : [];
  const southGate = flatSite.find((s) => s.name === '校南门' && isPoint(s.coords));

  function polygons(value) {
    if (!value) return [];
    if (value.geometry) return polygons(value.geometry);
    if (value.coordinates || value.coords) return polygons(value.coordinates || value.coords);
    if (value.features) return value.features.flatMap(polygons);
    if (!Array.isArray(value) || !value.length) return [];
    if (isPoint(value[0])) return value.length >= 3 ? [[value]] : [];
    if (isPoint(value[0]?.[0])) return [value];
    return value.flatMap(polygons);
  }
  function ringContains(ring, x, y) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }
  function shape(rings) {
    const edges = [];
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const ring of rings)
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          sq = dx * dx + dy * dy;
        x0 = Math.min(x0, a[0]);
        x1 = Math.max(x1, a[0]);
        y0 = Math.min(y0, a[1]);
        y1 = Math.max(y1, a[1]);
        if (sq > 0.00001) edges.push([a[0], a[1], dx, dy, 1 / sq]);
      }
    return { rings, edges, x0, x1, y0, y1 };
  }
  function insideShape(s, x, y) {
    return (
      x >= s.x0 &&
      x <= s.x1 &&
      y >= s.y0 &&
      y <= s.y1 &&
      ringContains(s.rings[0], x, y) &&
      !s.rings.slice(1).some((ring) => ringContains(ring, x, y))
    );
  }
  function touchEdge(s, x, y, r) {
    for (const [px, py, dx, dy, inverse] of s.edges) {
      const a = x - px,
        b = y - py,
        t = clamp((a * dx + b * dy) * inverse, 0, 1),
        ex = a - t * dx,
        ey = b - t * dy;
      if (ex * ex + ey * ey < r * r) return true;
    }
    return false;
  }
  function index(grid, value, x0, y0, x1, y1) {
    for (let i = cellOf(x0); i <= cellOf(x1); i++)
      for (let j = cellOf(y0); j <= cellOf(y1); j++) {
        const cell = key(i, j);
        if (!grid.has(cell)) grid.set(cell, []);
        grid.get(cell).push(value);
      }
  }
  for (const b of buildings) {
    // Courtyard rings and the two separate ground-level wings of Chunhui are real free space.
    const parts = polygons(b.groundSolidParts?.length ? b.groundSolidParts : b.rings);
    for (const rings of parts) {
      const s = shape(rings);
      index(obstacles, s, s.x0 - radius, s.y0 - radius, s.x1 + radius, s.y1 + radius);
    }
    for (const d of [b, ...(b.extraDoors || [])]) {
      if (!isPoint(d.door)) continue;
      const [x, y] = d.door;
      const ex = (d.inside?.[0] ?? x) - x,
        ey = (d.inside?.[1] ?? y) - y,
        len = Math.hypot(ex, ey) || 1;
      index(entries, { building: b, door: d.door, normal: [ex / len, ey / len] }, x - 6, y - 6, x + 6, y + 6);
    }
  }
  const campus = polygons(boundary || flatSite.filter((s) => s.kind === 'boundary')).map(shape);
  const box =
    bounds?.length === 4
      ? bounds
      : campus.length
        ? [
            Math.min(...campus.map((s) => s.x0)),
            Math.min(...campus.map((s) => s.y0)),
            Math.max(...campus.map((s) => s.x1)),
            Math.max(...campus.map((s) => s.y1)),
          ]
        : [-1000, -1000, 1000, 1000];
  let x = 0,
    y = 0,
    yaw = 0,
    pitch = 0,
    stickX = 0,
    stickZ = 0,
    enabled = false,
    oldNear = camera.near,
    near = null;
  function inCampus(px, py) {
    if (px < box[0] - 1 || py < box[1] - 1 || px > box[2] + 1 || py > box[3] + 1) return false;
    return !campus.length || campus.some((s) => insideShape(s, px, py));
  }
  function clear(px, py, r = radius) {
    if (!inCampus(px, py)) return false;
    const items = obstacles.get(key(cellOf(px), cellOf(py))) || [];
    for (const s of items) {
      if (px < s.x0 - r || px > s.x1 + r || py < s.y0 - r || py > s.y1 + r) continue;
      if (insideShape(s, px, py) || touchEdge(s, px, py, r)) return false;
    }
    return true;
  }
  function closestDoor() {
    let best = null,
      bestD = 6.0001;
    for (const e of entries.get(key(cellOf(x), cellOf(y))) || []) {
      const dx = x - e.door[0],
        dy = y - e.door[1],
        d = Math.hypot(dx, dy);
      if (d > bestD || dx * e.normal[0] + dy * e.normal[1] > 0.45) continue;
      // Avoid offering F through another building, or from the far side of a narrow wing.
      const tx = e.door[0] - e.normal[0] * 0.38,
        ty = e.door[1] - e.normal[1] * 0.38;
      const count = Math.max(1, Math.ceil(d / 0.48));
      let visible = true;
      for (let i = 1; i <= count; i++)
        if (!clear(x + ((tx - x) * i) / count, y + ((ty - y) * i) / count, 0.08)) {
          visible = false;
          break;
        }
      if (visible) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }
  function pose() {
    return enabled
      ? {
          x,
          y,
          yaw,
          pitch,
          zone: '校园',
          nearbyUid: near?.building.uid || null,
          nearbyDoor: near ? [...near.door] : null,
          nearbyDistance: near ? Math.hypot(x - near.door[0], y - near.door[1]) : null,
        }
      : null;
  }
  function sync(moved) {
    if (moved) near = closestDoor();
    camera.position.set(x, 1.7, -y);
    camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    onPose?.(pose());
  }
  function begin(at, heading) {
    const gate = southGate?.coords || [(box[0] + box[2]) * 0.5, box[1] + 5];
    const inward = (((southGate?.outward_bearing_deg ?? 180) - 180) * Math.PI) / 180;
    let target = isPoint(at) ? at : Number.isFinite(at?.x) && Number.isFinite(at?.y) ? [at.x, at.y] : null;
    if (!target) target = [gate[0] + Math.sin(inward) * 4, gate[1] + Math.cos(inward) * 4];
    let start = clear(...target) ? target : null;
    for (let r = 0.5; !start && r <= 35; r += r < 4 ? 0.5 : 1.8) {
      for (let i = 0; i < 32; i++) {
        const a = inward + i * (Math.PI / 16),
          px = target[0] + Math.sin(a) * r,
          py = target[1] + Math.cos(a) * r;
        if (clear(px, py)) {
          start = [px, py];
          break;
        }
      }
    }
    if (!start) {
      hint?.('此处没有可步行落点。');
      return false;
    }
    [x, y] = start;
    yaw = Number.isFinite(heading) ? heading : Number.isFinite(at?.yaw) ? at.yaw : 0;
    pitch = Number.isFinite(at?.pitch) ? clamp(at.pitch, -1.14, 1.14) : 0;
    keys.clear();
    stickX = 0;
    stickZ = 0;
    if (!enabled) oldNear = camera.near;
    camera.near = Math.min(0.08, oldNear);
    camera.updateProjectionMatrix();
    enabled = true;
    sync(true);
    return true;
  }
  function end() {
    if (!enabled) return;
    enabled = false;
    near = null;
    keys.clear();
    stickX = 0;
    stickZ = 0;
    camera.near = oldNear;
    camera.updateProjectionMatrix();
  }
  const movement = new Set([
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ShiftLeft',
    'ShiftRight',
  ]);
  function keyInput(code, down) {
    if (!enabled || !movement.has(code)) return false;
    if (down) keys.add(code);
    else keys.delete(code);
    return true;
  }
  function steer(dx, dy) {
    if (!enabled) return;
    yaw += Number.isFinite(dx) ? dx : 0;
    pitch = clamp(pitch + (Number.isFinite(dy) ? dy : 0), -1.14, 1.14);
    sync(false);
  }
  function update(dt) {
    if (!enabled || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, 0.15);
    const turn = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const f =
      stickZ +
      Number(keys.has('KeyW') || keys.has('ArrowUp')) -
      Number(keys.has('KeyS') || keys.has('ArrowDown'));
    const side = stickX + Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    if (turn) yaw += turn * 1.65 * dt;
    if (!f && !side) {
      if (turn) sync(false);
      return;
    }
    const t =
      (dt * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 8.1 : 3.75)) /
      Math.max(1, Math.hypot(f, side));
    const dx = (Math.sin(yaw) * f + Math.cos(yaw) * side) * t,
      dy = (Math.cos(yaw) * f - Math.sin(yaw) * side) * t;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.14)),
      sx = dx / steps,
      sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      if (clear(x + sx, y + sy)) {
        x += sx;
        y += sy;
      } else {
        if (clear(x + sx, y)) x += sx;
        if (clear(x, y + sy)) y += sy;
      }
    }
    sync(true);
  }
  function setStick(horizontal, forward) {
    stickX = clamp(Number(horizontal) || 0, -1, 1);
    stickZ = clamp(Number(forward) || 0, -1, 1);
  }
  return {
    begin,
    end,
    active: () => enabled,
    update,
    key: keyInput,
    steer,
    setStick,
    pose,
    nearby: () => near?.building || null,
  };
}
