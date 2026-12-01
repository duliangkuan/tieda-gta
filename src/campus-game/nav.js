// The campus uses local east/north metres. A* favours surveyed street centrelines;
// the same graph can leave a street to connect an actual entrance or photo position.
const point = (v) => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function polygons(raw) {
  if (!raw) return [];
  if (raw.geometry || raw.coordinates || raw.coords)
    return polygons(raw.geometry || raw.coordinates || raw.coords);
  if (!Array.isArray(raw) || !raw.length) return [];
  if (point(raw[0])) return raw.length >= 3 ? [[raw]] : [];
  if (point(raw[0]?.[0])) return [raw];
  return raw.flatMap(polygons);
}
function contains(r, x, y) {
  let yes = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i],
      b = r[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
}
function inside(rings, x, y) {
  if (!contains(rings[0], x, y)) return false;
  for (let k = 1; k < rings.length; k++) if (contains(rings[k], x, y)) return false;
  return true;
}
function edge(a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  return {
    x: a[0],
    y: a[1],
    dx,
    dy,
    inv: 1 / (dx * dx + dy * dy || 1),
    box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
  };
}
function gap(e, x, y) {
  const dx = x - e.x,
    dy = y - e.y,
    t = clamp((dx * e.dx + dy * e.dy) * e.inv, 0, 1);
  return Math.hypot(dx - t * e.dx, dy - t * e.dy);
}
function extent(ring) {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const [x, y] of ring) {
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  return [a, b, c, d];
}
function gridIndex(scale) {
  const grid = new Map(),
    id = (i, j) => i + ',' + j;
  return {
    add(value, box, margin = 0) {
      for (let i = Math.floor((box[0] - margin) / scale); i <= Math.floor((box[2] + margin) / scale); i++)
        for (let j = Math.floor((box[1] - margin) / scale); j <= Math.floor((box[3] + margin) / scale); j++) {
          const k = id(i, j);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(value);
        }
    },
    at(x, y) {
      return grid.get(id(Math.floor(x / scale), Math.floor(y / scale))) || [];
    },
  };
}
function blockIndex(parts, clearance, scale) {
  const index = gridIndex(scale);
  for (const rings of parts) {
    const e = rings.flatMap((r) => r.map((a, i) => edge(a, r[(i + 1) % r.length])));
    index.add({ rings, edges: e }, extent(rings[0]), clearance);
  }
  return (x, y, r = clearance) => {
    for (const item of index.at(x, y)) {
      if (inside(item.rings, x, y)) return true;
      if (r > 0 && item.edges.some((e) => gap(e, x, y) < r)) return true;
    }
    return false;
  };
}

// The heap stores duplicate cost improvements and A* ignores already closed nodes.
class Heap {
  constructor() {
    this.v = [];
  }
  push(id, cost) {
    const a = this.v,
      t = { id, cost };
    let i = a.length;
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p].cost <= cost) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = t;
  }
  pop() {
    const a = this.v,
      first = a[0],
      tail = a.pop();
    if (a.length) {
      let i = 0;
      while (i * 2 + 1 < a.length) {
        let child = i * 2 + 1;
        if (child + 1 < a.length && a[child + 1].cost < a[child].cost) child++;
        if (a[child].cost >= tail.cost) break;
        a[i] = a[child];
        i = child;
      }
      a[i] = tail;
    }
    return first.id;
  }
}

