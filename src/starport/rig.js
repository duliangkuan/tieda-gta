// Original non-georeferenced arcade vehicles. The only shared dependency is the
// coloured-geometry batch builder; this file contains no campus data or navigation.
import { makeArt } from '../campus-game/travel.js';

const PI = Math.PI,
  TAU = PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (a, b, frequency, dt) => a + (b - a) * (1 - Math.exp(-dt * frequency));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smoothAngle = (a, b, k, dt) => wrap(a + wrap(b - a) * (1 - Math.exp(-k * dt)));
const groups = ['foot', 'bike', 'car', 'plane'];
const navy = 0x243343,
  teal = 0x239caa,
  cream = 0xf5e2b9,
  orange = 0xf08242,
  metal = 0xa4b4b4;

function barPath(b, points, width, colour, sides = 8) {
  for (let i = 1; i < points.length; i++) b.tube(points[i - 1], points[i], width, colour, width, sides);
}
function rim(b, r, half, spokes, light = false) {
  const pos = (x, rr, t) => [x, rr * Math.cos(t), rr * Math.sin(t)],
    segments = 32;
  const profile = [
    [-half * 0.9, r * 0.64, 0x52646a],
    [-half, r * 0.76, light ? 0xb39f7e : 0x474b53],
    [-half * 0.86, r * 0.96, 0x303740],
    [-half * 0.53, r, 0x41464d],
    [half * 0.53, r, 0x373c43],
    [half * 0.86, r * 0.96, 0x383e46],
    [half, r * 0.78, light ? 0xd5bc91 : 0x525961],
    [half * 0.97, r * 0.72, metal],
    [half * 0.87, r * 0.64, 0x4b5d65],
  ];
  for (let k = 0; k < segments; k++) {
    const a = (k * TAU) / segments,
      c = ((k + 1) * TAU) / segments,
      mid = (a + c) * 0.5;
    for (let j = 0; j < profile.length - 1; j++) {
      const [x, s, col] = profile[j],
        [xx, ss] = profile[j + 1],
        side = s > ss ? 1 : s < ss ? -1 : 0;
      b.quad(pos(x, s, a), pos(x, s, c), pos(xx, ss, c), pos(xx, ss, a), col, [
        side * 0.82,
        Math.cos(mid) * 0.53,
        Math.sin(mid) * 0.53,
      ]);
    }
  }
  for (const s of [-1, 1])
    for (let j = 0; j < spokes; j++) {
      const a = (j * TAU) / spokes,
        aa = a + 0.36 * (TAU / spokes),
        x = s * (half * 0.94);
      b.quad(
        pos(x, r * 0.15, a - 0.12),
        pos(x, r * 0.15, a + 0.25),
        pos(x, r * 0.66, aa + 0.1),
        pos(x, r * 0.66, aa - 0.16),
        light ? 0x97a5a1 : 0xc4cfce,
        [s, 0, 0]
      );
    }
  b.tube([-half * 1.02, 0, 0], [half * 1.02, 0, 0], r * 0.17, metal, r * 0.17, 12);
}
function numberSeven(b, x, y, z, size, colour, side) {
  // The short angled leg and two-tone roundel are original model geometry.
  if (side) {
    const s = Math.sign(x);
    b.tube([x - s * 0.008, y, z], [x + s * 0.009, y, z], size * 0.57, cream, size * 0.57, 20);
    b.beam(
      [x + s * 0.012, y + size * 0.26, z - size * 0.24],
      [x + s * 0.012, y + size * 0.26, z + size * 0.23],
      0.014,
      size * 0.1,
      colour
    );
    b.beam(
      [x + s * 0.019, y + size * 0.23, z + size * 0.2],
      [x + s * 0.019, y - size * 0.29, z - size * 0.07],
      0.017,
      size * 0.11,
      colour
    );
  } else {
    b.tube([x, y - 0.006, z], [x, y + 0.011, z], size * 0.56, cream, size * 0.56, 24);
    b.box(x, y + 0.016, z - size * 0.21, size * 0.49, 0.014, size * 0.095, colour);
    b.beam(
      [x + size * 0.18, y + 0.02, z - size * 0.2],
      [x - size * 0.1, y + 0.02, z + size * 0.24],
      size * 0.11,
      0.016,
      colour
    );
  }
}

