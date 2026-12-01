// WGS84 data are projected upstream: x east, y north, distances in metres.
export function createWalker({ THREE, camera, canvas, changeMode, onFloor, onPose, hint }) {
  const pressed = new Set(),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let building = null,
    floor = 0,
    x = 0,
    y = 0,
    yaw = 0,
    pitch = 0,
    stickX = 0,
    stickZ = 0,
    zone = '外侧';
  let obstacles = [],
    objects = [],
    radius = 0.25,
    nearBefore = 0.1;
  const floorRings = () => building.floorRings?.[floor] || building.rings;
  const floorParts = () => building.floorParts?.[floor] || [floorRings()];
  const floorLift = () => building.floorLifts?.[floor] || building.lift;
  function ringContains(ring, px, py) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j],
        [bx, by] = ring[i];
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }
  function interior(px, py) {
    return floorParts().some(
      (rings) => ringContains(rings[0], px, py) && !rings.slice(1).some((r) => ringContains(r, px, py))
    );
  }
  function segment(out, a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length2 = dx * dx + dy * dy;
    if (length2 > 0.00001) out.push({ ax: a[0], ay: a[1], dx, dy, length2 });
  }
  function distanceTo(s, px, py) {
    const u = clamp(((px - s.ax) * s.dx + (py - s.ay) * s.dy) / s.length2, 0, 1);
    return Math.hypot(px - s.ax - s.dx * u, py - s.ay - s.dy * u);
  }
  function considerParts() {
    const outer = [];
    obstacles = [];
    objects = [];
    for (const rings of floorParts())
      for (const ring of rings)
        for (let i = 0; i < ring.length; i++)
          segment(ring === rings[0] ? outer : obstacles, ring[i], ring[(i + 1) % ring.length]);
    const intervals = new Map();
    if (floor === 0)
      for (const entry of [building, ...(building.extraDoors || [])]) {
        if (!entry.door) continue;
        let match,
          best = Infinity;
        for (const s of outer) {
          const d = distanceTo(s, ...entry.door);
          if (d < best) {
            best = d;
            match = s;
          }
        }
        if (!match || best > 0.12) continue;
        const t = clamp(
          ((entry.door[0] - match.ax) * match.dx + (entry.door[1] - match.ay) * match.dy) / match.length2,
          0,
          1
        );
        const half = ((entry.doorWidth || building.doorWidth || 2.2) * 0.5) / Math.sqrt(match.length2);
        if (!intervals.has(match)) intervals.set(match, []);
        intervals.get(match).push([clamp(t - half, 0, 1), clamp(t + half, 0, 1)]);
      }
    for (const s of outer) {
      if (!intervals.has(s)) {
        obstacles.push(s);
        continue;
      }
      const point = (t) => [s.ax + s.dx * t, s.ay + s.dy * t];
      let end = 0;
      for (const [l, r] of intervals.get(s).sort((a, b) => a[0] - b[0])) {
        if (l > end) segment(obstacles, point(end), point(l));
        end = Math.max(end, r);
      }
      if (end < 1) segment(obstacles, point(end), point(1));
    }
    for (const wall of building.walls || []) if (wall.floor === floor) segment(obstacles, wall.a, wall.b);
    for (const o of building.furniture || [])
      if (o.floor === floor) {
        const angle = o.angle || 0;
        objects.push({
          x: o.x,
          y: o.y,
          hw: o.w / 2,
          hd: o.d / 2,
          cos: Math.cos(angle),
          sin: Math.sin(angle),
        });
      }
  }
  function clear(px, py) {
    const margin = radius + 0.065;
    for (const s of obstacles) if (distanceTo(s, px, py) < margin) return false;
    for (const o of objects) {
      const dx = px - o.x,
        dy = py - o.y;
      const u = Math.max(0, Math.abs(dx * o.cos + dy * o.sin) - o.hw);
      const v = Math.max(0, Math.abs(-dx * o.sin + dy * o.cos) - o.hd);
      if (u * u + v * v < radius * radius) return false;
    }
    return floor === 0 || interior(px, py);
  }
  function pose() {
    return building ? { x, y, floor, yaw, pitch, zone } : null;
  }
  function sync() {
    zone = interior(x, y) ? '室内' : '外侧';
    const nominal = building.height / Math.max(1, building.levels);
    const z = building.floorZ?.[floor] ?? floor * nominal;
    const rise = (building.floorZ?.[floor + 1] ?? z + nominal) - z;
    camera.position.set(x, (building.zbase || 0) + z + Math.min(1.62, Math.max(0.42, rise - 0.27)), -y);
    camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    onPose?.(pose());
  }
  function resetKeys() {
    pressed.clear();
    stickX = stickZ = 0;
  }
  function enter(b, fromOutside = false) {
    if (!b?.rings?.[0]?.length || !b.door || !b.inside) return false;
    if (!building) nearBefore = camera.near;
    building = b;
    floor = 0;
    pitch = 0;
    resetKeys();
    radius = clamp((b.doorWidth || 2.2) * 0.23, 0.12, 0.27);
    considerParts();
    const portals = [b, ...(b.extraDoors || [])];
    const start = portals.find((p) => p.door && p.inside && interior(...p.inside) && clear(...p.door)) || b;
    let dx = start.inside[0] - start.door[0],
      dy = start.inside[1] - start.door[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    yaw = Math.atan2(dx, dy);
    let found = false;
    for (const d of [2.5, 1.6, 0.85, 0.45]) {
      const px = start.door[0] - dx * d,
        py = start.door[1] - dy * d;
      if (!interior(px, py) && clear(px, py)) {
        x = px;
        y = py;
        found = true;
        break;
      }
    }
    if (!found) {
      x = start.door[0];
      y = start.door[1];
    }
    camera.near = Math.min(0.075, nearBefore);
    camera.updateProjectionMatrix();
    changeMode?.(true);
    onFloor?.(0);
    sync();
    hint?.('向前穿过门洞，进入建筑。');
    return true;
  }
  function exit() {
    if (!building) return;
    building = null;
    resetKeys();
    obstacles = [];
    objects = [];
    camera.near = nearBefore;
    camera.updateProjectionMatrix();
    changeMode?.(false);
  }
  function setFloor(index) {
    if (!building || !Number.isFinite(index)) return false;
    const target = clamp(
      Math.trunc(index),
      -Math.max(0, building.basements || 0),
      Math.max(0, building.levels - 1)
    );
    if (target === floor) return false;
    const previous = floor;
    floor = target;
    considerParts();
    const lift = floorLift();
    const options = [...(building.floorLiftOptions?.[floor] || [])].sort(
      (a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y)
    );
    let p = [...options, lift, building.inside, building.center].find(
      (p) => p && interior(p[0], p[1]) && clear(p[0], p[1])
    );
    // Rounding a landing on a narrow footprint can put it against a wall.
    if (!p && lift) {
      for (let r = 0.16; r < 2 && !p; r += 0.16)
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8,
            px = lift[0] + Math.sin(a) * r,
            py = lift[1] + Math.cos(a) * r;
          if (interior(px, py) && clear(px, py)) {
            p = [px, py];
            break;
          }
        }
    }
    if (!p) {
      const ring = floorParts().flatMap((rings) => rings[0]),
        xs = ring.map((v) => v[0]),
        ys = ring.map((v) => v[1]);
      const left = Math.min(...xs),
        right = Math.max(...xs),
        bottom = Math.min(...ys),
        top = Math.max(...ys);
      for (let i = 0; i < 20 && !p; i++)
        for (let j = 0; j < 20; j++) {
          const px = left + ((i + 0.5) * (right - left)) / 20,
            py = bottom + ((j + 0.5) * (top - bottom)) / 20;
          if (interior(px, py) && clear(px, py)) {
            p = [px, py];
            break;
          }
        }
    }
    if (!p) {
      floor = previous;
      considerParts();
      hint?.('此层没有足够的落脚空间。');
      return false;
    }
    [x, y] = p;
    resetKeys();
    onFloor?.(floor);
    sync();
    hint?.('已到达 ' + (floor < 0 ? '地下 ' + -floor : floor + 1) + ' 层。');
    return true;
  }
  function key(code, down) {
    if (!building) return false;
    if (!down) {
      pressed.delete(code);
      return true;
    }
    if (pressed.has(code)) return true;
    if (code === 'Escape') {
      exit();
      return true;
    }
    if (code === 'KeyQ' || code === 'KeyE') {
      setFloor(floor + (code === 'KeyE' ? 1 : -1));
      pressed.add(code);
      return true;
    }
    if (
      ![
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'ShiftLeft',
        'ShiftRight',
      ].includes(code)
    )
      return false;
    pressed.add(code);
    return true;
  }
  function steer(yawDelta, pitchDelta) {
    if (!building) return;
    yaw += Number.isFinite(yawDelta) ? yawDelta : 0;
    pitch = clamp(pitch + (Number.isFinite(pitchDelta) ? pitchDelta : 0), -1.18, 1.18);
    sync();
  }
  function setStick(sx, sz) {
    stickX = clamp(Number(sx) || 0, -1, 1);
    stickZ = clamp(Number(sz) || 0, -1, 1);
  }
  function update(dt) {
    if (!building || !(dt > 0)) return;
    const forward =
      stickZ +
      Number(pressed.has('KeyW') || pressed.has('ArrowUp')) -
      Number(pressed.has('KeyS') || pressed.has('ArrowDown'));
    const side =
      stickX +
      Number(pressed.has('KeyD') || pressed.has('ArrowRight')) -
      Number(pressed.has('KeyA') || pressed.has('ArrowLeft'));
    if (forward === 0 && side === 0) return;
    const dtSafe = Math.min(dt, 0.14),
      speed = pressed.has('ShiftLeft') || pressed.has('ShiftRight') ? 5.85 : 3.5;
    const scale = (speed * dtSafe) / Math.max(1, Math.hypot(forward, side));
    const dx = (Math.sin(yaw) * forward + Math.cos(yaw) * side) * scale;
    const dy = (Math.cos(yaw) * forward - Math.sin(yaw) * side) * scale;
    const steps = Math.ceil(Math.hypot(dx, dy) / 0.095),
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
    const oldZone = zone;
    sync();
    if (zone !== oldZone)
      hint?.(
        zone === '室内' ? '已进入' + building.name + '，当前为第 ' + (floor + 1) + ' 层。' : '已走出建筑。'
      );
  }
  return { enter, exit, setFloor, update, key, steer, setStick, active: () => !!building, pose };
}
