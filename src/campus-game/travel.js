import { createRoamer } from '../campus/roam.js';
import { createWalker } from '../campus/walk.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (old, target, rate, dt) => old + (target - old) * (1 - Math.exp(-rate * dt));
const finitePoint = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

// The student and roadster are original metre-scale, vertex-coloured models.
// Bake painted pieces belonging to a single moving part into one GPU draw call.
export function makeArt(T) {
  const block = new T.BoxGeometry(1, 1, 1),
    egg = new T.SphereGeometry(1, 12, 9);
  const cylinders = new Map(),
    colours = new Map(),
    zero = new T.Quaternion();
  const matrix = new T.Matrix4(),
    normals = new T.Matrix3(),
    v = new T.Vector3(),
    n = new T.Vector3();
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  const hardware = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.29 });
  const co = (c) => {
    if (!colours.has(c)) colours.set(c, new T.Color(c));
    return colours.get(c);
  };
  const quat = (rx, ry, rz) => new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
  const vec = (p) => new T.Vector3(...p);
  const Y = new T.Vector3(0, 1, 0);
  class Batch {
    constructor() {
      this.pos = [];
      this.nor = [];
      this.col = [];
    }
    geom(g, at, sc, c, rot = zero) {
      matrix.compose(vec(at), rot, vec(sc));
      normals.getNormalMatrix(matrix);
      const p = g.attributes.position,
        ng = g.attributes.normal,
        rgb = co(c);
      const count = g.index ? g.index.count : p.count;
      for (let i = 0; i < count; i++) {
        const j = g.index ? g.index.getX(i) : i;
        v.fromBufferAttribute(p, j).applyMatrix4(matrix);
        n.fromBufferAttribute(ng, j).applyMatrix3(normals).normalize();
        this.pos.push(v.x, v.y, v.z);
        this.nor.push(n.x, n.y, n.z);
        this.col.push(rgb.r, rgb.g, rgb.b);
      }
    }
    box(x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) {
      this.geom(block, [x, y, z], [w, h, d], c, quat(rx, ry, rz));
    }
    oval(x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) {
      this.geom(egg, [x, y, z], [w, h, d], c, quat(rx, ry, rz));
    }
    tube(a, b, r, c, rb = r, sides = 8) {
      const va = vec(a),
        vb = vec(b),
        direction = vb.clone().sub(va),
        len = direction.length();
      if (len < 0.00001) return;
      const key = [r, rb, sides].join(':');
      if (!cylinders.has(key)) cylinders.set(key, new T.CylinderGeometry(rb, r, 1, sides));
      this.geom(
        cylinders.get(key),
        va.add(vb).multiplyScalar(0.5).toArray(),
        [1, len, 1],
        c,
        new T.Quaternion().setFromUnitVectors(Y, direction.normalize())
      );
    }
    beam(a, b, w, d, c) {
      const va = vec(a),
        vb = vec(b),
        direction = vb.clone().sub(va),
        len = direction.length();
      if (len < 0.00001) return;
      this.geom(
        block,
        va.add(vb).multiplyScalar(0.5).toArray(),
        [w, len, d],
        c,
        new T.Quaternion().setFromUnitVectors(Y, direction.normalize())
      );
    }
    tri(a, b, c, ink, out) {
      const va = vec(a),
        nn = vec(b).sub(va).cross(vec(c).sub(va));
      if (nn.lengthSq() < 1e-15) return;
      nn.normalize();
      if (out && nn.dot(vec(out)) < 0) {
        [b, c] = [c, b];
        nn.negate();
      }
      const k = co(ink);
      this.pos.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) {
        this.nor.push(nn.x, nn.y, nn.z);
        this.col.push(k.r, k.g, k.b);
      }
    }
    quad(a, b, c, d, ink, out) {
      this.tri(a, b, c, ink, out);
      this.tri(a, c, d, ink, out);
    }
    loft(rows, c, N = 12) {
      const rings = rows.map(([y, rx, rz, x = 0, z = 0]) =>
        Array.from({ length: N }, (_, i) => {
          const a = ((i + 0.5) * TAU) / N;
          return [x + rx * Math.sin(a), y, z + rz * Math.cos(a)];
        })
      );
      for (let j = 0; j < rows.length - 1; j++)
        for (let i = 0; i < N; i++) {
          const k = (i + 1) % N,
            a = ((i + 1) * TAU) / N;
          this.quad(rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i], c, [
            Math.sin(a),
            0,
            Math.cos(a),
          ]);
        }
      for (const j of [0, rings.length - 1])
        for (let i = 0; i < N; i++)
          this.tri([rows[j][3] || 0, rows[j][0], rows[j][4] || 0], rings[j][i], rings[j][(i + 1) % N], c, [
            0,
            j ? 1 : -1,
            0,
          ]);
    }
    mesh(mat = material) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
      g.computeBoundingSphere();
      const m = new T.Mesh(g, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    }
  }
  return { Batch, material, hardware };
}

