// Original light-toy arcade for the fictional Starport island. World Y up; forward is -Z.
const TOYS = [
  {
    id: 'blaster',
    name: '星芒手枪',
    short: '星芒',
    color: '#71f0cb',
    cooldown: 0.17,
    energy: 3,
    hint: '点射星光，连续熄灭亮靶可以叠加连击。',
  },
  {
    id: 'shield',
    name: '折光盾',
    short: '折光',
    color: '#67c9ff',
    cooldown: 0.7,
    energy: 5,
    hint: '举盾挡住粉色光球，它会沿光带弹回发射靶。',
  },
  {
    id: 'blade',
    name: '弧光短刃',
    short: '弧光',
    color: '#b4ff77',
    cooldown: 0.34,
    energy: 0,
    hint: '靠近悬浮靶，挥出扇形弧光，一次可碰亮多个目标。',
  },
  {
    id: 'frost',
    name: '霜环重锤',
    short: '霜环',
    color: '#b6a8ff',
    cooldown: 1.65,
    energy: 13,
    hint: '冰环会定住身边的靶，接上其他道具可获得碎晶奖励。',
  },
  {
    id: 'bow',
    name: '流星光弓',
    short: '流星',
    color: '#ffc175',
    cooldown: 0.48,
    energy: 7,
    hint: '按住蓄光，松开画出流星曲线。满蓄可将星光连到第二个靶。',
  },
  {
    id: 'pulse',
    name: '潮汐发射器',
    short: '潮汐',
    color: '#ff94cd',
    cooldown: 1.32,
    energy: 17,
    hint: '把脉冲送到准星处，在落点扩出一圈光潮。',
  },
];
const BY_ID = new Map(TOYS.map((t) => [t.id, t]));
const ROUNDS = [
  { name: '启明星', goal: 3, time: 45 },
  { name: '折返回声', goal: 4, time: 54 },
  { name: '星环接力', goal: 5, time: 64 },
];
const TYPES = [
  { name: '薄荷浮标', color: '#69efd0', hp: 2, size: 0.91 },
  { name: '紫晶巡游靶', color: '#b7a3ff', hp: 3, size: 1.03 },
  { name: '橘光领航靶', color: '#ffc170', hp: 4, size: 1.17 },
];
const BEST = 'starport.arcade.best.v1',
  TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const number = (v, otherwise = 0) => (Number.isFinite(v) ? v : otherwise);
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const add = (a, b, t = 1) => ({ x: a.x + b.x * t, y: a.y + b.y * t, z: a.z + b.z * t });
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
function direction(a, b) {
  const n = length(a, b) || 1;
  return { x: (b.x - a.x) / n, y: (b.y - a.y) / n, z: (b.z - a.z) / n };
}
function closestGap(a, b, p) {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z,
    t = clamp(((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / (x * x + y * y + z * z || 1), 0, 1);
  return length(add(a, { x, y, z }, t), p);
}

// Shared geometry and instance buffers keep a whole wave, its projectiles, and its particles batched.
function createVisuals(T, scene) {
  const root = new T.Group();
  root.name = '星港 · 光轨训练场';
  scene.add(root);
  const industrial = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.49, metalness: 0.46 });
  const painted = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.17 });
  const luminous = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const film = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const mist = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const shadow = new T.MeshBasicMaterial({
    color: 0x192e42,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const scratch = new T.Object3D(),
    color = new T.Color(),
    up = new T.Vector3(0, 1, 0),
    axis = new T.Vector3();
  const bins = new Map();
  function batch(key, geo, material, n) {
    const mesh = new T.InstancedMesh(geo, material, n);
    mesh.name = '训练场 · ' + key;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, color.set(0xffffff));
    mesh.count = 0;
    root.add(mesh);
    bins.set(key, { mesh, n, used: 0 });
  }
  batch('body', new T.DodecahedronGeometry(1, 0), industrial, 16);
  batch('panel', new T.BoxGeometry(1, 1, 1), painted, 120);
  batch('prism', new T.OctahedronGeometry(1, 0), painted, 230);
  batch('orb', new T.SphereGeometry(1, 12, 8), luminous, 90);
  batch('rim', new T.TorusGeometry(1, 0.068, 6, 30), luminous, 160);
  batch('darkrim', new T.TorusGeometry(1, 0.14, 7, 26), industrial, 24);
  batch('hexrim', new T.TorusGeometry(1, 0.05, 5, 6), luminous, 38);
  batch('crescent', new T.TorusGeometry(1, 0.103, 6, 30, Math.PI * 1.23), luminous, 24);
  batch('disc', new T.CircleGeometry(1, 6), film, 28);
  batch('shade', new T.CircleGeometry(1, 20), shadow, 24);
  batch('shell', new T.IcosahedronGeometry(1, 0), film, 16);
  batch('beam', new T.CylinderGeometry(1, 1, 1, 6), luminous, 210);
  batch('glow', new T.SphereGeometry(1, 10, 7), mist, 55);
  function commit(bin, tint) {
    if (!bin || bin.used >= bin.n) return;
    scratch.updateMatrix();
    bin.mesh.setMatrixAt(bin.used, scratch.matrix);
    bin.mesh.setColorAt(bin.used, color.set(tint));
    bin.used++;
  }
  function put(kind, x, y, z, sx, sy, sz, rx, ry, rz, tint) {
    scratch.position.set(x, y, z);
    scratch.scale.set(sx, sy, sz);
    scratch.rotation.set(rx, ry, rz, 'YXZ');
    commit(bins.get(kind), tint);
  }
  function beam(a, b, w, tint) {
    axis.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const n = axis.length();
    if (n < 0.001) return;
    scratch.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    scratch.scale.set(w, n, w);
    scratch.quaternion.setFromUnitVectors(up, axis.multiplyScalar(1 / n));
    commit(bins.get('beam'), tint);
  }
  function begin() {
    for (const bin of bins.values()) bin.used = 0;
  }
  function end() {
    for (const b of bins.values()) {
      b.mesh.count = b.used;
      b.mesh.visible = b.used > 0;
      if (b.used) {
        b.mesh.instanceMatrix.needsUpdate = true;
        b.mesh.instanceColor.needsUpdate = true;
      }
    }
  }
  function dispose() {
    root.removeFromParent();
    for (const b of bins.values()) {
      b.mesh.geometry.dispose();
      b.mesh.dispose?.();
    }
    for (const m of [industrial, painted, luminous, film, mist, shadow]) m.dispose();
  }
  return { root, put, beam, begin, end, dispose };
}