export function makeCar(T, options = {}) {
  const { Batch, hardware } = makeArt(T),
    shell = new Batch(),
    glass = new Batch(),
    wgeom = new Batch(),
    car = new T.Group();
  car.name = '星港七号 · 敞篷跑车';
  const paint = options.color ?? 0xeb6b3f,
    stripe = options.stripe ?? 0xffe4b0,
    trim = 0x263741,
    darkGlass = 0x3e606e;
  const radius = 0.332,
    frontAx = -1.3,
    rearAx = 1.29,
    from = -2.17,
    to = 2.13;
  const sections = [
    [from, 0.71, 0.43],
    [-2.04, 0.85, 0.56],
    [-1.72, 0.95, 0.74],
    [frontAx, 0.98, 0.79],
    [-0.83, 0.94, 0.73],
    [-0.24, 0.91, 0.72],
    [0.45, 0.92, 0.73],
    [0.93, 0.98, 0.8],
    [rearAx, 1.0, 0.85],
    [1.72, 0.98, 0.82],
    [2.01, 0.91, 0.74],
    [to, 0.78, 0.61],
  ];
  const samples = new Set(sections.map((q) => q[0]));
  for (const a of [frontAx, rearAx])
    for (let j = 0; j <= 12; j++) samples.add(a + (radius + 0.067) * Math.cos((j * PI) / 12));
  function section(z) {
    let i = 0;
    while (i < sections.length - 2 && sections[i + 1][0] < z) i++;
    const a = sections[i],
      b = sections[i + 1],
      t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    const w = a[1] + (b[1] - a[1]) * t,
      h = a[2] + (b[2] - a[2]) * t;
    const d = Math.min(Math.abs(z - frontAx), Math.abs(z - rearAx)),
      ar = radius + 0.067;
    const low = d < ar + 0.00001 ? 0.335 + Math.sqrt(Math.max(0, ar * ar - d * d)) : 0.255;
    const side = (s) => [
      [s * (w - 0.06), low, z],
      [s * w, Math.max(low + 0.019, h - 0.16), z],
      [s * (w - 0.025), h - 0.025, z],
      [s * (w - 0.128), h, z],
    ];
    return { z, h, w, l: side(-1), r: side(1) };
  }
  const row = [...samples].sort((a, b) => a - b).map(section);
  for (let j = 1; j < row.length; j++) {
    const a = row[j - 1],
      b = row[j];
    for (const s of [-1, 1]) {
      const aa = s < 0 ? a.l : a.r,
        bb = s < 0 ? b.l : b.r;
      for (let k = 0; k < 3; k++)
        shell.quad(aa[k], bb[k], bb[k + 1], aa[k + 1], paint, [s, k === 2 ? 0.82 : 0.16, 0]);
    }
    // The driver sits in a real depression, between painted side sill segments.
    if (a.z >= -0.83 && b.z <= 0.93) {
      for (const s of [-1, 1]) {
        const edgeA = (s < 0 ? a.l : a.r)[3],
          edgeB = (s < 0 ? b.l : b.r)[3];
        shell.quad(edgeA, edgeB, [s * 0.672, b.h, b.z], [s * 0.672, a.h, a.z], paint, [0, 1, 0]);
        shell.quad(
          [s * 0.672, a.h, a.z],
          [s * 0.672, b.h, b.z],
          [s * 0.63, 0.41, b.z],
          [s * 0.63, 0.41, a.z],
          trim,
          [-s, 0, 0]
        );
      }
    } else {
      shell.quad(a.l[3], a.r[3], b.r[3], b.l[3], paint, [0, 1, 0]);
      shell.quad(
        [-0.115, a.h + 0.008, a.z],
        [0.115, a.h + 0.008, a.z],
        [0.115, b.h + 0.008, b.z],
        [-0.115, b.h + 0.008, b.z],
        stripe,
        [0, 1, 0]
      );
      shell.quad(
        [0.146, a.h + 0.01, a.z],
        [0.174, a.h + 0.01, a.z],
        [0.174, b.h + 0.01, b.z],
        [0.146, b.h + 0.01, b.z],
        teal,
        [0, 1, 0]
      );
    }
  }
  for (const [p, s] of [
    [row[0], -1],
    [row.at(-1), 1],
  ]) {
    for (let i = 0; i < 3; i++)
      shell.quad(p.l[i], p.r[i], p.r[i + 1], p.l[i + 1], i === 0 ? trim : paint, [0, 0, s]);
  }
  shell.box(0, 0.268, 0, 1.54, 0.13, 3.68, trim);
  shell.box(0, 0.403, 0.08, 1.3, 0.09, 1.75, 0x283744);
  shell.box(0, 0.597, -0.716, 1.35, 0.27, 0.22, 0x394a54);
  // Low wraparound windscreen and the pair of period racing headrests.
  glass.quad(
    [-0.69, 0.75, -0.842],
    [0.69, 0.75, -0.842],
    [0.59, 1.075, -0.53],
    [-0.59, 1.075, -0.53],
    darkGlass,
    [0, 0.55, -1]
  );
  shell.beam([-0.6, 1.075, -0.53], [0.6, 1.075, -0.53], 0.035, 0.038, metal);
  for (const s of [-1, 1]) {
    shell.beam([s * 0.69, 0.745, -0.837], [s * 0.599, 1.07, -0.53], 0.043, 0.04, metal);
    shell.oval(s * 0.344, 0.494, 0.125, 0.235, 0.099, 0.28, 0x54483d);
    shell.oval(s * 0.344, 0.64, 0.329, 0.211, 0.232, 0.105, 0x5e5042, -0.15);
    shell.oval(s * 0.344, 0.849, 0.389, 0.143, 0.108, 0.082, 0x79624e, -0.11);
    shell.oval(s * 0.357, 0.805, 0.966, 0.238, 0.228, 0.485, paint, 0.16);
    barPath(
      shell,
      [
        [s * 0.177, 0.78, 0.76],
        [s * 0.179, 1.07, 0.72],
        [s * 0.245, 1.159, 0.72],
        [s * 0.45, 1.159, 0.72],
        [s * 0.515, 1.06, 0.72],
        [s * 0.515, 0.78, 0.74],
      ],
      0.022,
      metal
    );
    shell.box(s * 0.888, 0.348, 0.03, 0.09, 0.055, 1.44, trim);
    shell.beam([s * 0.93, 0.681, -0.79], [s * 0.935, 0.701, 0.66], 0.018, 0.029, stripe);
    shell.box(s * 0.958, 0.572, 0.749, 0.017, 0.114, 0.225, trim, 0, s * 0.1);
    for (let i = 0; i < 3; i++)
      shell.box(s * 0.975, 0.545 + i * 0.032, 0.744, 0.019, 0.011, 0.191, metal, 0, s * 0.1);
    shell.box(s * 0.704, 0.54, -2.076, 0.278, 0.125, 0.154, trim, -0.28);
    shell.box(s * 0.705, 0.562, -2.148, 0.22, 0.069, 0.02, 0xffe4aa, -0.28);
    shell.box(s * 0.85, 0.498, -1.987, 0.036, 0.054, 0.1, 0xffae56);
    shell.tube([s * 0.74, 0.757, -0.639], [s * 0.922, 0.825, -0.607], 0.018, trim, 0.015);
    shell.oval(s * 0.932, 0.837, -0.597, 0.081, 0.048, 0.073, paint);
    shell.box(s * 0.925, 0.828, -0.53, 0.112, 0.047, 0.011, metal);
    numberSeven(shell, s * 0.935, 0.57, -0.05, 0.35, navy, true);
    shell.tube([s * 0.52, 0.286, 1.79], [s * 0.52, 0.286, 2.12], 0.044, metal, 0.063, 12);
    shell.tube([s * 0.52, 0.286, 2.119], [s * 0.52, 0.286, 2.131], 0.046, navy, 0.046, 12);
  }
  shell.box(0, 0.448, to + 0.015, 1.53, 0.262, 0.048, trim);
  for (let j = 0; j < 3; j++) shell.box(0, 0.444 + j * 0.044, to + 0.042, 0.73, 0.015, 0.01, 0x73868a);
  shell.box(0, 0.315, to + 0.029, 1.54, 0.068, 0.098, metal);
  shell.box(0, 0.39, from - 0.018, 0.71, 0.102, 0.027, trim);
  for (let j = 0; j < 4; j++) shell.box(0, 0.357 + j * 0.02, from - 0.039, 0.62, 0.008, 0.014, metal);
  shell.box(0.0, 0.752, -1.27, 0.474, 0.049, 0.5, paint, 0.11);
  for (let j = 0; j < 5; j++) shell.box(-0.293, 0.792, 1.496 + j * 0.053, 0.34, 0.024, 0.024, trim, 0.06);
  shell.box(0, 0.499, to + 0.047, 0.232, 0.075, 0.017, 0xe2b77d);
  if (options.crew) {
    shell.oval(-0.344, 0.787, 0.122, 0.155, 0.21, 0.105, teal, -0.12);
    shell.oval(-0.344, 1.015, 0.126, 0.114, 0.133, 0.122, cream);
    shell.oval(-0.344, 1.013, 0.062, 0.105, 0.065, 0.091, navy);
    shell.box(-0.344, 1.115, 0.116, 0.029, 0.021, 0.156, orange, -0.11);
    for (const s of [-1, 1])
      barPath(
        shell,
        [
          [-0.344 + s * 0.13, 0.883, 0.08],
          [-0.344 + s * 0.163, 0.812, -0.068],
          [-0.344 + s * 0.124, 0.874, -0.19],
        ],
        0.047,
        teal,
        7
      );
  }
  const movingShell = shell.mesh(hardware);
  car.add(movingShell, glass.mesh(hardware));
  // Two round lenses per side, with the brake state visibly changing their colour.
  const lampMat = new T.MeshBasicMaterial({ color: 0xbf4135 }),
    lamps = new Batch();
  for (const s of [-1, 1])
    for (const a of [0.475, 0.65])
      lamps.tube([s * a, 0.52, to + 0.041], [s * a, 0.52, to + 0.06], 0.069, cream, 0.066, 15);
  car.add(lamps.mesh(lampMat));
  rim(wgeom, radius, 0.107, 5, false);
  const wheel = wgeom.mesh(hardware),
    wheels = [];
  for (const z of [frontAx, rearAx])
    for (const s of [-1, 1]) {
      const pivot = new T.Group(),
        part = wheel.clone();
      pivot.position.set(s * 0.868, radius + 0.012, z);
      pivot.add(part);
      car.add(pivot);
      wheels.push({ pivot, part, z });
    }
  car.userData.animate = (dt, st = {}) => {
    const speed = st.speed || 0;
    lampMat.color.setHex(st.brake ? 0xff4935 : 0xa93a34);
    for (const w of wheels) {
      w.part.rotation.x -= (speed * dt) / radius;
      if (w.z === frontAx) w.pivot.rotation.y = -(st.steer || 0) * 0.54;
    }
  };
  return car;
}

