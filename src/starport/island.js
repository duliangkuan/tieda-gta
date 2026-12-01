/* Star Harbor: an original, toy-scale archipelago. Coordinates are local game units. */
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j],
      [bx, bz] = poly[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}
function clipRect(poly, x0, z0, x1, z1) {
  let pts = poly;
  for (const [axis, limit, sign] of [
    [0, x0, 1],
    [0, x1, -1],
    [1, z0, 1],
    [1, z1, -1],
  ]) {
    const input = pts;
    pts = [];
    if (!input.length) break;
    for (let i = 0, j = input.length - 1; i < input.length; j = i++) {
      const a = input[j],
        b = input[i],
        da = (a[axis] - limit) * sign,
        db = (b[axis] - limit) * sign;
      if (da >= 0 !== db >= 0) {
        const s = da / (da - db);
        pts.push([mix(a[0], b[0], s), mix(a[1], b[1], s)]);
      }
      if (db >= 0) pts.push(b);
    }
  }
  return pts;
}
const rect = (x, z, w, d) => [
  [x - w / 2, z - d / 2],
  [x + w / 2, z - d / 2],
  [x + w / 2, z + d / 2],
  [x - w / 2, z + d / 2],
];
const SHORES = [
  {
    name: '日落城区',
    paint: '#d7b98d',
    points: [
      [-70, 101],
      [-81, 83],
      [-81, 60],
      [-74, 36],
      [-76, 15],
      [-76, -23],
      [-66, -61],
      [-49, -87],
      [-27, -99],
      [10, -103],
      [46, -92],
      [66, -72],
      [73, -51],
      [72, -20],
      [82, -10],
      [84, 18],
      [76, 37],
      [71, 66],
      [55, 86],
      [28, 101],
      [-9, 109],
      [-44, 108],
    ],
  },
  {
    name: '飞行俱乐部',
    paint: '#94b69a',
    points: [
      [-136, 75],
      [-144, 55],
      [-144, -52],
      [-136, -72],
      [-117, -86],
      [-97, -84],
      [-84, -71],
      [-82, -45],
      [-87, -19],
      [-84, 6],
      [-88, 34],
      [-87, 61],
      [-102, 80],
      [-120, 84],
    ],
  },
  {
    name: '彩带码头',
    paint: '#c6b995',
    points: [
      [96, -60],
      [110, -73],
      [129, -70],
      [142, -52],
      [143, -21],
      [137, 2],
      [140, 17],
      [130, 39],
      [112, 45],
      [99, 36],
      [95, 16],
      [101, -6],
      [93, -24],
    ],
  },
  {
    name: '贝壳湾',
    paint: '#efbd86',
    points: [
      [81, 56],
      [96, 44],
      [115, 46],
      [124, 58],
      [117, 68],
      [99, 72],
      [89, 86],
      [73, 93],
      [65, 88],
      [68, 75],
    ],
  },
];
const C = {
  ink: '#284653',
  deep: '#385368',
  dark: '#38404f',
  teal: '#258c90',
  aqua: '#59c6b4',
  glass: '#428192',
  mint: '#9cdbbf',
  cream: '#fff0ce',
  clay: '#df8d76',
  pink: '#ed94a5',
  rose: '#c65576',
  orange: '#f3a553',
  lemon: '#f7cf6c',
  indigo: '#536781',
  lilac: '#b1a7c8',
  blue: '#779bb8',
  coal: '#475463',
  pave: '#d9c7a9',
  lane: '#576278',
};
function buildAtlas(T) {
  const c = document.createElement('canvas');
  c.width = c.height = 2048;
  const g = c.getContext('2d');
  const slots = new Map(),
    tw = 512,
    th = 128;
  function add(title, sub, variant = 'sea') {
    const key = title + '|' + sub + '|' + variant;
    if (slots.has(key)) return slots.get(key);
    const i = slots.size,
      x = (i % 4) * tw,
      y = Math.floor(i / 4) * th;
    const col = {
      sea: ['#234c64', '#ffe6a8', '#7cddd2'],
      coral: ['#a94e69', '#fff0bd', '#ffbc82'],
      sun: ['#f8cd84', '#633846', '#8e5b64'],
      aqua: ['#508c89', '#fff3c9', '#c2edcf'],
      night: ['#443c63', '#ffd9aa', '#d0a7df'],
    }[variant] || ['#234c64', '#ffe6a8', '#7cddd2'];
    g.save();
    g.translate(x, y);
    g.fillStyle = col[0];
    g.fillRect(0, 0, tw, th);
    if (variant === 'display') {
      g.scale(tw / 160, th / 115);
      const grad = g.createLinearGradient(0, 0, 0, 115);
      grad.addColorStop(0, '#466c7b');
      grad.addColorStop(0.6, '#3a5666');
      grad.addColorStop(1, '#866f69');
      g.fillStyle = grad;
      g.fillRect(0, 0, 160, 115);
      const phase = Number(sub) % 3;
      if (title === 'records') {
        for (let k = 0; k < 3; k++) {
          const u = 12 + k * 49;
          g.fillStyle = ['#dba18b', '#93bdb4', '#b29dad'][(k + phase) % 3];
          g.fillRect(u, 40 + (k % 2) * 6, 39, 42);
          g.fillStyle = '#435763';
          g.beginPath();
          g.arc(u + 19, 62 + (k % 2) * 6, 13.5, 0, TAU);
          g.fill();
          g.fillStyle = '#e7ba8b';
          g.beginPath();
          g.arc(u + 19, 62 + (k % 2) * 6, 4.1, 0, TAU);
          g.fill();
        }
        g.fillStyle = '#a38e7f';
        g.fillRect(4, 92, 152, 4);
      } else if (title === 'games') {
        for (let k = 0; k < 3; k++) {
          const u = 11 + k * 49;
          g.fillStyle = ['#75617c', '#798887', '#956b75'][(k + phase) % 3];
          g.fillRect(u, 30, 37, 68);
          g.fillStyle = '#e9b78b';
          g.fillRect(u + 3, 33, 31, 8);
          g.fillStyle = '#233e58';
          g.fillRect(u + 5, 47, 27, 25);
          g.fillStyle = k % 2 ? '#f0b585' : '#7dd7bf';
          g.fillRect(u + 9, 56, 6, 6);
          g.fillRect(u + 23, 60, 3, 4);
          g.fillRect(u + 4, 79, 27, 3);
        }
      } else {
        for (let k = 0; k < 3; k++) {
          const u = 27 + k * 52;
          g.strokeStyle = '#425461';
          g.lineWidth = 1.9;
          g.beginPath();
          g.moveTo(u, 0);
          g.lineTo(u, 20 + phase * 3);
          g.stroke();
          g.fillStyle = '#f7ce93';
          g.beginPath();
          g.arc(u, 22 + phase * 3, 6.8, 0, TAU);
          g.fill();
          g.fillStyle = '#b39679';
          g.fillRect(u - 11, 78, 30, 3);
          g.fillRect(u + 2, 81, 3, 20);
          g.strokeStyle = '#bd9483';
          g.strokeRect(u - 15, 72, 8, 10);
          g.strokeRect(u + 18, 73, 8, 9);
        }
      }
      g.fillStyle = 'rgba(218,237,229,0.11)';
      g.beginPath();
      g.moveTo(17, 0);
      g.lineTo(32, 0);
      g.lineTo(0, 72);
      g.lineTo(0, 35);
      g.fill();
      g.fillStyle = 'rgba(198,234,232,0.10)';
      g.beginPath();
      g.moveTo(116, 0);
      g.lineTo(139, 0);
      g.lineTo(89, 115);
      g.lineTo(67, 115);
      g.fill();
    } else {
      g.strokeStyle = col[2];
      g.lineWidth = 3;
      g.strokeRect(8, 8, tw - 16, th - 16);
      g.lineWidth = 1;
      g.strokeRect(13, 13, tw - 26, th - 26);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = col[1];
      g.font = '900 italic 46px "Arial Black", "Microsoft YaHei", sans-serif';
      g.fillText(title, 256, 52, 460);
      g.fillStyle = col[2];
      g.font = 'bold 18px "Microsoft YaHei", sans-serif';
      g.fillText(sub, 256, 92, 455);
      for (const s of [-1, 1]) {
        const xx = 256 + s * 203;
        g.beginPath();
        g.moveTo(xx - 13, 91);
        g.lineTo(xx + 13, 91);
        g.stroke();
      }
    }
    g.restore();
    const uv = [(x + 2) / 2048, 1 - (y + th - 2) / 2048, (x + tw - 2) / 2048, 1 - (y + 2) / 2048];
    slots.set(key, uv);
    return uv;
  }
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return { add, texture };
}
function environment(T, scene) {
  const env = new T.Group();
  env.name = '外海与晚霞';
  scene.add(env);
  const clock = { value: 0 },
    sunDirection = new T.Vector3(-0.49, 0.38, -0.78).normalize();
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      uniforms: { t: clock, sun: { value: sunDirection } },
      vertexShader:
        'varying vec3 ray;void main(){ray=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}',
      fragmentShader: `varying vec3 ray;uniform float t;uniform vec3 sun;
      float hash(vec2 p){return fract(sin(dot(p,vec2(41.7,83.1)))*27494.34);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){vec3 d=normalize(ray);float h=max(d.y,0.),s=max(dot(d,sun),0.);
       vec3 c=mix(vec3(.99,.716,.60),vec3(.50,.69,.78),smoothstep(-.035,.35,h));c=mix(c,vec3(.18,.45,.64),smoothstep(.25,.96,h));
       c+=vec3(.17,.095,.036)*pow(s,9.);vec2 p=d.xz/max(.105,h+.09);p.x+=p.y*.3;
       float f=.60*n(p*vec2(1.35,3.8)+vec2(t*.008,2.))+.28*n(p*vec2(2.3,7.6)+1.8)+.12*n(p*vec2(4.2,16.2));
       c=mix(c,vec3(1.,.873,.763),smoothstep(.58,.77,f)*smoothstep(.025,.13,h)*(1.-smoothstep(.63,.96,h))*.59);
       float sunDisk=smoothstep(.9976,.9981,s);
       c+=vec3(.29,.145,.045)*pow(s,58.);c=mix(c,vec3(1.,.929,.718),sunDisk);
       gl_FragColor=vec4(clamp(c,0.,1.),1.);}`,
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  env.add(sky);
  const seaGeo = new T.PlaneGeometry(2800, 2800);
  seaGeo.rotateX(-Math.PI / 2);
  const sea = new T.Mesh(
    seaGeo,
    new T.ShaderMaterial({
      uniforms: { t: clock, sun: { value: sunDirection } },
      toneMapped: false,
      vertexShader:
        'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: `varying vec3 w;uniform float t;uniform vec3 sun;
      void main(){vec2 p=w.xz;vec3 v=normalize(cameraPosition-w);
        float d=distance(cameraPosition,w);float a=sin(p.x*.235+p.y*.167+t*1.23),b=sin(p.y*.56-p.x*.11+t*1.6+.6*a);
        float c=sin(p.y*.35+p.x*.27+t*.93);vec3 norm=normalize(vec3(a*.065+c*.038,1.,b*.065+c*.043));
        float fres=pow(1.-max(dot(v,norm),0.),2.5);
        vec3 col=mix(vec3(.114,.588,.615),vec3(.36,.749,.743),fres*.69+.13+.1*c);
        float glint=pow(max(dot(normalize(v+sun),norm),0.),38.);
        float wave=smoothstep(1.05,1.68,a*.65+b*.77+c*.40)*.17*(1.-smoothstep(100.,400.,d));
        col+=vec3(.27,.32,.24)*wave+vec3(1.,.68,.38)*glint*.56;
        col=mix(col,vec3(.89,.74,.67),smoothstep(130.,780.,d)*.81);
        gl_FragColor=vec4(col,1.);}`,
    })
  );
  sea.position.y = -1.25;
  env.add(sea);
  const hemi = new T.HemisphereLight(0xd2f4ff, 0xf2c1a3, 1.6),
    sun = new T.DirectionalLight(0xffdbc0, 2.38);
  sun.position.copy(sunDirection).multiplyScalar(160);
  const fill = new T.DirectionalLight(0xa9e2ef, 0.79);
  fill.position.set(82, 50, 106);
  env.add(hemi, sun, fill);
  return { env, clock, sky, sea };
}
export function createIsland(T, scene) {
  const rng = seeded(127891),
    rand = (a, b) => mix(a, b, rng()),
    pick = (a) => a[Math.floor(rng() * a.length)];
  const originalFog = scene.fog;
  const fog = new T.FogExp2(0xd7c1b8, 0.00255);
  scene.fog = fog;
  const { env, clock, sky, sea } = environment(T, scene);
  const island = new T.Group();
  island.name = '星港群岛';
  scene.add(island);
  const templates = {
    box: new T.BoxGeometry(1, 1, 1),
    pole: new T.CylinderGeometry(0.5, 0.5, 1, 8),
    round: new T.CylinderGeometry(0.5, 0.5, 1, 24),
    shrub: new T.IcosahedronGeometry(0.5, 1),
    cone: new T.ConeGeometry(0.5, 1, 14),
    sphere: new T.SphereGeometry(0.5, 12, 8),
    ring: new T.TorusGeometry(0.43, 0.07, 7, 36),
  };
  const batches = new Map(),
    owners = [],
    objects = [],
    grid = new Map(),
    tiles = new Map(),
    cellSize = 16.0,
    atlas = buildAtlas(T);
  const dummy = new T.Object3D(),
    normalM = new T.Matrix3(),
    vv = new T.Vector3(),
    nn = new T.Vector3(),
    col3 = new T.Color(),
    up = new T.Vector3(0, 1, 0);
  const bounds = { minX: -146, maxX: 146, minZ: -111, maxZ: 111 },
    spawn = { x: 0, z: 65, yaw: 0 };
  const trainingPads = [
    { x: -5, z: 38 },
    { x: 5, z: 31 },
    { x: 0, z: 20 },
    { x: -11, z: -1 },
    { x: 10, z: -6 },
    { x: 0, z: -16 },
  ];
  let progress = 0,
    kind = '星潮',
    time = 0,
    stateTexture,
    stateData,
    texW,
    disposed = false;
  const tileKey = (x, z) => Math.floor(x / cellSize) + ',' + Math.floor(z / cellSize);
  function owner(id, x, z, opts = {}) {
    const o = {
      id,
      idx: owners.length,
      x,
      z,
      y: opts.y || 0,
      radius: opts.radius || 1,
      height: opts.height || 2,
      kind: opts.kind || 'scenery',
      active: true,
      hp: opts.hp || 1,
      maxHp: opts.hp || 1,
      paint: opts.paint || C.clay,
      seed: rng(),
      phase: 0,
      deadAt: -1,
      flashUntil: -1,
      solid: !!opts.solid,
      hw: opts.hw || 0,
      hd: opts.hd || 0,
      angle: opts.angle || 0,
      spin: opts.spin || 0,
      spinPlane: opts.spinPlane || 0,
      parent: opts.parent || null,
    };
    o.offX = rand(-1, 1);
    o.offZ = rand(-1, 1);
    o.sign = rng() < 0.5 ? -1 : 1;
    owners.push(o);
    if (opts.target) {
      objects.push(o);
      o.hit = (power = 1) => hit(o, power);
      const reach = o.radius + 1.3;
      for (let i = Math.floor((x - reach) / 20); i <= Math.floor((x + reach) / 20); i++)
        for (let j = Math.floor((z - reach) / 20); j <= Math.floor((z + reach) / 20); j++) {
          const k = i + ',' + j;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(o);
        }
    }
    return o;
  }
  function group(o, mat) {
    const key = [mat, Math.floor(o.x / 52), Math.floor(o.z / 52)].join('/');
    if (!batches.has(key)) batches.set(key, { mat, p: [], n: [], c: [], u: [], ids: [], st: [], ix: [] });
    return batches.get(key);
  }
  const surfaceKeys = new Map();
  function surfaceList(code, ...colors) {
    for (const c of colors) surfaceKeys.set(c, code);
  }
  surfaceList(1, C.lane, '#576674');
  surfaceList(2, C.pave, '#d9b28f', '#ddbc9f', '#eacfaa', '#cbb99d', '#c5bba3', '#c3b99f', '#a3b4aa');
  surfaceList(3, ...SHORES.map((s) => s.paint), '#edbe87', '#b8ad92', '#b6bd9b');
  surfaceList(4, C.glass, '#625b79', '#476e82', '#566781', '#6b8991');
  surfaceList(5, C.cream, '#ffd5ad', '#b8dbce', '#e5c2c7', '#c8d1bd', '#e9ccab');
  function writeVertex(g, o, p, n, uv, c) {
    g.p.push(p.x, p.y, p.z);
    g.n.push(n.x, n.y, n.z);
    g.u.push(uv[0], uv[1]);
    g.c.push(c.r, c.g, c.b);
    g.ids.push(o.idx);
    g.st.push(g.code || 0);
    o.visualTop = Math.max(o.visualTop ?? -Infinity, p.y);
  }
  function shape(o, geo, x, y, z, w, h, d, color, turn = 0, mat = 'solid', rx = 0, rz = 0) {
    if (!o || Math.min(w, h, d) <= 0.0001) return;
    const g = group(o, mat),
      src = templates[geo],
      pos = src.attributes.position,
      nor = src.attributes.normal,
      uv = src.attributes.uv,
      base = g.p.length / 3;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, turn, rz, 'YXZ');
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    normalM.getNormalMatrix(dummy.matrix);
    col3.set(color);
    g.code = surfaceKeys.get(color) || 0;
    for (let i = 0; i < pos.count; i++) {
      vv.fromBufferAttribute(pos, i).applyMatrix4(dummy.matrix);
      nn.fromBufferAttribute(nor, i).applyNormalMatrix(normalM);
      writeVertex(g, o, vv, nn, [uv?.getX(i) || 0, uv?.getY(i) || 0], col3);
    }
    if (src.index) {
      for (let i = 0; i < src.index.count; i++) g.ix.push(base + src.index.getX(i));
    } else for (let i = 0; i < pos.count; i++) g.ix.push(base + i);
  }
  const box = (o, x, y, z, w, h, d, c, rot = 0, mat = 'solid') =>
    shape(o, 'box', x, y, z, w, h, d, c, rot, mat);
  const drum = (o, x, y, z, w, h, d, c, mat = 'solid') => shape(o, 'round', x, y, z, w, h, d, c, 0, mat);
  function beam(o, a, b, width, color, mat = 'solid', thickness = width) {
    const av = new T.Vector3(...a),
      bv = new T.Vector3(...b),
      delta = bv.clone().sub(av),
      h = delta.length();
    if (h < 0.001) return;
    const qt = new T.Quaternion().setFromUnitVectors(up, delta.divideScalar(h)),
      e = new T.Euler().setFromQuaternion(qt, 'YXZ'),
      v = av.lerp(bv, 0.5);
    shape(o, 'box', v.x, v.y, v.z, width, h, thickness, color, e.y, mat, e.x, e.z);
  }
  function face(o, points, color, mat = 'solid', uv = null) {
    if (!o || points.length < 3) return;
    const g = group(o, mat),
      base = g.p.length / 3;
    col3.set(color);
    g.code = surfaceKeys.get(color) || 0;
    const v = points.map((p) => new T.Vector3(...p));
    const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
    for (let j = 0; j < v.length; j++) writeVertex(g, o, v[j], n, uv ? uv[j] : [0, 0], col3);
    for (let j = 1; j < v.length - 1; j++) g.ix.push(base, base + j, base + j + 1);
  }
  function floor(o, poly, y, color, mat = 'solid') {
    if (!o || poly.length < 3) return;
    const contour = poly.map((p) => new T.Vector2(p[0], p[1])),
      ts = T.ShapeUtils.triangulateShape(contour, []);
    const g = group(o, mat),
      j = g.p.length / 3;
    col3.set(color);
    g.code = surfaceKeys.get(color) || 0;
    for (const [x, z] of poly) writeVertex(g, o, vv.set(x, y, z), up, [x * 0.12, z * 0.12], col3);
    for (const t of ts) {
      const [a, b, c] = t;
      const aa = poly[a],
        bb = poly[b],
        cc = poly[c];
      const k = (bb[0] - aa[0]) * (cc[1] - aa[1]) - (bb[1] - aa[1]) * (cc[0] - aa[0]);
      g.ix.push(j + a, j + (k < 0 ? b : c), j + (k < 0 ? c : b));
    }
  }
  function local(x, z, a, u, v) {
    return [x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v];
  }
  function sign(o, x, y, z, w, h, a, title, sub, variant) {
    const u = atlas.add(title, sub, variant),
      xx = Math.cos(a) * w * 0.5,
      zz = -Math.sin(a) * w * 0.5;
    face(
      o,
      [
        [x - xx, y - h * 0.5, z - zz],
        [x + xx, y - h * 0.5, z + zz],
        [x + xx, y + h * 0.5, z + zz],
        [x - xx, y + h * 0.5, z - zz],
      ],
      '#ffffff',
      'sign',
      [
        [u[0], u[1]],
        [u[2], u[1]],
        [u[2], u[3]],
        [u[0], u[3]],
      ]
    );
  }
  const bridges = [
    rect(-80, 42, 28, 7.6),
    rect(-77, -48, 30, 7.6),
    rect(88, -42, 36, 8.0),
    rect(91, 17, 29, 7.8),
    rect(77, 68, 20, 4.4),
  ];
  function terrainRegion(name, poly, color, bridge = false) {
    const xs = poly.map((p) => p[0]),
      zs = poly.map((p) => p[1]);
    for (
      let ix = Math.floor(Math.min(...xs) / cellSize);
      ix <= Math.floor(Math.max(...xs) / cellSize);
      ix++
    ) {
      for (
        let iz = Math.floor(Math.min(...zs) / cellSize);
        iz <= Math.floor(Math.max(...zs) / cellSize);
        iz++
      ) {
        const q = clipRect(poly, ix * cellSize, iz * cellSize, (ix + 1) * cellSize, (iz + 1) * cellSize);
        if (q.length < 3) continue;
        const area =
          Math.abs(
            q.reduce((v, a, i) => v + a[0] * q[(i + 1) % q.length][1] - a[1] * q[(i + 1) % q.length][0], 0)
          ) * 0.5;
        if (area < 0.02) continue;
        const x = q.reduce((s, v) => s + v[0], 0) / q.length,
          z = q.reduce((s, v) => s + v[1], 0) / q.length;
        const o = owner(name + '-' + ix + '-' + iz, x, z, { kind: 'ground' });
        o.poly = q;
        o.isGround = true;
        o.bridge = bridge;
        const k = ix + ',' + iz;
        if (!tiles.has(k)) tiles.set(k, []);
        tiles.get(k).push(o);
        floor(o, q, bridge ? -0.009 : -0.071, color);
        for (let i = 0; i < q.length; i++) {
          const a = q[i],
            b = q[(i + 1) % q.length];
          face(
            o,
            [
              [a[0], -0.07, a[1]],
              [b[0], -0.07, b[1]],
              [b[0], bridge ? -0.5 : -1.32, b[1]],
              [a[0], bridge ? -0.5 : -1.32, a[1]],
            ],
            bridge ? '#687a80' : '#c09579'
          );
        }
      }
    }
  }
  for (const s of SHORES) terrainRegion(s.name, s.points, s.paint);
  for (let k = 0; k < bridges.length; k++) terrainRegion('栈桥' + k, bridges[k], '#bda98d', true);
  function tile(x, z) {
    const candidates = tiles.get(tileKey(x, z));
    return candidates?.find((o) => inPoly(x, z, o.poly)) || null;
  }
  function tileNear(x, z) {
    const t = tile(x, z);
    if (t) return t;
    for (const d of [1, 2.8, 5.2])
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const a = tile(x + dx * d, z + dz * d);
        if (a) return a;
      }
    return null;
  }
  function groundAt(x, z) {
    const options = tiles.get(tileKey(x, z));
    return progress < 1 && options?.some((o) => o.active && inPoly(x, z, o.poly)) ? 0 : -1.25;
  }
  function pavement(poly, y, color, mat = 'solid') {
    const xs = poly.map((a) => a[0]),
      zs = poly.map((a) => a[1]);
    for (let ix = Math.floor(Math.min(...xs) / cellSize); ix <= Math.floor(Math.max(...xs) / cellSize); ix++)
      for (
        let iz = Math.floor(Math.min(...zs) / cellSize);
        iz <= Math.floor(Math.max(...zs) / cellSize);
        iz++
      ) {
        const c = tiles.get(ix + ',' + iz);
        if (!c) continue;
        const q = clipRect(poly, ix * cellSize, iz * cellSize, (ix + 1) * cellSize, (iz + 1) * cellSize);
        if (q.length > 2) {
          const cx = q.reduce((s, v) => s + v[0], 0) / q.length,
            cz = q.reduce((s, v) => s + v[1], 0) / q.length;
          const o = tileNear(cx, cz) || c[0];
          floor(o, q, y, color, mat);
        }
      }
  }
  function flatRect(x, z, w, d, y, color, mat = 'solid') {
    pavement(rect(x, z, w, d), y, color, mat);
  }
  function diskPoly(x, z, r, n = 44) {
    return Array.from({ length: n }, (_, j) => [
      x + r * Math.cos((TAU * j) / n),
      z + r * Math.sin((TAU * j) / n),
    ]);
  }
  function rimStrip(o, x, z, r, w, y, color, a0 = 0, a1 = TAU, parts = 48, mat = 'solid') {
    for (let i = 0; i < parts; i++) {
      const a = mix(a0, a1, i / parts),
        b = mix(a0, a1, (i + 1) / parts);
      floor(
        o,
        [
          [x + Math.cos(a) * (r - w * 0.5), z + Math.sin(a) * (r - w * 0.5)],
          [x + Math.cos(a) * (r + w * 0.5), z + Math.sin(a) * (r + w * 0.5)],
          [x + Math.cos(b) * (r + w * 0.5), z + Math.sin(b) * (r + w * 0.5)],
          [x + Math.cos(b) * (r - w * 0.5), z + Math.sin(b) * (r - w * 0.5)],
        ],
        y,
        color,
        mat
      );
    }
  }
  function shoreBands(s, k) {
    const p = s.points,
      center = [p.reduce((n, v) => n + v[0], 0) / p.length, p.reduce((n, v) => n + v[1], 0) / p.length];
    function move(v, d) {
      const dx = v[0] - center[0],
        dz = v[1] - center[1],
        h = Math.hypot(dx, dz);
      return [v[0] + (dx * d) / h, v[1] + (dz * d) / h];
    }
    for (let j = 0; j < p.length; j++) {
      const a = p[j],
        b = p[(j + 1) % p.length],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]),
        steps = Math.ceil(len / 8);
      for (let i = 0; i < steps; i++) {
        const sa = [mix(a[0], b[0], i / steps), mix(a[1], b[1], i / steps)],
          sb = [mix(a[0], b[0], (i + 1) / steps), mix(a[1], b[1], (i + 1) / steps)];
        const mid = move([(sa[0] + sb[0]) * 0.5, (sa[1] + sb[1]) * 0.5], -0.7),
          o = tileNear(...mid);
        if (!o) continue;
        const beach = k === 3 || (k === 0 && sa[1] > 38);
        const run = beach ? 3.8 : 1.1,
          e = move(sa, run),
          f = move(sb, run);
        face(
          o,
          [
            [sa[0], -0.04, sa[1]],
            [e[0], -1.14, e[1]],
            [f[0], -1.14, f[1]],
            [sb[0], -0.04, sb[1]],
          ],
          beach ? '#edbe87' : '#b8ad92'
        );
        const wa = move(sa, run + 2.3),
          wb = move(sb, run + 2.3);
        floor(o, [e, f, wb, wa], -1.18, '#85cfc0', 'glow');
        if ((j + i) % 3 !== 0)
          floor(
            o,
            [move(sa, run + 1.65), move(sb, run + 1.65), move(sb, run + 2.06), move(sa, run + 2.06)],
            -1.153,
            '#d2e8ce',
            'glow'
          );
      }
    }
  }
  SHORES.forEach(shoreBands);
  const crossZ = [-59, -23, 23, 56, 88],
    sideX = [-50, 49];
  function roadX(z, x0, x1, w = 10) {
    flatRect((x0 + x1) / 2, z, x1 - x0, w + 3.5, -0.039, '#c3b99f');
    flatRect((x0 + x1) / 2, z, x1 - x0, w, -0.009, C.lane);
    for (let x = x0 + 3; x < x1 - 1.4; x += 8.6) {
      if (Math.abs(x) < 11 || sideX.some((s) => Math.abs(x - s) < 6)) continue;
      flatRect(x, z, 3.15, 0.12, 0.012, '#e1c38c');
    }
  }
  function roadZ(x, z0, z1, w = 10) {
    flatRect(x, (z0 + z1) / 2, w + 3.5, z1 - z0, -0.04, '#c5bba3');
    flatRect(x, (z0 + z1) / 2, w, z1 - z0, -0.008, C.lane);
    for (let z = z0 + 3; z < z1 - 1; z += 8.2)
      if (!crossZ.some((s) => Math.abs(s - z) < 5.4)) flatRect(x, z, 0.13, 3.25, 0.012, '#dfc18e');
  }
  roadZ(-50, -70, 85, 9.6);
  roadZ(49, -74, 80, 10.4);
  roadZ(0, -92, 98, 19);
  roadX(-59, -59, 65);
  roadX(-23, -64, 68);
  roadX(23, -70, 79);
  roadX(56, -71, 69);
  roadX(88, -47, 39, 7.6);
  roadX(-48, -99, -48, 5.9);
  roadX(42, -97, -48, 6.1);
  roadX(-42, 45, 112, 6.7);
  roadX(17, 46, 114, 6.4);
  for (const side of [-1, 1]) {
    for (let z = -89; z < 95; z += 5.8) {
      if (Math.abs(z + 4) < 17 || crossZ.some((s) => Math.abs(z - s) < 6.8)) continue;
      flatRect(side * 0.13, z, 0.12, 5.65, 0.02, '#eac36d');
      flatRect(side * 4.74, z, 0.15, 2.8, 0.021, '#f3dfb8');
    }
  }
  for (const z of crossZ) {
    for (const d of [-1, 1]) {
      for (let x = -8.1; x < 8.8; x += 1.43) flatRect(x, z + d * 5.75, 0.69, 1.68, 0.019, '#ebdcbf');
      flatRect(d * 4.6, z + d * 7.48, 7.9, 0.19, 0.019, '#e8d9bb');
    }
  }
  pavement(diskPoly(0, -3, 19.1), 0.023, '#ddbc9f');
  pavement(diskPoly(0, -3, 16.7), 0.026, '#eacfaa');
  // A flat orbital mosaic keeps the central training zone and avenue open.
  for (const [r, w, c] of [
    [15.85, 0.25, '#739a9a'],
    [14.91, 0.12, '#a4a89a'],
    [7.1, 0.16, '#a79384'],
    [4.4, 0.09, '#88a4a0'],
  ]) {
    for (let k = 0; k < 54; k++) {
      const a = (k * TAU) / 54,
        b = ((k + 1) * TAU) / 54,
        mid = (a + b) / 2,
        o = tileNear(Math.cos(mid) * r, -3 + Math.sin(mid) * r);
      if (o) rimStrip(o, 0, -3, r, w, 0.036, c, a, b, 1);
    }
  }
  for (let k = 0; k < 8; k++) {
    const a = (k * TAU) / 8;
    const points = [
      [0, -3],
      [Math.cos(a - 0.2) * 2.0, -3 + Math.sin(a - 0.2) * 2.0],
      [Math.cos(a) * (k % 2 ? 3.2 : 4.0), -3 + Math.sin(a) * (k % 2 ? 3.2 : 4.0)],
      [Math.cos(a + 0.2) * 2.0, -3 + Math.sin(a + 0.2) * 2.0],
    ];
    pavement(points, 0.039, k % 2 ? '#a4ad98' : '#bd907d');
  }
  // West flight strip, including its thresholds and side lamps.
  flatRect(-102, -1, 15.2, 137, -0.022, '#b6bd9b');
  flatRect(-102, -1, 13.2, 136, 0.003, '#576674');
  for (let z = -64; z < 65; z += 7) flatRect(-102, z, 0.22, 3.9, 0.019, '#f5e1b9');
  for (const z of [-62, 60])
    for (let i = -4; i <= 4; i++) if (i) flatRect(-102 + i * 1.18, z, 0.62, 5.5, 0.021, '#f4e4c7');
  for (const x of [-108.15, -95.85]) flatRect(x, -1, 0.14, 131, 0.022, '#e5d8ad');
  for (let z = -65; z < 67; z += 10.2)
    for (const x of [-109.3, -94.7]) {
      const o = tileNear(x, z);
      drum(o, x, 0.17, z, 0.43, 0.34, 0.43, C.ink);
      shape(o, 'sphere', x, 0.42, z, 0.34, 0.31, 0.34, '#8fe7dc', 0, 'glow');
    }
  function building(opts) {
    const {
      id,
      x,
      z,
      w,
      d,
      h,
      turn = 0,
      palette = [C.cream, C.teal, C.glass, C.lemon],
      brand,
      sub = '星 港 群 岛',
      variant = 'sea',
      style = 0,
    } = opts;
    const [shell, trim, glass, bright] = palette,
      o = owner(id, x, z, {
        kind: 'building',
        hp: opts.hp || Math.max(6, h * 0.44),
        target: true,
        solid: true,
        hw: w / 2,
        hd: d / 2,
        angle: turn,
        radius: Math.hypot(w, d) * 0.5,
        height: h + 2,
        paint: trim,
      });
    const b = (u, y, v, sw, sh, sd, c, mat = 'solid') => {
      const [px, pz] = local(x, z, turn, u, v);
      box(o, px, y, pz, sw, sh, sd, c, turn, mat);
    };
    const plaque = (u, y, v, sw, sh, title, by, variant) => {
      const [sx, sz] = local(x, z, turn, u, v);
      sign(o, sx, y, sz, sw, sh, turn, title, by, variant);
    };
    b(0, 0.11, 0, w + 1.2, 0.3, d + 1.12, '#cbb99d');
    b(0, 0.36, 0, w + 0.37, 0.42, d + 0.37, trim);
    b(0, h / 2 + 0.36, 0, w, h, d, shell);
    b(0, h + 0.4, 0, w + 0.28, 0.31, d + 0.25, trim);
    b(0, h + 0.64, 0, w - 0.47, 0.16, d - 0.47, '#9b938b');
    const corners = rect(0, 0, w + 0.7, d + 0.4).map(([u, v]) => local(x, z, turn, u, v));
    floor(
      o,
      corners.map(([x, z]) => [x + Math.min(h * 0.22, 4.1), z + Math.min(h * 0.23, 4.2)]),
      0.045,
      '#363b53',
      'shade'
    );
    function front(fw, fd, a, side = false) {
      const add = (u, yy, v, sw, sh, sd, color, mat = 'solid') => {
        const [px, pz] = local(x, z, a, u, fd / 2 + v);
        box(o, px, yy, pz, sw, sh, sd, color, a, mat);
      };
      const bays = Math.max(2, Math.floor(fw / 3.2)),
        span = (fw - 0.8) / bays;
      for (let j = 0; j < bays; j++) {
        const u = -fw * 0.5 + 0.4 + (j + 0.5) * span;
        add(u, 1.8, 0.075, span - 0.34, 2.67, 0.13, glass);
        if (brand && j % 3 !== 2 && (!side || brand === 'COSMOCADE' || brand === 'WAVETONE')) {
          const ab = local(x, z, a, u, fd / 2 + 0.151);
          sign(
            o,
            ab[0],
            1.78,
            ab[1],
            span - 0.41,
            2.52,
            a,
            brand === 'COSMOCADE' ? 'games' : brand === 'WAVETONE' ? 'records' : 'cafe',
            String((j + style) % 3),
            'display'
          );
        }
        add(u, 2.57, 0.153, span - 0.43, 0.27, 0.038, j % 2 ? '#78b0a9' : '#81a4b1');
        add(u, 1.75, 0.177, 0.07, 2.46, 0.045, trim);
        add(u, 0.54, 0.17, span - 0.3, 0.13, 0.24, shell);
      }
      add(0, 3.23, 0.48, fw + 0.2, 0.28, 1.14, trim);
      add(0, 3.18, 1.013, fw + 0.27, 0.085, 0.09, bright, 'glow');
      const levels = Math.max(0, Math.floor((h - 4.05) / 2.78)),
        n = Math.max(2, Math.floor(fw / (style === 2 ? 4.2 : 3.25))),
        dx = (fw - 1.18) / n;
      for (let f = 0; f < levels; f++) {
        const wy = 4.67 + f * 2.7;
        if (style === 0 || style === 3) add(0, wy, 0.08, fw - 0.28, 1.49, 0.19, trim);
        for (let j = 0; j < n; j++) {
          const u = -fw * 0.5 + 0.59 + (j + 0.5) * dx;
          add(
            u,
            wy,
            0.17,
            dx * (style === 2 ? 0.71 : 0.84),
            1.42,
            0.18,
            (f + 2 * j) % 8 === 3 ? '#b4af93' : glass
          );
          add(u, wy + 0.45, 0.281, dx * 0.72, 0.24, 0.024, (f + 2 * j) % 8 === 3 ? '#ece1ad' : '#9ab8b7');
          if ((style + j) % 2 === 0) add(u, wy, 0.287, 0.077, 1.39, 0.025, shell);
        }
        if (style === 1 || style === 3) add(0, wy - 0.89, 0.29, fw + 0.06, 0.13, 0.6, shell);
      }
      add(0, h + 0.03, 0.14, fw + 0.2, 0.18, 0.4, shell);
      if (!side && style !== 1) add(0, h - 0.34, 0.14, fw - 0.06, 0.1, 0.3, bright, 'glow');
    }
    front(w, d, turn);
    front(d, w, turn + Math.PI / 2, true);
    front(d, w, turn - Math.PI / 2, true);
    if (h > 8.5) {
      b(-w * 0.05, h + 1.18, -d * 0.02, w * 0.61, 1.17, d * 0.52, shell);
      b(-w * 0.05, h + 1.84, -d * 0.02, w * 0.63, 0.18, d * 0.55, trim);
    }
    if (style === 0 || style === 3) {
      for (let j = -1; j <= 1; j++)
        b(
          j * 0.73,
          h + 1.26 + (j === 0 ? 0.62 : 0),
          -0.15 * d,
          0.39,
          j === 0 ? 3.13 : 2.01,
          d * 0.42,
          j === 0 ? shell : trim
        );
    } else {
      b(w * 0.22, h + 1.04, -d * 0.2, 2.13, 0.84, 1.52, '#8e9897');
    }
    if (brand) {
      const bw = Math.min(w * 0.88, 15.7),
        height = style === 3 ? 2.45 : 1.83;
      b(0, 3.98, d / 2 + 0.45, bw + 0.34, height + 0.22, 0.52, trim);
      plaque(0, 3.98, d / 2 + 0.728, bw, height, brand, sub, variant);
    }
    return o;
  }
  const p1 = [C.cream, C.teal, C.glass, C.lemon],
    p2 = ['#ffd5ad', C.rose, '#625b79', '#ffd283'],
    p3 = ['#b8dbce', '#568f93', '#476e82', '#f5b77c'],
    p4 = ['#e5c2c7', '#7d779e', '#566781', '#f7d9a0'];
  const mainFronts = [
    [-25, 74, 20, 18, 8.2, 1, 'LUNA LANES', '月球保龄馆', 'night', p4],
    [25, 73, 18, 19, 9.6, 3, 'SUNSPRAY', '向 阳 俱 乐 部', 'sea', p1],
    [-26, 40, 21, 20, 12.9, 0, 'COSMOCADE', '宇 宙 街 机 厅', 'coral', p2],
    [27, 40, 22, 19, 14.3, 3, 'WAVETONE', '浪 潮 唱 片', 'aqua', p3],
    [-28, -39, 20, 18, 15.8, 2, 'ASTER HOUSE', '星 轨 公 寓', 'sun', p1],
    [27, -40, 21, 20, 12.4, 0, 'CITRUS FM', '海 岛 广 播', 'coral', p2],
    [-25, -74, 18, 17, 12.0, 3, 'SUNSET INN', '日 落 旅 店', 'sea', p3],
    [24, -74, 21, 19, 18.0, 1, 'NOVA PIER', '新 星 港 湾', 'night', p4],
    [32, -3, 22, 17, 8.9, 1, 'NEPTUNE', '海 王 露 台', 'sun', p1],
    [-62, 7, 14, 13, 6.4, 3, 'LIME SODA', '青 柠 汽 水', 'aqua', p2],
    [62, 40, 16, 12, 7.7, 2, 'RELAY', '海 岸 邮 局', 'sea', p3],
    [-63, 73, 16, 13, 8.4, 3, 'PALMA', '棕 榈 花 店', 'aqua', p1],
  ];
  for (const [x, z, w, d, h, style, brand, sub, variant, palette] of mainFronts) {
    const turn = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    const o = building({ id: brand, x, z, w, d, h, turn, style, palette, brand, sub, variant });
    if (['COSMOCADE', 'WAVETONE', 'NOVA PIER'].includes(brand)) {
      const sideZ = z + w * 0.5;
      box(o, x, h * 0.65, sideZ + 0.51, d * 0.89, 2.76, 0.64, palette[1]);
      sign(o, x, h * 0.65, sideZ + 0.836, d * 0.84, 2.55, 0, brand, sub, variant);
      for (const s of [-1, 1])
        box(o, x + s * (d * 0.45 + 0.26), h * 0.66, sideZ + 0.4, 0.27, 3.53, 0.57, palette[3], 0, 'glow');
      if (brand === 'COSMOCADE') {
        const sx = x + d * 0.31;
        shape(o, 'ring', sx, h + 3.45, z + 1.2, 5.8, 5.8, 2.65, '#ffc36d', -0.16, 'glow');
        shape(o, 'sphere', sx, h + 3.42, z + 1.2, 2.55, 2.55, 2.55, '#79c9ba');
        box(o, sx, h + 1.73, z + 1.18, 0.54, 2.36, 0.68, palette[1]);
      }
      if (brand === 'WAVETONE') {
        for (let j = 0; j < 5; j++)
          box(
            o,
            x + (j - 2) * 0.75,
            h + 1.32 + j * 0.31,
            z - w * 0.2,
            0.42,
            2.4 + j * 0.54,
            2.1,
            palette[j % 2],
            0
          );
      }
    }
  }
  // Low, contrasting rooflines continue around the back lanes.
  const rear = [
    [-40, 40, 8.0, 12, 5.3],
    [-40, -39, 8, 13, 5.5],
    [-63, -37, 13, 12, 6.6],
    [-63, 40, 12, 12, 8.6],
    [-62, -10, 13, 10, 6.1],
    [66, -7, 12, 11, 7.4],
    [63, -39, 12, 13, 6.8],
    [42, 73, 8, 11, 4.9],
    [-41, 73, 8, 14, 4.8],
    [-40, -72, 8.5, 12, 5.3],
    [42, -72, 8.0, 12.0, 6.3],
    [14, -89, 7, 8, 6.3],
    [-12, -87, 8, 9, 8.0],
  ];
  rear.forEach(([x, z, w, d, h], i) =>
    building({
      id: '工作间' + i,
      x,
      z,
      w,
      d,
      h,
      turn: i % 2 ? 0 : Math.PI / 2,
      style: i % 4,
      palette: [p1, p2, p3, p4][i % 4],
    })
  );
  function beaconTower() {
    const x = -31,
      z = -4,
      o = owner('轨道观星台', x, z, {
        kind: 'tower',
        hp: 14,
        target: true,
        solid: true,
        radius: 8.75,
        height: 43.6,
        paint: C.lemon,
      });
    drum(o, x, 0.21, z, 17.2, 0.56, 17.2, '#c3ac9a');
    drum(o, x, 0.75, z, 15.45, 0.81, 15.45, C.teal);
    drum(o, x, 2.0, z, 13.2, 2.4, 13.2, C.cream);
    drum(o, x, 3.68, z, 14.1, 0.54, 14.1, C.clay);
    for (let j = 0; j < 8; j++) {
      const a = (j * TAU) / 8,
        dx = Math.cos(a),
        dz = Math.sin(a);
      beam(
        o,
        [x + 5.4 * dx, 3.7, z + 5.4 * dz],
        [x + 1.28 * dx, 22.6, z + 1.28 * dz],
        0.67,
        j % 2 ? C.cream : C.clay,
        'solid',
        0.91
      );
      if (j % 2 === 0)
        beam(
          o,
          [x + 5.73 * dx, 3.8, z + 5.73 * dz],
          [x + 1.49 * dx, 22.54, z + 1.49 * dz],
          0.115,
          '#ffcf86',
          'glow'
        );
    }
    drum(o, x, 12.5, z, 2.15, 18, 2.15, C.glass);
    for (const [y, d, h, c] of [
      [22.7, 8.3, 0.48, C.teal],
      [23.4, 11.5, 0.72, C.clay],
      [24.1, 13, 0.54, C.cream],
      [25.42, 10.34, 2.4, C.glass],
      [26.88, 12.9, 0.35, C.cream],
      [27.18, 12.1, 0.22, C.lemon],
      [27.83, 8.2, 0.7, C.teal],
    ]) {
      drum(o, x, y, z, d, h, d, c, c === C.lemon ? 'glow' : 'solid');
    }
    for (let j = 0; j < 14; j++) {
      const a = (j * TAU) / 14;
      box(o, x + 5.19 * Math.cos(a), 25.48, z + 5.19 * Math.sin(a), 0.17, 2.1, 0.17, C.cream);
    }
    drum(o, x, 30.15, z, 0.89, 5.02, 0.89, C.teal);
    const rotor = owner('星环机械', x, z, {
      y: 35.15,
      kind: 'ornament',
      parent: o,
      spin: 0.084,
      spinPlane: 0,
    });
    shape(rotor, 'sphere', x, 35.1, z, 5.4, 5.4, 5.4, C.lemon);
    shape(rotor, 'ring', x, 35.1, z, 11.5, 11.5, 3.7, C.cream, 0.42, 'solid', 0.8, 0.25);
    shape(rotor, 'ring', x, 35.1, z, 12.6, 12.6, 2.12, C.clay, -0.47, 'glow', 0.2, -0.5);
    const sx = x + 5.5;
    box(o, sx, 4.45, z + 5.2, 9.65, 2.0, 0.42, C.teal, -0.23);
    sign(o, sx - 0.045, 4.45, z + 5.42, 9.41, 1.83, -0.23, 'ORBIT 87', '星 环 观 测 站', 'sea');
    o.height = 42.4;
  }
  beaconTower();
  function crate(x, z, w = 2.85, paint = C.orange) {
    const o = owner('货箱-' + objects.length, x, z, {
      kind: 'crate',
      hp: 1.6,
      solid: true,
      target: true,
      radius: w * 0.66,
      hw: w / 2,
      hd: w * 0.4,
      height: w * 0.73,
      paint,
    });
    box(o, x, w * 0.355, z, w, w * 0.71, w * 0.8, paint);
    for (let i = 0; i < 5; i++)
      box(o, x - w * 0.37 + i * w * 0.185, w * 0.36, z + w * 0.41, w * 0.053, w * 0.59, 0.068, '#e2b99b');
    for (const s of [-1, 1]) {
      box(o, x + s * w * 0.41, w * 0.36, z, w * 0.09, w * 0.73, w * 0.85, C.ink);
      box(o, x, w * 0.72, z + s * w * 0.34, w * 0.83, 0.085, 0.13, C.cream);
    }
    face(
      o,
      [
        [x - 0.33, w * 0.44, z + w * 0.428],
        [x + 0.28, w * 0.44, z + w * 0.428],
        [x + 0.28, w * 0.56, z + w * 0.428],
        [x - 0.33, w * 0.56, z + w * 0.428],
      ],
      C.cream,
      'glow'
    );
    return o;
  }
  function container(x, z, a, tint, stack = false) {
    const w = 6.5,
      d = 3,
      h = 2.64,
      base = stack ? h : 0;
    const o = owner('港口集装舱' + objects.length, x, z, {
      kind: 'cargo',
      y: base,
      hp: 2.45,
      solid: true,
      target: true,
      radius: 3.65,
      hw: w / 2,
      hd: d / 2,
      angle: a,
      height: base + h,
      paint: tint,
    });
    const part = (u, yy, v, ww, hh, dd, c) => {
      const [px, pz] = local(x, z, a, u, v);
      box(o, px, yy + base, pz, ww, hh, dd, c, a);
    };
    part(0, h * 0.5, 0, w, h, d, tint);
    for (let j = -5; j <= 5; j++)
      for (const s of [-1, 1]) part(j * 0.54, h / 2, s * 1.51, 0.12, h - 0.29, 0.11, tint);
    for (const s of [-1, 1]) {
      part(s * (w * 0.5 - 0.08), h * 0.5, 0, 0.18, h + 0.06, d + 0.1, '#55747b');
      part(0, h - 0.05, s * 1.52, w, 0.19, 0.1, C.cream);
    }
    const [sx, sz] = local(x, z, a, 0, 1.59);
    sign(o, sx, base + 1.49, sz, 2.25, 0.75, a, 'SH / 87', '港 务 舱', 'sea');
    return o;
  }
  function crane(x, z, mirror = false) {
    const o = owner('潮汐门式吊机' + x, x, z, {
        kind: 'crane',
        target: true,
        solid: true,
        hp: 13,
        radius: 4.5,
        hw: 2.3,
        hd: 3.7,
        height: 25.6,
        paint: C.clay,
      }),
      s = mirror ? -1 : 1;
    box(o, x, 0.3, z, 5.6, 0.64, 8, C.blue);
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        beam(o, [x + u * 2.25, 0.61, z + v * 3.03], [x + u * 1.1, 16.5, z + v * 1.64], 0.52, C.clay);
        beam(o, [x + u * 2.03, 2.6, z + v * 2.8], [x - u * 1.23, 10.8, z + v * 2.01], 0.22, C.cream);
      }
    box(o, x, 16.6, z, 4.2, 1.05, 4.8, C.teal);
    box(o, x, 17.7, z, 3.9, 1.16, 4.4, C.cream);
    box(o, x, 18.43, z, 3.25, 0.6, 3.68, C.glass);
    const tip = x + s * 12.3;
    beam(o, [x - s * 4.8, 19.25, z], [tip, 19.25, z], 0.58, C.clay, 'solid', 1.25);
    beam(o, [x - s * 2, 24.3, z], [tip, 19.28, z], 0.26, C.cream);
    beam(o, [x - s * 2, 24.3, z], [x - s * 4.8, 19.25, z], 0.25, C.cream);
    beam(o, [x, 18.5, z], [x - s * 2, 24.3, z], 0.36, C.clay);
    for (let i = 0; i < 7; i++) {
      const xx = x + s * i * 1.55;
      beam(o, [xx, 19.5, z], [xx + s * 0.84, 20.35 + i * 0.1, z], 0.12, C.cream);
    }
    beam(o, [tip - 0.3, 19.21, z], [tip - 0.3, 10.8, z], 0.055, C.ink);
    beam(o, [tip + 0.3, 19.21, z], [tip + 0.3, 10.8, z], 0.055, C.ink);
    box(o, tip, 10.48, z, 1.03, 0.55, 0.72, C.lemon);
    shape(o, 'ring', tip, 9.95, z, 1.1, 1.35, 0.74, C.ink);
    box(o, x - s * 4.2, 18.88, z, 2.65, 1.71, 2.21, C.teal);
  }
  crane(103, -53);
  crane(126, -25, true);
  flatRect(118, -20, 32, 67, -0.023, '#a3b4aa');
  flatRect(117, 18, 32, 16, -0.021, '#d9b28f');
  for (let z = -53; z <= 29; z += 5) for (const x of [102, 133]) flatRect(x, z, 0.22, 3.4, 0.022, '#edcf82');
  for (const [x, z, a, c] of [
    [114, -56, 0.02, C.rose],
    [119, -49, 0.03, C.teal],
    [117, -33, 0, C.orange],
    [108, -29, 0, C.teal],
    [116, -25, 0, C.lilac],
    [128, -44, Math.PI / 2, C.orange],
    [126, -7, 0, C.rose],
    [116, -7, 0, C.blue],
    [107, 6, 0, C.orange],
    [128, 6, 0, C.aqua],
    [124, 24, 0.02, C.lilac],
    [116, 28, -0.04, C.rose],
  ])
    container(x, z, a, c);
  for (const [x, z] of [
    [119, -49],
    [116, -25],
    [116, -7],
    [128, 6],
  ])
    container(x, z, 0, C.mint, true);
  building({
    id: '港务俱乐部',
    x: 116,
    z: 37,
    w: 16,
    d: 8,
    h: 5.9,
    brand: 'HARBOR LINE',
    sub: '星 港 货 运',
    variant: 'sea',
    style: 1,
    palette: p3,
  });
  function hangar(x, z, n) {
    const w = 16,
      d = 17,
      h = 5.1,
      o = owner('彩翼机库' + n, x, z, {
        kind: 'hangar',
        hp: 7.5,
        solid: true,
        target: true,
        radius: 11.8,
        hw: w / 2,
        hd: d / 2,
        height: 8.0,
        paint: C.blue,
      });
    box(o, x, 0.2, z, w + 0.5, 0.44, d + 0.5, C.pave);
    box(o, x, 2.8, z, w, h, d, '#c8d1bd');
    for (let j = 0; j < 9; j++) {
      const u0 = -w / 2 + (j * w) / 9,
        u1 = -w / 2 + ((j + 1) * w) / 9,
        h0 = 5.05 + 2.8 * Math.sin((Math.PI * j) / 9),
        h1 = 5.05 + 2.8 * Math.sin((Math.PI * (j + 1)) / 9);
      face(
        o,
        [
          [x + u0, h0, z + d / 2],
          [x + u1, h1, z + d / 2],
          [x + u1, h1, z - d / 2],
          [x + u0, h0, z - d / 2],
        ],
        j % 2 ? '#8da8ad' : '#a5b6b1'
      );
      for (const s of [-1, 1])
        face(
          o,
          [
            [x + u0, 5, z + (s * d) / 2],
            [x + u1, 5, z + (s * d) / 2],
            [x + u1, h1, z + (s * d) / 2],
            [x + u0, h0, z + (s * d) / 2],
          ],
          C.teal
        );
    }
    box(o, x, 2.0, z + d / 2 + 0.1, 13.1, 3.56, 0.19, '#6b8991');
    for (let j = -4; j <= 4; j++) box(o, x + j * 1.37, 2.01, z + d / 2 + 0.235, 0.08, 3.51, 0.07, '#acb7a7');
    sign(o, x, 5.45, z + d / 2 + 0.07, 7.2, 1.5, 0, 'AERO ' + n, '飞 行 俱 乐 部', 'sun');
  }
  hangar(-124, 24, '01');
  hangar(-124, -20, '02');
  {
    const x = -119,
      z = -57,
      o = owner('流星控制台', x, z, {
        target: true,
        solid: true,
        kind: 'tower',
        hp: 8,
        radius: 3.75,
        height: 16.1,
        paint: C.teal,
      });
    drum(o, x, 0.28, z, 7.4, 0.58, 7.4, C.pave);
    drum(o, x, 5.3, z, 3.3, 10.0, 3.3, '#e9ccab');
    drum(o, x, 10.52, z, 6.31, 0.68, 6.31, C.clay);
    drum(o, x, 12.17, z, 5.58, 2.8, 5.58, C.glass);
    drum(o, x, 13.75, z, 6.63, 0.4, 6.63, C.cream);
    for (let j = 0; j < 9; j++) {
      const a = (j * TAU) / 9;
      box(o, x + Math.cos(a) * 2.78, 12.16, z + Math.sin(a) * 2.78, 0.11, 2.56, 0.11, C.cream);
    }
    const rotor = owner('气象雷达', x, z, { y: 14.93, parent: o, spin: 0.72 });
    box(rotor, x, 14.83, z, 3.68, 0.4, 0.22, C.rose);
    box(rotor, x, 15.14, z, 0.23, 0.76, 0.24, C.teal);
  }
  // A compact resort, surfboards and umbrellas mark the sandy, separate southern key.
  building({
    id: '海浪糖果屋',
    x: 98,
    z: 59,
    w: 13,
    d: 8,
    h: 4.8,
    turn: Math.PI / 2,
    style: 0,
    brand: 'WAVE POP',
    sub: '玻 璃 海 湾',
    variant: 'coral',
    palette: p2,
    hp: 4,
  });
  function umbrella(x, z, shade) {
    const o = owner('太阳伞' + objects.length, x, z, {
      kind: 'prop',
      target: true,
      solid: false,
      hp: 1.25,
      radius: 1.8,
      height: 3.1,
      paint: shade,
    });
    shape(o, 'pole', x, 1.45, z, 0.105, 2.85, 0.105, C.cream);
    for (let j = 0; j < 10; j++) {
      const a = (j * TAU) / 10,
        b = ((j + 1) * TAU) / 10;
      face(
        o,
        [
          [x, 3.12, z],
          [x + 1.91 * Math.cos(a), 2.42, z + 1.91 * Math.sin(a)],
          [x + 1.91 * Math.cos(b), 2.42, z + 1.91 * Math.sin(b)],
        ],
        j % 2 ? C.cream : shade
      );
    }
    box(o, x + 1.02, 0.27, z + 0.32, 0.77, 0.23, 1.82, '#e2bf8c');
    box(o, x + 1.02, 0.41, z + 0.32, 0.69, 0.065, 1.69, shade);
  }
  for (const [x, z, c] of [
    [81, 75, C.rose],
    [86, 68, C.aqua],
    [97, 68, C.orange],
    [108, 56, C.rose],
    [114, 54, C.teal],
    [62, 78, C.teal],
    [54, 83, C.orange],
  ])
    umbrella(x, z, c);
  for (const [x, z] of [
    [14, 50],
    [-13.4, 48],
    [14.6, 31],
    [-15, 19],
    [20, 3],
    [-22, -28],
    [43, 12],
    [64, 14],
    [-57, 55],
    [-113, 49],
    [104, -40],
    [127, 17],
    [86, 62],
    [-38, 62],
    [35, -83],
    [47, -65],
  ]) {
    crate(x, z, rand(1.8, 2.8), pick([C.orange, C.clay, C.aqua, C.lilac]));
  }
  function palm(x, z, s, variant) {
    const angle = rand(0, TAU),
      dx = Math.cos(angle),
      dz = Math.sin(angle),
      h = s * (7.0 + rand(-0.55, 1.2)),
      bend = s * rand(0.6, 1.05);
    const o = owner('棕榈' + owners.length, x, z, {
      kind: 'palm',
      target: true,
      hp: 2.65,
      solid: true,
      radius: 0.41 * s,
      height: h + 2.3,
      paint: '#62a380',
    });
    const center = (t) => [x + dx * bend * t * t, h * t, z + dz * bend * t * t];
    for (let j = 0; j < 8; j++) {
      const a = center(j / 8),
        b = center((j + 1) / 8);
      beam(
        o,
        a,
        b,
        s * (0.49 - j * 0.025),
        j % 3 === 0 ? '#b79d7d' : '#a98d72',
        'solid',
        s * (0.47 - j * 0.023)
      );
    }
    const crown = center(1),
      leafColors = variant
        ? ['#3e8f87', '#4b9e86', '#6cb093', '#80ae88']
        : ['#4a8973', '#579d7b', '#78ae7b', '#9fb87a'];
    for (let j = 0; j < 11; j++) {
      const a = j * 2.39996 + angle,
        ux = Math.cos(a),
        uz = Math.sin(a),
        lx = -uz,
        lz = ux;
      const len = s * rand(2.7, 4.25),
        lift = s * rand(0.95, 2.05),
        fall = s * rand(0.84, 2.0);
      const p = (t) => [
        crown[0] + ux * len * t,
        crown[1] + Math.sin(t * Math.PI * 0.84) * lift - fall * t * t,
        crown[2] + uz * len * t,
      ];
      for (let k = 0; k < 7; k++) {
        const t = k / 7,
          mid = p(t),
          next = p((k + 1) / 7),
          width = s * (0.17 + 0.82 * Math.sin(Math.PI * (t * 0.82 + 0.09)));
        if (k < 4) beam(o, mid, next, s * 0.085, '#6f9c74');
        for (const side of [-1, 1]) {
          const tip = [
            next[0] + lx * side * width + ux * 0.44 * s,
            next[1] - 0.51 * width,
            next[2] + lz * side * width + uz * 0.44 * s,
          ];
          const ridge = [(mid[0] + tip[0]) * 0.5, (mid[1] + tip[1]) * 0.5 + 0.1 * s, (mid[2] + tip[2]) * 0.5];
          face(o, [mid, ridge, next], leafColors[(j + k) % 4]);
          face(o, [ridge, tip, next], leafColors[(j + 1) % 4]);
        }
      }
    }
    // A low-contrast contact shadow grounds the toy foliage without a shadow-map pass.
    const ex = x + 3.1 * s,
      ez = z + 3.8 * s;
    floor(
      o,
      [
        [x - 0.19 * s, z],
        [x + 0.22 * s, z - 0.13 * s],
        [ex + 0.18 * s, ez],
        [ex - 0.15 * s, ez + 0.14 * s],
      ],
      0.047,
      '#3a4550',
      'shade'
    );
    for (let j = 0; j < 8; j++) {
      const a = angle + (j * TAU) / 8,
        r = 2.22 * s;
      floor(
        o,
        [
          [ex, ez],
          [ex + Math.cos(a - 0.19) * r * 0.6, ez + Math.sin(a - 0.19) * r * 0.48],
          [ex + Math.cos(a) * r, ez + Math.sin(a) * r * 0.69],
          [ex + Math.cos(a + 0.19) * r * 0.55, ez + Math.sin(a + 0.19) * r * 0.48],
        ],
        0.048,
        '#3a4550',
        'shade'
      );
    }
  }
  for (const z of [-84, -68, -48, -33, -15, 10, 34, 48, 68, 79, 94]) {
    for (const side of [-1, 1]) {
      if (z === -15 && side === -1) continue;
      const x = side * (Math.abs(z + 3) < 18 ? 19.9 : 11.35);
      palm(x, z + (side < 0 ? 0.5 : -0.45), rand(0.85, 1.19), side > 0);
    }
  }
  for (const [x, z] of [
    [73, 73],
    [84, 58],
    [78, 86],
    [104, 51],
    [108, 66],
    [62, 75],
    [57, 83],
    [-64, 64],
    [-53, 83],
    [-65, -56],
    [55, -77],
    [85, 16],
    [112, 39],
    [136, 15],
    [-133, 57],
    [-89, 69],
    [-117, 66],
  ])
    palm(x, z, rand(0.76, 1.18), rng() > 0.5);
  function streetlamp(x, z, a) {
    const o = tileNear(x, z);
    if (!o) return;
    shape(o, 'pole', x, 2.71, z, 0.135, 5.45, 0.135, '#548384');
    drum(o, x, 0.31, z, 0.45, 0.56, 0.45, C.teal);
    drum(o, x, 1.12, z, 0.23, 1.41, 0.23, '#73a299');
    const lx = x + Math.sin(a) * 0.91,
      lz = z + Math.cos(a) * 0.91;
    beam(o, [x, 4.87, z], [lx, 5.54, lz], 0.106, C.teal);
    shape(o, 'sphere', lx, 5.68, lz, 0.52, 0.5, 0.52, '#ffe6ad', 0, 'glow');
    drum(o, lx, 5.41, lz, 0.4, 0.1, 0.4, C.teal);
  }
  for (let z = -78; z < 93; z += 17.1) {
    if (Math.abs(z + 3) < 18 || crossZ.some((i) => Math.abs(z - i) < 5.0)) continue;
    for (const s of [-1, 1]) streetlamp(s * 10.4, z + s * 0.77, (-s * Math.PI) / 2);
  }
  for (const z of [-59, 23, 56]) for (const x of [-41, -12, 13, 38, 59]) streetlamp(x, z + 6.1, Math.PI);
  function bench(x, z, angle) {
    const o = tileNear(x, z);
    if (!o) return;
    for (let j = 0; j < 4; j++) {
      const p = local(x, z, angle, 0, (j - 1.5) * 0.14);
      box(o, p[0], 0.59, p[1], 2.37, 0.1, 0.102, '#c69167', angle);
    }
    for (let j = 0; j < 2; j++) {
      const p = local(x, z, angle, 0, -0.36);
      box(o, p[0], 0.88 + j * 0.2, p[1], 2.34, 0.16, 0.083, '#d2a278', angle);
    }
    for (const s of [-1, 1]) {
      const p = local(x, z, angle, s * 0.85, 0);
      box(o, p[0], 0.33, p[1], 0.13, 0.52, 0.55, C.teal, angle);
    }
  }
  for (const z of [-45, -32, 33, 47, 71]) {
    bench(-13.3, z, Math.PI / 2);
    bench(13.3, z + 1, -Math.PI / 2);
  }
  for (const s of [-1, 1]) {
    bench(s * 16.8, -1, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    bench(s * 15.5, 5.5, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  for (const [x, z, a] of [
    [-104, 72, 0],
    [98, 19, -Math.PI / 2],
    [-117, 54, 0],
    [95, 66, 0],
  ])
    bench(x, z, a);
  // Deck planks and painted balusters make the crossings visible from above.
  for (const [i, q] of bridges.entries()) {
    const xs = q.map((p) => p[0]),
      zs = q.map((p) => p[1]),
      xmin = Math.min(...xs),
      xmax = Math.max(...xs),
      z0 = Math.min(...zs),
      z1 = Math.max(...zs);
    for (let x = xmin + 0.5; x < xmax; x += 1.2) {
      const o = tileNear(x, (z0 + z1) / 2);
      if (!o) continue;
      for (const z of [z0 + 0.31, z1 - 0.31]) box(o, x, 0.075, z, 1.14, 0.12, 0.58, '#d6b894');
    }
    for (const z of [z0 + 0.15, z1 - 0.15]) {
      for (let x = xmin + 1.5; x < xmax - 1; x += 3.4) {
        const o = tileNear(x, (z0 + z1) / 2);
        if (o) {
          box(o, x, 0.69, z, 0.15, 1.38, 0.15, C.teal);
          box(o, x + 1.4, 1.13, z, 2.9, 0.09, 0.12, C.cream);
        }
      }
    }
  }
  {
    const x = 0,
      z = -79,
      o = tileNear(x, z);
    for (const s of [-1, 1]) {
      box(o, s * 11.3, 4.3, z, 0.64, 8.6, 0.72, C.teal);
      box(o, s * 11.3, 0.46, z, 1.1, 0.92, 1.1, C.clay);
    }
    beam(o, [-11.3, 8.32, z], [11.3, 8.32, z], 0.34, C.cream);
    box(o, 0, 8.02, z, 15.7, 2.46, 0.52, C.clay);
    sign(o, 0, 8.05, z + 0.28, 15.31, 2.2, 0, 'STAR HARBOR', '★  星 港 群 岛  ★', 'sea');
  }
  {
    const x = -12.9,
      z = 28,
      o = tileNear(x, z);
    box(o, x, 4.25, z, 0.37, 8.54, 0.45, C.teal);
    for (const [h, title, sub, side] of [
      [6.7, 'AERO  ←', '飞 行 俱 乐 部', -1],
      [5.2, 'PIER  →', '彩 带 码 头', 1],
    ]) {
      box(o, x + side * 0.7, h, z, 4.2, 1.2, 0.27, C.cream);
      sign(o, x + side * 0.7, h, z + 0.16, 4.04, 1.06, 0, title, sub, 'sea');
    }
  }
  // Windsocks and windwheels give the airfield its own moving silhouette.
  for (const [x, z, s] of [
    [-88, -61, 1.0],
    [-132, 56, 0.79],
  ]) {
    const o = owner('彩轮' + owners.length, x, z, {
      kind: 'windwheel',
      target: true,
      solid: true,
      hp: 5,
      radius: 0.67,
      height: 13.2 * s,
      paint: C.teal,
    });
    shape(o, 'pole', x, 5.1 * s, z, 0.47 * s, 10.2 * s, 0.47 * s, C.cream);
    const wh = owner('旋转风轮' + x, x, z, {
      kind: 'ornament',
      y: 10.0 * s,
      parent: o,
      spin: 0.92,
      spinPlane: 1,
    });
    for (let j = 0; j < 6; j++) {
      const a = (j * TAU) / 6,
        px = Math.cos(a),
        py = Math.sin(a);
      const points = [
        [x + 0.48 * s * px, 10 * s + 0.48 * s * py, z],
        [x + 3.1 * s * px, 10 * s + 3.1 * s * py, z],
        [x + 3.12 * s * px - 0.73 * s * py, 10 * s + 3.12 * s * py + 0.73 * s * px, z],
      ];
      face(wh, points, j % 2 ? C.clay : C.lemon);
    }
    shape(wh, 'sphere', x, 10 * s, z, 0.97 * s, 0.97 * s, 0.97 * s, C.teal);
  }
  // A handful of original route banners hang above the commercial block.
  for (const z of [50, -64]) {
    const owner0 = tileNear(0, z);
    beam(owner0, [-11.1, 7.65, z], [0, 7.24, z], 0.045, C.ink);
    beam(owner0, [0, 7.24, z], [11.1, 7.65, z], 0.045, C.ink);
    for (const x of [-11.1, 11.1]) shape(owner0, 'pole', x, 3.83, z, 0.11, 7.66, 0.11, '#719e91');
    for (let j = -5; j <= 5; j++) {
      const x = j * 1.49,
        y = 7.21 + Math.abs(x) * 0.037;
      face(
        owner0,
        [
          [x - 0.38, y, z],
          [x + 0.38, y, z],
          [x - 0.1, y - 0.73, z + 0.12],
        ],
        [C.teal, C.lemon, C.rose, C.cream][(j + 5) % 4]
      );
    }
  }
  // Parked collectible coupes and short cargo carts add a human scale to the street.
  function coupe(x, z, angle, paint) {
    const o = owner('展示跑车' + objects.length, x, z, {
      kind: 'toycar',
      solid: true,
      target: true,
      hp: 2.7,
      hw: 1.0,
      hd: 2.17,
      angle,
      radius: 2.39,
      height: 1.54,
      paint,
    });
    const part = (u, y, v, w, h, d, c, mat = 'solid') => {
      const p = local(x, z, angle, u, v);
      box(o, p[0], y, p[1], w, h, d, c, angle, mat);
    };
    part(0, 0.44, 0, 1.96, 0.36, 4.31, C.ink);
    part(0, 0.69, 0, 2.06, 0.39, 4.1, paint);
    part(0, 0.89, -1.38, 1.95, 0.13, 1.27, paint);
    part(0, 0.91, 1.41, 1.84, 0.13, 0.83, paint);
    const cv = (u, y, v) => {
      const p = local(x, z, angle, u, v);
      return [p[0], y, p[1]];
    };
    face(
      o,
      [cv(-0.91, 0.87, -0.82), cv(0.91, 0.87, -0.82), cv(0.7, 1.43, -0.17), cv(-0.7, 1.43, -0.17)],
      C.glass
    );
    face(
      o,
      [cv(-0.7, 1.43, -0.17), cv(0.7, 1.43, -0.17), cv(0.69, 1.43, 0.48), cv(-0.69, 1.43, 0.48)],
      paint
    );
    face(
      o,
      [cv(-0.69, 1.43, 0.48), cv(0.69, 1.43, 0.48), cv(0.89, 0.87, 1.13), cv(-0.89, 0.87, 1.13)],
      C.glass
    );
    for (const s of [-1, 1]) {
      face(
        o,
        [
          cv(s * 0.89, 0.88, -0.76),
          cv(s * 0.7, 1.42, -0.14),
          cv(s * 0.69, 1.42, 0.47),
          cv(s * 0.88, 0.88, 1.08),
        ],
        C.glass
      );
      part(s * 0.48, 0.71, -2.06, 0.61, 0.15, 0.067, '#ffe3af', 'glow');
      part(s * 0.64, 0.68, 2.05, 0.39, 0.14, 0.065, C.rose, 'glow');
      for (const vz of [-1.28, 1.26]) {
        const w = local(x, z, angle, s * 0.99, vz),
          hub = local(x, z, angle, s * 1.13, vz);
        shape(o, 'pole', w[0], 0.43, w[1], 0.74, 0.25, 0.74, '#344752', angle, 'solid', 0, Math.PI / 2);
        shape(o, 'pole', hub[0], 0.43, hub[1], 0.38, 0.045, 0.38, '#bad4cc', angle, 'solid', 0, Math.PI / 2);
      }
    }
    part(0, 0.98, 1.85, 1.7, 0.105, 0.24, C.ink);
  }
  coupe(14.2, 43.3, -0.055, C.aqua);
  coupe(-15.1, 46.1, Math.PI + 0.06, C.pink);
  coupe(-39.8, 4.6, 0.31, C.lemon);
  coupe(41.4, -51.9, -Math.PI / 2, C.clay);
  coupe(-116.7, 38.8, 1.56, C.aqua);
  // Colored pencil grain and paper-joint details keep large toy surfaces legible.
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = grainCanvas.height = 128;
  const brush = grainCanvas.getContext('2d'),
    grainPixels = brush.createImageData(128, 128),
    noiseRng = seeded(338717);
  for (let i = 0; i < grainPixels.data.length; i += 4) {
    const v = Math.floor(noiseRng() * 255);
    grainPixels.data.set([v, v, v, 255], i);
  }
  brush.putImageData(grainPixels, 0, 0);
  const grainMap = new T.CanvasTexture(grainCanvas);
  grainMap.wrapS = grainMap.wrapT = T.RepeatWrapping;
  grainMap.anisotropy = 4;
  for (const o of owners) {
    o.height = Math.max(o.height, o.visualTop ?? o.height);
    if (o.parent) o.parent.height = Math.max(o.parent.height, o.height);
  }
  texW = T.MathUtils.ceilPowerOfTwo(Math.max(1, owners.length));
  stateData = new Float32Array(texW * 3 * 4);
  stateTexture = new T.DataTexture(stateData, texW, 3, T.RGBAFormat, T.FloatType);
  stateTexture.magFilter = stateTexture.minFilter = T.NearestFilter;
  stateTexture.generateMipmaps = false;
  stateTexture.needsUpdate = true;
  for (const o of owners) {
    const j = 4 * o.idx;
    stateData.set([o.x, o.y, o.z, o.seed], j);
    stateData.set([1, 0, 0, 0], 4 * (2 * texW + o.idx));
  }
  function styled(mat, label) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.starState = { value: stateTexture };
      shader.uniforms.starGrain = { value: grainMap };
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
attribute float starOwner;
attribute float starSurface;
uniform sampler2D starState;
varying float vStarFlash;
varying float vStarSurface;
varying vec3 vStarPos,vStarNormal;
vec4 starRow(float row){return texture2D(starState,vec2((starOwner+.5)/${texW.toFixed(1)},(row+.5)/3.));}
vec3 starTurn(vec3 v,vec4 origin,vec4 drift,vec4 fx){
 float a=fx.w,cs=cos(a),sn=sin(a);v.xy=mat2(cs,sn,-sn,cs)*v.xy;
 a=fx.z;cs=cos(a);sn=sin(a);v.xz=mat2(cs,-sn,sn,cs)*v.xz;
 vec3 axis=vec3(cos(origin.w*6.283185),0.,sin(origin.w*6.283185));
 cs=cos(drift.w);sn=sin(drift.w);return v*cs+cross(axis,v)*sn+axis*dot(axis,v)*(1.-cs);
}`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
objectNormal=starTurn(objectNormal,starRow(0.),starRow(1.),starRow(2.));`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 starOrigin=starRow(0.),starDrift=starRow(1.),starFx=starRow(2.);
vStarFlash=starFx.y;vStarSurface=starSurface;vStarPos=position;vStarNormal=normal;transformed=starOrigin.xyz+starDrift.xyz+starTurn(position-starOrigin.xyz,starOrigin,starDrift,starFx);
if(starFx.x<.1)transformed=vec3(0.,-900.,0.);`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
varying float vStarFlash,vStarSurface;varying vec3 vStarPos,vStarNormal;uniform sampler2D starGrain;
float joint(vec2 uv,float offset){uv.x+=mod(floor(uv.y),2.)*offset;vec2 d=.5-abs(fract(uv)-.5);vec2 aa=max(vec2(.0001),fwidth(uv));vec2 l=1.-smoothstep(vec2(.009),vec2(.009)+aa*.75,d);return max(l.x,l.y)*(1.-smoothstep(.24,.65,max(aa.x,aa.y)));}
vec3 starFinish(vec3 c){
 int id=int(vStarSurface+.5);vec3 p=vStarPos,n=normalize(vStarNormal);vec2 uv=abs(n.y)>.6?p.xz:vec2(dot(p.xz,normalize(vec2(n.z+.0001,-n.x+.0001))),p.y);
 float gr=texture2D(starGrain,uv*.16).r-.5;
 if(id==1){c*=.93+gr*.25; c+=vec3(.016)*smoothstep(.34,.49,gr);}
 else if(id==2){c*=1.+gr*.12-joint(uv/vec2(1.0,.56),.5)*.14;}
 else if(id==3){c*=1.+gr*.16+.035*sin(uv.y*1.7+.65*sin(uv.x*.66));}
 else if(id==4){vec3 r=reflect(normalize(p-cameraPosition),n);float s=smoothstep(-.22,.36,r.y);
    vec3 env=mix(vec3(.12,.21,.24),vec3(.49,.65,.69),s);
    float band=smoothstep(.39,.87,sin(uv.x*.32+uv.y*.74)*.5+.5);
    c=mix(c*.87,env,.37);c+=vec3(.028,.032,.031)*band;}
 else if(id==5){c*=1.+gr*.06-joint(uv/vec2(1.66,.81),0.)*.035;}
 return c;
}`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' +
          (label === 'solid' ? 'diffuseColor.rgb=starFinish(diffuseColor.rgb);\n' : '') +
          'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.0,.83,.40),min(.78,vStarFlash));'
      );
      if (label === 'solid')
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nif(vStarSurface>.5&&vStarSurface<3.5)roughnessFactor=.97;else if(abs(vStarSurface-4.)<.25)roughnessFactor=.34;'
        );
    };
    mat.customProgramCacheKey = () => 'star-harbor-v2-' + label + texW;
    return mat;
  }
  const mats = {
    solid: styled(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.74,
        metalness: 0.045,
      }),
      'solid'
    ),
    glow: styled(
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }),
      'glow'
    ),
    sign: styled(
      new T.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, side: T.DoubleSide }),
      'sign'
    ),
    shade: styled(
      new T.MeshBasicMaterial({
        color: 0xe5dce4,
        vertexColors: true,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      'shade'
    ),
  };
  atlas.texture.needsUpdate = true;
  for (const g of batches.values()) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(g.p, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(g.n, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(g.c, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(g.u, 2));
    geo.setAttribute('starOwner', new T.Float32BufferAttribute(g.ids, 1));
    geo.setAttribute('starSurface', new T.Float32BufferAttribute(g.st, 1));
    geo.setIndex(g.ix);
    geo.computeBoundingSphere();
    if (geo.boundingSphere) geo.boundingSphere.radius += 4;
    const mesh = new T.Mesh(geo, mats[g.mat]);
    mesh.name = '星港 · ' + g.mat;
    if (g.mat === 'shade') mesh.renderOrder = 2;
    island.add(mesh);
  }
  batches.clear();
  for (const g of Object.values(templates)) g.dispose();
  const debrisGeo = new T.BoxGeometry(1, 1, 1),
    debrisMat = new T.MeshLambertMaterial({ color: 0xffffff });
  const maxChips = 190,
    chips = [],
    debris = new T.InstancedMesh(debrisGeo, debrisMat, maxChips);
  debris.name = '彩色积木碎片';
  debris.frustumCulled = false;
  debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for (let j = 0; j < maxChips; j++) {
    chips.push({ active: false });
    dummy.position.set(0, -500, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    debris.setMatrixAt(j, dummy.matrix);
    debris.setColorAt(j, col3.set(C.cream));
  }
  island.add(debris);
  let chipIndex = 0;
  function burst(o, n = 6, impact = false) {
    if (progress > 0.93) return;
    const r = Math.min(3.5, o.radius),
      height = Math.min(8, o.height || 1),
      paint = o.paint || C.clay;
    for (let j = 0; j < n; j++) {
      const slot = chipIndex++ % maxChips,
        item = chips[slot],
        a = rand(0, TAU),
        dist = rand(0.05, r * 0.83 + 0.1);
      Object.assign(item, {
        active: true,
        x: o.x + Math.cos(a) * dist,
        y: o.y + rand(0.25, height * 0.61 + 0.5),
        z: o.z + Math.sin(a) * dist,
        vx: Math.cos(a) * rand(1.0, 4.9),
        vz: Math.sin(a) * rand(1.0, 4.9),
        vy: rand(2.4, 7.2),
        sx: rand(0.2, 0.68) * (impact ? 0.64 : 1),
        sy: rand(0.16, 0.55),
        sz: rand(0.19, 0.75),
        rx: rand(0, 2),
        rz: rand(0, 2),
        spin: rand(-4.7, 4.7),
        age: 0,
        life: rand(0.67, 1.36),
      });
      debris.setColorAt(slot, col3.set(j % 4 === 0 ? C.cream : j % 5 === 0 ? C.lemon : paint));
    }
    if (debris.instanceColor) debris.instanceColor.needsUpdate = true;
  }
  function updateDebris(dt) {
    let changed = false;
    for (let i = 0; i < chips.length; i++) {
      const c = chips[i];
      if (!c.active) continue;
      changed = true;
      c.age += dt;
      if (c.age >= c.life || progress >= 0.995) {
        c.active = false;
        dummy.position.set(0, -500, 0);
        dummy.scale.setScalar(0);
      } else {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.y += c.vy * dt;
        c.vy -= 11 * dt;
        dummy.position.set(c.x, c.y, c.z);
        const f = Math.min(1, (c.life - c.age) * 3.4);
        dummy.scale.set(c.sx * f, c.sy * f, c.sz * f);
        dummy.rotation.set(c.rx + c.age * c.spin, c.age * c.spin * 0.37, c.rz + c.age * c.spin * 0.73);
      }
      dummy.updateMatrix();
      debris.setMatrixAt(i, dummy.matrix);
    }
    if (changed) debris.instanceMatrix.needsUpdate = true;
  }
  function eachCandidate(x, z, r, fn) {
    const seen = new Set();
    for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++)
      for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) {
        const found = grid.get(i + ',' + j);
        if (!found) continue;
        for (const o of found) {
          if (seen.has(o) || !o.active) continue;
          seen.add(o);
          const dx = x - o.x,
            dz = z - o.z;
          let dist;
          if (o.hw && o.hd) {
            const c = Math.cos(o.angle),
              s = Math.sin(o.angle),
              u = dx * c - dz * s,
              v = dx * s + dz * c;
            dist = Math.hypot(Math.max(0, Math.abs(u) - o.hw), Math.max(0, Math.abs(v) - o.hd));
          } else dist = Math.max(0, Math.hypot(dx, dz) - o.radius);
          if (dist <= r) fn(o, dist);
        }
      }
  }
  function hit(o, power = 1, flush = true) {
    if (!o.active || !(power > 0) || disposed) return false;
    o.hp = Math.max(0, o.hp - power);
    o.flashUntil = time + 0.19;
    if (o.hp <= 0) {
      o.active = false;
      o.deadAt = time;
      burst(o, o.kind === 'building' || o.kind === 'tower' ? 17 : 8);
    } else burst(o, 2, true);
    if (flush) syncStates();
    return true;
  }
  function damageAt(x, z, radius = 1.5, power = 1) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !(power > 0) || disposed) return 0;
    let n = 0;
    eachCandidate(x, z, Math.max(0, Math.min(400, radius)), (o) => {
      if (hit(o, power, false)) n++;
    });
    if (n) syncStates();
    return n;
  }
  function blocked(x, z, r = 0.5) {
    let result = false;
    eachCandidate(x, z, Math.max(0, r), (o) => {
      if (o.solid) result = true;
    });
    return result;
  }
  function obstacleTop(x, z, r = 0) {
    let y = groundAt(x, z);
    eachCandidate(x, z, Math.max(0, r), (o) => {
      if (o.solid) y = Math.max(y, o.height);
    });
    return y;
  }
  function writeOwner(o, local, manual) {
    const parent = o.parent,
      localParent = parent ? parent.phase : 0;
    const fall = Math.max(local, localParent, manual);
    const hidden = fall >= 0.997 || (parent && parent.deadAt >= 0 && time - parent.deadAt > 0.65);
    const l = fall * fall;
    const shift = o.isGround ? 5.2 : 3.9,
      drop = o.isGround ? 7.8 : Math.max(6.5, (o.height || 1) * 1.14);
    const index = 4 * (texW + o.idx);
    stateData[index] = o.offX * l * shift;
    stateData[index + 1] = fall > 0 ? Math.sin(fall * Math.PI) * (0.42 + o.seed * 0.42) - l * drop : 0;
    stateData[index + 2] = o.offZ * l * shift;
    stateData[index + 3] = o.sign * l * (o.isGround ? 0.89 : 0.54 + o.seed * 0.74);
    const fx = 4 * (texW * 2 + o.idx);
    stateData[fx] = hidden ? 0 : 1;
    stateData[fx + 1] =
      Math.max(0, (o.flashUntil - time) / 0.19) * 0.73 + Math.sin(Math.min(fall * 4, 1) * Math.PI) * 0.27;
    stateData[fx + 2] = o.spin && !o.spinPlane ? time * o.spin : 0;
    stateData[fx + 3] = o.spin && o.spinPlane ? time * o.spin : 0;
  }
  function rank(o) {
    const radial = Math.hypot(o.x * 0.78, o.z) * 0.0069;
    if (/潮|wave|tide|海/i.test(kind)) return clamp(((o.z + 105) / 215) * 0.72 + o.seed * 0.27);
    if (/虹|pixel|grid|像素/i.test(kind))
      return clamp(
        ((Math.floor((o.x + 146) / 16) + 2 * Math.floor((o.z + 111) / 16)) % 11) / 14 + o.seed * 0.19
      );
    return clamp(radial * 0.73 + o.seed * 0.28);
  }
  function syncStates() {
    for (const o of owners) {
      const start = 0.015 + 0.64 * rank(o),
        span = 0.225 + o.seed * 0.095;
      const local = progress >= 1 ? 1 : clamp((progress - start) / span);
      o.phase = local;
      const manual = o.deadAt >= 0 ? clamp((time - o.deadAt) / 0.63) : 0;
      o.active = o.deadAt < 0 && local < 0.6 && !(o.parent && !o.parent.active) && progress < 1;
      writeOwner(o, local, manual);
    }
    stateTexture.needsUpdate = true;
  }
  function setRuin(value, mode = '星潮') {
    if (disposed || !Number.isFinite(value)) return;
    const prior = progress;
    progress = clamp(value);
    kind = String(mode || kind);
    island.visible = progress < 1;
    if (progress > prior && progress < 0.9) {
      let budget = 4;
      for (const o of objects) {
        const a = 0.015 + 0.64 * rank(o);
        if (prior < a && progress >= a && budget-- > 0) burst(o, 4);
      }
    }
    syncStates();
    if (progress === 1) updateDebris(0);
  }
  function reset() {
    progress = 0;
    kind = '星潮';
    island.visible = true;
    for (const o of owners) {
      o.hp = o.maxHp;
      o.deadAt = -1;
      o.flashUntil = -1;
      o.phase = 0;
      o.active = true;
    }
    for (const c of chips) if (c.active) c.age = c.life;
    updateDebris(0);
    syncStates();
  }
  function update(dt, elapsed) {
    if (disposed) return;
    dt = clamp(Number(dt) || 0, 0, 0.12);
    time = Number.isFinite(elapsed) ? elapsed : time + dt;
    clock.value = time;
    updateDebris(dt);
    syncStates();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(island, env);
    if (scene.fog === fog) scene.fog = originalFog;
    island.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const m of Object.values(mats)) m.dispose();
    debrisMat.dispose();
    debris.dispose();
    atlas.texture.dispose();
    grainMap.dispose();
    stateTexture.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    sea.geometry.dispose();
    sea.material.dispose();
  }
  syncStates();
  return {
    objects,
    spawn,
    bounds,
    trainingPads,
    groundAt,
    blocked,
    obstacleTop,
    damageAt,
    update,
    setRuin,
    reset,
    dispose,
  };
}