function student(T, art) {
  const { Batch } = art,
    p = new T.Group();
  p.name = '学生摄影者';
  const torsoGroup = new T.Group();
  p.add(torsoGroup);
  const ochre = 0xca8443,
    lit = 0xe2a465,
    cream = 0xe8dcc2,
    denim = 0x344850,
    skin = 0xc38e71,
    hair = 0x322d30;
  const body = new Batch();
  body.loft(
    [
      [-0.057, 0.153, 0.112],
      [0.014, 0.168, 0.123],
      [0.13, 0.15, 0.116],
    ],
    denim
  );
  body.loft(
    [
      [0.071, 0.175, 0.129],
      [0.109, 0.184, 0.13],
      [0.33, 0.184, 0.133],
      [0.44, 0.211, 0.14],
      [0.493, 0.216, 0.133],
      [0.531, 0.17, 0.106],
      [0.543, 0.092, 0.082],
    ],
    ochre
  );
  body.loft(
    [
      [0.07, 0.177, 0.13],
      [0.096, 0.181, 0.134],
    ],
    0xb77543
  );
  body.quad(
    [-0.18, 0.438, 0.076],
    [0.18, 0.438, 0.076],
    [0.15, 0.503, 0.089],
    [-0.15, 0.503, 0.089],
    0xdb9e60,
    [0, 0.25, 1]
  );
  body.oval(0, 0.503, 0.082, 0.159, 0.078, 0.103, cream, 0.1);
  body.oval(0, 0.555, 0.067, 0.102, 0.042, 0.074, 0xc4b99c);
  body.loft(
    [
      [0.512, 0.07, 0.067],
      [0.602, 0.068, 0.067],
      [0.62, 0.056, 0.06],
    ],
    skin
  );
  // White tee visible between the folded ochre collar panels.
  body.tri([-0.065, 0.523, -0.099], [0, 0.309, -0.14], [0.065, 0.523, -0.099], cream, [0, 0, -1]);
  for (const s of [-1, 1]) {
    body.tri(
      [s * 0.052, 0.536, -0.085],
      [s * 0.119, 0.49, -0.113],
      [s * 0.044, 0.416, -0.143],
      lit,
      [0, 0.1, -1]
    );
    body.beam([s * 0.1, 0.157, -0.108], [s * 0.143, 0.202, -0.093], 0.011, 0.014, 0x986738);
  }
  body.beam([0, 0.104, -0.132], [0, 0.307, -0.139], 0.014, 0.008, 0x886347);
  // Technical camera sling and the rear teal pouch, visible in the chase view.
  body.beam([-0.154, 0.496, 0.103], [0.116, 0.139, 0.126], 0.049, 0.023, 0x334446);
  body.beam([-0.151, 0.503, -0.091], [0.133, 0.139, -0.101], 0.043, 0.018, 0x394a48);
  body.beam([-0.078, 0.391, 0.141], [-0.046, 0.355, 0.144], 0.055, 0.029, 0xaf9b70);
  body.box(0.119, 0.156, 0.129, 0.214, 0.202, 0.111, 0x366967, 0.02, -0.18, -0.14);
  body.box(0.119, 0.192, 0.182, 0.217, 0.094, 0.029, 0x598780, 0.04, -0.18, -0.14);
  body.box(0.137, 0.147, 0.198, 0.044, 0.035, 0.012, 0xd7b576, 0, -0.18, -0.14);
  // Small chrome rangefinder: a separate top plate, viewfinder and lens.
  body.box(0.017, 0.307, -0.149, 0.211, 0.125, 0.083, 0x303c40, 0.015, 0.06, -0.08);
  body.box(0.017, 0.359, -0.149, 0.214, 0.035, 0.086, 0xa8b0a6, 0.015, 0.06, -0.08);
  body.tube([0.043, 0.301, -0.174], [0.043, 0.301, -0.222], 0.051, 0x242d34, 0.05, 14);
  body.tube([0.043, 0.301, -0.223], [0.043, 0.301, -0.228], 0.038, 0x405e68, 0.035, 14);
  body.box(-0.051, 0.343, -0.192, 0.034, 0.022, 0.008, 0x587581);
  const head = new Batch();
  head.loft(
    [
      [0.575, 0.052, 0.066, 0, -0.022],
      [0.607, 0.081, 0.084, 0, -0.018],
      [0.66, 0.099, 0.098, 0, -0.009],
      [0.739, 0.104, 0.105],
      [0.789, 0.089, 0.09],
      [0.817, 0.049, 0.056],
    ],
    skin,
    14
  );
  for (const s of [-1, 1]) {
    head.oval(s * 0.097, 0.685, 0.003, 0.02, 0.029, 0.021, skin);
    head.oval(s * 0.043, 0.7, -0.102, 0.012, 0.008, 0.005, 0x392e2c);
    head.box(s * 0.046, 0.717, -0.098, 0.036, 0.006, 0.007, hair, 0, s * 0.12, s * 0.035);
  }
  head.oval(0, 0.673, -0.107, 0.017, 0.022, 0.021, 0xb87d62);
  head.box(0.002, 0.632, -0.098, 0.039, 0.005, 0.006, 0x8b5c53);
  head.loft(
    [
      [0.713, 0.105, 0.099, 0, 0.011],
      [0.752, 0.113, 0.107, 0, 0.008],
      [0.809, 0.092, 0.096],
      [0.847, 0.05, 0.06],
    ],
    hair,
    14
  );
  head.oval(0.006, 0.718, 0.062, 0.089, 0.087, 0.066, hair);
  head.oval(-0.044, 0.785, -0.046, 0.074, 0.041, 0.074, 0x413333, -0.2, -0.28, -0.21);
  head.oval(0.048, 0.786, -0.05, 0.069, 0.048, 0.064, hair, 0.05, 0.34, 0.18);
  head.oval(0.08, 0.741, -0.013, 0.035, 0.054, 0.042, hair);
  head.oval(-0.057, 0.799, -0.077, 0.052, 0.021, 0.038, 0x503c35, -0.18);
  const face = head.mesh(),
    neck = new T.Group();
  face.position.y = -0.55;
  neck.position.y = 0.55;
  neck.add(face);
  torsoGroup.add(body.mesh(), neck);
  const limbs = [];
  for (const s of [-1, 1]) {
    const upper = new Batch(),
      fore = new Batch(),
      thigh = new Batch(),
      calf = new Batch(),
      shoe = new Batch();
    upper.loft(
      [
        [-0.285, 0.051, 0.055],
        [-0.231, 0.065, 0.064],
        [-0.108, 0.074, 0.072],
        [0.018, 0.068, 0.067],
      ],
      ochre
    );
    upper.loft(
      [
        [-0.284, 0.058, 0.061],
        [-0.247, 0.064, 0.067],
      ],
      cream
    );
    fore.loft(
      [
        [-0.223, 0.033, 0.034],
        [-0.179, 0.043, 0.04],
        [-0.087, 0.048, 0.045],
        [0.008, 0.045, 0.046],
      ],
      skin
    );
    fore.oval(0, -0.246, -0.001, 0.033, 0.045, 0.035, skin);
    if (s < 0)
      fore.loft(
        [
          [-0.213, 0.036, 0.039],
          [-0.195, 0.038, 0.04],
        ],
        0x354b4c,
        10
      );
    thigh.loft(
      [
        [-0.438, 0.062, 0.068],
        [-0.31, 0.075, 0.087],
        [-0.12, 0.089, 0.102],
        [0.031, 0.081, 0.087],
      ],
      denim
    );
    calf.loft(
      [
        [-0.41, 0.047, 0.053],
        [-0.3, 0.053, 0.064],
        [-0.13, 0.068, 0.074],
        [0.014, 0.062, 0.066],
      ],
      denim
    );
    calf.loft(
      [
        [-0.418, 0.05, 0.055],
        [-0.392, 0.053, 0.058],
      ],
      0x52676a
    );
    shoe.oval(0, -0.034, -0.046, 0.067, 0.058, 0.137, 0xd6cfb4, -0.07);
    shoe.oval(0, -0.072, -0.046, 0.069, 0.029, 0.14, 0x9e8359);
    shoe.oval(0, -0.001, 0.027, 0.054, 0.054, 0.07, 0xecddbb);
    for (let j = 0; j < 3; j++) shoe.box(0, 0.016, -0.056 - j * 0.031, 0.074, 0.008, 0.01, 0x8b927e, 0.13);
    const entries = [upper, fore, thigh, calf, shoe].map((b) => b.mesh());
    p.add(...entries);
    limbs.push({
      s,
      arm: entries[0],
      fore: entries[1],
      thigh: entries[2],
      calf: entries[3],
      shoe: entries[4],
    });
  }
  const down = new T.Vector3(0, -1, 0),
    axis = new T.Vector3(),
    out = new T.Vector3(),
    mid = new T.Vector3(),
    tip = new T.Vector3(),
    dir = new T.Vector3();
  const hip = new T.Vector3(),
    shoulder = new T.Vector3(),
    foot = new T.Vector3(),
    hand = new T.Vector3(),
    kneePole = new T.Vector3(),
    elbowPole = new T.Vector3();
  function segment(mesh, a, b) {
    mesh.position.copy(a);
    dir.copy(b).sub(a).normalize();
    mesh.quaternion.setFromUnitVectors(down, dir);
  }
  function chain(meshA, meshB, a, b, pole, l1, l2) {
    axis.copy(b).sub(a);
    const raw = axis.length(),
      d = clamp(raw, 0.05, l1 + l2 - 0.00025);
    axis.multiplyScalar(1 / (raw || 1));
    tip.copy(a).addScaledVector(axis, d);
    out.copy(pole).addScaledVector(axis, -axis.dot(pole)).normalize();
    const along = (d * d + l1 * l1 - l2 * l2) / (2 * d),
      bend = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    mid.copy(a).addScaledVector(axis, along).addScaledVector(out, bend);
    segment(meshA, a, mid);
    segment(meshB, mid, tip);
  }
  function animate(walk, ride, phase, crank, time, steer) {
    const bob = 0.027 * Math.abs(Math.cos(phase)) * walk * (1 - ride);
    const hy = 0.895 + 0.109 * ride + bob,
      hz = 0.033 + 0.206 * ride,
      lean = -0.032 - 0.685 * ride;
    neck.rotation.x = 0.53 * ride;
    torsoGroup.position.set(0, hy, hz);
    torsoGroup.rotation.set(
      lean,
      Math.sin(phase) * walk * 0.046 * (1 - ride),
      -0.011 * Math.sin(phase) * walk
    );
    for (const l of limbs) {
      const s = l.s,
        a = phase + (s < 0 ? Math.PI : 0),
        b = crank + (s < 0 ? Math.PI : 0);
      hip.set(s * 0.095, hy, hz);
      const walkY = 0.102 + Math.max(0, -Math.cos(a)) * 0.185 * walk;
      const walkZ = 0.002 + Math.sin(a) * (0.35 * walk);
      const rideY = 0.4 + Math.cos(b) * 0.171 + 0.087,
        rideZ = 0.09 + Math.sin(b) * 0.171 + 0.051;
      foot.set(
        s * (0.102 + 0.064 * ride),
        walkY * (1 - ride) + rideY * ride,
        walkZ * (1 - ride) + rideZ * ride
      );
      kneePole.set(s * 0.07, 0, -1);
      chain(l.thigh, l.calf, hip, foot, kneePole, 0.43, 0.42);
      l.shoe.position.copy(foot);
      l.shoe.rotation.set(Math.cos(a) * 0.21 * walk * (1 - ride) - 0.08 * ride, 0, 0);
      shoulder
        .set(s * 0.198, 0.459, 0.003)
        .applyEuler(torsoGroup.rotation)
        .add(torsoGroup.position);
      const walkHand = [
        s * 0.224,
        hy - 0.02 + 0.02 * Math.sin(time * 2 + s),
        hz - 0.035 - Math.sin(a) * 0.198 * walk,
      ];
      const handleX = s * 0.251 * Math.cos(steer) - 0.211 * Math.sin(steer),
        handleZ = -0.675 + 0.211 * Math.cos(steer) + s * 0.251 * Math.sin(steer);
      hand.set(
        walkHand[0] * (1 - ride) + handleX * ride,
        walkHand[1] * (1 - ride) + 1.042 * ride,
        walkHand[2] * (1 - ride) + handleZ * ride
      );
      elbowPole.set(s * 0.35, -0.18, 1);
      chain(l.arm, l.fore, shoulder, hand, elbowPole, 0.27, 0.256);
    }
  }
  animate(0, 0, 0, 0, 0, 0);
  return { root: p, animate };
}