function fuselage(b, rows, sideColours, n = 14) {
  const rings = rows.map(([z, rx, ry, cy]) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i * TAU) / n;
      return [Math.sin(a) * rx, cy + Math.cos(a) * ry, z];
    })
  );
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n,
        a = ((i + 0.5) * TAU) / n;
      const col = sideColours(Math.cos(a), Math.sin(a), j);
      b.quad(rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i], col, [Math.sin(a), Math.cos(a), 0]);
    }
  for (const j of [0, rings.length - 1])
    for (let i = 0; i < n; i++)
      b.tri([0, rows[j][3], rows[j][0]], rings[j][i], rings[j][(i + 1) % n], sideColours(0, 0, j), [
        0,
        0,
        j ? 1 : -1,
      ]);
}
function airfoil(b, outline, y, thick, upper, under) {
  const top = outline.map(([x, z]) => [x, y + thick * 0.52, z]),
    low = outline.map(([x, z]) => [x, y - thick * 0.48, z]);
  for (let i = 1; i < outline.length - 1; i++) {
    b.tri(top[0], top[i], top[i + 1], upper, [0, 1, 0]);
    b.tri(low[0], low[i + 1], low[i], under, [0, -1, 0]);
  }
  const mx = outline.reduce((s, p) => s + p[0], 0) / outline.length,
    mz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  for (let i = 0; i < outline.length; i++) {
    const k = (i + 1) % outline.length;
    b.quad(top[i], top[k], low[k], low[i], under, [
      (top[i][0] + top[k][0]) / 2 - mx,
      0,
      (top[i][2] + top[k][2]) / 2 - mz,
    ]);
  }
}
export function makePlane(T, options = {}) {
  const { Batch, hardware } = makeArt(T),
    b = new Batch(),
    canopy = new Batch(),
    propArt = new Batch(),
    plane = new T.Group();
  const blue = options.color ?? 0x167e9b,
    white = options.stripe ?? 0xffe3a9,
    red = 0xdb603f;
  plane.name = '海燕七号 · 螺旋桨特技机';
  fuselage(
    b,
    [
      [-2.2, 0.34, 0.37, 1.12],
      [-2.12, 0.455, 0.448, 1.12],
      [-1.7, 0.478, 0.475, 1.12],
      [-1.18, 0.504, 0.494, 1.135],
      [-0.44, 0.515, 0.496, 1.14],
      [0.15, 0.49, 0.456, 1.13],
      [0.73, 0.405, 0.371, 1.1],
      [1.46, 0.291, 0.291, 1.04],
      [2.12, 0.188, 0.203, 1.0],
      [2.65, 0.095, 0.117, 1.0],
    ],
    (up, side, j) => (j === 0 ? cream : up > 0.62 ? blue : up > -0.18 ? blue : up > -0.48 ? white : 0x526b7c),
    18
  );
  // High-contrast tapered wings are built as airfoils, with tip marks and separate ailerons.
  const controls = [];
  for (const s of [-1, 1]) {
    const shape = [
      [s * 0.26, -1.12],
      [s * 3.54, -0.52],
      [s * 3.82, -0.33],
      [s * 3.86, 0.058],
      [s * 3.56, 0.273],
      [s * 0.36, 0.624],
    ];
    airfoil(b, shape, 1.013, 0.125, blue, 0x477582);
    for (const [center, wid, color] of [
      [2.89, 0.255, cream],
      [3.23, 0.092, red],
    ]) {
      const zz = -0.6 + (center - 2.9) * 0.17,
        back = 0.34 - (center - 2.9) * 0.1;
      b.quad(
        [s * (center - wid / 2), 1.082, zz],
        [s * (center + wid / 2), 1.082, zz + 0.04],
        [s * (center + wid / 2), 1.082, back],
        [s * (center - wid / 2), 1.082, back + 0.025],
        color,
        [0, 1, 0]
      );
    }
    const flapArt = new Batch();
    airfoil(
      flapArt,
      [
        [s * 0.0, 0],
        [s * 1.5, -0.12],
        [s * 1.45, 0.008],
        [s * 0.07, 0.156],
      ],
      0,
      0.047,
      0xf0bb64,
      0xbc804b
    );
    const flap = flapArt.mesh(hardware);
    flap.position.set(s * 1.65, 1.014, 0.383);
    plane.add(flap);
    controls.push({ s, flap });
    airfoil(
      b,
      [
        [s * 0.065, 1.76],
        [s * 1.27, 2.08],
        [s * 1.36, 2.26],
        [s * 1.15, 2.48],
        [s * 0.092, 2.4],
      ],
      1.115,
      0.083,
      white,
      0xae9a77
    );
    b.quad(
      [s * 0.44, 1.163, 1.91],
      [s * 0.64, 1.163, 1.956],
      [s * 0.75, 1.163, 2.443],
      [s * 0.55, 1.163, 2.434],
      red,
      [0, 1, 0]
    );
    b.oval(s * 3.8, 1.036, -0.188, 0.052, 0.055, 0.088, s < 0 ? 0xe85645 : 0x71c886);
    // Faired main undercarriage with an actual dark rolling tyre below each spat.
    b.tube([s * 0.27, 0.918, -0.27], [s * 0.73, 0.334, -0.085], 0.047, white, 0.035);
    b.tube([s * 0.29, 0.865, 0.46], [s * 0.73, 0.32, -0.085], 0.029, metal, 0.025);
    b.tube([s * 0.66, 0.242, -0.074], [s * 0.824, 0.242, -0.074], 0.216, navy, 0.216, 16);
    b.oval(s * 0.739, 0.343, -0.105, 0.128, 0.18, 0.328, blue, -0.07);
    for (let j = 0; j < 3; j++)
      b.box(s * 0.472, 1.073, -1.51 + j * 0.16, 0.043, 0.113, 0.082, navy, 0, s * 0.11, 0.13);
    b.beam([s * 0.46, 1.23, -1.53], [s * 0.39, 1.18, 0.75], 0.021, 0.035, cream);
  }
  // Swept fin with a rudder flash. Both visible faces are explicitly authored.
  for (const s of [-1, 1]) {
    const x = s * 0.036;
    const outline = [
      [x, 1.08, 1.7],
      [x, 1.77, 2.02],
      [x, 2.09, 2.31],
      [x, 2.06, 2.54],
      [x, 1.13, 2.47],
    ];
    for (let j = 1; j < outline.length - 1; j++)
      b.tri(outline[0], outline[j], outline[j + 1], blue, [s, 0, 0]);
    b.quad(
      [s * 0.044, 1.56, 1.967],
      [s * 0.044, 1.72, 2.008],
      [s * 0.044, 1.82, 2.513],
      [s * 0.044, 1.66, 2.494],
      cream,
      [s, 0, 0]
    );
    b.quad(
      [s * 0.044, 1.81, 2.072],
      [s * 0.044, 1.88, 2.138],
      [s * 0.044, 1.96, 2.533],
      [s * 0.044, 1.89, 2.528],
      red,
      [s, 0, 0]
    );
  }
  b.tube([-0.035, 2.045, 2.52], [0.035, 2.045, 2.52], 0.034, cream);
  b.tube([0, 0.952, 1.94], [0, 0.116, 2.23], 0.026, metal);
  b.tube([-0.058, 0.119, 2.24], [0.058, 0.119, 2.24], 0.114, navy, 0.114, 12);
  // Streamlined canopy with a visible roll hoop, reflected sky and seat.
  fuselage(
    canopy,
    [
      [-0.92, 0.114, 0.036, 1.49],
      [-0.65, 0.338, 0.2, 1.5],
      [-0.22, 0.376, 0.36, 1.496],
      [0.198, 0.333, 0.311, 1.45],
      [0.509, 0.239, 0.16, 1.43],
      [0.736, 0.08, 0.032, 1.39],
    ],
    (up) => (up > 0.28 ? 0x5f91a1 : 0x385c70),
    14
  );
  for (const z of [-0.54, 0.21]) {
    let points = [];
    for (let i = 0; i <= 12; i++) {
      const t = (PI * i) / 12;
      points.push([0.344 * Math.cos(t), 1.435 + (z < 0 ? 0.338 : 0.322) * Math.sin(t), z]);
    }
    barPath(b, points, 0.021, cream, 6);
  }
  for (const s of [-1, 1]) b.beam([s * 0.257, 1.56, -0.7], [s * 0.262, 1.59, 0.3], 0.018, 0.025, 0x92b8bd);
  b.oval(0, 1.34, -0.03, 0.196, 0.245, 0.14, navy);
  numberSeven(b, 1.83, 1.091, -0.12, 0.6, navy, false);
  const prop = new T.Group();
  prop.position.set(0, 1.12, -2.252);
  for (let j = 0; j < 3; j++) {
    const a = (j * TAU) / 3,
      dx = Math.sin(a),
      dy = Math.cos(a);
    const xy = (rad, perp, z) => [dx * rad + dy * perp, dy * rad - dx * perp, z];
    propArt.quad(
      xy(0.12, -0.055, 0),
      xy(0.16, 0.108, -0.018),
      xy(0.89, 0.099, -0.028),
      xy(0.97, -0.013, 0),
      navy,
      [0, 0, -1]
    );
    propArt.quad(
      xy(0.77, -0.033, -0.012),
      xy(0.769, 0.102, -0.032),
      xy(0.887, 0.1, -0.036),
      xy(0.904, -0.017, -0.012),
      cream,
      [0, 0, -1]
    );
    propArt.quad(
      xy(0.14, 0.06, 0.012),
      xy(0.98, -0.01, 0.012),
      xy(0.89, 0.102, 0.013),
      xy(0.14, 0.11, 0.01),
      0x546171,
      [0, 0, 1]
    );
  }
  propArt.oval(0, 0, -0.047, 0.207, 0.207, 0.205, orange);
  prop.add(propArt.mesh(hardware));
  plane.add(prop, b.mesh(hardware), canopy.mesh(hardware));
  plane.userData.animate = (dt, st = {}) => {
    prop.rotation.z = (prop.rotation.z + dt * (17 + Math.min(48, Math.abs(st.speed || 0)) * 1.2)) % TAU;
    for (const { s, flap } of controls) flap.rotation.x = s * (st.steer || 0) * 0.3;
  };
  return plane;
}

