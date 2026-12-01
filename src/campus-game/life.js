import { makeArt, cameraCollision, landmarkObstacles } from './travel.js';

const TAU = Math.PI * 2,
  clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const palettes = [0xb6674e, 0x527f80, 0x728caa, 0xe1c992, 0x637a5c, 0xc68c62, 0x8b7790, 0x91a399];

function lanes(model, solid) {
  const roads = model.roads || model.site.filter((s) => s.kind === 'road'),
    segments = [];
  for (const road of roads) {
    if (!Array.isArray(road.coords) || ['secondary', 'tertiary', 'service'].includes(road.subtype)) continue;
    for (let i = 1; i < road.coords.length; i++) {
      const a = road.coords[i - 1],
        b = road.coords[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy);
      if (len > 14) segments.push({ a, ux: dx / len, uy: dy / len, len, type: road.subtype });
    }
  }
  const gate = model.site.find((f) => f.name === '校南门'),
    angle = ((gate?.outward_bearing_deg ?? 189) * Math.PI) / 180;
  const campusGate = gate && [gate.coords[0] - Math.sin(angle) * 29, gate.coords[1] - Math.cos(angle) * 29];
  function anchor(name) {
    if (name === '校门内') return campusGate;
    const b = model.buildings.find((q) => q.name === name);
    if (b) return b.door;
    const site = model.site.find((q) => q.name === name && q.gtype === 'Point');
    return site?.coords;
  }
  const places = [
    ['校门内', 'pair'],
    ['第一教学楼', 'walk'],
    ['沁园', 'pair'],
    ['图书馆', 'chat'],
    ['春晖楼', 'ride'],
    ['学一食堂', 'pair'],
    ['八零广场', 'chat'],
    ['校门内', 'ride'],
    ['沁园世纪钟', 'walk'],
    ['第二教学楼', 'walk'],
    ['综合餐厅', 'walk'],
  ];
  const result = [],
    used = [];
  for (const [place, kind] of places) {
    const at = anchor(place);
    if (!at) continue;
    const ride = kind === 'ride';
    let choice;
    for (const seg of segments) {
      if (ride && (seg.len < 27 || ['path', 'footway'].includes(seg.type))) continue;
      const ax = seg.a[0],
        ay = seg.a[1],
        ux = seg.ux,
        uy = seg.uy;
      const along = clamp((at[0] - ax) * ux + (at[1] - ay) * uy, 0, seg.len);
      const maxL = Math.min(seg.len - 4, kind === 'chat' ? 8 : ride ? 62 : 35);
      if (maxL < 6) continue;
      const lo = clamp(along - maxL * 0.5, 2, seg.len - 2 - maxL),
        hi = lo + maxL;
      let base = Math.hypot(ax + ux * along - at[0], ay + uy * along - at[1]);
      if (used.includes(seg)) base += place === '校门内' && ride ? 70 : 28;
      if (choice && base - 3 > choice.score) continue;
      const dw = seg.type === 'path' || seg.type === 'footway' ? 0.44 : ride ? 0.92 : 2.3;
      for (const shift of [dw, -dw, dw * 0.4, -dw * 0.4, 0]) {
        let ok = true;
        const nx = uy,
          ny = -ux;
        const margin = kind === 'pair' || kind === 'chat' ? 0.54 : 0.28;
        for (let d = lo; d <= hi + 0.1 && ok; d += Math.max(1.2, maxL / 20)) {
          for (const lateral of [-margin, 0, margin]) {
            const x = ax + ux * d + nx * (shift + lateral),
              y = ay + uy * d + ny * (shift + lateral);
            if (solid(x, y, 1, 0.36)) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;
        const score = base + (shift === 0 ? 2 : 0);
        if (!choice || score < choice.score)
          choice = {
            score,
            seg,
            x: ax + ux * lo + nx * shift,
            y: ay + uy * lo + ny * shift,
            ux,
            uy,
            nx,
            ny,
            len: maxL,
            place,
            kind,
          };
        break;
      }
    }
    if (choice) {
      used.push(choice.seg);
      result.push(choice);
    }
  }
  return result;
}

export function createLife(T, scene, model) {
  const art = makeArt(T),
    { Batch } = art,
    root = new T.Group();
  root.name = '校园往来学生';
  scene.add(root);
  const solid = cameraCollision(model, landmarkObstacles(model)).solid,
    routes = lanes(model, solid);
  const people = [];
  let serial = 0,
    capacity = 8,
    farLimit = 96,
    lastTime = 0;
  for (const lane of routes) {
    const count = lane.kind === 'chat' || lane.kind === 'pair' ? 2 : 1;
    const start = (serial * 0.291 + (lane.place === '校门内' ? 0.19 : 0.4)) % 1,
      speed = lane.kind === 'ride' ? 4.05 : 1.08 + (serial % 4) * 0.085;
    for (let i = 0; i < count; i++) {
      const n = serial++;
      people.push({
        id: n,
        lane,
        start,
        speed,
        lateral: count === 2 ? (i === 0 ? -0.46 : 0.46) : 0,
        slot: i,
        scale: 0.94 + ((n * 7) % 13) * 0.009,
        tint: palettes[(3 * n + Math.floor(n / 3)) % palettes.length],
        face: n % 3,
        yaw: Math.atan2(lane.ux, lane.uy),
        x: 0,
        y: 0,
        phase: 0,
        motion: 0,
        dist: Infinity,
      });
    }
  }
  const channels = [];
  function channel(builder, mult = 1, paint = false, mat = art.material) {
    const part = builder.mesh(mat),
      mesh = new T.InstancedMesh(part.geometry, part.material, 8 * mult);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (paint) {
      mesh.setColorAt(0, new T.Color(0xffffff));
      mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    }
    root.add(mesh);
    channels.push(mesh);
    return mesh;
  }
  const jacket = new Batch();
  jacket.loft(
    [
      [-0.04, 0.154, 0.116],
      [0.055, 0.176, 0.12],
      [0.19, 0.159, 0.113],
      [0.37, 0.187, 0.128],
      [0.465, 0.206, 0.132],
      [0.513, 0.165, 0.102],
      [0.532, 0.073, 0.064],
    ],
    0xffffff,
    9
  );
  jacket.loft(
    [
      [0.0, 0.177, 0.121],
      [0.045, 0.179, 0.123],
    ],
    0xcbd1c5,
    9
  );
  jacket.box(0, 0.34, -0.12, 0.024, 0.273, 0.012, 0xd6ddca);
  for (const s of [-1, 1])
    jacket.tri(
      [s * 0.064, 0.513, -0.079],
      [s * 0.127, 0.45, -0.101],
      [s * 0.025, 0.391, -0.137],
      0xe5e2ce,
      [0, 0.2, -1]
    );
  const coats = channel(jacket, 1, true);
  const headStyles = [];
  for (let i = 0; i < 3; i++) {
    const b = new Batch(),
      skin = [0xd2a084, 0xb88770, 0xc49373][i],
      hair = [0x42363a, 0x342e30, 0x4e3b32][i];
    b.loft(
      [
        [0.008, 0.056, 0.064],
        [0.063, 0.063, 0.063],
        [0.078, 0.07, 0.073],
        [0.137, 0.098, 0.096],
        [0.218, 0.1, 0.102],
        [0.265, 0.085, 0.08],
        [0.288, 0.056, 0.052],
      ],
      skin,
      10
    );
    b.loft(
      [
        [0.196, 0.103, 0.101, 0, 0.008],
        [0.249, 0.106, 0.107],
        [0.293, 0.079, 0.081],
        [0.304, 0.053, 0.049],
      ],
      hair,
      10
    );
    b.oval(-0.032, 0.248, -0.058, 0.083, 0.048, 0.059, hair);
    b.oval(0, 0.152, -0.1, 0.015, 0.022, 0.017, skin);
    for (const s of [-1, 1]) b.box(s * 0.045, 0.184, -0.092, 0.021, 0.008, 0.009, 0x453833);
    if (i === 1) {
      b.oval(0, 0.171, 0.07, 0.095, 0.086, 0.067, hair);
      b.oval(0, 0.12, 0.124, 0.052, 0.078, 0.044, hair);
    }
    if (i === 2) {
      b.loft(
        [
          [0.249, 0.109, 0.112],
          [0.29, 0.106, 0.106],
          [0.319, 0.053, 0.063],
        ],
        0x566a6e,
        10
      );
      b.oval(0, 0.257, -0.077, 0.108, 0.014, 0.094, 0x607377);
    }
    headStyles.push(channel(b));
  }
  const bag = new Batch();
  bag.oval(0, 0.2, 0.136, 0.134, 0.182, 0.086, 0x485959);
  bag.box(0, 0.156, 0.211, 0.214, 0.096, 0.036, 0x716c56);
  bag.box(0, 0.185, 0.23, 0.04, 0.02, 0.011, 0xd0aa6a);
  for (const s of [-1, 1])
    bag.beam([s * 0.143, 0.464, 0.07], [s * 0.099, 0.212, 0.145], 0.028, 0.018, 0x687472);
  const packs = channel(bag);
  const limb = new Batch();
  limb.loft(
    [
      [-0.475, 0.04, 0.042, 0, -0.035],
      [-0.31, 0.052, 0.055, 0.003, -0.002],
      [-0.17, 0.068, 0.066],
      [0.026, 0.059, 0.058],
    ],
    0xffffff,
    8
  );
  const arms = channel(limb, 2, true),
    palm = new Batch();
  palm.oval(0, -0.494, -0.037, 0.036, 0.058, 0.038, 0xc18c72);
  const hands = channel(palm, 2),
    leg = new Batch();
  leg.loft(
    [
      [-0.763, 0.05, 0.059],
      [-0.57, 0.06, 0.076, 0, 0.018],
      [-0.38, 0.067, 0.076, 0, -0.019],
      [-0.2, 0.077, 0.093],
      [0.027, 0.083, 0.091],
    ],
    0x3c5059,
    8
  );
  leg.oval(0, -0.804, -0.044, 0.064, 0.056, 0.123, 0xddd0ad);
  leg.oval(0, -0.84, -0.045, 0.065, 0.022, 0.125, 0x9b896f);
  const legs = channel(leg, 2),
    bikeLeg = new Batch();
  bikeLeg.tube([0, 0, 0.02], [0, -0.27, -0.28], 0.084, 0x3c5059, 0.065);
  bikeLeg.tube([0, -0.27, -0.28], [0, -0.52, -0.21], 0.067, 0x3c5059, 0.048);
  bikeLeg.oval(0, -0.537, -0.27, 0.06, 0.053, 0.117, 0xd8ccab);
  const bent = channel(bikeLeg, 2);
  const far = new Batch();
  far.loft(
    [
      [0.86, 0.14, 0.112],
      [1.12, 0.16, 0.115],
      [1.37, 0.19, 0.12],
      [1.43, 0.08, 0.074],
    ],
    0xffffff,
    7
  );
  far.oval(0, 1.565, 0, 0.1, 0.14, 0.095, 0xbc9b81);
  far.oval(0, 1.642, 0.01, 0.1, 0.09, 0.1, 0x483a36);
  for (const s of [-1, 1]) {
    far.tube([s * 0.075, 0.86, 0], [s * 0.081, 0.08, s * 0.04], 0.071, 0x596365, 0.045, 6);
    far.tube([s * 0.16, 1.34, 0], [s * 0.2, 0.89, -0.025], 0.065, 0xfff7ec, 0.032, 6);
  }
  const distant = channel(far, 1, true);
  // A few commuters use simple low-cost city bicycles with sprung saddles, spoked wheels and fenders.
  const bicycle = new Batch();
  const green = 0x537d70,
    steel = 0xa0aaa0;
  for (const zh of [-0.62, 0.66]) {
    const rr = 0.325,
      y = 0.342;
    for (let k = 0; k < 20; k++) {
      const a = (k * TAU) / 20,
        v = ((k + 1) * TAU) / 20,
        at = (t, r) => [0, y + Math.cos(t) * r, zh + Math.sin(t) * r];
      bicycle.tube(at(a, rr), at(v, rr), 0.02, 0x394247, 0.02, 6);
      if (k % 2 === 0) bicycle.tube([0, y, zh], at(a, rr - 0.016), 0.0046, steel, 0.0046, 4);
    }
  }
  const rear = [0, 0.34, 0.66],
    crank = [0, 0.37, 0.07],
    seat = [0, 0.83, 0.23],
    head = [0, 0.82, -0.45];
  for (const [a, b] of [
    [rear, crank],
    [rear, seat],
    [seat, crank],
    [crank, head],
    [seat, head],
    [[0, 0.34, -0.62], head],
  ])
    bicycle.tube(a, b, 0.022, green);
  bicycle.oval(0, 0.925, 0.25, 0.077, 0.038, 0.135, 0x5a4a40);
  bicycle.tube(seat, [0, 0.92, 0.25], 0.015, steel);
  bicycle.tube(head, [0, 1.03, -0.48], 0.018, steel);
  bicycle.tube([-0.21, 1.03, -0.45], [0.21, 1.03, -0.45], 0.019, steel);
  bicycle.box(0, 0.677, 0.68, 0.16, 0.025, 0.34, steel);
  const bikes = channel(bicycle);
  const alpha = new Uint8Array(24 * 24 * 4);
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 24; x++) {
      const i = (y * 24 + x) * 4;
      alpha[i] = 38;
      alpha[i + 1] = 45;
      alpha[i + 2] = 42;
      alpha[i + 3] = Math.round(98 * Math.max(0, 1 - ((x - 11.5) ** 2 + (y - 11.5) ** 2) / 140) ** 2);
    }
  const tex = new T.DataTexture(alpha, 24, 24);
  tex.needsUpdate = true;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  const shade = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    8
  );
  shade.count = 0;
  shade.frustumCulled = false;
  shade.renderOrder = 1;
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(shade);
  channels.push(shade);
  const base = new T.Object3D(),
    local = new T.Object3D(),
    matrix = new T.Matrix4(),
    tints = palettes.map((c) => new T.Color(c));
  function part(mesh, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, tint = null) {
    local.position.set(x, y, z);
    local.rotation.set(rx, ry, rz, 'YXZ');
    local.scale.set(sx, sy, sz);
    local.updateMatrix();
    matrix.multiplyMatrices(base.matrix, local.matrix);
    const i = mesh.count++;
    mesh.setMatrixAt(i, matrix);
    if (tint) mesh.setColorAt(i, tint);
  }
  function update(dt, time, pose, indoors = false) {
    root.visible = !indoors;
    if (indoors || !pose) return;
    dt = clamp(Number(dt) || 0, 0, 0.15);
    const t = Number.isFinite(time) ? time : lastTime + dt;
    lastTime = t;
    for (const p of people) {
      const a = p.lane,
        k = a.kind,
        ride = k === 'ride',
        chat = k === 'chat',
        q = (p.start + (t * p.speed) / (a.len * 2)) % 1;
      const z = chat ? 0.5 : 0.5 - 0.49 * Math.cos(TAU * q),
        sign = Math.sin(TAU * q) >= 0 ? 1 : -1;
      let side = p.lateral;
      if (chat) side *= 1.37;
      p.x = a.x + a.ux * a.len * z + a.nx * side;
      p.y = a.y + a.uy * a.len * z + a.ny * side;
      let px = p.x - pose.x,
        py = p.y - pose.y;
      const d0 = Math.hypot(px, py);
      if (d0 < 2.15 && d0 > 0.001) {
        const n = px * a.nx + py * a.ny > 0 ? 1 : -1,
          offset = (2.15 - d0) * 0.76 * n;
        const xx = p.x + a.nx * offset,
          yy = p.y + a.ny * offset;
        if (!solid(xx, yy, 1, 0.27)) {
          p.x = xx;
          p.y = yy;
        }
      }
      p.dist = Math.hypot(p.x - pose.x, p.y - pose.y);
      const heading = chat
        ? Math.atan2(a.nx, a.ny) + (p.slot === 0 ? 0 : Math.PI)
        : Math.atan2(a.ux * sign, a.uy * sign);
      p.yaw += Math.atan2(Math.sin(heading - p.yaw), Math.cos(heading - p.yaw)) * (1 - Math.exp(-dt * 6.5));
      p.motion = chat ? 0 : Math.abs(Math.sin(TAU * q));
      p.phase += dt * (ride ? 6.5 : 2.6 + p.motion * 3.5);
    }
    for (const channel of channels) channel.count = 0;
    const active = people
      .filter((p) => p.dist < farLimit && p.dist > 0.65)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, capacity);
    for (const p of active) {
      const k = p.lane.kind,
        ride = k === 'ride',
        chat = k === 'chat',
        ph = p.phase + p.slot * 0.57;
      base.position.set(p.x, 0.106, -p.y);
      base.rotation.set(0, -p.yaw, 0);
      base.scale.setScalar(p.scale);
      base.updateMatrix();
      const col = tints[palettes.indexOf(p.tint)];
      part(shade, 0, 0.018, 0, -Math.PI / 2, 0, 0, ride ? 0.78 : 0.68, ride ? 1.98 : 0.72, 1);
      if (p.dist > 56 && !ride) {
        part(distant, 0, 0, 0, 0, 0, 0, 1, 1 + 0.006 * Math.sin(ph), 1, col);
        continue;
      }
      const lean = ride ? -0.54 : -0.026,
        bob = ride ? 0 : 0.016 * Math.abs(Math.cos(ph)) * p.motion,
        hy = ride ? 0.992 : 0.868 + bob,
        hz = ride ? 0.216 : 0;
      const at = (y, z) => [
        hy + Math.cos(lean) * y - Math.sin(lean) * z,
        hz + Math.sin(lean) * y + Math.cos(lean) * z,
      ];
      part(coats, 0, hy, hz, lean, 0, 0, 1, 1, 1, col);
      const [ny, nz] = at(0.495, 0);
      part(headStyles[p.face], 0, ny, nz, ride ? -0.04 : 0, chat ? 0.18 * Math.sin(t * 0.7 + p.id) : 0);
      if (p.id % 4 !== 3) part(packs, 0, hy, hz, lean);
      if (ride) part(bikes, 0, 0, 0);
      for (const side of [-1, 1]) {
        const a = ph + (side > 0 ? 0 : Math.PI),
          swing = Math.sin(a) * 0.4 * p.motion;
        if (ride) part(bent, side * 0.115, hy, hz, 0.2 * Math.cos(a));
        else part(legs, side * 0.082, hy, 0, swing);
        const [ay, az] = at(0.449, 0);
        const armX = ride
          ? 0.98
          : chat
            ? side * p.slot === 1
              ? 0.46 + 0.2 * Math.sin(t * 1.15)
              : 0.09
            : -0.78 * swing + 0.06;
        part(arms, side * 0.181, ay, az, armX, 0, side * 0.045, 1, ride ? 1.04 : 1, 1, col);
        part(hands, side * 0.181, ay, az, armX, 0, side * 0.045, 1, ride ? 1.04 : 1, 1);
      }
    }
    for (const m of channels) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  function quality(level) {
    const low = level === 'low' || level === '省电',
      balanced = level === 'balanced';
    capacity = low ? 4 : balanced ? 6 : 8;
    farLimit = low ? 60 : balanced ? 80 : 96;
  }
  root.userData.population = people.length;
  root.userData.roadRoutes = routes.map((r) => ({
    place: r.place,
    kind: r.kind,
    start: [r.x, r.y],
    end: [r.x + r.ux * r.len, r.y + r.uy * r.len],
  }));
  return { update, quality };
}