function bicycle(T, art) {
  const { Batch, hardware } = art,
    root = new T.Group(),
    fork = new T.Group();
  root.name = '海松色校园自行车';
  const teal = 0x397c79,
    mint = 0x60a39a,
    dark = 0x364348,
    metal = 0xaab5af,
    leather = 0x764936;
  const b = new Batch(),
    f = new Batch(),
    tyre = new Batch(),
    cr = new Batch();
  const radius = 0.335;
  const frontZ = -0.675,
    rearZ = 0.704;
  // Both wheels share the same baked rim, crossed spokes, hub, tread and reflectors.
  for (let i = 0; i < 32; i++) {
    const a = (TAU * i) / 32,
      c = (TAU * (i + 1)) / 32;
    const pt = (t, r, x) => [x, r * Math.cos(t), r * Math.sin(t)];
    const profile = [
      [-0.02, 0.282, 0x899b9d],
      [-0.022, 0.3, 0x252e32],
      [-0.021, 0.32, 0x404247],
      [-0.012, radius, 0x343b3e],
      [0.012, radius, 0x3a4144],
      [0.021, 0.322, 0x34393e],
      [0.022, 0.303, 0xc5bc9e],
      [0.02, 0.299, 0x364247],
      [0.018, 0.281, 0xb8c2ba],
      [-0.02, 0.282, 0x829097],
    ];
    for (let j = 0; j < profile.length - 1; j++) {
      const [x, r, col] = profile[j],
        [xx, rr] = profile[j + 1],
        mid = (a + c) / 2;
      tyre.quad(pt(a, r, x), pt(c, r, x), pt(c, rr, xx), pt(a, rr, xx), col, [
        r > rr ? 0.8 : r < rr ? -0.8 : 0,
        Math.cos(mid) * 0.4,
        Math.sin(mid) * 0.4,
      ]);
    }
    const side = i % 2 ? 1 : -1;
    tyre.tube(pt(a, 0.03, side * 0.032), pt(a + side * 0.28, 0.28, side * 0.012), 0.0034, metal, 0.0026, 4);
    if (i % 16 === 1)
      tyre.tube(pt(a, 0.19, side * 0.014), pt(a, 0.238, side * 0.014), 0.009, 0xeab96a, 0.009, 6);
  }
  tyre.tube([-0.055, 0, 0], [0.055, 0, 0], 0.036, metal, 0.036, 10);
  const rearWheel = tyre.mesh(hardware),
    frontWheel = rearWheel.clone();
  rearWheel.position.set(0, radius + 0.009, rearZ);
  // Frame geometry with a dropped top tube, steel mudguards and a light rear carrier.
  const crankC = [0, 0.4, 0.09],
    headA = [0, 0.655, -0.472],
    headB = [0, 0.875, -0.545],
    seat = [0, 0.813, 0.249];
  b.tube(crankC, seat, 0.032, teal, 0.036);
  b.tube(crankC, headA, 0.04, teal, 0.043);
  b.tube([0, 0.695, 0.206], [0, 0.57, -0.025], 0.027, mint, 0.029);
  b.tube([0, 0.57, -0.025], headA, 0.031, mint, 0.032);
  b.tube(headA, headB, 0.045, teal, 0.045, 12);
  b.tube([0, 0.78, 0.24], [0, 0.954, 0.291], 0.021, metal, 0.021, 10);
  b.oval(0, 0.963, 0.269, 0.096, 0.047, 0.14, leather, 0.08);
  b.oval(0, 0.953, 0.155, 0.051, 0.031, 0.102, leather, 0.12);
  for (const s of [-1, 1]) {
    b.tube([s * 0.055, 0.348, rearZ], crankC, 0.014, teal, 0.021);
    b.tube([s * 0.055, 0.351, rearZ], seat, 0.016, teal, 0.018);
    b.tube([s * 0.063, 0.36, rearZ], [s * 0.087, 0.749, 0.667], 0.01, metal);
    b.tube([s * 0.087, 0.749, 0.532], [s * 0.087, 0.749, 0.88], 0.011, metal);
    b.tube([s * 0.085, 0.747, 0.54], [s * 0.038, 0.78, 0.34], 0.009, metal);
  }
  for (let z = 0.55; z < 0.9; z += 0.075) b.tube([-0.087, 0.749, z], [0.087, 0.749, z], 0.008, metal);
  function mudguard(batch, cz, cy, a0, a1) {
    for (let i = 0; i < 13; i++) {
      const t = a0 + ((a1 - a0) * i) / 13,
        k = a0 + ((a1 - a0) * (i + 1)) / 13;
      const pt = (x, q) => [x, cy + 0.364 * Math.cos(q), cz + 0.364 * Math.sin(q)];
      batch.quad(pt(-0.032, t), pt(0.032, t), pt(0.032, k), pt(-0.032, k), 0x84a39b, [
        0,
        Math.cos((t + k) / 2),
        Math.sin((t + k) / 2),
      ]);
    }
  }
  mudguard(b, rearZ, 0.344, -1.35, 1.73);
  b.box(0, 0.704, 0.896, 0.063, 0.046, 0.032, 0xb34d41, 0.2);
  b.tube([0.085, 0.42, 0.087], [0.085, 0.385, 0.65], 0.021, 0x657b77, 0.013);
  b.tube([0.088, 0.4, 0.09], [0.088, 0.348, 0.71], 0.007, 0x333c3d);
  b.tube([0, 0.61, -0.35], [0, 0.5, -0.19], 0.021, 0xdcb977, 0.029);
  for (const z of [-0.35, -0.31]) b.box(0, 0.615, z, 0.082, 0.027, 0.035, 0xe0d8b3, 0.98);
  fork.position.set(0, 0, frontZ);
  root.add(rearWheel, b.mesh(hardware), fork);
  frontWheel.position.set(0, radius + 0.009, 0);
  fork.add(frontWheel);
  for (const s of [-1, 1]) f.tube([s * 0.053, 0.349, 0], [s * 0.023, 0.697, 0.149], 0.015, mint, 0.025, 9);
  f.tube([0, 0.855, 0.138], [0, 1.003, 0.117], 0.019, metal);
  f.tube([0, 1.004, 0.117], [0, 1.024, 0.1], 0.023, metal);
  for (const s of [-1, 1]) {
    f.tube([0, 1.024, 0.1], [s * 0.169, 1.037, 0.121], 0.014, metal);
    f.tube([s * 0.169, 1.037, 0.121], [s * 0.214, 1.044, 0.181], 0.013, metal);
    f.tube([s * 0.209, 1.043, 0.176], [s * 0.267, 1.042, 0.23], 0.021, leather, 0.021, 10);
    f.tube([s * 0.192, 1.031, 0.159], [s * 0.246, 0.995, 0.136], 0.007, dark);
  }
  f.oval(-0.142, 1.063, 0.119, 0.022, 0.025, 0.022, 0xd5b76e);
  f.tube([0, 0.803, 0.127], [0, 0.797, 0.04], 0.029, dark);
  f.oval(0, 0.798, 0.009, 0.044, 0.047, 0.039, metal);
  f.box(0, 0.798, -0.02, 0.053, 0.044, 0.012, 0xf2dca8);
  // The squared rack carries a low open wire basket; its handlebar stays readable.
  const corners = [
    [-0.15, -0.275],
    [0.15, -0.275],
    [0.15, 0.0],
    [-0.15, 0.0],
  ];
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      c = corners[(i + 1) % 4];
    for (const y of [0.723, 0.847]) f.tube([a[0], y, a[1]], [c[0], y, c[1]], 0.0065, metal);
    for (let k = 0; k < 4; k++) {
      const q = k / 4,
        x = a[0] + (c[0] - a[0]) * q,
        z = a[1] + (c[1] - a[1]) * q;
      f.tube([x, 0.722, z], [x, 0.846, z], 0.0045, metal, 0.0045, 5);
    }
  }
  f.box(0, 0.717, -0.137, 0.302, 0.015, 0.275, 0x78908c);
  for (const s of [-1, 1]) f.tube([s * 0.055, 0.354, 0], [s * 0.134, 0.709, -0.151], 0.008, metal);
  mudguard(f, 0, 0.344, -1.28, 1.43);
  fork.add(f.mesh(hardware));
  const crank = new T.Group();
  crank.position.set(0, crankC[1], crankC[2]);
  root.add(crank);
  cr.tube([0.06, 0, 0], [0.091, 0, 0], 0.108, 0x778985, 0.108, 16);
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    cr.box(0.095, Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.01, 0.027, 0.032, 0x475950, a);
  }
  const pedals = [];
  for (const s of [-1, 1]) {
    cr.tube([s * 0.105, 0, 0], [s * 0.131, s * 0.171, 0], 0.014, metal, 0.013);
    const ped = new T.Mesh(
      new T.BoxGeometry(0.094, 0.024, 0.072),
      new T.MeshStandardMaterial({ color: 0x3f4949, roughness: 0.8 })
    );
    ped.castShadow = true;
    root.add(ped);
    pedals.push({ s, ped });
  }
  crank.add(cr.mesh(hardware));
  function animate(spin, angle, turn) {
    rearWheel.rotation.x = frontWheel.rotation.x = -spin;
    fork.rotation.y = -turn;
    crank.rotation.x = angle;
    for (const { s, ped } of pedals)
      ped.position.set(
        s * 0.166,
        crankC[1] + s * Math.cos(angle) * 0.171,
        crankC[2] + s * Math.sin(angle) * 0.171
      );
  }
  return { root, animate };
}