function courier(T, art) {
  const { Batch, hardware } = art,
    root = new T.Group();
  root.name = '岛屿飞行员';
  const body = new Batch(),
    helmet = new Batch(),
    torso = new T.Group(),
    head = new T.Group();
  root.add(torso);
  torso.add(head);
  const jacket = 0x286d85,
    suit = 0x303e51,
    shell = 0xf5dfb8;
  body.loft(
    [
      [-0.036, 0.152, 0.115],
      [0.063, 0.169, 0.123],
      [0.165, 0.15, 0.115],
    ],
    suit
  );
  body.loft(
    [
      [0.078, 0.17, 0.125],
      [0.114, 0.177, 0.131],
      [0.324, 0.194, 0.14],
      [0.419, 0.219, 0.148],
      [0.492, 0.2, 0.128],
      [0.532, 0.11, 0.092],
    ],
    jacket
  );
  body.loft(
    [
      [0.105, 0.178, 0.134],
      [0.143, 0.177, 0.134],
    ],
    navy,
    12
  );
  body.beam([-0.142, 0.475, 0.112], [0.135, 0.169, 0.133], 0.044, 0.024, cream);
  body.beam([-0.155, 0.47, -0.085], [0.138, 0.163, -0.113], 0.038, 0.019, 0x8e795a);
  body.oval(0, 0.326, 0.129, 0.139, 0.175, 0.069, 0x8b6949, 0.04);
  body.box(0, 0.369, 0.179, 0.235, 0.084, 0.043, 0xb49a71);
  body.box(0, 0.331, 0.208, 0.043, 0.042, 0.012, metal);
  body.box(0.102, 0.318, -0.114, 0.074, 0.07, 0.019, cream, 0, 0.15);
  body.box(0.104, 0.322, -0.128, 0.055, 0.015, 0.008, orange);
  body.beam([0, 0.147, -0.127], [0, 0.459, -0.137], 0.016, 0.014, 0xbfc0a9);
  body.oval(0, 0.507, -0.002, 0.114, 0.066, 0.092, 0xc75a3a);
  body.tri([-0.081, 0.49, 0.093], [0.018, 0.46, 0.118], [-0.083, 0.344, 0.132], orange, [0, 0, 1]);
  body.loft(
    [
      [0.477, 0.061, 0.076],
      [0.562, 0.063, 0.068],
    ],
    0xb67f64
  );
  // Cream pilot helmet, inset panoramic smoked visor, chin guard and ventilation slots.
  helmet.oval(0, 0.137, 0.004, 0.125, 0.148, 0.122, shell);
  helmet.oval(0, 0.153, -0.04, 0.114, 0.076, 0.111, 0x253c4b, -0.15);
  helmet.quad(
    [-0.091, 0.167, -0.099],
    [0.069, 0.171, -0.14],
    [0.081, 0.179, -0.128],
    [-0.067, 0.183, -0.12],
    0x6c9ca7,
    [0, 0.1, -1]
  );
  helmet.oval(0, 0.062, -0.046, 0.108, 0.052, 0.1, shell, -0.14);
  helmet.box(0, 0.06, -0.137, 0.078, 0.019, 0.011, navy);
  helmet.box(0, 0.07, -0.143, 0.063, 0.007, 0.006, metal);
  for (const s of [-1, 1]) {
    helmet.tube([s * 0.112, 0.139, 0.007], [s * 0.131, 0.139, 0.007], 0.044, jacket, 0.044, 12);
    helmet.tube([s * 0.13, 0.139, 0.007], [s * 0.136, 0.139, 0.007], 0.021, metal, 0.021, 12);
  }
  // Coloured meridian bands on the actual helmet surface keep the hero recognisable from behind.
  for (let i = 0; i < 14; i++) {
    const a = -0.24 + (i * 2.76) / 14,
      b = a + 2.76 / 14;
    const at = (x, q) => [x, 0.137 + 0.15 * Math.sin(q), 0.005 + 0.124 * Math.cos(q)];
    helmet.quad(at(-0.021, a), at(0.021, a), at(0.021, b), at(-0.021, b), orange, [
      0,
      Math.sin((a + b) / 2),
      Math.cos((a + b) / 2),
    ]);
  }
  head.position.y = 0.52;
  head.add(helmet.mesh(hardware));
  torso.add(body.mesh());
  const arms = [],
    legs = [],
    down = new T.Vector3(0, -1, 0),
    axis = new T.Vector3(),
    v = new T.Vector3(),
    elbow = new T.Vector3(),
    end = new T.Vector3(),
    dir = new T.Vector3();
  const shoulder = new T.Vector3(),
    hip = new T.Vector3(),
    hand = new T.Vector3(),
    ankle = new T.Vector3(),
    pole = new T.Vector3();
  for (const s of [-1, 1]) {
    const arm = new Batch(),
      fore = new Batch(),
      thigh = new Batch(),
      shin = new Batch(),
      boot = new Batch();
    arm.loft(
      [
        [-0.273, 0.047, 0.056],
        [-0.183, 0.063, 0.065],
        [-0.07, 0.074, 0.074],
        [0.019, 0.07, 0.068],
      ],
      jacket
    );
    arm.loft(
      [
        [-0.115, 0.072, 0.076],
        [-0.077, 0.074, 0.077],
      ],
      cream
    );
    fore.loft(
      [
        [-0.214, 0.037, 0.039],
        [-0.157, 0.047, 0.046],
        [-0.038, 0.047, 0.06],
        [0.013, 0.05, 0.058],
      ],
      suit
    );
    fore.oval(0, -0.239, -0.01, 0.044, 0.049, 0.047, 0x7f583c);
    thigh.loft(
      [
        [-0.419, 0.064, 0.069],
        [-0.249, 0.074, 0.091],
        [-0.072, 0.088, 0.1],
        [0.02, 0.086, 0.089],
      ],
      suit
    );
    thigh.box(s * 0.069, -0.176, 0.011, 0.032, 0.111, 0.094, 0x40556a);
    shin.loft(
      [
        [-0.414, 0.053, 0.063],
        [-0.268, 0.058, 0.071],
        [-0.122, 0.069, 0.071],
        [0.012, 0.062, 0.066],
      ],
      suit
    );
    shin.oval(0, -0.069, -0.037, 0.063, 0.067, 0.064, 0x55717b);
    boot.oval(0, -0.037, -0.051, 0.071, 0.06, 0.132, cream);
    boot.oval(0, -0.076, -0.05, 0.071, 0.026, 0.134, 0x886b4d);
    boot.box(0, 0.012, -0.063, 0.085, 0.017, 0.048, orange, 0.2);
    const a = arm.mesh(),
      f = fore.mesh(),
      u = thigh.mesh(),
      l = shin.mesh(),
      shoe = boot.mesh();
    root.add(a, f, u, l, shoe);
    arms.push({ s, a, b: f });
    legs.push({ s, a: u, b: l, shoe });
  }
  function aim(m, a, b) {
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(down, dir.copy(b).sub(a).normalize());
  }
  function solve(chain, start, finish, guide, l1, l2) {
    axis.copy(finish).sub(start);
    const raw = axis.length(),
      d = clamp(raw, 0.03, l1 + l2 - 0.0005);
    axis.multiplyScalar(1 / (raw || 1));
    end.copy(start).addScaledVector(axis, d);
    v.copy(guide).addScaledVector(axis, -guide.dot(axis)).normalize();
    const h = (d * d + l1 * l1 - l2 * l2) / (2 * d),
      rad = Math.sqrt(Math.max(0, l1 * l1 - h * h));
    elbow.copy(start).addScaledVector(axis, h).addScaledVector(v, rad);
    aim(chain.a, start, elbow);
    aim(chain.b, elbow, end);
  }
  function anim(time, phase, walk, ride, crank, turn) {
    const hy = ride ? 0.985 : 0.897 + 0.024 * Math.abs(Math.cos(phase)) * walk,
      hz = ride ? 0.245 : 0.028,
      lean = ride ? -0.69 : -0.04;
    torso.position.set(0, hy, hz);
    torso.rotation.set(lean, ride ? 0 : Math.sin(phase) * walk * 0.045, 0);
    head.rotation.x = ride ? 0.52 : 0;
    for (let i = 0; i < 2; i++) {
      const c = legs[i],
        s = c.s,
        a = phase + (s < 0 ? PI : 0),
        pp = crank + (s < 0 ? PI : 0);
      hip.set(s * 0.095, hy, hz);
      ankle.set(
        s * (ride ? 0.149 : 0.1),
        ride ? 0.479 + 0.16 * Math.cos(pp) : 0.105 + walk * 0.15 * Math.max(0, -Math.cos(a)),
        ride ? 0.137 + 0.16 * Math.sin(pp) : 0.015 + Math.sin(a) * walk * 0.355
      );
      solve(c, hip, ankle, pole.set(s * 0.075, 0, -1), 0.426, 0.418);
      c.shoe.position.copy(ankle);
      c.shoe.rotation.x = ride ? -0.07 : 0.13 * Math.cos(a) * walk;
      shoulder
        .set(s * 0.19, 0.457, -0.005)
        .applyEuler(torso.rotation)
        .add(torso.position);
      hand.set(
        ride ? s * 0.242 * Math.cos(turn) - 0.2 * Math.sin(turn) : s * 0.222,
        ride ? 1.033 : hy - 0.035 + 0.011 * Math.sin(2 * time + s),
        ride
          ? -0.658 + 0.208 * Math.cos(turn) + s * 0.242 * Math.sin(turn)
          : hz - 0.043 - Math.sin(a) * walk * 0.21
      );
      solve(arms[i], shoulder, hand, pole.set(s * 0.24, -0.11, 1), 0.271, 0.259);
    }
  }
  anim(0, 0, 0, false, 0, 0);
  return { root, anim };
}