function graph(bounds, step, clear, weight, streetAware = false) {
  const [left, low, right, high] = bounds,
    cols = Math.ceil((right - left) / step) + 1,
    rows = Math.ceil((high - low) / step) + 1;
  const total = cols * rows,
    weights = new Float32Array(total),
    px = (i) => left + (i % cols) * step,
    py = (i) => low + Math.floor(i / cols) * step;
  function cost(id) {
    if (!weights[id]) weights[id] = clear(px(id), py(id)) ? weight(px(id), py(id)) : -1;
    return weights[id];
  }
  function visible(a, b, spacing = step * 0.47) {
    const n = Math.ceil(dist(a, b) / spacing);
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0;
      if (!clear(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false;
    }
    return true;
  }
  function snap(p) {
    const ci = Math.round((p[0] - left) / step),
      cj = Math.round((p[1] - low) / step);
    let best = -1,
      bd = Infinity;
    for (let r = 0; r <= 5; r++) {
      for (let y = Math.max(0, cj - r); y <= Math.min(rows - 1, cj + r); y++)
        for (let x = Math.max(0, ci - r); x <= Math.min(cols - 1, ci + r); x++) {
          if (r && Math.max(Math.abs(x - ci), Math.abs(y - cj)) !== r) continue;
          const i = y * cols + x,
            position = [px(i), py(i)],
            d = dist(p, position);
          if (d < bd && cost(i) > 0 && visible(p, position)) {
            best = i;
            bd = d;
          }
        }
      if (best >= 0) return best;
    }
    return -1;
  }
  function find(a, b) {
    if (!clear(...a) || !clear(...b)) return [];
    const direct = dist(a, b);
    if (direct < step * 2.1 && visible(a, b)) return [a, b];
    const start = snap(a),
      end = snap(b);
    if (start < 0 || end < 0) return [];
    const q = new Heap(),
      parents = new Int32Array(total).fill(-1),
      best = new Float32Array(total).fill(Infinity),
      closed = new Uint8Array(total);
    q.push(start, 0);
    best[start] = 0;
    const directions = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
    while (q.v.length) {
      const cur = q.pop();
      if (closed[cur]) continue;
      if (cur === end) break;
      closed[cur] = 1;
      const x = cur % cols,
        y = Math.floor(cur / cols),
        cx = px(cur),
        cy = py(cur);
      for (const [dx, dy] of directions) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const id = ny * cols + nx,
          w = cost(id);
        if (closed[id] || w < 0) continue;
        if (dx && dy && (cost(y * cols + nx) < 0 || cost(ny * cols + x) < 0)) continue;
        const g = best[cur] + step * (dx && dy ? Math.SQRT2 : 1) * (w + cost(cur)) * 0.5;
        if (g + 0.0001 >= best[id] || !visible([cx, cy], [px(id), py(id)])) continue;
        best[id] = g;
        parents[id] = cur;
        q.push(id, g + Math.hypot(px(id) - px(end), py(id) - py(end)));
      }
    }
    if (end !== start && parents[end] < 0) return [];
    const nodes = [b];
    for (let i = end; i !== -1; i = parents[i]) nodes.push([px(i), py(i)]);
    nodes.push(a);
    nodes.reverse();
    const path = [nodes[0]];
    for (let i = 0; i < nodes.length - 1; ) {
      let last = i + 1;
      for (let j = i + 2; j < nodes.length && j < i + 13; j++) {
        const from = nodes[i],
          to = nodes[j];
        if (!visible(from, to)) break;
        if (streetAware && j > i + 3) {
          const via = nodes[(i + j) >> 1],
            dx = to[0] - from[0],
            dy = to[1] - from[1];
          const midWeight = weight(from[0] + dx * 0.5, from[1] + dy * 0.5);
          if (midWeight > weight(...via) + 0.55 || gap(edge(from, to), ...via) > step * 1.3) break;
        }
        last = j;
      }
      if (dist(path[path.length - 1], nodes[last]) > 0.015) path.push(nodes[last]);
      i = last;
    }
    return path;
  }
  return { find, visible, clear, step };
}