function contactShadow(T) {
  const size = 48,
    bytes = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 - 1,
        y = ((j + 0.5) / size) * 2 - 1,
        r = Math.sqrt(x * x + y * y),
        o = (j * size + i) * 4;
      bytes[o] = 37;
      bytes[o + 1] = 45;
      bytes[o + 2] = 51;
      bytes[o + 3] = Math.round(116 * Math.pow(Math.max(0, 1 - r * r), 2.0));
    }
  const tex = new T.DataTexture(bytes, size, size);
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  const mat = new T.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const plane = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.renderOrder = 1;
  return plane;
}

export function landmarkObstacles(model) {
  const shapes = [];
  const put = (rings, height) => shapes.push({ rings, height, uid: null });
  for (const b of model.buildings)
    for (const ring of b.portalColumnFootprints || [])
      if (ring.length > 2) put([ring], b.throughPortal?.height_m || 10);
  const gate = model.site?.find((f) => f.name === '校南门' && finitePoint(f.coords));
  if (gate) {
    const theta = ((gate.outward_bearing_deg ?? 189.27) * Math.PI) / 180;
    const nx = Math.sin(theta),
      ny = Math.cos(theta),
      ux = -ny,
      uy = nx;
    function box(w, d, sw, sd, h) {
      put(
        [
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([a, c]) => [
            gate.coords[0] + ux * (w + (a * sw) / 2) + nx * (d + (c * sd) / 2),
            gate.coords[1] + uy * (w + (a * sw) / 2) + ny * (d + (c * sd) / 2),
          ]),
        ],
        h
      );
    }
    for (const s of [-1, 1]) {
      box(s * 11.22, -0.33, 6.1, 3.75, 3.55);
      for (const depth of [-1.8, 1.74]) {
        box(s * 7.52, depth, 1.5, 1.31, 6.85);
        box(s * 3.71, depth - 0.42, 0.88, 0.8, 5.25);
      }
    }
  }
  return shapes;
}