export function makeBike(T) {
  const { Batch, hardware } = makeArt(T),
    b = new Batch(),
    front = new Batch(),
    w = new Batch(),
    moving = new Batch();
  const bike = new T.Group(),
    fork = new T.Group();
  bike.name = '礁石 · 岛屿巡游单车';
  const rr = 0.318,
    frontZ = -0.658,
    rearZ = 0.662,
    cy = 0.333,
    ax = [0, 0.395, 0.085],
    seat = [0, 0.822, 0.25],
    head = [0, 0.803, -0.46],
    fd = [0, 0.65, -0.408];
  const tube = (a, c, r, ink) => b.tube(a, c, r, ink, r, 9);
  tube(ax, seat, 0.033, teal);
  tube(ax, fd, 0.041, teal);
  tube(seat, head, 0.031, teal);
  tube(fd, head, 0.048, orange);
  tube([0, 0.742, 0.231], [0, 0.943, 0.282], 0.022, metal);
  b.oval(0, 0.949, 0.24, 0.092, 0.039, 0.14, navy, 0.05);
  b.oval(0, 0.941, 0.126, 0.053, 0.025, 0.084, navy);
  for (const s of [-1, 1]) {
    tube([s * 0.06, cy, rearZ], seat, 0.016, 0xe4a56b);
    tube([s * 0.06, cy, rearZ], ax, 0.018, teal);
    b.tube([s * 0.035, 0.502, -0.02], [s * 0.037, 0.594, -0.114], 0.028, cream, 0.026);
    tube([s * 0.07, 0.745, 0.57], [s * 0.07, 0.745, 0.82], 0.012, metal);
    tube([s * 0.06, cy, rearZ], [s * 0.07, 0.745, 0.796], 0.009, metal);
  }
  for (const z of [0.583, 0.66, 0.736, 0.806]) tube([-0.07, 0.746, z], [0.07, 0.746, z], 0.008, metal);
  b.box(0, 0.721, 0.842, 0.068, 0.055, 0.03, 0xdc5a43);
  tube([0.09, 0.462, 0.089], [0.09, 0.4, 0.666], 0.007, metal);
  tube([0.09, 0.324, 0.089], [0.09, 0.285, 0.666], 0.007, navy);
  rim(w, rr, 0.032, 12, true);
  const wheel = w.mesh(hardware),
    backWheel = wheel.clone();
  backWheel.position.set(0, cy, rearZ);
  bike.add(backWheel, b.mesh(hardware));
  fork.position.z = frontZ;
  wheel.position.y = cy;
  fork.add(wheel);
  bike.add(fork);
  for (const s of [-1, 1]) {
    front.tube([s * 0.053, cy, 0], [s * 0.036, 0.698, 0.181], 0.021, orange, 0.032);
    front.tube([s * 0.035, 0.706, 0.174], [s * 0.035, 0.808, 0.196], 0.019, metal);
    barPath(
      front,
      [
        [0, 1.003, 0.116],
        [s * 0.144, 1.024, 0.115],
        [s * 0.197, 1.043, 0.156],
        [s * 0.256, 1.032, 0.213],
      ],
      0.013,
      metal
    );
    front.tube([s * 0.196, 1.042, 0.156], [s * 0.262, 1.032, 0.218], 0.021, navy, 0.021);
    front.tube([s * 0.171, 1.019, 0.137], [s * 0.246, 0.994, 0.105], 0.006, navy);
  }
  front.tube([0, 0.8, 0.196], [0, 1.005, 0.118], 0.019, metal);
  front.box(0, 0.918, 0.087, 0.245, 0.16, 0.025, cream, 0.18);
  front.box(0, 0.944, 0.061, 0.109, 0.019, 0.009, teal);
  front.beam([0.044, 0.937, 0.057], [-0.016, 0.865, 0.072], 0.022, 0.009, teal);
  fork.add(front.mesh(hardware));
  const crank = new T.Group();
  crank.position.set(...ax);
  bike.add(crank);
  moving.tube([0.066, 0, 0], [0.095, 0, 0], 0.101, metal, 0.101, 15);
  for (const s of [-1, 1]) moving.tube([s * 0.106, 0, 0], [s * 0.135, s * 0.16, 0], 0.014, navy, 0.013);
  crank.add(moving.mesh(hardware));
  const pedals = [];
  for (const s of [-1, 1]) {
    const pad = new Batch();
    pad.box(0, 0, 0, 0.095, 0.023, 0.074, navy);
    pad.box(s * 0.041, 0.006, 0, 0.012, 0.018, 0.053, orange);
    const m = pad.mesh(hardware);
    bike.add(m);
    pedals.push({ m, s });
  }
  bike.userData.animate = (dt, st = {}) => {
    const q = st.crank || 0;
    backWheel.rotation.x = wheel.rotation.x = -(st.spin || 0);
    fork.rotation.y = -(st.steer || 0) * 0.46;
    crank.rotation.x = q;
    for (const { m, s } of pedals)
      m.position.set(s * 0.155, ax[1] + s * Math.cos(q) * 0.16, ax[2] + s * Math.sin(q) * 0.16);
  };
  return bike;
}