export function createArcade(T, scene, world, hooks = {}) {
  const art = createVisuals(T, scene),
    drones = [],
    bolts = [],
    fx = [],
    cool = {};
  let seed = 0x5417cafe,
    serial = 0,
    t = 0,
    paused = false,
    visible = true,
    drawing = false,
    drawSince = 0,
    comboUntil = 0,
    freeDelay = 1,
    immune = 0,
    shieldKick = 0,
    cleared = false;
  let last = { x: 0, y: 0, z: 65, yaw: 0, pitch: 0 },
    lastAim = null,
    heldGuard = false,
    pulseGuardUntil = 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const best = () => {
    try {
      const v = Number(globalThis.localStorage?.getItem(BEST));
      return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    } catch (_) {
      return 0;
    }
  };
  const state = {
    equipped: 'blaster',
    guarding: false,
    charge: 0,
    energy: 100,
    score: 0,
    combo: 0,
    comboLeft: 0,
    best: best(),
    challenge: null,
    targets: 0,
    projectiles: 0,
    destroyed: 0,
    cooldown: 0,
    cleared: false,
  };
  const emit = (type, payload) => hooks.onEvent?.(type, payload);
  const ground = (x, z) => number(world?.groundAt?.(x, z), 0);
  const onLand = (x, z, r = 0.9) => ground(x, z) > -0.15 && !world?.blocked?.(x, z, r);
  const obstacleAt = (p, r = 0.1) =>
    !!world?.blocked?.(p.x, p.z, r) &&
    p.y <= number(world?.obstacleTop?.(p.x, p.z, r), ground(p.x, p.z) + 8) + 0.08;
  const body = (p = last) => ({ x: p.x, y: Math.max(ground(p.x, p.z), number(p.y, 0)) + 1.3, z: p.z });
  function player(p) {
    if (p && Number.isFinite(p.x) && Number.isFinite(p.z))
      last = {
        x: p.x,
        y: number(p.y, ground(p.x, p.z)),
        z: p.z,
        yaw: number(p.yaw),
        pitch: number(p.pitch),
        mode: p.mode,
      };
    return last;
  }
  function aimOf(aim, p) {
    if (
      aim?.direction &&
      aim?.origin &&
      [aim.origin.x, aim.origin.y, aim.origin.z, aim.direction.x, aim.direction.y, aim.direction.z].every(
        Number.isFinite
      )
    ) {
      const o = aim.origin,
        d = aim.direction,
        n = Math.hypot(d.x, d.y, d.z);
      if (n > 0.0001) return { o: { x: o.x, y: o.y, z: o.z }, d: { x: d.x / n, y: d.y / n, z: d.z / n } };
    }
    const pitch = number(p.pitch),
      yaw = number(p.yaw);
    return {
      o: body(p),
      d: { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) },
    };
  }
  function scan(ray, range) {
    const { o, d } = ray;
    for (let k = 1.6; k <= range; k += 1.15) {
      const v = add(o, d, k),
        floor = ground(v.x, v.z);
      if (v.y < floor + 0.1 || obstacleAt(v, 0.09)) return { at: v, distance: k, solid: true };
    }
    return { at: add(o, d, range), distance: range, solid: false };
  }
  function select(ray, range = 67) {
    let found = null,
      rank = Infinity,
      distanceTo = 0;
    for (const d of drones) {
      if (!d.alive) continue;
      const x = d.x - ray.o.x,
        y = d.y - ray.o.y,
        z = d.z - ray.o.z,
        forward = x * ray.d.x + y * ray.d.y + z * ray.d.z;
      if (forward < 0.15 || forward > range) continue;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - forward * forward));
      if (off > d.size * 0.96 + forward * 0.04) continue;
      const score = off / (d.size + 0.045 * forward) + forward * 0.0023;
      if (score < rank) {
        rank = score;
        found = d;
        distanceTo = forward;
      }
    }
    if (found && scan(ray, Math.max(0.1, distanceTo - found.size)).solid) return null;
    return found;
  }
  function getLock(aim, pose) {
    const p = pose && Number.isFinite(pose.x) ? pose : last,
      r = aimOf(aim, p);
    const d = select(r, state.equipped === 'blade' ? 8.4 : state.equipped === 'frost' ? 13 : 70);
    return d
      ? {
          id: d.id,
          name: d.name,
          x: d.x,
          y: d.y,
          z: d.z,
          hp: d.hp,
          maxHp: d.maxHp,
          distance: length(r.o, d),
          frozen: d.freeze > 0,
        }
      : null;
  }
  function effect(e) {
    if (fx.length >= 210) fx.shift();
    fx.push({ age: 0, ...e });
  }
  function ring(p, color, size, life = 0.5, vertical = false) {
    effect({ kind: 'ring', p: { ...p }, color, size, life, vertical });
  }
  function line(a, b, color, w = 0.05, life = 0.16) {
    effect({ kind: 'beam', a: { ...a }, b: { ...b }, color, w, life });
  }
  function spark(p, color, n = 8, scale = 1) {
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU,
        s = (1.6 + rand() * 3.7) * scale;
      effect({
        kind: 'spark',
        p: { x: p.x, y: p.y, z: p.z },
        v: { x: Math.sin(a) * s, y: (1 + rand() * 4.0) * scale, z: Math.cos(a) * s },
        color,
        size: (0.073 + rand() * 0.12) * clamp(scale, 0.35, 1.25),
        life: 0.3 + rand() * 0.38,
        spin: rand() * 8,
      });
    }
  }
  function clearObjects() {
    drones.length = 0;
    bolts.length = 0;
    fx.length = 0;
    art.begin();
    art.end();
    state.targets = 0;
    state.projectiles = 0;
  }
  function spot(p, k, practice = false) {
    const yaw = number(p.yaw),
      fx = Math.sin(yaw),
      fz = -Math.cos(yaw),
      rx = Math.cos(yaw),
      rz = Math.sin(yaw);
    const pads = world?.trainingPads || [],
      lateral = [-6, 4, 0, -10, 9, 2, -3],
      far = [14, 19, 25, 22, 27, 15, 31];
    const options = [];
    if (practice && pads.length && Math.hypot(p.x, p.z - 65) < 42 && k > 0) {
      const pad = pads[(k - 1) % pads.length];
      options.push([pad.x, pad.z]);
    }
    for (let i = 0; i < 7; i++) {
      const j = (k + i) % 7,
        dx = lateral[j],
        dz = far[j];
      options.push([p.x + fx * dz + rx * dx, p.z + fz * dz + rz * dx]);
    }
    for (const pad of pads) if (Math.hypot(p.x - pad.x, p.z - pad.z) < 125) options.push([pad.x, pad.z]);
    for (let r = 11; r <= 30; r += 6)
      for (let j = 0; j < 12; j++) {
        const a = yaw + ((j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI) / 6;
        options.push([p.x + Math.sin(a) * r, p.z - Math.cos(a) * r]);
      }
    for (const [x, z] of options) {
      if (onLand(x, z, 1.1) && !drones.some((d) => d.alive && Math.hypot(d.ax - x, d.az - z) < 4.1))
        return { x, z };
    }
    return null;
  }
  function spawn(p, k, round = 0) {
    const at = spot(p, k, round === 0);
    if (!at) return null;
    const tier =
        round === 1 ? (k === 2 ? 1 : 0) : round === 3 && k === 4 ? 2 : (k + Math.max(0, round - 1)) % 3,
      s = TYPES[tier];
    const elite = round === 3 && k === 4,
      hp = s.hp + (elite ? 2 : 0),
      base = ground(at.x, at.z);
    const d = {
      id: 'beacon-' + ++serial,
      name: elite ? '冠冕领航靶' : s.name,
      tier,
      color: s.color,
      size: s.size * (elite ? 1.18 : 1),
      maxHp: hp,
      hp,
      alive: true,
      ax: at.x,
      az: at.z,
      x: at.x,
      z: at.z,
      y: base + 2.4,
      base: Math.max(base, Math.min(number(p.y), base + 11)),
      level: 2.0 + (k % 3) * 0.44,
      phase: rand() * TAU,
      age: 0,
      flash: 0,
      freeze: 0,
      stun: 0,
      windup: 0,
      next: 2.7 + rand() * 2.7 + k * 0.41,
      pingAt: null,
    };
    drones.push(d);
    ring({ x: d.x, y: base + 0.12, z: d.z }, s.color, 1.65, 0.5);
    return d;
  }
  function addScore(points) {
    const amount = Math.round(points);
    state.score += amount;
    if (state.challenge) state.challenge.score += amount;
    emit('score', {
      points: amount,
      score: state.score,
      challengeScore: state.challenge?.score || 0,
      combo: state.combo,
    });
    return amount;
  }
  function hit(d, amount, item, freeze = 0) {
    if (!d?.alive) return null;
    const shattered = d.freeze > 0 && item !== 'frost';
    const damage = amount + (shattered ? 1 : 0);
    if (shattered) d.freeze = 0;
    else if (freeze) d.freeze = Math.max(d.freeze, freeze);
    d.hp = Math.max(0, d.hp - damage);
    d.flash = 0.22;
    d.stun = Math.max(d.stun, 0.19);
    d.windup = 0;
    d.pingAt = null;
    const kill = d.hp === 0;
    if (kill) {
      d.alive = false;
      state.destroyed++;
      state.combo = t < comboUntil ? Math.min(8, state.combo + 1) : 1;
      comboUntil = t + 5.25;
      const c = state.challenge;
      if (c?.phase === 'active') {
        c.hits++;
        c.totalHits++;
      }
    }
    const points = addScore(
      (kill ? (44 + d.tier * 16) * (1 + 0.22 * (state.combo - 1)) : 8) +
        (shattered ? 30 : 0) +
        (item === 'rebound' ? 26 : 0)
    );
    const c = shattered ? '#d9ffff' : d.color;
    spark(d, c, kill ? 14 : 5, kill ? 1.2 : 0.72);
    if (kill || shattered) ring(d, c, kill ? 2.3 : 1.5, 0.42, true);
    const result = {
      item,
      targetId: d.id,
      name: d.name,
      damage,
      remaining: d.hp,
      kill,
      frozen: d.freeze > 0,
      shattered,
      points,
      x: d.x,
      y: d.y,
      z: d.z,
    };
    emit('hit', result);
    if (kill) emit('break', { kind: 'robot', ...result, combo: state.combo });
    return result;
  }
  function affectWorld(p, r, power) {
    if (typeof world?.damageAt !== 'function') return 0;
    const result = world.damageAt(p.x, p.z, r, power);
    if (typeof result === 'number') return result;
    if (Array.isArray(result)) return result.length;
    return number(result?.destroyed, number(result?.hits, number(result?.count, result === true ? 1 : 0)));
  }
  function resetDraw() {
    drawing = false;
    drawSince = 0;
    state.charge = 0;
  }
  function guard(on) {
    const active = !!on && visible && !paused && !cleared && state.equipped === 'shield' && state.energy > 1;
    heldGuard = active;
    if (!active) pulseGuardUntil = 0;
    if (state.guarding !== active) {
      state.guarding = active;
      emit('guard', { active, item: 'shield' });
    }
    return state.guarding;
  }
  function equip(id) {
    if (typeof id === 'number' || /^[1-6]$/.test(String(id))) id = TOYS[Number(id) - 1]?.id;
    if (!BY_ID.has(id)) return false;
    if (id !== state.equipped) {
      guard(false);
      resetDraw();
      state.equipped = id;
      state.cooldown = cool[id] || 0;
      emit('equip', { item: id, name: BY_ID.get(id).name });
    }
    return true;
  }
  function fire(aim, pose, held) {
    const p = player(pose),
      id = state.equipped,
      toy = BY_ID.get(id),
      ray = aimOf(aim, p);
    lastAim = ray;
    const no = (reason) => ({ ok: false, item: id, hit: false, reason });
    if (paused || !visible || cleared) return no('训练场已暂停');
    if (state.challenge && state.challenge.phase !== 'active') return no('等待本轮开始或重新挑战');
    if (id === 'bow' && held === true) {
      if (!drawing && !(cool[id] > 0) && state.energy >= toy.energy) {
        drawing = true;
        drawSince = t;
        state.charge = 0;
        emit('charge', { item: id, active: true });
      }
      return {
        ok: false,
        item: id,
        hit: false,
        charging: drawing,
        charge: state.charge,
        reason: drawing ? '蓄光中' : '等待充能',
      };
    }
    if (cool[id] > 0) return no('冷却中');
    let charge = id === 'bow' ? (drawing ? clamp((t - drawSince) / 1.05, 0, 1) : 0.2) : 0;
    const energy = toy.energy + (id === 'bow' ? 3 * charge : 0);
    if (state.energy < energy) {
      if (id === 'bow') resetDraw();
      return no('光能不足');
    }
    cool[id] = toy.cooldown;
    state.energy -= energy;
    state.cooldown = toy.cooldown;
    if (id === 'bow') resetDraw();
    const b = body(p),
      chase = length(ray.o, b) > 2.6,
      muzzle = add(chase ? b : ray.o, ray.d, chase ? 0.84 : 1.1),
      horizontal = Math.hypot(ray.d.x, ray.d.z) || 1;
    muzzle.x -= (ray.d.z / horizontal) * 0.24;
    muzzle.z += (ray.d.x / horizontal) * 0.24;
    muzzle.y += chase ? 0.06 : -0.17;
    const results = [];
    let scenery = 0,
      impact = null;
    const mark = (r) => {
      if (r) results.push(r);
    };
    if (id === 'blaster') {
      const d = select(ray, 64),
        s = d ? { at: d, solid: false } : scan(ray, 61);
      impact = s.at;
      line(muzzle, s.at, toy.color, 0.053, 0.14);
      spark(muzzle, '#f7ffdd', 3, 0.48);
      ring(s.at, toy.color, 0.72, 0.25, true);
      if (d) mark(hit(d, 1, id));
      else if (s.solid) scenery = affectWorld(s.at, 1.65, 1);
    } else if (id === 'shield') {
      const sustained = heldGuard;
      guard(true);
      heldGuard = sustained;
      pulseGuardUntil = t + 0.78;
      shieldKick = 0.34;
      impact = add(b, ray.d, 2.4);
      ring(impact, toy.color, 3, 0.34, true);
      for (const d of drones)
        if (d.alive && length(b, d) < 4.8) {
          d.stun = 0.8;
          mark(hit(d, 1, id));
        }
    } else if (id === 'blade') {
      const front = { x: ray.d.x, y: ray.d.y * 0.45, z: ray.d.z };
      impact = add(b, front, 3.1);
      const arcCentre = add(b, front, 0.84);
      arcCentre.y -= 0.52;
      effect({
        kind: 'swing',
        p: arcCentre,
        yaw: Math.atan2(-ray.d.x, -ray.d.z),
        color: toy.color,
        life: 0.3,
        size: 3.8,
      });
      for (const d of drones) {
        if (!d.alive) continue;
        const v = direction(b, d),
          n = length(b, d);
        if (n < 7.1 + d.size && (v.x * front.x + v.y * front.y + v.z * front.z > 0.22 || n < 2.25)) {
          mark(hit(d, 2, id));
        }
      }
      scenery = affectWorld(impact, 2.65, 1.45);
    } else if (id === 'frost') {
      impact = { x: p.x, y: ground(p.x, p.z) + 0.2, z: p.z };
      ring(impact, toy.color, 11.3, 0.7);
      ring({ ...impact, y: impact.y + 0.23 }, '#b4f9ff', 8.4, 0.6);
      for (let i = 0; i < 10; i++) {
        const a = (i * TAU) / 10 + 0.1;
        effect({
          kind: 'ice',
          p: { x: p.x + Math.cos(a) * 7, y: ground(p.x, p.z) + 0.24, z: p.z + Math.sin(a) * 7 },
          color: i % 2 ? '#b5f4fa' : toy.color,
          life: 0.76,
          size: 0.7 + rand() * 0.5,
          spin: a,
        });
      }
      for (const d of drones) if (d.alive && length(b, d) < 11.5 + d.size) mark(hit(d, 1, id, 3.65));
      scenery = affectWorld(impact, 5.2, 0.8);
    } else if (id === 'bow') {
      const d = select(ray, 70),
        s = d ? { at: d, solid: false } : scan(ray, 65);
      impact = { x: s.at.x, y: s.at.y, z: s.at.z };
      const mid = mix(muzzle, impact, 0.5);
      mid.y += 1.3 + 2.6 * charge;
      let prev = muzzle;
      for (let i = 1; i <= 8; i++) {
        const u = i / 8,
          curve = mix(mix(muzzle, mid, u), mix(mid, impact, u), u);
        line(prev, curve, toy.color, 0.035 + 0.045 * charge, 0.24);
        prev = curve;
      }
      spark(impact, toy.color, 5 + Math.round(charge * 7));
      if (d) {
        mark(hit(d, charge > 0.75 ? 3 : 1, id));
        if (charge > 0.83) {
          const next = drones
            .filter((x) => x.alive && x !== d && length(x, d) < 10)
            .sort((a, b) => length(a, d) - length(b, d))[0];
          if (next) {
            line(d, next, '#fff2a8', 0.085, 0.33);
            mark(hit(next, 2, id));
          }
        }
      } else if (s.solid) scenery = affectWorld(impact, 1.7 + charge, 1 + charge);
    } else if (id === 'pulse') {
      const d = select(ray, 48),
        s = d ? { at: d } : scan(ray, 39);
      impact = { x: s.at.x, y: s.at.y, z: s.at.z };
      line(muzzle, impact, '#ffc7ef', 0.115, 0.23);
      ring(impact, toy.color, 8.7, 0.65);
      ring(impact, '#ffd8a8', 5, 0.44, true);
      effect({ kind: 'bloom', p: impact, color: toy.color, size: 2.3, life: 0.36 });
      spark(impact, toy.color, 12, 1.1);
      for (const other of drones)
        if (other.alive && length(impact, other) < 8.7 + other.size) mark(hit(other, 3, id));
      if (impact.y - ground(impact.x, impact.z) < 12) scenery = affectWorld(impact, 6.6, 2.4);
    }
    if (scenery > 0) emit('propHit', { item: id, count: scenery, x: impact.x, y: impact.y, z: impact.z });
    const answer = {
      ok: true,
      item: id,
      hit: results.length > 0 || scenery > 0,
      hits: results.length,
      results,
      sceneHits: scenery,
      charge,
      impact: impact ? { x: impact.x, y: impact.y, z: impact.z } : null,
      score: state.score,
    };
    emit('fire', answer);
    evaluateRound();
    return answer;
  }

  function finish(won, reason) {
    const c = state.challenge;
    if (!c || c.phase === 'won' || c.phase === 'lost') return;
    c.phase = won ? 'won' : 'lost';
    c.reason = reason;
    c.countdown = 0;
    c.record = won && c.score > state.best;
    if (c.record) {
      state.best = c.score;
      try {
        globalThis.localStorage?.setItem(BEST, String(state.best));
      } catch (_) {}
    }
    c.best = state.best;
    bolts.length = 0;
    guard(false);
    resetDraw();
    emit('challenge', {
      phase: won ? 'win' : 'fail',
      reason,
      score: c.score,
      best: state.best,
      record: c.record,
      round: c.round,
      totalHits: c.totalHits,
      hp: Math.ceil(c.hp),
    });
  }
  function prepareWave(c, which, p) {
    drones.length = 0;
    bolts.length = 0;
    const def = ROUNDS[which - 1];
    c.round = which;
    c.name = def.name;
    c.goal = def.goal;
    c.hits = 0;
    c.phase = 'countdown';
    c.countdown = 2.4;
    c.remaining = def.time;
    c.roundTime = def.time;
    immune = 0.8;
    state.energy = Math.min(100, state.energy + 22);
    for (let j = 0; j < def.goal; j++) spawn(p, j, which);
    if (!drones.length) {
      finish(false, '场地尚未恢复');
      return false;
    }
    c.goal = drones.length;
    state.targets = drones.length;
    emit('round', { phase: 'ready', round: c.round, name: c.name, goal: c.goal, remaining: c.remaining });
    return true;
  }
  function evaluateRound() {
    state.targets = drones.reduce((n, d) => n + Number(d.alive), 0);
    const c = state.challenge;
    if (c?.phase !== 'active' || c.hits < c.goal) return;
    const bonus = 70 * c.round + Math.round(c.remaining * 2);
    addScore(bonus);
    c.phase = 'between';
    c.countdown = 2;
    bolts.length = 0;
    state.projectiles = 0;
    emit('round', {
      phase: 'cleared',
      round: c.round,
      name: c.name,
      goal: c.goal,
      remaining: c.remaining,
      bonus,
    });
    if (c.round === ROUNDS.length) {
      finish(true, '星港训练完成');
      return;
    }
    c.hp = Math.min(c.maxHp, c.hp + 17);
    state.energy = Math.min(100, state.energy + 19);
  }
  function startChallenge(pose) {
    const p = player(pose);
    clearObjects();
    guard(false);
    resetDraw();
    cleared = false;
    state.cleared = false;
    state.energy = 100;
    for (const toy of TOYS) cool[toy.id] = 0;
    state.combo = 0;
    comboUntil = 0;
    const c = {
      phase: 'countdown',
      round: 1,
      rounds: ROUNDS.length,
      name: ROUNDS[0].name,
      remaining: ROUNDS[0].time,
      roundTime: ROUNDS[0].time,
      hp: 100,
      maxHp: 100,
      goal: 3,
      hits: 0,
      totalHits: 0,
      score: 0,
      reflections: 0,
      countdown: 2.4,
      elapsed: 0,
      best: state.best,
      record: false,
    };
    state.challenge = c;
    emit('challenge', { phase: 'start', rounds: ROUNDS.length, score: 0, best: state.best });
    const ok = prepareWave(c, 1, p);
    render();
    return { ok, rounds: ROUNDS.length, goal: c.goal, reason: ok ? '' : '训练场没有可用落点' };
  }
  function endChallenge() {
    const c = state.challenge;
    if (!c) return false;
    state.challenge = null;
    clearObjects();
    guard(false);
    resetDraw();
    state.combo = 0;
    state.energy = 100;
    comboUntil = 0;
    freeDelay = 0;
    if (!cleared) for (let k = 0; k < 4; k++) spawn(last, k, 0);
    emit('challenge', { phase: 'end', score: c.score, best: state.best });
    render();
    return true;
  }
  function clearField() {
    const count = drones.filter((d) => d.alive).length;
    clearObjects();
    state.challenge = null;
    cleared = true;
    state.cleared = true;
    guard(false);
    resetDraw();
    state.combo = 0;
    state.comboLeft = 0;
    comboUntil = 0;
    emit('challenge', { phase: 'clear', removed: count, best: state.best });
    return count;
  }
  function reset(pose) {
    const p = player(pose);
    clearObjects();
    state.challenge = null;
    cleared = false;
    state.cleared = false;
    guard(false);
    resetDraw();
    Object.assign(state, {
      energy: 100,
      score: 0,
      combo: 0,
      comboLeft: 0,
      destroyed: 0,
      cooldown: 0,
      charge: 0,
      guarding: false,
    });
    for (const toy of TOYS) cool[toy.id] = 0;
    comboUntil = 0;
    freeDelay = 3.0;
    immune = 0;
    shieldKick = 0;
    for (let i = 0; i < 4; i++) spawn(p, i, 0);
    render();
    return true;
  }
  function launchOrb(d, where, round) {
    if (bolts.length >= 20) return;
    const origin = { x: d.x, y: d.y, z: d.z },
      v = direction(origin, where),
      speed = round ? 5.6 + round * 0.78 : 5.1;
    bolts.push({
      p: origin,
      prev: { ...origin },
      v,
      owner: d.id,
      speed,
      life: 7.2,
      age: 0,
      color: round >= 3 ? '#ff747f' : '#ff84bd',
    });
    ring(origin, '#ffa2d5', 1.15, 0.3, true);
  }
  function stepDrones(dt, p) {
    const c = state.challenge,
      round = c?.round || 0,
      run = !c || c.phase === 'active';
    for (const d of drones) {
      if (!d.alive) continue;
      d.flash = Math.max(0, d.flash - dt);
      d.freeze = Math.max(0, d.freeze - dt);
      d.stun = Math.max(0, d.stun - dt);
      const mobile = !d.freeze && run;
      d.age += dt * (mobile ? 1 : 0.12);
      const amp = 0.4 + d.tier * 0.22 + (round > 1 ? 0.24 : 0),
        nx = d.ax + Math.sin(d.age * 0.66 + d.phase) * amp,
        nz = d.az + Math.cos(d.age * 0.52 + d.phase) * amp;
      if (mobile && onLand(nx, nz, 0.46)) {
        d.x = nx;
        d.z = nz;
      }
      d.y = d.base + d.level + Math.sin(d.age * 1.6 + d.phase) * 0.25;
      if (!run || d.freeze || d.stun || length(body(p), d) > 46) continue;
      if (d.windup > 0) {
        d.windup -= dt;
        if (d.windup <= 0 && d.pingAt) {
          launchOrb(d, d.pingAt, round);
          d.pingAt = null;
          d.next = (round ? 6.8 - round * 0.62 : 8.4) + rand() * 2.2;
        }
        continue;
      }
      d.next -= dt;
      if (d.next <= 0) {
        d.windup = 0.83;
        d.pingAt = { ...body(p) };
        emit('telegraph', { id: d.id, x: d.x, y: d.y, z: d.z });
      }
    }
  }
  function stepBolts(dt, p) {
    const torso = body(p);
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.age += dt;
      b.life -= dt;
      b.prev = b.p;
      b.p = add(b.p, b.v, b.speed * dt);
      const close = closestGap(b.prev, b.p, torso);
      if (state.guarding && close < 2.85) {
        bolts.splice(i, 1);
        shieldKick = 0.46;
        state.energy = Math.min(100, state.energy + 5);
        ring(b.p, '#a7f4ff', 2.1, 0.45, true);
        spark(b.p, '#bffbff', 7);
        const source =
          drones.find((d) => d.id === b.owner && d.alive) ||
          drones.find((d) => d.alive && length(d, b.p) < 35);
        if (source) {
          const via = mix(b.p, source, 0.5);
          via.y += 1.5;
          line(b.p, via, '#9cffff', 0.09, 0.24);
          line(via, source, '#9cffff', 0.09, 0.31);
          hit(source, 2, 'rebound');
        } else addScore(16);
        if (state.challenge) state.challenge.reflections++;
        emit('block', { reflected: true, sourceId: b.owner, hit: !!source, score: state.score });
        evaluateRound();
        if (!bolts.length) break;
        continue;
      }
      if (close < 0.89) {
        bolts.splice(i, 1);
        spark(torso, '#ffa6d9', 5, 0.62);
        const c = state.challenge;
        if (c?.phase === 'active' && immune <= 0) {
          const amount = 9 + c.round * 2;
          c.hp = Math.max(0, c.hp - amount);
          immune = 0.72;
          state.combo = 0;
          comboUntil = 0;
          emit('stability', { hp: c.hp, amount, remaining: c.remaining });
          if (!c.hp) {
            finish(false, '护罩稳定度用尽');
            break;
          }
        }
        continue;
      }
      if (b.life <= 0 || b.p.y < ground(b.p.x, b.p.z) + 0.12 || (b.age > 0.35 && obstacleAt(b.p)))
        bolts.splice(i, 1);
    }
  }
  function stepChallenge(dt, p) {
    const c = state.challenge;
    if (!c) {
      freeDelay -= dt;
      if (freeDelay <= 0) {
        freeDelay = 3.1;
        if (drones.filter((d) => d.alive).length < 4) spawn(p, serial % 6, 0);
      }
      return;
    }
    if (c.phase === 'countdown' || c.phase === 'between') {
      c.countdown = Math.max(0, c.countdown - dt);
      if (c.countdown > 0) return;
      if (c.phase === 'between') {
        prepareWave(c, c.round + 1, p);
        return;
      }
      c.phase = 'active';
      emit('round', { phase: 'go', round: c.round, name: c.name, goal: c.goal, remaining: c.remaining });
      return;
    }
    if (c.phase === 'active') {
      c.elapsed += dt;
      c.remaining = Math.max(0, c.remaining - dt);
      if (c.remaining === 0) finish(false, '本轮倒计时结束');
    }
  }
  function drawDrone(d) {
    const k = d.size,
      rot = Math.atan2(last.x - d.x, last.z - d.z),
      frontX = Math.sin(rot),
      frontZ = Math.cos(rot);
    const col = d.flash > 0 ? '#fff7cc' : d.freeze ? '#c4edff' : d.windup > 0 ? '#ff9eb2' : d.color;
    const x = d.x,
      y = d.y,
      z = d.z,
      phase = d.age + d.phase,
      tip = (u, h, v) => [
        x + (u * Math.cos(rot) + v * frontX) * k,
        y + h * k,
        z + (-u * Math.sin(rot) + v * frontZ) * k,
      ];
    const shade = ground(x, z) + 0.065;
    art.put('shade', x, shade, z, 1.05 * k, 1.05 * k, 1, -Math.PI / 2, 0, 0, 0xffffff);
    art.put(
      'body',
      x,
      y,
      z,
      0.83 * k,
      0.74 * k,
      0.8 * k,
      Math.sin(phase) * 0.09,
      rot,
      0.06,
      d.freeze ? '#7babb6' : d.flash ? '#f4cc8f' : '#28394b'
    );
    const face = tip(0, 0.03, 0.7);
    art.put('darkrim', ...face, 0.42 * k, 0.42 * k, 0.42 * k, 0, rot, 0, '#496372');
    const eye = tip(0, 0.03, 0.74);
    art.put('orb', ...eye, 0.34 * k, 0.34 * k, 0.15 * k, 0, rot, 0, col);
    const pupil = tip(0.06, 0.11, 0.83);
    art.put('orb', ...pupil, 0.095 * k, 0.095 * k, 0.06 * k, 0, rot, 0, '#fffbe5');
    for (const sign of [-1, 1]) {
      const fin = tip(sign * 0.91, 0.01, -0.01);
      art.put('prism', ...fin, 0.46 * k, 0.28 * k, 0.46 * k, 0.17, rot, sign * 0.27, '#b0bdc6');
      const cap = tip(sign * 1.11, 0.05, 0.1);
      art.put('panel', ...cap, 0.18 * k, 0.11 * k, 0.62 * k, 0, rot, sign * 0.07, col);
    }
    const foot = tip(0, -0.65, 0);
    art.put('hexrim', ...foot, 0.43 * k, 0.43 * k, 0.4 * k, Math.PI / 2, rot, phase * 0.48, col);
    art.put('rim', x, y + 0.02 * k, z, 1.04 * k, 0.92 * k, 1 * k, 1.19, rot + phase * 0.25, 0.24, col);
    if (d.tier === 2) {
      const crown = tip(0, 0.83, 0);
      art.put('hexrim', ...crown, 0.45 * k, 0.45 * k, 0.45 * k, Math.PI / 2, phase * 0.5, 0, '#ffda80');
    }
    // Individual light segments on the hull visibly go dark after each hit.
    for (let i = 0; i < d.maxHp; i++) {
      const tile = tip((i - (d.maxHp - 1) * 0.5) * 0.165, 0.53, 0.6);
      art.put('panel', ...tile, 0.126 * k, 0.075 * k, 0.055 * k, 0, rot, 0, i < d.hp ? col : '#293544');
    }
    if (d.freeze > 0) {
      art.put('shell', x, y, z, 1.2 * k, 1.08 * k, 1.15 * k, 0.09, rot + 0.19, 0.13, '#b7e3ff');
      art.put('hexrim', x, y, z, 1.19 * k, 1.19 * k, 1.1 * k, 0.55, rot, phase * 0.08, '#c2efff');
    }
    if (d.windup > 0) {
      const u = 1 - d.windup / 0.83;
      art.put('rim', ...eye, (0.64 - u * 0.28) * k, (0.64 - u * 0.28) * k, 0.45 * k, 0, rot, 0, '#ffbad5');
    }
  }
  function drawFX(e) {
    const u = clamp(e.age / e.life, 0, 1),
      fade = 1 - u;
    if (e.kind === 'beam') {
      art.beam(e.a, e.b, e.w * Math.max(0.035, fade), e.color);
      return;
    }
    const p = e.p;
    if (e.kind === 'ring') {
      const r = e.size * (0.12 + 0.88 * (1 - fade * fade));
      art.put(
        'rim',
        p.x,
        p.y,
        p.z,
        r,
        r,
        r * Math.max(0.08, fade),
        e.vertical ? 0.18 : -Math.PI / 2,
        e.vertical ? Math.atan2(last.x - p.x, last.z - p.z) : 0,
        0,
        e.color
      );
    }
    if (e.kind === 'spark') {
      const a = e.age,
        sh = e.size * fade;
      art.put(
        'prism',
        p.x + e.v.x * a,
        p.y + e.v.y * a - 2.15 * a * a,
        p.z + e.v.z * a,
        sh,
        sh * 1.65,
        sh * 0.77,
        a * 7,
        e.spin + a * 3,
        a * 6,
        e.color
      );
    }
    if (e.kind === 'ice') {
      const s = e.size * Math.sin(Math.PI * u);
      art.put('prism', p.x, p.y + s * 0.61, p.z, s * 0.32, s * 1.4, s * 0.35, 0.16, e.spin, -0.23, e.color);
    }
    if (e.kind === 'bloom') {
      const s = e.size * Math.sin(Math.PI * u);
      art.put('glow', p.x, p.y, p.z, s, s, s, 0, 0, 0, e.color);
    }
    if (e.kind === 'swing') {
      const r = e.size * (0.8 + u * 0.18);
      art.put(
        'crescent',
        p.x,
        p.y + 0.37,
        p.z,
        r,
        r,
        r * 0.45 * fade,
        -1.3,
        e.yaw + 0.36 - u * 0.82,
        0,
        e.color
      );
      art.put(
        'crescent',
        p.x,
        p.y + 0.29,
        p.z,
        r * 0.88,
        r * 0.88,
        r * 0.19 * fade,
        -1.3,
        e.yaw + 0.43 - u * 0.82,
        0,
        '#d6ffd0'
      );
    }
  }
  function render() {
    art.root.visible = visible;
    if (!visible) return;
    art.begin();
    if (!cleared) {
      for (const d of drones) if (d.alive) drawDrone(d);
      for (const b of bolts) {
        const r = 0.21 + Math.sin(b.age * 9) * 0.027;
        art.put('orb', b.p.x, b.p.y, b.p.z, r, r, r, 0, 0, 0, '#fff0e5');
        art.put('glow', b.p.x, b.p.y, b.p.z, r * 1.6, r * 1.6, r * 1.6, 0, 0, 0, b.color);
        art.put('rim', b.p.x, b.p.y, b.p.z, r * 1.9, r * 1.9, r, 1.2, b.age * 2.2, 0.3, b.color);
        art.beam(b.p, add(b.p, b.v, -0.8), 0.07, b.color);
      }
      for (const e of fx) drawFX(e);
      const p = last,
        sp = Math.sin(p.yaw),
        cp = Math.cos(p.yaw),
        v = { x: sp * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -cp * Math.cos(p.pitch) };
      if (state.guarding) {
        const pos = add(body(p), v, 1.36),
          pulse = 1 + shieldKick * 0.55 + Math.sin(t * 3.7) * 0.012,
          c = shieldKick > 0 ? '#f3fbff' : '#75dfff';
        art.put('disc', pos.x, pos.y, pos.z, 0.83 * pulse, 1.02 * pulse, 1, p.pitch, -p.yaw, 0, c);
        art.put('hexrim', pos.x, pos.y, pos.z, 0.85 * pulse, 1.03 * pulse, 1, p.pitch, -p.yaw, 0, c);
        art.put(
          'hexrim',
          pos.x,
          pos.y,
          pos.z,
          0.64 * pulse,
          0.84 * pulse,
          0.6,
          p.pitch,
          -p.yaw,
          0,
          '#baf6ff'
        );
      }
      if (drawing) {
        const ray = lastAim || aimOf(null, p),
          pos = add(ray.o, ray.d, 1.7),
          s = 0.075 + state.charge * 0.14;
        art.put('orb', pos.x, pos.y - 0.13, pos.z, s, s, s, 0, 0, 0, '#fff5bd');
        art.put('rim', pos.x, pos.y - 0.13, pos.z, s * 2.5, s * 2.5, s, p.pitch, -p.yaw, t * 4, '#ffcd78');
      }
    }
    art.end();
    state.targets = drones.reduce((n, d) => n + Number(d.alive), 0);
    state.projectiles = bolts.length;
  }
  function update(dt, time, pose) {
    const p = player(pose);
    if (!visible || paused || cleared) return;
    const delta = clamp(number(dt), 0, 0.18);
    if (delta <= 0) {
      render();
      return;
    }
    t += delta;
    for (const toy of TOYS) cool[toy.id] = Math.max(0, (cool[toy.id] || 0) - delta);
    state.cooldown = cool[state.equipped] || 0;
    immune = Math.max(0, immune - delta);
    shieldKick = Math.max(0, shieldKick - delta);
    if (state.guarding && !heldGuard && t >= pulseGuardUntil) guard(false);
    if (state.guarding) {
      state.energy = Math.max(0, state.energy - delta * 8.8);
      if (state.energy <= 0.02) guard(false);
    } else state.energy = Math.min(100, state.energy + delta * (drawing ? 4 : 12.0));
    if (drawing) state.charge = clamp((t - drawSince) / 1.05, 0, 1);
    state.comboLeft = Math.max(0, comboUntil - t);
    if (!state.comboLeft) state.combo = 0;
    stepChallenge(delta, p);
    stepDrones(delta, p);
    stepBolts(delta, p);
    for (let i = fx.length - 1; i >= 0; i--) {
      fx[i].age += delta;
      if (fx[i].age >= fx[i].life) fx.splice(i, 1);
    }
    for (let i = drones.length - 1; i >= 0; i--) if (!drones[i].alive) drones.splice(i, 1);
    render();
  }
  function setPaused(flag) {
    paused = !!flag;
    if (paused) {
      guard(false);
      resetDraw();
    }
    render();
  }
  function setVisible(flag) {
    visible = !!flag;
    if (!visible) {
      guard(false);
      resetDraw();
    }
    art.root.visible = visible;
    if (visible) render();
  }
  function targets() {
    return drones
      .filter((d) => d.alive)
      .map((d) => ({
        id: d.id,
        name: d.name,
        x: d.x,
        y: d.y,
        z: d.z,
        hp: d.hp,
        maxHp: d.maxHp,
        frozen: d.freeze > 0,
        size: d.size,
      }));
  }
  reset();
  return {
    equip,
    fire,
    guard,
    update,
    setPaused,
    setVisible,
    reset,
    startChallenge,
    endChallenge,
    clearField,
    getLock,
    getTargets: targets,
    state,
    items: TOYS,
    dispose() {
      clearObjects();
      art.dispose();
    },
  };
}
