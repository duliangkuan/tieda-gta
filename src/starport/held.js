/* Hand-held light toys for Star Harbor. These meshes never drive game hits. */
const PI = Math.PI,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const IDs = ['blaster', 'shield', 'blade', 'frost', 'bow', 'pulse'];
const DURATION = { blaster: 0.23, shield: 0.4, blade: 0.39, frost: 0.62, bow: 0.32, pulse: 0.42 };
const INK = '#23364a',
  WHITE = '#fff0cc',
  GOLD = '#efaa57',
  CYAN = '#70f5da',
  PINK = '#ff8db2',
  BLUE = '#86d9ff';
function geometryWorkshop(T, materials, geometryStore) {
  const unit = {
    box: new T.BoxGeometry(1, 1, 1),
    oval: new T.SphereGeometry(0.5, 12, 8),
    gem: new T.OctahedronGeometry(0.5),
    tube: new T.CylinderGeometry(0.5, 0.5, 1, 8),
    ring: new T.TorusGeometry(0.44, 0.06, 6, 30),
  };
  const mat4 = new T.Matrix4(),
    nmat = new T.Matrix3(),
    vec = new T.Vector3(),
    nor = new T.Vector3(),
    color = new T.Color(),
    axis = new T.Vector3(0, 1, 0);
  const quat = new T.Quaternion(),
    scale = new T.Vector3(),
    point = new T.Vector3(),
    rot = new T.Euler();
  function branch() {
    const bins = {};
    const bin = (type) => bins[type] || (bins[type] = { p: [], n: [], c: [], idx: [] });
    function vertex(row, p, n, c) {
      row.p.push(p.x, p.y, p.z);
      row.n.push(n.x, n.y, n.z);
      row.c.push(c.r, c.g, c.b);
    }
    function bake(kind, pos, sz, rotation, ink, type = 'solid') {
      const row = bin(type),
        g = unit[kind],
        base = row.p.length / 3,
        c = color.set(ink);
      point.fromArray(pos);
      scale.fromArray(sz);
      if (rotation?.isQuaternion) quat.copy(rotation);
      else quat.setFromEuler(rot.set(...(rotation || [0, 0, 0]), 'YXZ'));
      mat4.compose(point, quat, scale);
      nmat.getNormalMatrix(mat4);
      const pp = g.attributes.position,
        nn = g.attributes.normal;
      for (let i = 0; i < pp.count; i++)
        vertex(
          row,
          vec.fromBufferAttribute(pp, i).applyMatrix4(mat4),
          nor.fromBufferAttribute(nn, i).applyNormalMatrix(nmat),
          c
        );
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) row.idx.push(base + g.index.getX(i));
      } else for (let i = 0; i < pp.count; i++) row.idx.push(base + i);
    }
    function rod(a, b, width, ink, type = 'solid') {
      const av = new T.Vector3(...a),
        bv = new T.Vector3(...b),
        dir = bv.clone().sub(av);
      const len = dir.length();
      if (len < 0.001) return;
      bake(
        'tube',
        av.lerp(bv, 0.5).toArray(),
        [width, len, width],
        new T.Quaternion().setFromUnitVectors(axis, dir.divideScalar(len)),
        ink,
        type
      );
    }
    function face(points, ink, type = 'solid') {
      const row = bin(type),
        base = row.p.length / 3,
        p = points.map((v) => new T.Vector3(...v)),
        nn = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
      color.set(ink);
      for (const v of p) vertex(row, v, nn, color);
      for (let i = 1; i < p.length - 1; i++) row.idx.push(base, base + i, base + i + 1);
    }
    function line(points, width, ink, type = 'glow') {
      for (let i = 0; i < points.length - 1; i++) rod(points[i], points[i + 1], width, ink, type);
    }
    function addTo(target) {
      for (const [type, v] of Object.entries(bins)) {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(v.p, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(v.n, 3));
        geo.setAttribute('color', new T.Float32BufferAttribute(v.c, 3));
        geo.setIndex(v.idx);
        geo.computeBoundingSphere();
        const mesh = new T.Mesh(geo, materials[type]);
        mesh.castShadow = false;
        mesh.receiveShadow = type === 'solid';
        target.add(mesh);
        geometryStore.push(geo);
      }
      return target;
    }
    const gem = (p, s, ink, type = 'glow') => bake('gem', p, s, null, ink, type);
    const block = (p, s, ink, r = null, type = 'solid') => bake('box', p, s, r, ink, type);
    const ring = (p, s, r, ink, type = 'glow') => bake('ring', p, s, r, ink, type);
    return { bake, rod, face, line, addTo, gem, block, ring };
  }
  return {
    branch,
    finish() {
      for (const g of Object.values(unit)) g.dispose();
    },
  };
}
function modelToy(T, work, id) {
  const root = new T.Group();
  root.name = '手持 ' + id;
  const b = work.branch(),
    fx = work.branch(),
    dynamic = new T.Group();
  dynamic.name = '脉冲光芯';
  const accent = {
    blaster: CYAN,
    shield: BLUE,
    blade: '#b9ff73',
    frost: '#cab6ff',
    bow: '#ffbf5c',
    pulse: '#ff81bd',
  }[id];
  const handle = (from, to, ink = INK) => {
    b.rod(from, to, 0.094, ink);
    for (let i = 1; i <= 3; i++) {
      const a = from.map((v, j) => v + ((to[j] - v) * i) / 5),
        e = from.map((v, j) => v + (to[j] - v) * (i / 5 + 0.04));
      b.rod(a, e, 0.098, '#657781');
    }
  };
  if (id === 'blaster') {
    // A luminous floating prism inside an open, horseshoe-shaped game cartridge.
    handle([0, -0.115, 0.057], [0, 0.134, -0.015]);
    b.block([0, 0.121, -0.052], [0.18, 0.14, 0.24], WHITE, [0.13, 0, 0]);
    b.block([0, 0.211, -0.088], [0.158, 0.078, 0.25], INK);
    b.gem([0, 0.196, -0.22], [0.15, 0.15, 0.22], CYAN);
    for (const s of [-1, 1]) {
      const a = [
        [s * 0.062, 0.145, 0.01],
        [s * 0.126, 0.147, -0.14],
        [s * 0.14, 0.172, -0.34],
        [s * 0.064, 0.218, -0.48],
      ];
      b.line(a, 0.071, '#3e8792', 'solid');
      b.line(
        a.map((v) => [v[0] * 1.06, v[1] + 0.028, v[2]]),
        0.022,
        CYAN
      );
      b.gem([s * 0.1, 0.187, -0.115], [0.085, 0.089, 0.12], WHITE, 'solid');
    }
    b.ring([0, 0.192, -0.42], [0.22, 0.22, 0.17], [0, 0, 0.3], GOLD);
    fx.gem([0, 0, 0], [0.09, 0.09, 0.17], '#c9fff0');
    dynamic.position.set(0, 0.19, -0.465);
  } else if (id === 'shield') {
    handle([0, -0.11, 0.03], [0.03, 0.12, -0.015]);
    b.rod([0, 0.055, 0], [0.09, 0.11, -0.103], 0.084, INK);
    const outline = [
      [0.05, 0.48, -0.15],
      [0.37, 0.32, -0.16],
      [0.4, 0.04, -0.18],
      [0.28, -0.22, -0.15],
      [0.04, -0.39, -0.11],
      [-0.21, -0.22, -0.14],
      [-0.27, 0.05, -0.17],
      [-0.22, 0.31, -0.16],
      [0.05, 0.48, -0.15],
    ];
    const core = [0.055, 0.095, -0.231];
    for (let k = 0; k < outline.length - 1; k++)
      b.face([outline[k], outline[k + 1], core], k % 2 ? '#4d9bcc' : '#71d2e2', 'glass');
    b.line(outline, 0.066, '#376783', 'solid');
    b.line(
      outline.map((v) => [v[0], v[1], v[2] + 0.036]),
      0.029,
      BLUE
    );
    for (const s of [-1, 1])
      b.line(
        [
          [0.05, 0.37, -0.111],
          [0.05 + s * 0.191, 0.229, -0.116],
          [0.05 + s * 0.214, -0.07, -0.113],
          [0.05 + s * 0.064, -0.246, -0.083],
        ],
        0.023,
        '#adf4ff'
      );
    const diamond = [
      [0.055, 0.25, -0.087],
      [0.169, 0.075, -0.087],
      [0.055, -0.085, -0.087],
      [-0.055, 0.075, -0.087],
      [0.055, 0.25, -0.087],
    ];
    b.line(diamond, 0.04, WHITE);
    b.gem([0.055, 0.075, -0.106], [0.116, 0.141, 0.07], CYAN);
    fx.ring([0, 0, 0], [0.29, 0.37, 0.14], [0, 0, PI * 0.25], BLUE);
    dynamic.position.set(0.055, 0.075, -0.093);
  } else if (id === 'blade') {
    handle([-0.028, -0.153, 0.05], [0.064, 0.103, -0.03]);
    b.line(
      [
        [-0.105, 0.115, -0.016],
        [0.023, 0.163, -0.033],
        [0.18, 0.12, -0.042],
      ],
      0.066,
      GOLD,
      'solid'
    );
    const a = [0.012, 0.135, -0.04],
      c = [0.174, 0.19, -0.038],
      d = [0.331, 0.47, -0.073],
      e = [0.382, 0.82, -0.115],
      f = [0.137, 0.56, -0.058],
      mid = [0.183, 0.428, -0.139];
    for (const [u, v, col] of [
      [a, c, '#79c981'],
      [c, d, '#649d7f'],
      [d, e, '#c4fba3'],
      [e, f, '#bfff75'],
      [f, a, '#9adb8b'],
    ])
      b.face([u, v, mid], col);
    b.line([a, f, e, d, c], 0.02, accent);
    b.line([a, mid, e], 0.024, '#efffc8');
    b.gem([0.046, 0.07, -0.044], [0.091, 0.14, 0.079], '#cde89f');
    fx.gem([0, 0, 0], [0.055, 0.13, 0.055], '#f0ffd0');
    dynamic.position.set(0.382, 0.81, -0.112);
  } else if (id === 'frost') {
    handle([-0.072, -0.18, 0.047], [0.16, 0.451, -0.075]);
    b.rod([0.109, 0.291, -0.033], [0.174, 0.5, -0.094], 0.075, WHITE);
    b.block([0.207, 0.508, -0.08], [0.55, 0.238, 0.263], '#5e6ba1', [0.04, 0.08, -0.25]);
    b.ring([0.211, 0.508, 0.056], [0.252, 0.252, 0.17], [0, 0, 0.785], accent);
    for (const s of [-1, 1]) {
      const cx = 0.207 + s * 0.278,
        yy = 0.505 - s * 0.07;
      b.gem([cx, yy, -0.08], [0.244, 0.354, 0.315], s > 0 ? '#b2d6ec' : '#9faae4', 'solid');
      b.line(
        [
          [cx, yy + 0.167, -0.08],
          [cx + s * 0.111, yy, -0.08],
          [cx, yy - 0.166, -0.08],
        ],
        0.031,
        '#e0ebff'
      );
      b.gem([cx + s * 0.042, yy + 0.18, -0.06], [0.095, 0.155, 0.118], accent);
    }
    fx.gem([0, 0, 0], [0.108, 0.156, 0.1], WHITE);
    dynamic.position.set(0.212, 0.51, 0.09);
  } else if (id === 'bow') {
    handle([-0.025, -0.134, 0], [0.021, 0.141, 0]);
    for (const s of [-1, 1]) {
      const pts = [
        [0, s * 0.095, -0.036],
        [0.15, s * 0.257, -0.114],
        [0.25, s * 0.414, -0.14],
        [0.195, s * 0.56, -0.052],
        [0.072, s * 0.662, 0.064],
      ];
      b.line(pts, 0.074, '#a76148', 'solid');
      b.line(
        pts.map((v) => [v[0] + 0.027, v[1], v[2] + 0.02]),
        0.029,
        accent
      );
      b.gem(pts[3], [0.101, 0.143, 0.08], GOLD, 'solid');
      b.gem(pts[4], [0.083, 0.106, 0.08], WHITE);
    }
    b.ring([-0.002, 0.008, -0.04], [0.14, 0.14, 0.09], [0, 0, 0.43], GOLD);
    fx.rod([0.072, -0.662, 0.064], [-0.096, 0, 0.2], 0.022, '#fff3ae', 'glow');
    fx.rod([-0.096, 0, 0.2], [0.072, 0.662, 0.064], 0.022, '#fff3ae', 'glow');
    fx.rod([-0.096, 0, 0.22], [-0.096, 0, -0.52], 0.03, '#ffdc7d', 'glow');
    fx.gem([-0.096, 0, -0.54], [0.09, 0.09, 0.16], '#fffde0');
  } else {
    handle([0.019, -0.135, 0.015], [0.0, 0.134, -0.027]);
    b.rod([-0.21, 0.065, -0.16], [-0.095, 0.145, -0.17], 0.095, INK);
    b.bake('oval', [0, 0.188, -0.16], [0.44, 0.29, 0.45], null, '#655176');
    b.ring([0, 0.185, -0.21], [0.48, 0.35, 0.41], [0, 0, 0.16], '#edb3a6', 'solid');
    b.ring([0, 0.185, 0.064], [0.213, 0.179, 0.067], [0, 0, 0.18], PINK);
    b.gem([0, 0.185, 0.069], [0.081, 0.084, 0.035], '#ffe2cd');
    for (const s of [-1, 1]) {
      b.line(
        [
          [s * 0.153, 0.2, -0.09],
          [s * 0.247, 0.223, -0.283],
          [s * 0.176, 0.276, -0.49],
          [s * 0.099, 0.269, -0.535],
        ],
        0.091,
        '#cf7799',
        'solid'
      );
      b.line(
        [
          [s * 0.22, 0.248, -0.293],
          [s * 0.177, 0.3, -0.483],
          [s * 0.099, 0.293, -0.535],
        ],
        0.026,
        '#ffb2d1'
      );
      b.gem([s * 0.191, 0.176, -0.14], [0.125, 0.2, 0.19], PINK);
    }
    b.ring([0, 0.251, -0.51], [0.246, 0.246, 0.105], [0, 0, 0], WHITE);
    fx.gem([0, 0, 0], [0.185, 0.183, 0.244], '#ff8dcd');
    dynamic.position.set(0, 0.237, -0.387);
  }
  b.addTo(root);
  fx.addTo(dynamic);
  root.add(dynamic);
  root.visible = false;
  return { root, dynamic };
}
export function createHeldGear(T, scene, rig) {
  const foot = rig?.rigs?.foot,
    stage = new T.Group();
  stage.name = '星港飞行员 · 手持装备';
  (foot || scene).add(stage);
  stage.visible = false;
  const materials = {
    solid: new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.54,
      metalness: 0.16,
    }),
    glow: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }),
    glass: new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  };
  const geos = [],
    work = geometryWorkshop(T, materials, geos),
    models = {};
  for (const id of IDs) {
    models[id] = modelToy(T, work, id);
    stage.add(models[id].root);
  }
  work.finish();
  const down = new T.Vector3(0, -1, 0),
    axis = new T.Vector3(),
    guide = new T.Vector3(),
    end = new T.Vector3(),
    elbow = new T.Vector3(),
    part = new T.Vector3(),
    wrist = new T.Vector3();
  const ideal = new T.Vector3(),
    second = new T.Vector3();
  let current = '',
    age = 10,
    ready = 0,
    disposed = false,
    body = null,
    arms = null;
  function bind() {
    if (!foot) return;
    const pilot = foot.getObjectByName('岛屿飞行员');
    if (pilot === body) return;
    body = pilot;
    arms = null;
    if (!pilot) return;
    // courier() adds the torso, then upper arm, forearm, thigh, shin and boot for each side.
    const a = pilot.children;
    if (a[1]?.isMesh && a[2]?.isMesh && a[6]?.isMesh && a[7]?.isMesh)
      arms = [
        { upper: a[1], fore: a[2] },
        { upper: a[6], fore: a[7] },
      ];
  }
  function solve(arm, target, side) {
    const start = arm.upper.position;
    axis.copy(target).sub(start);
    const raw = axis.length();
    if (raw < 0.002) return;
    axis.divideScalar(raw);
    const l1 = 0.271,
      l2 = 0.253,
      d = clamp(raw, 0.04, l1 + l2 - 0.001);
    end.copy(start).addScaledVector(axis, d);
    guide.set(side * 0.81, -0.83, 0.45);
    guide.addScaledVector(axis, -guide.dot(axis)).normalize();
    const h = (d * d + l1 * l1 - l2 * l2) / (2 * d);
    elbow
      .copy(start)
      .addScaledVector(axis, h)
      .addScaledVector(guide, Math.sqrt(Math.max(0, l1 * l1 - h * h)));
    arm.upper.quaternion.setFromUnitVectors(down, part.copy(elbow).sub(start).normalize());
    arm.fore.position.copy(elbow);
    arm.fore.quaternion.setFromUnitVectors(down, part.copy(end).sub(elbow).normalize());
  }
  function select(id) {
    if (id === current) return;
    if (models[current]) models[current].root.visible = false;
    current = id;
    models[id].root.visible = true;
    ready = 0;
  }
  function react(type, item) {
    if (disposed) return;
    const key = typeof item === 'string' ? item : item?.item;
    if (key && models[key]) select(key);
    if (
      type === 'fire' ||
      type === 'use' ||
      type === 'shot' ||
      type === 'parry' ||
      (type === 'guard' && item?.active)
    )
      age = 0;
    if (type === 'equip') ready = 0;
  }
  function update(dt, time, pose, state, active = true) {
    if (disposed) return;
    dt = clamp(Number(dt) || 0, 0, 0.15);
    time = Number(time) || 0;
    const on = !!(active && pose?.mode === 'foot' && models[state?.equipped]);
    stage.visible = on;
    if (!on) {
      age = 10;
      return;
    }
    bind();
    select(state.equipped);
    ready = Math.min(1, ready + dt * 6.5);
    age += dt;
    const { root, dynamic } = models[current],
      u = clamp(age / DURATION[current], 0, 1),
      pulse = Math.sin(u * PI);
    const kick = age < DURATION[current] ? Math.sin(Math.min(1, u * 2.65) * PI * 0.5) * (1 - u) : 0;
    const charge = clamp(Number(state.charge) || 0, 0, 1),
      guard = state.guarding ? 1 : 0;
    let yaw = 0,
      pitch = 0,
      roll = 0;
    const bow = current === 'bow';
    ideal.set(0.312, 1.185 + Math.sin(time * 2.3) * 0.008, -0.309);
    if (current === 'blaster') {
      pitch = 0.14 + kick * 0.32;
      roll = -0.11;
      ideal.z += kick * 0.058;
      ideal.y += kick * 0.028;
    }
    if (current === 'shield') {
      ideal.set(0.33 - 0.095 * guard, 1.155 + 0.13 * guard, -0.205 - 0.115 * guard);
      yaw = -0.5 + 0.34 * guard;
      roll = 0.1 - 0.15 * guard;
      pitch = 0.02 + 0.08 * kick;
    }
    if (current === 'blade') {
      ideal.set(0.335, 1.081, -0.175);
      roll = -0.2 - 0.2 * kick;
      pitch = -0.32 + pulse * 1.04;
      yaw = -0.53 + (u < 1 ? Math.sin(u * PI * 2) * 0.96 : 0);
    }
    if (current === 'frost') {
      ideal.set(0.3, 1.079 + 0.089 * pulse, -0.198);
      roll = -0.11 + 0.39 * kick;
      pitch = -0.4 + (u < 1 ? Math.sin(u * PI * 2) * 0.75 : 0);
      yaw = -0.24;
    }
    if (bow) {
      ideal.set(0.37, 1.265, -0.24 - charge * 0.07);
      roll = -0.17 + 0.07 * charge;
      yaw = -0.34;
      pitch = 0.07 - kick * 0.1;
    }
    if (current === 'pulse') {
      ideal.set(0.308, 1.17, -0.245 + kick * 0.095);
      roll = -0.13;
      pitch = 0.21 + kick * 0.23;
      yaw = -0.085;
    }
    if ((current === 'blaster' || current === 'pulse' || bow) && rig?.getAim) {
      const d = rig.getAim()?.direction;
      if (d) {
        let da = Math.atan2(d.x, -d.z) - (pose.yaw || 0);
        da = Math.atan2(Math.sin(da), Math.cos(da));
        yaw -= clamp(da, -0.65, 0.65) * 0.68;
        pitch += clamp(Math.asin(clamp(d.y, -1, 1)), -0.39, 0.53) * 0.72;
      }
    }
    root.rotation.set(pitch, yaw, roll, 'YXZ');
    root.scale.setScalar(0.88 + 0.12 * ready);
    if (arms) {
      const arm = arms[1];
      solve(arm, ideal, 1);
      wrist.set(0, -0.239, -0.009).applyQuaternion(arm.fore.quaternion).add(arm.fore.position);
      root.position.copy(wrist);
      if (current === 'pulse' || bow) {
        second
          .set(bow ? -0.096 : -0.196, bow ? 0 : 0.073, bow ? 0.15 + charge * 0.14 : -0.16)
          .applyQuaternion(root.quaternion)
          .add(wrist);
        solve(arms[0], second, -1);
      }
    } else {
      root.position.copy(ideal);
    }
    if (!foot) {
      stage.position.set(pose.x || 0, pose.y || 0, pose.z || 0);
      stage.rotation.y = -(pose.yaw || 0);
    }
    const throb = 1 + 0.055 * Math.sin(time * 5 + 0.4);
    if (bow) {
      dynamic.scale.set(1, 1, 1 + 0.5 * charge - 0.16 * kick);
    } else if (current === 'shield') {
      dynamic.scale.setScalar(throb * (1 + 0.25 * guard + 0.18 * kick));
      dynamic.rotation.z = Math.sin(time * 2) * 0.08;
    } else {
      dynamic.scale.setScalar(throb * (1 + kick * 0.76));
      dynamic.rotation.z = time * (current === 'frost' ? 0.8 : 1.65);
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stage.removeFromParent();
    geos.forEach((g) => g.dispose());
    Object.values(materials).forEach((m) => m.dispose());
  }
  return { update, react, dispose };
}
