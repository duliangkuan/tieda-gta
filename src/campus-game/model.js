import * as T from 'three';
const dec = new TextDecoder();
async function unpack(id) {
  const node = document.getElementById(id);
  if (!node) throw Error('模型数据缺失 ' + id);
  const raw = Uint8Array.from(atob(node.textContent.trim()), (c) => c.charCodeAt(0));
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadModel() {
  const model = JSON.parse(dec.decode(await unpack('tour-data')));
  model.groundFeatures = model.site.filter((f) => f.kind !== 'landmark' && f.kind !== 'boundary');
  model.roads = model.site.filter((f) => f.kind === 'road');
  return model;
}
function parse(ab) {
  const dv = new DataView(ab),
    sz = dv.getUint32(0, true),
    meta = JSON.parse(dec.decode(new Uint8Array(ab, 4, sz))),
    parts = [];
  let off = 4 + sz;
  for (const [name, group, part, uid, floor, nv, nt, isize] of meta) {
    const raw = new Int32Array(ab.slice(off, off + nv * 12));
    off += nv * 12;
    let v, tri;
    if (isize === 0) {
      v = new Float32Array(nv * 3);
      for (let c = 0; c < 3; c++) {
        let acc = 0;
        for (let i = 0; i < nv; i++) {
          acc += raw[c * nv + i];
          v[i * 3 + c] = acc * 0.001;
        }
      }
      const ii = new Int32Array(ab.slice(off, off + nt * 12));
      off += nt * 12;
      tri = new Uint32Array(nt * 3);
      let v0 = 0;
      for (let i = 0; i < nt; i++) {
        v0 += ii[i];
        tri[i * 3] = v0;
        tri[i * 3 + 1] = v0 + ii[i + nt];
        tri[i * 3 + 2] = v0 + ii[i + nt * 2];
      }
    } else {
      v = new Float32Array(raw.buffer);
      tri =
        isize === 2
          ? new Uint16Array(ab.slice(off, off + nt * 6))
          : new Uint32Array(ab.slice(off, off + nt * 12));
      off += nt * 3 * isize;
    }
    const mat = new Uint8Array(ab, off, nt);
    off += nt;
    parts.push({ name, group, part, uid, floor, v, tri, mat, nt });
  }
  return parts;
}
function assemble(parts, palette, material) {
  const nt = parts.reduce((sum, o) => sum + o.nt, 0),
    pos = new Float32Array(nt * 9),
    nor = new Int16Array(nt * 9),
    cols = new Uint8Array(nt * 9),
    surface = new Uint8Array(nt * 3);
  let j = 0,
    corner = 0;
  for (const o of parts) {
    for (let i = 0; i < o.nt; i++) {
      const a = 3 * o.tri[i * 3],
        b = 3 * o.tri[i * 3 + 1],
        c = 3 * o.tri[i * 3 + 2],
        v = o.v;
      const ux = v[b] - v[a],
        uy = v[b + 1] - v[a + 1],
        uz = v[b + 2] - v[a + 2],
        vx = v[c] - v[a],
        vy = v[c + 1] - v[a + 1],
        vz = v[c + 2] - v[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        inv = 32767 / (Math.hypot(nx, ny, nz) || 1),
        col = palette[o.mat[i]];
      for (const idx of [a, b, c]) {
        pos[j] = v[idx];
        pos[j + 1] = v[idx + 1];
        pos[j + 2] = v[idx + 2];
        nor[j] = nx * inv;
        nor[j + 1] = ny * inv;
        nor[j + 2] = nz * inv;
        cols[j] = col[0];
        cols[j + 1] = col[1];
        cols[j + 2] = col[2];
        surface[corner++] = o.mat[i];
        j += 3;
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(nor, 3, true));
  g.setAttribute('color', new T.BufferAttribute(cols, 3, true));
  g.setAttribute('surface', new T.BufferAttribute(surface, 1));
  g.computeBoundingSphere();
  const m = new T.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}
export async function createCampus(scene, model, art, renderer) {
  const raw = parse(await unpack('bin-outdoor')),
    buildings = new Map(model.buildings.map((b) => [b.uid, b]));
  const palette = Object.values(model.palette).map((hex) => {
    const c = new T.Color('#' + hex);
    return [c.r, c.g, c.b].map((x) => Math.round(x * 255));
  });
  const batches = new Map(),
    terrain = [];
  for (const o of raw) {
    if (o.group === '示意树木' || o.name === '示意树木') continue;
    const b = buildings.get(o.uid),
      key = b
        ? 'house:' + Math.floor(b.center[0] / 66) + ',' + Math.floor(b.center[1] / 66)
        : 'ground:' + o.group;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(o);
  }
  for (const [key, objects] of batches) {
    const m = assemble(objects, palette, art.material);
    m.name = key;
    m.castShadow = key.startsWith('house:') || /地标|构筑物/.test(key);
    if (key.startsWith('ground:')) terrain.push(m);
    scene.add(m);
  }
  art.decorate(raw);
  let request = 0,
    current = '',
    chunks = [],
    mesh = null,
    ceiling = null,
    loadPromise = null,
    requested = '';
  const ceilingMat = new T.MeshStandardMaterial({ color: 0xe8e4d5, roughness: 0.93, side: T.DoubleSide });
  function release() {
    if (mesh) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh = null;
    }
    if (ceiling) {
      scene.remove(ceiling);
      ceiling.geometry.dispose();
      ceiling = null;
    }
  }
  async function indoor(b, f = 0) {
    const token = ++request;
    release();
    for (const m of terrain) m.visible = !b || f >= 0;
    if (!b) {
      current = '';
      requested = '';
      chunks = [];
      loadPromise = null;
      renderer.shadowMap.needsUpdate = true;
      return;
    }
    if (current !== b.uid) {
      if (requested !== b.uid || !loadPromise) {
        requested = b.uid;
        loadPromise = unpack('bin-' + b.uid).then(parse);
      }
      const data = await loadPromise;
      if (token !== request) return;
      chunks = data;
      current = b.uid;
    }
    const parts = chunks.filter((o) => o.floor === f);
    if (!parts.length) throw Error('楼层数据缺失 ' + b.uid + ' ' + f);
    mesh = assemble(parts, palette, art.material);
    mesh.name = '本层 ' + b.uid + ' ' + f;
    scene.add(mesh);
    const rings = b.floorParts?.[String(f)] || [b.floorRings?.[String(f)] || b.rings],
      z = b.floorZ?.[String(f + 1)] ?? b.height;
    const shapes = rings.map((rs) => {
      const s = new T.Shape(rs[0].map((p) => new T.Vector2(...p)));
      for (const r of rs.slice(1)) s.holes.push(new T.Path(r.map((p) => new T.Vector2(...p))));
      return s;
    });
    const cg = new T.ShapeGeometry(shapes);
    cg.rotateX(-Math.PI / 2);
    ceiling = new T.Mesh(cg, ceilingMat);
    ceiling.position.y = z + 0.003;
    scene.add(ceiling);
    renderer.shadowMap.needsUpdate = true;
  }
  return { indoor, buildings };
}