// Sweeping the chase-camera arm against nearby extruded footprints avoids a
// building-sized raycast against the campus render mesh on every frame.
export function cameraCollision(model, extra) {
  const grid = new Map(),
    cell = 24;
  function register(rings, low, high) {
    if (!rings?.[0]?.length) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const [x, y] of rings[0]) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const o = { rings, low, high, minX, minY, maxX, maxY };
    for (let x = Math.floor((minX - 0.3) / cell); x <= Math.floor((maxX + 0.3) / cell); x++)
      for (let y = Math.floor((minY - 0.3) / cell); y <= Math.floor((maxY + 0.3) / cell); y++) {
        const k = x + ',' + y;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
  }
  for (const b of model.buildings) {
    const h = b.height || 15,
      z = b.zbase || 0;
    if (b.groundSolidParts?.length) {
      const rise = b.throughPortal?.height_m || h;
      for (const part of b.groundSolidParts) register(part, z, z + rise);
      if (rise < h) register(b.rings, z + rise, z + h);
    } else register(b.rings, z, z + h);
  }
  extra.forEach((o) => register(o.rings, 0, o.height));
  function testRing(r, x, y, margin) {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[i],
        [bx, by] = r[j],
        dx = bx - ax,
        dy = by - ay;
      if (ay > y !== by > y && x < (dx * (y - ay)) / (by - ay) + ax) inside = !inside;
      const f = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const ex = x - ax - f * dx,
        ey = y - ay - f * dy;
      if (ex * ex + ey * ey < margin * margin) return 2;
    }
    return inside ? 1 : 0;
  }
  function solid(x, y, z, pad = 0.14) {
    const objects = grid.get(Math.floor(x / cell) + ',' + Math.floor(y / cell));
    if (!objects) return false;
    for (const o of objects) {
      if (
        z < o.low - 0.06 ||
        z > o.high + 0.1 ||
        x < o.minX - pad ||
        x > o.maxX + pad ||
        y < o.minY - pad ||
        y > o.maxY + pad
      )
        continue;
      const on = testRing(o.rings[0], x, y, pad);
      if (on === 2) return true;
      if (!on) continue;
      let hole = false;
      for (let j = 1; j < o.rings.length; j++) {
        const v = testRing(o.rings[j], x, y, pad);
        if (v === 2) return true;
        if (v === 1) hole = true;
      }
      if (!hole) return true;
    }
    return false;
  }
  function sweep(x, y, z, vx, vy, vz, range) {
    const steps = Math.ceil(range / 0.18);
    for (let i = 1; i <= steps; i++) {
      const t = (range * i) / steps;
      if (solid(x + vx * t, y + vy * t, z + vz * t)) return Math.max(0.025, t - range / steps - 0.065);
    }
    return range;
  }
  return { solid, sweep };
}

const movementKeys = new Set([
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
]);