function contact(T) {
  const size = 40,
    data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const a = ((i + 0.5) * 2) / size - 1,
        b = ((j + 0.5) * 2) / size - 1,
        k = 4 * (j * size + i);
      data[k] = 33;
      data[k + 1] = 43;
      data[k + 2] = 54;
      data[k + 3] = Math.round(135 * Math.max(0, 1 - a * a - b * b) ** 1.65);
    }
  const tex = new T.DataTexture(data, size, size);
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  const m = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  m.rotation.x = -PI / 2;
  m.renderOrder = 1;
  return m;
}

function boundsOf(w) {
  const b = w.bounds;
  if (typeof b === 'number') return { x0: -b, x1: b, z0: -b, z1: b };
  if (Array.isArray(b)) return { x0: b[0], z0: b[1], x1: b[2], z1: b[3] };
  return { x0: b?.minX ?? -300, x1: b?.maxX ?? 300, z0: b?.minZ ?? -300, z1: b?.maxZ ?? 300 };
}
const keysUsed = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'PageUp',
  'PageDown',
]);

export function createRig(T, scene, camera, world, hooks = {}) {
  const art = makeArt(T),
    pilot = courier(T, art),
    foot = new T.Group(),
    bike = new T.Group();
  const bikeModel = makeBike(T),
    car = makeCar(T, { crew: true }),
    plane = makePlane(T);
  foot.name = '步行飞行员';
  bike.name = '骑行飞行员';
  bike.add(bikeModel);
  const rigs = { foot, bike, car, plane },
    stage = new T.Group(),
    shadow = contact(T);
  stage.name = '星港岛角色与车库';
  stage.add(...Object.values(rigs), shadow);
  scene.add(stage);
  const area = boundsOf(world),
    spawn = world.spawn || { x: 0, z: 65, yaw: 0 };
  const down = new Set(),
    forward = new T.Vector3(),
    sight = new T.Vector3();
  const target = new T.Vector3(),
    eye = new T.Vector3();
  let mode = 'foot',
    x = spawn.x,
    z = spawn.z,
    y = 0,
    yaw = spawn.yaw || 0,
    pitch = 0,
    roll = 0,
    visible = true,
    grounded = true;
  let vx = 0,
    vz = 0,
    speed = 0,
    pace = 0,
    pedal = 0,
    spin = 0,
    step = 0,
    turn = 0,
    slip = 0,
    pathYaw = yaw,
    throttle = 0,
    steerStick = 0;
  let camYaw = yaw,
    camPitch = 0.012,
    lookAge = 3,
    arm = 5,
    autoLift = 0,
    bumpTimer = 0,
    driftTimer = 0,
    braking = false,
    sessionTime = 0;
  const ground = (a, b) => {
    const h = world.groundAt(a, b);
    return Number.isFinite(h) ? h : -1;
  };
  const blocked = (a, b, r = 0) => !!world.blocked(a, b, r);
  function ceiling(a, b, r = 0) {
    const g = ground(a, b);
    if (typeof world.obstacleTop === 'function') {
      const h = world.obstacleTop(a, b, r);
      if (Number.isFinite(h)) return Math.max(g, h);
    }
    return blocked(a, b, r) ? Math.max(0, g) + 10 : g;
  }
  const inBox = (a, b, r = 0) => a >= area.x0 + r && a <= area.x1 - r && b >= area.z0 + r && b <= area.z1 - r;
  const dims = { foot: 0.265, bike: 0.36, car: 0.8, plane: 0.75 };
  function canPark(a, b, type, heading) {
    const radius = dims[type],
      length = type === 'car' ? 1.11 : type === 'bike' ? 0.44 : 0;
    if (!inBox(a, b, radius) || ground(a, b) < -0.035 || blocked(a, b, radius)) return false;
    for (const offset of length ? [-length, length] : []) {
      const xx = a + Math.sin(heading) * offset,
        zz = b - Math.cos(heading) * offset;
      if (!inBox(xx, zz, radius) || ground(xx, zz) < -0.035 || blocked(xx, zz, radius)) return false;
    }
    return true;
  }
  function landPoint(px, pz, type, heading) {
    if (canPark(px, pz, type, heading)) return [px, pz];
    for (let rad = 1.3; rad <= 45; rad += rad < 10 ? 1.3 : 2.8)
      for (let k = 0; k < 24; k++) {
        const ang = (k * TAU) / 24,
          xx = px + Math.cos(ang) * rad,
          zz = pz + Math.sin(ang) * rad;
        if (canPark(xx, zz, type, heading)) return [xx, zz];
      }
    if (canPark(spawn.x, spawn.z, type, spawn.yaw || 0)) return [spawn.x, spawn.z];
    // This path only applies if external content places an obstacle on the configured spawn.
    for (let zz = area.z0 + 3; zz < area.z1; zz += 5)
      for (let xx = area.x0 + 3; xx < area.x1; xx += 5) if (canPark(xx, zz, type, heading)) return [xx, zz];
    return null;
  }
  function resetKeys() {
    down.clear();
    steerStick = throttle = 0;
  }
  function sound(name) {
    hooks.onSound?.(name);
  }
  function bump() {
    if (bumpTimer <= 0 && Math.abs(speed) > 3) {
      sound('bump');
      hooks.onBump?.(mode, Math.abs(speed));
      bumpTimer = 0.8;
    }
  }
  function groundMove(dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.19)),
      a = dx / n,
      b = dz / n;
    const oldX = x,
      oldZ = z;
    let touched = false;
    for (let i = 0; i < n; i++) {
      if (canPark(x + a, z + b, mode, yaw)) {
        x += a;
        z += b;
      } else {
        touched = true;
        if (canPark(x + a, z, mode, yaw)) x += a;
        if (canPark(x, z + b, mode, yaw)) z += b;
      }
    }
    const moved = Math.hypot(x - oldX, z - oldZ);
    if (touched && moved < 0.48 * Math.hypot(dx, dz)) {
      bump();
      if (mode !== 'foot') speed *= 0.62;
    }
    return moved;
  }
  function groundPitch() {
    const length = mode === 'car' ? 1.65 : mode === 'bike' ? 1.05 : 0;
    if (!length) return 0;
    const ax = Math.sin(yaw) * length * 0.5,
      az = -Math.cos(yaw) * length * 0.5;
    return clamp(Math.atan2(ground(x + ax, z + az) - ground(x - ax, z - az), length), -0.25, 0.25);
  }
  function movement(dt) {
    const left = down.has('KeyA') || down.has('ArrowLeft'),
      right = down.has('KeyD') || down.has('ArrowRight');
    const steer = clamp(steerStick + Number(right) - Number(left), -1, 1);
    const sprint = down.has('ShiftLeft') || down.has('ShiftRight');
    const gas = clamp(
      throttle +
        Number(down.has('KeyW') || (mode !== 'plane' && down.has('ArrowUp'))) -
        Number(down.has('KeyS') || (mode !== 'plane' && down.has('ArrowDown'))),
      -1,
      1
    );
    braking = false;
    if (mode === 'foot') {
      const ar = Number(down.has('ArrowRight')) - Number(down.has('ArrowLeft'));
      camYaw = wrap(camYaw + ar * dt * 1.8);
      yaw = camYaw;
      const side = clamp(steerStick + Number(down.has('KeyD')) - Number(down.has('KeyA')), -1, 1),
        h = Math.max(1, Math.hypot(side, gas)),
        v = sprint ? 7.05 : 3.92;
      const sx = ((Math.sin(yaw) * gas + Math.cos(yaw) * side) * v) / h,
        sz = ((-Math.cos(yaw) * gas + Math.sin(yaw) * side) * v) / h;
      vx = damp(vx, sx, 13.4, dt);
      vz = damp(vz, sz, 13.4, dt);
      const travelled = groundMove(vx * dt, vz * dt);
      speed = travelled / dt;
      pitch = camPitch;
      roll = 0;
      grounded = true;
      step = (step + travelled * (sprint ? 2.98 : 3.7)) % TAU;
      pace = damp(pace, clamp(speed / 2.2, 0, 1), 12, dt);
      y = ground(x, z) + 0.045;
      return;
    }
    if (mode === 'plane') {
      const up = down.has('Space') || down.has('ArrowUp') || down.has('PageUp');
      const dn =
        down.has('ControlLeft') || down.has('ControlRight') || down.has('ArrowDown') || down.has('PageDown');
      const vdir = Number(up) - Number(dn);
      turn = damp(turn, steer, 4.35, dt);
      if (grounded) {
        const desire = gas > 0 ? 19 : gas < 0 ? 0 : 0;
        speed = damp(speed, desire, gas < 0 ? 2.15 : 0.66, dt);
        const ny = wrap(yaw + turn * dt * Math.min(1.3, Math.abs(speed) * 0.25));
        if (canPark(x, z, 'plane', ny)) yaw = ny;
        groundMove(Math.sin(yaw) * speed * dt, -Math.cos(yaw) * speed * dt);
        y = ground(x, z) + 0.03;
        pitch = 0;
        roll = 0;
        if (up || (gas > 0.25 && speed > 13)) {
          grounded = false;
          speed = Math.max(16, speed);
          autoLift = 1.24;
          y += 0.28;
          sound('takeoff');
        }
      } else {
        autoLift = Math.max(0, autoLift - dt);
        const top = sprint ? 42 : 35;
        if (gas > 0) speed += dt * (8.9 - (4.0 * speed) / top) * gas;
        else if (gas < 0) speed += dt * 8.2 * gas;
        else speed = damp(speed, 20, 0.12, dt);
        speed = clamp(speed, 8.5, top);
        const requested = autoLift > 0 ? 0.35 : vdir > 0 ? 0.57 : vdir < 0 ? -0.47 : 0;
        pitch = damp(pitch, requested, autoLift > 0 ? 3.1 : 2.65, dt);
        const lookAhead = clamp(speed * 0.95, 10, 36);
        const hx = x + Math.sin(yaw) * lookAhead,
          hz = z - Math.cos(yaw) * lookAhead;
        let trim = 0;
        if (!inBox(hx, hz, 1)) {
          const middle = Math.atan2((area.x0 + area.x1) * 0.5 - x, z - (area.z0 + area.z1) * 0.5);
          trim = clamp(wrap(middle - yaw) * 0.98, -1.1, 1.1);
        }
        const angular = turn * (0.82 + 0.36 * clamp(speed / 29, 0, 1)) + trim;
        yaw = wrap(yaw + angular * dt);
        roll = damp(roll, clamp(-angular * 0.79, -0.91, 0.91), 3.8, dt);
        const sy = Math.sin(yaw),
          cz = Math.cos(yaw),
          flat = speed * Math.cos(pitch);
        const xx = clamp(x + sy * flat * dt, area.x0 + 1, area.x1 - 1),
          zz = clamp(z - cz * flat * dt, area.z0 + 1, area.z1 - 1);
        let yy = y + Math.sin(pitch) * speed * dt;
        let h = ground(xx, zz),
          ob = ceiling(xx, zz, 0.68);
        // Gentle arcade obstacle clearance. The craft climbs above low buildings
        // and hills before a blocked ground cell can trap it inside a mesh.
        const probe = Math.min(6, flat * 0.28),
          nextTop = ceiling(xx + sy * probe, zz - cz * probe, 0.72);
        if (nextTop > Math.max(0, h) + 1.15 && yy < nextTop + 1.28) {
          yy += Math.min(nextTop + 1.35 - yy, dt * (12 + speed * 0.4));
          pitch = Math.max(pitch, 0.14);
        }
        const land =
          dn &&
          autoLift === 0 &&
          h >= 0 &&
          ob <= h + 0.5 &&
          yy <= h + 0.32 &&
          speed <= 21 &&
          canPark(xx, zz, 'plane', yaw);
        x = xx;
        z = zz;
        if (land) {
          grounded = true;
          pitch = roll = 0;
          y = h + 0.035;
          speed = Math.min(10, speed);
          sound('land');
          hooks.onLand?.();
        } else {
          const floor = ob > h + 0.75 ? ob + 0.65 : h >= 0 ? h + 0.19 : 0.52;
          y = Math.min(115, Math.max(yy, floor));
        }
      }
      if (lookAge > 0.7) camYaw = smoothAngle(camYaw, yaw, 3.45, dt);
      return;
    }
    const driving = mode === 'car',
      slide = driving && (down.has('Space') || down.has('ControlLeft') || down.has('ControlRight'));
    const vmax = driving ? (sprint ? 36.0 : 29) : sprint ? 13.0 : 10.15,
      acc = driving ? 11.45 : 4.45;
    if (gas > 0)
      speed +=
        dt * gas * (speed < -0.18 ? (driving ? 15 : 7) : acc * (1 - (0.51 * Math.max(0, speed)) / vmax));
    else if (gas < 0) speed += dt * gas * (speed > 0.6 ? (driving ? 18 : 8) : driving ? 5.9 : 2.15);
    braking = slide || (gas < 0 && speed > 0);
    const resist =
      (driving ? 0.35 : 0.25) +
      (driving ? 0.0058 : 0.019) * speed * speed +
      (gas === 0 ? (driving ? 0.73 : 0.8) : 0) +
      (slide ? 4.15 : 0);
    speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - resist * dt);
    speed = clamp(speed, driving ? -7.6 : -2.1, vmax);
    turn = damp(turn, steer, driving ? 5.7 : 7.5, dt);
    const v = Math.abs(speed),
      sign = Math.sign(speed),
      handling = driving
        ? Math.min(1.34, v * 0.178) / (1 + Math.max(0, v - 10) * 0.024)
        : Math.min(1.57, v * 0.31);
    let goal = wrap(yaw + turn * sign * handling * (slide ? 1.64 : 1) * dt);
    if (!driving && v < 0.55) goal = wrap(goal + turn * dt * 0.57);
    if (canPark(x, z, mode, goal)) yaw = goal;
    pathYaw = smoothAngle(pathYaw, yaw, slide ? 1.86 : driving ? 7.5 : 12, dt);
    slip = damp(slip, slide && v > 5 ? Math.abs(wrap(pathYaw - yaw)) : 0, 8, dt);
    if (slide && v > 8 && Math.abs(turn) > 0.34 && driftTimer <= 0) {
      sound('skid');
      driftTimer = 1.5;
    }
    const dist = groundMove(Math.sin(pathYaw) * speed * dt, -Math.cos(pathYaw) * speed * dt);
    pitch = damp(pitch, groundPitch(), 8.5, dt);
    grounded = true;
    y = ground(x, z) + 0.04;
    roll = damp(
      roll,
      driving ? turn * clamp(v / 30, 0, 1) * 0.048 : -turn * clamp(v / 12, 0, 1) * 0.35,
      8,
      dt
    );
    spin = (spin + (dist * sign) / 0.318) % TAU;
    if (gas > 0 || speed < 0) pedal = (pedal + (dist * sign) / 0.91) % TAU;
    if (lookAge > 0.78 && v > 0.65) camYaw = smoothAngle(camYaw, yaw, driving ? 4.1 : 3.2, dt);
  }
  function visual(dt, time, snap = false) {
    const current = rigs[mode];
    current.position.set(x, y, z);
    current.rotation.set(mode === 'foot' ? 0 : pitch, -yaw, roll, 'YXZ');
    if (mode === 'foot' || mode === 'bike') pilot.anim(time, step, pace, mode === 'bike', pedal, turn * 0.46);
    if (mode === 'bike') bikeModel.userData.animate(dt, { crank: pedal, spin, steer: turn });
    else if (mode === 'car') car.userData.animate(dt, { speed, steer: turn, brake: braking });
    else if (mode === 'plane') plane.userData.animate(dt, { speed, steer: turn });
    const g = ground(x, z),
      air = Math.max(0, y - Math.max(0, g));
    shadow.position.set(x, Math.max(0, g) + 0.056, z);
    shadow.rotation.z = -yaw;
    const sx = mode === 'foot' ? 0.86 : mode === 'bike' ? 1.01 : mode === 'car' ? 2.75 : 6.5;
    const sz = mode === 'foot' ? 0.9 : mode === 'bike' ? 2.38 : mode === 'car' ? 5.52 : 5.63;
    shadow.scale.set(sx * (1 + air * 0.011), sz * (1 + air * 0.011), 1);
    shadow.material.opacity = clamp(1 - air / 27, 0, 0.9);
    shadow.visible = g >= 0 && air < 26;
    if (!visible) return;
    const cfg = {
      foot: [3.6, 1.68, 0.065],
      bike: [4.63, 1.7, 0.079],
      car: [6.95, 1.69, 0.15],
      plane: [11.7, 2.17, 0.13],
    }[mode];
    const fast = clamp(Math.abs(speed) / (mode === 'plane' ? 36 : mode === 'car' ? 30 : 12), 0, 1);
    const cp = clamp(camPitch - cfg[2] + (mode === 'plane' ? pitch * 0.32 : 0), -1.12, 0.96);
    const sy = Math.sin(camYaw),
      cy = Math.cos(camYaw),
      cc = Math.cos(cp),
      sp = Math.sin(cp);
    sight.set(sy * cc, sp, -cy * cc);
    const side = mode === 'foot' ? 0.3 : 0;
    eye.set(x + cy * side, y + cfg[1], z + sy * side);
    let desired = cfg[0] + (mode === 'car' || mode === 'plane' ? fast * 1.3 : fast * 0.18);
    const steps = Math.ceil(desired / 0.34);
    for (let i = 1; i <= steps; i++) {
      const d = (desired * i) / steps,
        xx = eye.x - sight.x * d,
        zz = eye.z - sight.z * d;
      if (eye.y - sight.y * d < Math.max(0, ceiling(xx, zz, 0.14)) + 0.32) {
        desired = Math.max(0.07, d - desired / steps - 0.1);
        break;
      }
    }
    arm = snap ? desired : Math.min(desired, damp(arm, desired, 6.5, dt));
    camera.position.copy(eye).addScaledVector(sight, -arm);
    target.copy(camera.position).add(sight);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const fov =
      (mode === 'plane' ? 58 : mode === 'car' ? 54 : 55) +
      (mode === 'car' || mode === 'plane' ? fast * 7 : fast * 1.7) +
      (camera.aspect < 0.79 ? 7 : 0);
    if (Math.abs(camera.fov - fov) > 0.045) {
      camera.fov = snap ? fov : damp(camera.fov, fov, 4.5, dt);
      camera.updateProjectionMatrix();
    }
  }
  function change(name, force = false) {
    if (!groups.includes(name)) return false;
    if (name === mode && !force) return true;
    const loc = name === 'plane' ? [x, z] : landPoint(x, z, name, yaw);
    if (!loc) return false;
    resetKeys();
    mode = name;
    [x, z] = loc;
    for (const [key, node] of Object.entries(rigs)) node.visible = key === mode;
    if (name === 'foot') foot.add(pilot.root);
    else if (name === 'bike') bike.add(pilot.root);
    else if (pilot.root.parent) pilot.root.parent.remove(pilot.root);
    pitch = roll = slip = turn = 0;
    vx = vz = pace = 0;
    pathYaw = yaw;
    camYaw = yaw;
    camPitch = 0.014;
    lookAge = 2;
    braking = false;
    if (name === 'plane') {
      speed = 18;
      grounded = false;
      y = Math.max(Math.max(0, ground(x, z)) + 9, ceiling(x, z, 1.1) + 3.2);
      autoLift = 0.72;
    } else {
      grounded = true;
      speed = 0;
      y = ground(x, z) + 0.04;
      autoLift = 0;
    }
    visual(0, sessionTime, true);
    hooks.onMode?.(mode);
    return true;
  }
  function reset() {
    x = spawn.x;
    z = spawn.z;
    yaw = spawn.yaw || 0;
    step = pedal = spin = 0;
    return change(mode, true);
  }
  function key(code, isDown) {
    if (!keysUsed.has(code)) return false;
    if (isDown && visible) down.add(code);
    else down.delete(code);
    return true;
  }
  function look(dx, dy) {
    if (!visible) return;
    camYaw = wrap(camYaw + (Number.isFinite(dx) ? dx : 0));
    camPitch = clamp(camPitch + (Number.isFinite(dy) ? dy : 0), -1.03, 1.05);
    lookAge = 0;
    if (mode === 'foot') {
      yaw = camYaw;
      pitch = camPitch;
    }
    visual(0, sessionTime);
  }
  function update(dt, time) {
    if (!visible || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, 0.15);
    sessionTime = Number.isFinite(time) ? time : sessionTime + dt;
    lookAge += dt;
    driftTimer = Math.max(0, driftTimer - dt);
    bumpTimer = Math.max(0, bumpTimer - dt);
    const count = Math.ceil(dt / (1 / 50)),
      h = dt / count;
    for (let i = 0; i < count; i++) movement(h);
    visual(dt, sessionTime);
  }
  function pose() {
    forward.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    return {
      x,
      y,
      z,
      yaw,
      pitch,
      mode,
      speed,
      grounded,
      forward: forward.clone(),
      drifting: slip > 0.095,
      bank: roll,
    };
  }
  function getAim() {
    camera.updateMatrixWorld();
    return {
      origin: camera.getWorldPosition(new T.Vector3()),
      direction: camera.getWorldDirection(new T.Vector3()).normalize(),
    };
  }
  function stick(horizontal, forward) {
    steerStick = clamp(Number(horizontal) || 0, -1, 1);
    throttle = clamp(Number(forward) || 0, -1, 1);
  }
  function setVisible(on) {
    visible = !!on;
    stage.visible = visible;
    resetKeys();
    if (visible) visual(0, sessionTime, true);
  }
  reset();
  return {
    setMode: (name) => change(name),
    cycle: () => change(groups[(groups.indexOf(mode) + 1) % groups.length]),
    key,
    look,
    stick,
    update,
    reset,
    setVisible,
    pose,
    getAim,
    rigs,
  };
}
