import { Buffer } from 'node:buffer';

// Game X points east, game -Z points north, and game Y is height. Each component stream
// is kept separate so repeated floors, furniture and facades compress well with gzip.
function meshBytes(mesh, materialCount) {
  const { v, f, m, name } = mesh;
  if (!Array.isArray(v) || !Array.isArray(f) || !Array.isArray(m) || m.length !== f.length) {
    throw new Error(`Invalid mesh arrays in ${name}`);
  }
  const triangleCount = f.reduce((sum, face) => {
    if (face.length < 3) throw new Error(`Face with fewer than three corners in ${name}`);
    return sum + face.length - 2;
  }, 0);
  const vertexBytes = v.length * 12;
  const bytes = Buffer.allocUnsafe(vertexBytes + triangleCount * 13);
  const previous = [0, 0, 0];
  for (let i = 0; i < v.length; i++) {
    const [x, north, height] = v[i];
    const coordinates = [x, height, -north];
    for (let axis = 0; axis < 3; axis++) {
      const mm = Math.round(coordinates[axis] * 1000);
      if (!Number.isSafeInteger(mm)) throw new Error(`Invalid coordinate in ${name}`);
      bytes.writeInt32LE(mm - previous[axis], (axis * v.length + i) * 4);
      previous[axis] = mm;
    }
  }
  let previousFirst = 0;
  let t = 0;
  for (let i = 0; i < f.length; i++) {
    const face = f[i];
    const material = m[i];
    if (!Number.isInteger(material) || material < 0 || material >= materialCount || material > 255) {
      throw new Error(`Invalid face material in ${name}`);
    }
    for (const id of face) {
      if (!Number.isInteger(id) || id < 0 || id >= v.length) throw new Error(`Bad vertex index in ${name}`);
    }
    const first = face[0];
    for (let j = 1; j < face.length - 1; j++, t++) {
      bytes.writeInt32LE(first - previousFirst, vertexBytes + t * 4);
      bytes.writeInt32LE(face[j] - first, vertexBytes + (triangleCount + t) * 4);
      bytes.writeInt32LE(face[j + 1] - first, vertexBytes + (triangleCount * 2 + t) * 4);
      bytes[vertexBytes + triangleCount * 12 + t] = material;
      previousFirst = first;
    }
  }
  const metadata = [name, mesh.group, mesh.part, mesh.uid, mesh.floor, v.length, triangleCount, 0];
  return { bytes, metadata };
}

export function encodeMeshGroup(meshes, materialCount) {
  const entries = meshes.filter((mesh) => mesh.v.length).map((mesh) => meshBytes(mesh, materialCount));
  const metadata = Buffer.from(JSON.stringify(entries.map((entry) => entry.metadata)));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(metadata.length);
  return Buffer.concat([size, metadata, ...entries.map((entry) => entry.bytes)]);
}

function intersection(a, b, c, d) {
  const ux = b[0] - a[0],
    uy = b[1] - a[1];
  const vx = d[0] - c[0],
    vy = d[1] - c[1];
  const dx = c[0] - a[0],
    dy = c[1] - a[1];
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-10) return null;
  const t = (dx * vy - dy * vx) / det,
    u = (dx * uy - dy * ux) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * ux, a[1] + t * uy] : null;
}

export function withGateForecourt(tour, materials) {
  const gate = tour.site.find((s) => s.name === '校南门' && s.gtype === 'Point');
  if (!gate) throw new Error('The tour has no south-gate landmark');
  const bearing = (gate.outward_bearing_deg * Math.PI) / 180;
  const [gx, gy] = gate.coords;
  const dx = Math.sin(bearing),
    dy = Math.cos(bearing);
  const plane = (along, side) => [gx + dx * along + dy * side, gy + dy * along - dx * side];
  const court = [plane(-5, -19), plane(29, -19), plane(29, 19), plane(-5, 19)];
  const extent = tour.site
    .filter((s) => s.kind === 'boundary')
    .flatMap((s) => (s.gtype === 'MultiPolygon' ? s.coords : [s.coords]));
  if (!extent.length) throw new Error('The tour has no campus boundary');

  // The surveyed boundary contains the gate as a vertex. Replace only that vertex with
  // a public-facing apron; other boundaries and their interior holes are preserved.
  let joined = false;
  const expanded = extent.map((polygon) => {
    const ring = polygon[0];
    const i = ring.findIndex((v) => Math.hypot(v[0] - gx, v[1] - gy) < 0.05);
    if (i < 0) return polygon;
    const before = ring[(i + ring.length - 1) % ring.length],
      after = ring[(i + 1) % ring.length];
    const sides = [
      [court[0], court[1]],
      [court[3], court[2]],
    ];
    for (const [entry, exit] of [
      [0, 1],
      [1, 0],
    ]) {
      const left = intersection(before, ring[i], ...sides[entry]);
      const right = intersection(ring[i], after, ...sides[exit]);
      if (left && right) {
        joined = true;
        return [
          [...ring.slice(0, i), left, sides[entry][1], sides[exit][1], right, ...ring.slice(i + 1)],
          ...polygon.slice(1),
        ];
      }
    }
    return polygon;
  });
  // The walker supports multiple polygons as a union, including custom campuses without
  // an explicit gate vertex. The apron remains traversable in that case too.
  if (!joined) expanded.push([court]);
  const rounded = expanded.map((poly) =>
    poly.map((ring) => ring.map((p) => p.map((v) => Math.round(v * 1000) / 1000)))
  );
  const points = rounded.flatMap((poly) => poly[0]);
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
  const [x, y] = plane(19, -0.5);
  const { excluded, ...publicTour } = tour;
  return {
    ...publicTour,
    palette: materials,
    extentRings: rounded,
    bounds,
    start: { x, y, yaw: bearing - Math.PI },
  };
}