export function createNavigation(model) {
  const bs = model.buildings || [],
    features = model.site || [],
    byId = new Map(bs.map((b) => [b.uid, b]));
  const boundary = polygons(model.extentRings || features.filter((f) => f.kind === 'boundary'));
  const solids = bs.flatMap((b) => [
    ...polygons(b.groundSolidParts?.length ? b.groundSolidParts : b.rings),
    ...polygons(b.portalColumnFootprints || []),
  ]);
  const blocked = blockIndex(solids, 0.57, 24),
    wet = blockIndex(
      (model.groundFeatures || features).filter((f) => f.kind === 'water').flatMap(polygons),
      0,
      24
    );
  const stretches = gridIndex(25),
    roads = model.roads || features.filter((f) => f.kind === 'road');
  for (const r of roads) {
    const p = r.coords || r.coordinates || r.geometry?.coordinates || [];
    for (let i = 1; i < p.length; i++) {
      if (!point(p[i - 1]) || !point(p[i])) continue;
      const e = edge(p[i - 1], p[i]);
      stretches.add(e, e.box, 17);
    }
  }
  function roadDistance(x, y) {
    let best = 18;
    for (const e of stretches.at(x, y)) best = Math.min(best, gap(e, x, y));
    return best;
  }
  const gate = features.find((s) => s.name === '校南门' && point(s.coords))?.coords || [-138.34, -221.55];
  const gateApron = (x, y) => Math.abs(x - gate[0]) < 17 && y > gate[1] - 27 && y < gate[1] + 6;
  function outside(x, y) {
    if (boundary.length && !boundary.some((p) => inside(p, x, y)) && !gateApron(x, y)) return false;
    return !blocked(x, y) && (!wet(x, y, 0) || roadDistance(x, y) < 1.35);
  }
  const bounds = model.bounds || [-535, -320, 550, 330];
  const outdoor = graph(
    [bounds[0] - 3, bounds[1] - 3, bounds[2] + 3, bounds[3] + 3],
    3.1,
    outside,
    (x, y) => 1 + Math.min(2.35, Math.max(0, roadDistance(x, y) - 1.75) * 0.18),
    true
  );
  function connectCourtyard(a, b) {
    // A three-metre city grid misses narrow gateways between adjacent buildings. Refine
    // only the destination's block and join it to a street reached by the main graph.
    if (!outside(...a) || !outside(...b)) return [];
    const radius = 38,
      local = graph([b[0] - radius, b[1] - radius, b[0] + radius, b[1] + radius], 0.68, outside, () => 1);
    if (dist(a, b) < radius * 0.84) {
      const near = local.find(a, b);
      if (near.length) return near;
    }
    const towards = Math.atan2(a[1] - b[1], a[0] - b[0]),
      seams = [];
    for (const r of [16, 28, 33])
      for (let k = 0; k < 12; k++) {
        const angle = towards + (2 * Math.PI * k) / 12,
          p = [b[0] + r * Math.cos(angle), b[1] + r * Math.sin(angle)];
        if (outside(...p)) seams.push({ p, rank: Math.min(10, roadDistance(...p)) + dist(a, p) * 0.035 });
      }
    seams.sort((u, v) => u.rank - v.rank);
    for (const { p } of seams) {
      const tail = local.find(p, b);
      if (!tail.length) continue;
      const head = outdoor.find(a, p);
      if (head.length) return [...head, ...tail.slice(1)];
    }
    return [];
  }
  const floors = new Map();
  function floorGraph(uid, floor = 0) {
    const key = uid + ':' + floor;
    if (floors.has(key)) return floors.get(key);
    const b = byId.get(uid);
    if (!b) return null;
    const shapes = polygons(b.floorParts?.[floor] || b.floorRings?.[floor] || b.rings),
      bbox = extent(shapes.flatMap((r) => r[0]));
    const wallIndex = gridIndex(5),
      stuff = [];
    for (const w of b.walls || [])
      if (w.floor === floor) {
        const e = edge(w.a, w.b);
        wallIndex.add(e, e.box, 0.38);
      }
    for (const f of b.furniture || [])
      if (f.floor === floor) {
        const c = Math.cos(f.angle || 0),
          s = Math.sin(f.angle || 0),
          hw = f.w / 2,
          hd = f.d / 2;
        stuff.push([
          [
            [-hw, -hd],
            [hw, -hd],
            [hw, hd],
            [-hw, hd],
          ].map(([x, y]) => [f.x + x * c - y * s, f.y + x * s + y * c]),
        ]);
      }
    const taken = blockIndex(stuff, 0.29, 5),
      outer = shapes.flatMap((r) => r.flatMap((p) => p.map((a, i) => edge(a, p[(i + 1) % p.length]))));
    function clear(x, y) {
      return (
        shapes.some((p) => inside(p, x, y)) &&
        !outer.some((e) => gap(e, x, y) < 0.31) &&
        !wallIndex.at(x, y).some((e) => gap(e, x, y) < 0.365) &&
        !taken(x, y)
      );
    }
    function viewLine(a, b) {
      const n = Math.ceil(dist(a, b) / 0.19);
      for (let i = 0; i <= n; i++) {
        const t = n ? i / n : 0,
          x = a[0] + (b[0] - a[0]) * t,
          y = a[1] + (b[1] - a[1]) * t;
        if (!shapes.some((p) => inside(p, x, y)) || wallIndex.at(x, y).some((e) => gap(e, x, y) < 0.1))
          return false;
      }
      return true;
    }
    const g = graph(bbox, 0.46, clear, () => 1);
    g.viewLine = viewLine;
    if (floors.size > 5) floors.delete(floors.keys().next().value);
    floors.set(key, g);
    return g;
  }
  function exteriorSight(a, b) {
    const n = Math.max(1, Math.ceil(dist(a, b) / 1.1));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (blocked(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0)) return false;
    }
    return true;
  }
  let cache = null;
  function route(a, b, scope = 'outdoor') {
    if (!point(a) || !point(b)) return [];
    const g = scope === 'outdoor' ? outdoor : floorGraph(scope.uid, scope.floor || 0);
    if (!g) return [];
    const original = a;
    if (!g.clear(...a)) {
      // The walking controller can stand slightly closer to walls than the planner's wider
      // clearance. Step off that margin without allowing a shortcut through a solid wall.
      const sight =
        scope === 'outdoor'
          ? (from, to) => {
              const n = Math.max(1, Math.ceil(dist(from, to) / 0.12));
              for (let i = 0; i <= n; i++) {
                const t = i / n;
                if (blocked(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, 0))
                  return false;
              }
              return true;
            }
          : g.viewLine;
      let join = null;
      for (const radius of [0.3, 0.56, 0.85, 1.12]) {
        for (let j = 0; j < 16; j++) {
          const h = (j * Math.PI) / 8,
            p = [a[0] + Math.cos(h) * radius, a[1] + Math.sin(h) * radius];
          if (g.clear(...p) && sight(a, p)) {
            join = p;
            break;
          }
        }
        if (join) break;
      }
      if (!join) return [];
      a = join;
    }
    if (cache && scopeKey(scope) === cache.scope && dist(b, cache.goal) < 0.24) {
      const path = cache.points;
      let nearest = -1,
        bd = Infinity;
      if (!path.length && dist(a, cache.start) < g.step * 0.65) return [];
      for (let i = 0; i < path.length - 1; i++) {
        const d = gap(edge(path[i], path[i + 1]), ...a);
        if (d < bd) {
          nearest = i;
          bd = d;
        }
      }
      const k = nearest + 1;
      if (nearest >= 0 && bd < g.step * 1.75 && g.visible(a, path[k]))
        return original === a ? [a, ...path.slice(k)] : [original, a, ...path.slice(k)];
    }
    let points = g.find(a, b);
    if (!points.length && scope === 'outdoor') {
      points = connectCourtyard(a, b);
      if (!points.length) points = connectCourtyard(b, a).reverse();
    }
    cache = { scope: scopeKey(scope), goal: b, start: a, points };
    return points.length && original !== a ? [original, ...points] : points;
  }
  function scopeKey(s) {
    return s === 'outdoor' ? s : s.uid + ':' + s.floor;
  }
  return { route, outdoor, floorGraph, exteriorSight, roadDistance };
}