export function createTravel(T, scene, model, renderCam, hooks = {}) {
  const art = makeArt(T),
    person = student(T, art),
    cycle = bicycle(T, art);
  const heroShadow = contactShadow(T),
    bikeShadow = heroShadow.clone();
  const visible = new T.Group();
  visible.name = '校园通行角色';
  visible.add(person.root, cycle.root, heroShadow, bikeShadow);
  scene.add(visible);
  const dummyCam = new T.PerspectiveCamera(58, 1, 0.075, 1000);
  const extra = landmarkObstacles(model),
    collision = cameraCollision(model, extra);
  const roamer = createRoamer({
    camera: dummyCam,
    buildings: [...model.buildings, ...extra],
    site: model.site,
    bounds: model.bounds,
    boundary: model.extentRings,
    hint: (m) => hooks.onHint?.(m),
  });
  let building = null,
    portal = null,
    paused = false,
    photo = false,
    riding = false,
    third = true,
    enabled = false;
  let walkSide = 0,
    walkForward = 0,
    stickX = 0,
    stickF = 0,
    velocity = 0,
    effectiveSpeed = 0,
    walkAmount = 0;
  let yawBody = 0,
    bikeYaw = 0,
    turn = 0,
    rideBlend = 0,
    phase = 0,
    spin = 0,
    crank = 0,
    clock = 0,
    arm = 4,
    viewSnap = true,
    lookAge = 1;
  let parked = null,
    indoorSeen = false,
    visitChoice = null;
  const keys = new Set();
  const walker = createWalker({
    THREE: T,
    camera: dummyCam,
    hint: (m) => {
      if (!m.startsWith('向前穿过')) hooks.onHint?.(m);
    },
    onFloor: (f) => {
      if (building) hooks.onInterior?.(building, f);
    },
  });
  const facing = new T.Vector3(),
    target = new T.Vector3();
  renderCam.near = Math.min(renderCam.near, 0.075);
  renderCam.updateProjectionMatrix();
  function read() {
    return building ? walker.pose() : roamer.pose();
  }
  function nearby() {
    if (building) return null;
    const p = roamer.pose();
    if (!p) return null;
    if (visitChoice && Math.hypot(p.x - visitChoice.door[0], p.y - visitChoice.door[1]) < 4.3)
      return visitChoice.b;
    return roamer.nearby();
  }
  function pose() {
    const p = read();
    return {
      x: p?.x ?? 0,
      y: p?.y ?? 0,
      yaw: p?.yaw ?? 0,
      pitch: p?.pitch ?? 0,
      floor: p?.floor ?? 0,
      bid: building?.uid ?? null,
      zone: building ? 'indoor' : 'outdoor',
      inside: !!building && p?.zone === '室内',
      indoorZone: building ? p?.zone : null,
      speed: effectiveSpeed,
      bike: riding,
      third: !building && !photo && third,
      photo,
      nearby: nearby(),
    };
  }
  function notify() {
    hooks.onMode?.(pose());
  }
  function resetInput() {
    keys.clear();
    stickX = 0;
    stickF = 0;
    walkSide = 0;
    walkForward = 0;
    velocity = 0;
    effectiveSpeed = 0;
    turn = 0;
    roamer.setStick(0, 0);
    walker.setStick(0, 0);
    walker.key('ShiftLeft', false);
  }
  function park(p, heading) {
    const cx = Math.cos(heading),
      cy = -Math.sin(heading);
    let x = p.x + cx * 0.89,
      y = p.y + cy * 0.89;
    if (collision.solid(x, y, 0.65, 0.31)) {
      x = p.x - cx * 0.89;
      y = p.y - cy * 0.89;
    }
    if (collision.solid(x, y, 0.65, 0.31)) {
      x = p.x;
      y = p.y;
    }
    parked = { x, y, yaw: heading + 0.07 };
  }
  function visual(dt, now) {
    const p = read();
    visible.visible = enabled && !building && !photo;
    if (!p) return;
    if (building || photo || !third) {
      if (building) renderCam.position.copy(dummyCam.position);
      else renderCam.position.set(p.x, riding ? 1.56 : 1.66, -p.y);
      renderCam.rotation.set(p.pitch, -p.yaw, 0, 'YXZ');
    }
    let distance = 4;
    if (!building && !photo && third) {
      const pitch = clamp(p.pitch - 0.065, -1.16, 1.04);
      const sy = Math.sin(p.yaw),
        cy = Math.cos(p.yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch);
      facing.set(sy * cp, sp, -cy * cp);
      const eye = riding ? 1.7 : 1.71;
      // A small shoulder lead leaves the rider lower in the composition.
      const max = riding ? 4.65 + Math.min(0.8, Math.abs(velocity) * 0.045) : 3.37;
      const aboveGround = sp > 0.02 ? (eye - 0.47) / sp : 99;
      const safe = collision.sweep(p.x, p.y, eye, -sy * cp, -cy * cp, -sp, Math.min(max, aboveGround));
      arm = viewSnap ? safe : Math.min(safe, damp(arm, safe, 8, dt));
      distance = arm;
      renderCam.position.set(p.x - facing.x * arm, eye - facing.y * arm, -p.y - facing.z * arm);
      target.copy(renderCam.position).add(facing);
      renderCam.lookAt(target);
    }
    viewSnap = false;
    person.root.visible = third && distance > 0.59;
    heroShadow.visible = person.root.visible;
    if (!visible.visible) return;
    person.root.position.set(p.x, 0.105, -p.y);
    person.root.rotation.y = -yawBody;
    person.animate(walkAmount, rideBlend, phase, crank, now, turn);
    heroShadow.position.set(p.x, 0.12, -p.y);
    heroShadow.scale.set(0.95, 1.03, 1);
    heroShadow.rotation.z = yawBody;
    if (riding || !parked) {
      cycle.root.position.set(p.x, 0.102, -p.y);
      cycle.root.rotation.set(0, -bikeYaw, 0, 'YXZ');
      cycle.root.rotateZ(-turn * clamp(Math.abs(velocity) / 15, 0, 0.62));
      cycle.root.visible = third && distance > 0.59;
    } else {
      cycle.root.position.set(parked.x, 0.106, -parked.y);
      cycle.root.rotation.set(0, -parked.yaw, -0.07, 'YXZ');
      cycle.root.visible = Math.hypot(p.x - parked.x, p.y - parked.y) < 110;
    }
    cycle.animate(spin, crank, riding ? turn : 0);
    bikeShadow.visible = cycle.root.visible;
    bikeShadow.position.set(cycle.root.position.x, 0.117, cycle.root.position.z);
    bikeShadow.scale.set(0.76, 2.15, 1);
    bikeShadow.rotation.z = riding ? bikeYaw : parked?.yaw || 0;
  }
  function start(at, heading) {
    if (building) {
      walker.exit();
      building = null;
      portal = null;
      hooks.onInterior?.(null, 0);
    }
    const gate = model.site?.find((f) => f.name === '校南门' && finitePoint(f.coords));
    let launch = at ?? model.start;
    if (!launch && gate) {
      const bearing = ((gate.outward_bearing_deg ?? 189.27) * Math.PI) / 180;
      launch = {
        x: gate.coords[0] - Math.sin(bearing) * 18,
        y: gate.coords[1] - Math.cos(bearing) * 18,
        yaw: bearing,
      };
    }
    if (!roamer.begin(launch, heading ?? launch?.yaw)) return false;
    enabled = true;
    paused = false;
    photo = false;
    riding = false;
    third = true;
    rideBlend = 0;
    viewSnap = true;
    visitChoice = null;
    resetInput();
    const p = roamer.pose();
    yawBody = bikeYaw = p.yaw;
    park(p, p.yaw);
    visual(0, clock);
    notify();
    return true;
  }
  function switchBike() {
    const p = read();
    if (!p || building || photo || paused) return false;
    riding = !riding;
    resetInput();
    if (riding) {
      bikeYaw = yawBody = p.yaw;
      parked = null;
      hooks.onSound?.('bike-on');
    } else {
      park(p, bikeYaw);
      hooks.onSound?.('bike-off');
    }
    visual(0, clock);
    notify();
    return true;
  }
  function steer(dx, dy) {
    if (!enabled || paused) return false;
    (building ? walker : roamer).steer(Number.isFinite(dx) ? dx : 0, Number.isFinite(dy) ? dy : 0);
    lookAge = 0;
    visual(0, clock);
    return true;
  }
  const doorOptions = (b) =>
    [b, ...(b.extraDoors || [])].filter((e) => finitePoint(e.door) && finitePoint(e.inside));
  function exterior(e, r) {
    const dx = e.inside[0] - e.door[0],
      dy = e.inside[1] - e.door[1],
      l = Math.hypot(dx, dy) || 1;
    return { x: e.door[0] - (dx * r) / l, y: e.door[1] - (dy * r) / l, yaw: Math.atan2(dx, dy) };
  }
  function enter() {
    if (!enabled || building || photo || paused) return false;
    const b = nearby();
    if (!b) {
      hooks.onHint?.('走到建筑入口，再按 F 进入。');
      return false;
    }
    const before = roamer.pose();
    const aim = (visitChoice?.b === b ? visitChoice.door : before.nearbyDoor) || b.door;
    const options = doorOptions(b),
      e = options.reduce(
        (q, d) =>
          Math.hypot(d.door[0] - aim[0], d.door[1] - aim[1]) <
          Math.hypot(q.door[0] - aim[0], q.door[1] - aim[1])
            ? d
            : q,
        options[0]
      );
    if (!e) return false;
    if (riding) {
      park(before, bikeYaw);
      riding = false;
      rideBlend = 0;
    }
    resetInput();
    roamer.end();
    building = b;
    portal = e;
    visitChoice = null;
    // Prioritise the actual entrance the player approached (e.g. the east wing).
    const view =
      e === b
        ? b
        : {
            ...b,
            door: e.door,
            inside: e.inside,
            tangent: e.tangent,
            doorWidth: e.doorWidth || b.doorWidth,
            extraDoors: options
              .filter((d) => d !== e)
              .map((d) => ({ door: d.door, inside: d.inside, tangent: d.tangent, doorWidth: d.doorWidth })),
          };
    if (!walker.enter(view, true)) {
      building = null;
      portal = null;
      roamer.begin(before, before.yaw);
      hooks.onInterior?.(null, 0);
      return false;
    }
    // Move through the physically cut doorway. Never mark an exterior point as inside.
    walker.setStick(0, 1);
    for (let i = 0; i < 20; i++) {
      walker.update(0.06);
      const at = walker.pose();
      if (at.zone === '室内' && Math.hypot(at.x - e.door[0], at.y - e.door[1]) > 0.72) break;
    }
    walker.setStick(0, 0);
    indoorSeen = walker.pose().zone === '室内';
    viewSnap = true;
    hooks.onSound?.('door');
    visual(0, clock);
    notify();
    return true;
  }
  function exit() {
    if (!building || photo || paused) return false;
    const b = building,
      p = walker.pose();
    const e =
      doorOptions(b).sort(
        (a, c) => Math.hypot(a.door[0] - p.x, a.door[1] - p.y) - Math.hypot(c.door[0] - p.x, c.door[1] - p.y)
      )[0] ||
      portal ||
      b;
    const outside = exterior(e, 1.6);
    walker.exit();
    building = null;
    portal = null;
    indoorSeen = false;
    resetInput();
    roamer.begin(outside, wrap(outside.yaw + Math.PI));
    yawBody = roamer.pose()?.yaw ?? 0;
    viewSnap = true;
    hooks.onInterior?.(null, 0);
    hooks.onSound?.('door');
    visual(0, clock);
    notify();
    return true;
  }
  function visit(b) {
    if (typeof b === 'string') b = model.buildings.find((v) => v.uid === b);
    if (!b?.door || !b?.inside || !enabled) return false;
    if (building) {
      walker.exit();
      building = null;
      portal = null;
      hooks.onInterior?.(null, 0);
    }
    riding = false;
    photo = false;
    rideBlend = 0;
    viewSnap = true;
    resetInput();
    visitChoice = null;
    const options = doorOptions(b);
    let reached = null;
    outer: for (const e of options)
      for (const d of [2.1, 1.3, 0.75, 0.45]) {
        const at = exterior(e, d);
        if (!roamer.begin(at, at.yaw)) continue;
        const p = roamer.pose();
        if (roamer.nearby()?.uid === b.uid) {
          reached = e;
          break outer;
        }
        if (Math.hypot(p.x - at.x, p.y - at.y) < 0.1 && Math.hypot(p.x - e.door[0], p.y - e.door[1]) < 3) {
          let clear = true;
          const before = exterior(e, 0.18);
          for (let i = 1; i <= 8 && clear; i++)
            clear = !collision.solid(
              p.x + ((before.x - p.x) * i) / 8,
              p.y + ((before.y - p.y) * i) / 8,
              1,
              0.06
            );
          if (clear) {
            reached = e;
            break outer;
          }
        }
      }
    const p = roamer.pose();
    if (!p) return false;
    if (reached) visitChoice = { b, door: reached.door };
    yawBody = bikeYaw = p.yaw;
    park(p, p.yaw);
    visual(0, clock);
    notify();
    return !!reached;
  }
  function action(kind) {
    if (!enabled) return false;
    if (kind === 'photoOff') {
      if (!photo) return false;
      photo = false;
      viewSnap = true;
      visual(0, clock);
      notify();
      return true;
    }
    if (paused) return false;
    if (kind === 'photoOn') {
      if (photo) return true;
      photo = true;
      resetInput();
      viewSnap = true;
      visual(0, clock);
      notify();
      return true;
    }
    if (photo) return false;
    if (kind === 'bike') return switchBike();
    if (kind === 'camera') {
      if (building) return false;
      third = !third;
      viewSnap = true;
      visual(0, clock);
      notify();
      return true;
    }
    if (kind === 'enter') return enter();
    if (kind === 'exit') return exit();
    if (kind === 'floorUp' || kind === 'floorDown') {
      if (!building) return false;
      const ok = walker.setFloor(walker.pose().floor + (kind === 'floorUp' ? 1 : -1));
      if (ok) {
        resetInput();
        indoorSeen = true;
        visual(0, clock);
        notify();
      }
      return ok;
    }
    return false;
  }
  function update(dt, time) {
    if (!enabled || paused || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, 0.12);
    clock = Number.isFinite(time) ? time : clock + dt;
    lookAge += dt;
    const l = Number(keys.has('ArrowLeft')),
      r = Number(keys.has('ArrowRight')),
      ar = r - l;
    if (photo) {
      const tilt = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
      if (ar || tilt) (building ? walker : roamer).steer(ar * dt * 0.83, tilt * dt * 0.65);
      visual(dt, clock);
      return;
    }
    let f = clamp(
      stickF +
        Number(keys.has('KeyW') || keys.has('ArrowUp')) -
        Number(keys.has('KeyS') || keys.has('ArrowDown')),
      -1,
      1
    );
    let s = clamp(stickX + Number(keys.has('KeyD')) - Number(keys.has('KeyA')), -1, 1);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight'),
      old = read();
    if (building) {
      if (ar) walker.steer(ar * dt * 1.75, 0);
      walker.setStick(s, f);
      walker.key('ShiftLeft', sprint);
      walker.update(dt);
      const p = walker.pose();
      effectiveSpeed = Math.hypot(p.x - old.x, p.y - old.y) / dt;
      if (indoorSeen && p.zone === '外侧' && p.floor === 0) {
        exit();
        return;
      }
      if (p.zone === '室内') indoorSeen = true;
      visual(dt, clock);
      return;
    }
    let timeScale;
    if (riding) {
      s = clamp(s + ar, -1, 1);
      const signed = velocity >= 0 ? 1 : -1,
        top = sprint ? 12.2 : 9.5;
      if (f > 0)
        velocity += dt * f * (velocity < -0.15 ? 6.5 : 4.4 * (1 - (0.65 * Math.max(0, velocity)) / top));
      if (f < 0) velocity -= dt * -f * (velocity > 0.22 ? 7.5 : 2.35);
      const resistance = (0.3 + velocity * velocity * 0.02 + (!f ? 0.88 : 0)) * dt;
      velocity = Math.sign(velocity) * Math.max(0, Math.abs(velocity) - resistance);
      velocity = clamp(velocity, -2.1, top);
      turn = damp(turn, s * 0.47, 8, dt);
      bikeYaw = wrap(bikeYaw + turn * dt * signed * Math.min(3.08, Math.abs(velocity) * 1.0));
      if (Math.abs(velocity) < 0.42 && s) bikeYaw = wrap(bikeYaw + s * dt * 0.6);
      let p = roamer.pose();
      if (lookAge > 0.67 || Math.abs(s) > 0.12) {
        const d = wrap(bikeYaw - p.yaw) * (1 - Math.exp(-dt * (s ? 4.7 : 2.4)));
        if (Math.abs(velocity) > 0.2 || s) roamer.steer(d, 0);
      }
      p = roamer.pose();
      const rel = bikeYaw - p.yaw,
        dir = Math.sign(velocity);
      roamer.setStick(Math.sin(rel) * dir, Math.cos(rel) * dir);
      timeScale = Math.abs(velocity) / 3.75;
      yawBody = bikeYaw;
    } else {
      if (ar) roamer.steer(ar * 1.86 * dt, 0);
      walkSide = damp(walkSide, s, 13, dt);
      walkForward = damp(walkForward, f, 13, dt);
      if (Math.abs(walkSide) < 0.003) walkSide = 0;
      if (Math.abs(walkForward) < 0.003) walkForward = 0;
      roamer.setStick(walkSide, walkForward);
      timeScale = (sprint ? 6.75 : 3.55) / 3.75;
      const p = roamer.pose();
      if (Math.hypot(walkSide, walkForward) > 0.1) {
        const dest = p.yaw + Math.atan2(walkSide, walkForward);
        yawBody = wrap(yawBody + wrap(dest - yawBody) * (1 - Math.exp(-dt * 11)));
      }
    }
    const travelDt = dt * timeScale,
      steps = Math.max(1, Math.ceil(travelDt / 0.12));
    for (let i = 0; i < steps; i++) roamer.update(travelDt / steps);
    const p = roamer.pose();
    effectiveSpeed = Math.hypot(p.x - old.x, p.y - old.y) / dt;
    if (visitChoice && Math.hypot(visitChoice.door[0] - p.x, visitChoice.door[1] - p.y) > 4.3)
      visitChoice = null;
    if (riding) {
      if (Math.abs(velocity) > 2 && effectiveSpeed < Math.abs(velocity) * 0.28)
        velocity *= Math.exp(-dt * 7.5);
      const move = Math.sign(velocity) * effectiveSpeed * dt;
      spin = (spin + move / 0.335) % TAU;
      crank = (crank + (f > 0 || velocity < 0 ? move / 0.95 : 0)) % TAU;
    } else phase = (phase + effectiveSpeed * dt * (sprint ? 3.0 : 3.7)) % TAU;
    walkAmount = damp(walkAmount, riding ? 0 : clamp(effectiveSpeed / 2.3, 0, 1), 12, dt);
    rideBlend = damp(rideBlend, riding ? 1 : 0, 15, dt);
    visual(dt, clock);
  }
  function key(code, down) {
    if (!movementKeys.has(code)) return false;
    if (!down) keys.delete(code);
    else if (!paused && enabled) keys.add(code);
    return true;
  }
  function stick(x, f) {
    if (!paused && enabled) {
      stickX = clamp(Number(x) || 0, -1, 1);
      stickF = clamp(Number(f) || 0, -1, 1);
    }
  }
  function pause(value = true) {
    paused = !!value;
    if (paused) resetInput();
    else viewSnap = true;
  }
  visible.visible = false;
  return {
    start,
    update,
    key,
    look: steer,
    stick,
    action,
    visit,
    pause,
    get pose() {
      return pose();
    },
  };
}
