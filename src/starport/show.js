// A reversible, authored VFX sequence for the fictional Starport map.
// Positions and timings are animation keyframes, independent of any physical blast model.
const sat = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, t) => {
  const u = sat((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};
function generator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function sheet(T) {
  const tile = 112,
    n = 4,
    cv = document.createElement('canvas');
  cv.width = cv.height = n * tile;
  const ctx = cv.getContext('2d'),
    pixels = ctx.createImageData(cv.width, cv.height);
  for (let k = 0; k < n * n; k++) {
    const rnd = generator(7781 + k * 997),
      noise = Float32Array.from({ length: 128 * 128 }, rnd);
    function value(x, y) {
      const i = Math.floor(x),
        j = Math.floor(y);
      let u = x - i,
        v = y - j;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      const f = (a, b) => noise[(a & 127) + 128 * (b & 127)];
      return (
        (f(i, j) * (1 - u) + f(i + 1, j) * u) * (1 - v) + (f(i, j + 1) * (1 - u) + f(i + 1, j + 1) * u) * v
      );
    }
    for (let y = 0; y < tile; y++)
      for (let x = 0; x < tile; x++) {
        const dx = ((x + 0.5) / tile) * 2 - 1,
          dy = ((y + 0.5) / tile) * 2 - 1;
        const nx = dx * 7 + 24,
          ny = dy * 7 + 43;
        const bulk =
          value(nx * 0.4, ny * 0.4) * 0.52 +
          value(nx * 0.85, ny * 0.85) * 0.26 +
          value(nx * 1.9, ny * 1.9) * 0.14 +
          value(nx * 4, ny * 4) * 0.08;
        const curl = (value(nx * 0.63 + 13, ny * 0.63 + 6) - 0.5) * 0.38;
        const dist = Math.sqrt((dx + curl * 0.38) ** 2 + (dy + curl * 0.29) ** 2);
        const edge = 0.76 + (bulk - 0.46) * 0.56 + Math.sin(Math.atan2(dy, dx) * 5 + k) * 0.035;
        const alpha = smooth(0, 0.17, edge - dist) * (0.85 + 0.15 * bulk);
        const z = Math.sqrt(Math.max(0, 1 - (dist / edge) ** 2)),
          l = sat(0.36 + (-dx * 0.44 - dy * 0.61 + z * 0.55) * 0.46 + (bulk - 0.5) * 0.9);
        const detail = sat((value(nx * 2.6 + 5, ny * 2.6) + bulk * 1.8) / 2.8);
        const i = ((k % n) * tile + x + cv.width * (Math.floor(k / n) * tile + y)) * 4;
        pixels.data[i] = l * 255;
        pixels.data[i + 1] = bulk * 255;
        pixels.data[i + 2] = detail * 255;
        pixels.data[i + 3] = alpha * 255;
      }
  }
  ctx.putImageData(pixels, 0, 0);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.NoColorSpace;
  tex.anisotropy = 2;
  return tex;
}
export function createShow(T, scene, camera, world, events) {
  const cloudMap = sheet(T),
    group = new T.Group();
  scene.add(group);
  group.visible = false;
  const count = 175,
    geo = new T.InstancedBufferGeometry(),
    quad = new T.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const centres = new Float32Array(count * 3),
    params = new Float32Array(count * 4),
    cells = new Float32Array(count);
  const centerAttr = new T.InstancedBufferAttribute(centres, 3),
    paramAttr = new T.InstancedBufferAttribute(params, 4),
    cellAttr = new T.InstancedBufferAttribute(cells, 1);
  for (const a of [centerAttr, paramAttr, cellAttr]) a.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('aCenter', centerAttr);
  geo.setAttribute('aParams', paramAttr);
  geo.setAttribute('aCell', cellAttr);
  geo.instanceCount = count;
  const smokeMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    uniforms: { atlas: { value: cloudMap }, cold: { value: 0 }, night: { value: 0 } },
    vertexShader: `attribute vec3 aCenter;attribute vec4 aParams;attribute float aCell; varying vec2 vUv; varying vec3 v; varying float vCell;
    void main(){vUv=uv;v=vec3(aParams.y,aParams.z,aCenter.y);vCell=aCell;
    vec4 mv=viewMatrix*vec4(aCenter,1.);float a=aParams.w,c=cos(a),s=sin(a);vec2 q=(uv-.5)*aParams.x;
    mv.xy+=mat2(c,-s,s,c)*q;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform sampler2D atlas;uniform float cold;varying vec2 vUv;varying vec3 v;varying float vCell;
    void main(){vec2 tile=vec2(mod(vCell,4.),floor(vCell/4.));vec4 t=texture2D(atlas,(tile+vUv)*.25);float a=t.a*v.y;
    if(a<.018)discard;float lit=t.r,grain=t.g;vec3 shade=mix(vec3(.165,.141,.162),vec3(.74,.71,.69),smoothstep(.13,.90,lit));
    shade=mix(shade,vec3(.94,.85,.73),smoothstep(.62,.99,lit)*smoothstep(23.,110.,v.z)*.65);
    float fire=clamp(v.x*(.73+grain*.73)-.16+smoothstep(.58,.88,lit)*.13,0.,1.);
    shade=mix(shade,shade*vec3(.84,.94,1.12)+vec3(.02,.025,.046),cold*.7);
    vec3 hot=mix(vec3(.73,.18,.036),vec3(1.,.61,.12),smoothstep(.10,.55,fire));
    hot=mix(hot,mix(vec3(1.,.96,.65),vec3(.84,.966,1.),cold*.52),smoothstep(.46,.95,fire));
    hot=mix(hot,mix(vec3(.69,.39,.40),vec3(1.,.93,.78),smoothstep(.19,.74,fire)),cold*.49);
    vec3 col=mix(shade,hot,smoothstep(.00,.55,fire));col+=vec3(.055,.027,.008)*grain;
    gl_FragColor=vec4(col,a);}`,
  });
  const clouds = new T.Mesh(geo, smokeMat);
  clouds.frustumCulled = false;
  clouds.renderOrder = 15;
  group.add(clouds);
  const ringPlane = new T.Mesh(
    new T.PlaneGeometry(850, 850),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
      uniforms: {
        radius: { value: -10 },
        intensity: { value: 0 },
        tint: { value: new T.Color() },
        doubleRing: { value: 0 },
        anim: { value: 0 },
      },
      vertexShader:
        'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vP;uniform float radius,intensity,doubleRing,anim;uniform vec3 tint;void main(){float d=length(vP);float w=(d-radius)/max(.8,radius*.017);
    float mainRing=exp(-w*w);float halo=exp(-pow((d-radius+3.)/max(3.,radius*.074),2.))*.29;
    float echo=doubleRing*exp(-pow((d-radius*.78)/2.3,2.))*.7;
    float crest=(mainRing+halo+echo)*intensity;
    float ocean=(.42+.58*smoothstep(-.35,.65,sin(vP.y*1.45+sin(vP.x*.27+anim))*cos(vP.y*.56+vP.x*.21)));
    float reflected=exp(-abs(vP.x+8.*sin(vP.y*.018))/max(6.,20.-vP.y*.07))*exp(-abs(vP.y-35.)*.016)*ocean*smoothstep(.45,1.25,anim)*(1.-smoothstep(2.8,6.4,anim));
    float shadow=exp(-pow(d/max(1.,48.*smoothstep(.2,3.,anim)),2.))*.41*smoothstep(1.6,3.2,anim)*(1.-smoothstep(6.5,9.1,anim));
    float a=clamp(crest+reflected*.64+shadow,0.,.92);if(a<.009)discard;
    vec3 c=(tint*crest+vec3(1.,.66,.33)*reflected*.64+vec3(.12,.16,.19)*shadow)/(crest+reflected*.64+shadow+.00001);gl_FragColor=vec4(c,a);}`,
    })
  );
  ringPlane.rotation.x = -Math.PI / 2;
  ringPlane.position.y = 0.55;
  ringPlane.renderOrder = 6;
  group.add(ringPlane);
  const core = new T.Mesh(
    new T.SphereGeometry(1, 40, 24),
    new T.MeshBasicMaterial({ color: 0xffd783, toneMapped: false, transparent: true, depthWrite: false })
  );
  core.renderOrder = 8;
  group.add(core);
  const gl = document.createElement('canvas');
  gl.width = gl.height = 128;
  const gc = gl.getContext('2d'),
    grad = gc.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, a] of [
    [0, 1],
    [0.1, 0.97],
    [0.25, 0.67],
    [0.52, 0.19],
    [1, 0],
  ])
    grad.addColorStop(p, 'rgba(255,247,217,' + a + ')');
  gc.fillStyle = grad;
  gc.fillRect(0, 0, 128, 128);
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(gl),
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      opacity: 1,
      toneMapped: false,
    })
  );
  glow.renderOrder = 17;
  group.add(glow);
  const dustN = 158,
    dustG = new T.BufferGeometry(),
    dustPos = new Float32Array(dustN * 3);
  const dustAttr = new T.BufferAttribute(dustPos, 3);
  dustAttr.setUsage(T.DynamicDrawUsage);
  dustG.setAttribute('position', dustAttr);
  const dust = new T.Points(
    dustG,
    new T.PointsMaterial({
      color: 0xffb358,
      size: 0.88,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
  dust.frustumCulled = false;
  dust.renderOrder = 16;
  group.add(dust);
  const cym = new T.TorusGeometry(1, 0.022, 8, 128),
    rings = Array.from({ length: 3 }, (_, i) => {
      const mat = new T.MeshBasicMaterial({
        color: 0xffdc93,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      });
      const r = new T.Mesh(cym, mat);
      r.rotation.x = Math.PI / 2;
      group.add(r);
      return r;
    });
  const light = new T.PointLight(0xff9d3d, 0, 360, 1.2);
  group.add(light);
  const rnd = generator(46113),
    sources = [];
  for (let i = 0; i < count; i++) {
    const section = i < 70 ? 'cap' : i < 111 ? 'under' : i < 146 ? 'stem' : 'skirt',
      j = section === 'cap' ? i : section === 'under' ? i - 70 : section === 'stem' ? i - 111 : i - 146;
    sources.push({
      section,
      j,
      theta: j * 2.39996 + rnd() * 0.32,
      frac: rnd(),
      v: rnd(),
      w: rnd(),
      spin: rnd() * 0.75 - 0.37,
      cell: Math.floor(rnd() * 16),
      pos: new T.Vector3(),
      key: 0,
    });
  }
  const sparks = Array.from({ length: dustN }, () => ({
    a: rnd() * Math.PI * 2,
    r: 15 + rnd() * 91,
    h: 9 + rnd() * 69,
    delay: rnd() * 0.85,
  }));
  const state = {
    phase: 'idle',
    kind: 'atom',
    time: 0,
    duration: 9.8,
    ruin: 0,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
  const aim = new T.Vector3(),
    camDir = new T.Vector3(),
    suggest = new T.Vector3();
  let elapsed = 0;
  function start(kind) {
    state.kind = kind === 'hydrogen' ? 'hydrogen' : 'atom';
    state.duration = state.kind === 'atom' ? 10.0 : 12.0;
    state.phase = '演出';
    state.time = 0;
    state.ruin = 0;
    elapsed = 0;
    group.visible = true;
    smokeMat.uniforms.cold.value = state.kind === 'hydrogen' ? 1 : 0;
    ringPlane.material.uniforms.doubleRing.value = smokeMat.uniforms.cold.value;
    ringPlane.material.uniforms.tint.value.set(state.kind === 'atom' ? 0xffbd63 : 0xb5edff);
    events?.('begin', state);
    update(0);
  }
  function update(dt) {
    if (state.phase !== '演出') return;
    elapsed += Math.max(0, dt);
    state.time = elapsed;
    const H = state.kind === 'hydrogen',
      D = state.duration,
      t = elapsed,
      tm = t * (H ? 0.84 : 1),
      launch = 0.78,
      age = Math.max(0, tm - launch),
      on = tm >= launch;
    const grow = smooth(0, 2.25, age),
      rise = 1 - Math.exp(-age * 0.45),
      fall = smooth(6.8, 9.1, age);
    const strength = H ? 1.26 : 1,
      stemH = (9 + 94 * rise) * strength;
    const dist = 1 + smooth(0, 5.5, t) * 0.26,
      az = -0.44 + smooth(0.3, D, t) * 0.32;
    const cameraDistance = (Math.min(camera.aspect, 1) < 0.78 ? 315 : 216) * (H ? 1.15 : 1) * dist;
    suggest.set(
      Math.sin(az) * cameraDistance,
      56 + 32 * smooth(0.0, 7, t) + (H ? 6 : 0),
      Math.cos(az) * cameraDistance
    );
    const impulse = state.reduced ? 0 : Math.exp(-Math.max(0, age - 0.28) * 3) * smooth(0, 0.19, age);
    camera.position.set(
      suggest.x + impulse * Math.sin(t * 43) * 1.25,
      suggest.y + impulse * Math.cos(t * 31) * 0.65,
      suggest.z
    );
    camera.fov = (camera.aspect < 0.76 ? 59 : 50) + impulse * 1.4;
    camera.near = 0.55;
    camera.far = 1500;
    camera.updateProjectionMatrix();
    aim.set(0, 15 + rise * (H ? 44 : 37) * strength, 0);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    camera.getWorldDirection(camDir);
    const ruin = smooth(0.13, H ? 3.6 : 4.15, age);
    state.ruin = ruin;
    world.setRuin(ruin, state.kind);
    const pulse = on ? smooth(0, 0.21, age) * (1 - smooth(0.28, 2.35, age)) : 0,
      flare = on ? smooth(0, 0.13, age) * (1 - smooth(0.2, 1.2, age)) : 0;
    const precursor = 1 - smooth(0.08, 0.8, t);
    core.visible = on ? pulse > 0.006 : true;
    core.position.y = on ? 6 + grow * 9 : 2.7;
    core.scale.setScalar(on ? (7 + grow * 23) * strength : 1 + t * 1.9);
    core.material.opacity = on ? pulse : 0.85;
    core.material.color.set(H ? 0xe6f7ff : 0xffbf56);
    glow.position.copy(core.position);
    glow.scale.setScalar(on ? 75 * strength + 120 * pulse : 11);
    glow.material.opacity = (state.reduced ? 0.3 : 0.62) * pulse + precursor * 0.42;
    light.position.set(0, 9, 0);
    light.intensity = pulse * (state.reduced ? 330 : 740);
    light.color.set(H ? 0xffd7af : 0xffa443);
    const rad = smooth(0.055, 4.2, age) * 290 * strength;
    const uni = ringPlane.material.uniforms;
    uni.radius.value = rad;
    uni.anim.value = age;
    uni.intensity.value = smooth(0.02, 0.16, age) * (1 - smooth(2.8, 4.55, age));
    ringPlane.position.y = 0.55 - 1.69 * smooth(0.45, 0.91, ruin);
    for (let i = 0; i < 3; i++) {
      const r = rings[i],
        start = 0.53 + i * 0.38,
        a = age - start;
      const amt = smooth(0, 1.15, a) * (1 - smooth(H ? 4.5 : 1.55, H ? 7.6 : 3.45, a));
      r.visible = amt > 0.01 && (i === 0 || H);
      r.material.opacity = amt * (H ? 0.77 : 0.45);
      r.material.color.set(H ? (i === 1 ? 0x9be4ff : 0xe5f9ff) : 0xffda8b);
      r.position.set(0, H ? stemH * (0.44 + i * 0.14) : (12 + 28 * rise) * strength, 0);
      r.scale.setScalar(
        Math.max(0.01, H ? (15 + (23 + i * 9) * smooth(0, 3.4, a)) * strength : (a * 18 + 12) * strength)
      );
      r.rotation.x = Math.PI / 2 + (H ? 0.028 * i : 0);
    }
    const heatLoss = smooth(1.15, 6.5, age);
    for (const s of sources) {
      const q = s.frac,
        v = s.v,
        w = s.w,
        a = s.theta + s.spin * age * 0.1;
      let radius, yy, size, hot, opacity;
      if (s.section === 'cap') {
        const layer = s.j % 3,
          rr = (layer === 0 ? 0.31 : layer === 1 ? 0.68 : 0.98) + q * 0.12,
          crown = (13 + 43 * grow + 4 * rise) * strength;
        radius = rr * crown * (0.2 + 0.8 * rise) * (H ? 1.36 : 1);
        yy = stemH + (1 - rr * rr) * (H ? 12 : 18) * strength + (v - 0.5) * 11 * grow;
        size = (16 + q * 15 + layer * 1.7) * strength * (0.28 + 0.72 * grow) * (1 + 0.045 * age);
        hot = (1 - heatLoss) * (0.83 + 0.21 * w) + 0.22 * (1 - fall) * (1 - rr * 0.3);
        opacity = smooth(0.01, 0.55, age) * (1 - fall * 0.82);
      } else if (s.section === 'under') {
        radius = (0.65 + q * 0.35) * (11 + 39 * grow) * strength * rise * (H ? 1.26 : 1);
        yy = stemH - (8 + v * 7) * strength;
        size = (17 + 13 * w) * strength * (0.28 + 0.72 * grow);
        hot = (1 - heatLoss) * 0.8 + 0.12 * (1 - fall);
        opacity = smooth(0.14, 0.75, age) * (1 - fall * 0.86);
        if (H && s.j % 3 === 0) {
          radius = (14 + 10 * q) * strength * rise;
          yy = stemH * 0.63;
          size *= 0.8;
          hot *= 0.8;
        }
      } else if (s.section === 'stem') {
        const h = (s.j + 0.5) / 35;
        radius = (3 + q * (6 + 4 * Math.sin(h * Math.PI))) * strength * grow;
        yy = 3 + h * (stemH - 5) + (v - 0.5) * 5 * grow;
        size = (19 + 12 * w + 3 * Math.cos(h * Math.PI * 2)) * strength * (0.21 + 0.79 * grow);
        hot = (1 - heatLoss) * (0.74 + 0.2 * q) + 0.09 * (1 - fall);
        opacity = smooth(0.02, 0.55, age) * (1 - fall * 0.96);
      } else {
        radius =
          (s.j % 4 === 0 ? 0.19 + q * 0.15 : 0.75 + q * 0.21) * (8 + 51 * smooth(0.04, 4.6, age)) * strength;
        yy = (1 + Math.sin(q * Math.PI) * 3.3 + v * 3) * grow;
        size = (23 + 18 * w) * strength * (0.36 + 0.64 * grow);
        hot = Math.exp(-age * 1.03) * 0.72;
        opacity = smooth(0.07, 0.46, age) * (1 - smooth(3.7, 8.4, age)) * 0.88;
      }
      s.pos.set(Math.cos(a) * radius + rise * age * 0.38, yy, Math.sin(a) * radius);
      s.size = size;
      s.hot = hot;
      s.opacity = on ? opacity : 0;
      s.rot = s.theta * 0.58 + s.spin * age * 0.13;
      s.key = s.pos.dot(camDir);
    }
    const sorted = sources.slice().sort((a, b) => b.key - a.key);
    sorted.forEach((s, i) => {
      s.pos.toArray(centres, i * 3);
      params.set([s.size, s.hot, s.opacity, s.rot], i * 4);
      cells[i] = s.cell;
    });
    centerAttr.needsUpdate = paramAttr.needsUpdate = cellAttr.needsUpdate = true;
    sparks.forEach((s, i) => {
      const a = age - s.delay,
        k = sat(a / 3.4);
      dustPos[i * 3] = Math.cos(s.a) * s.r * k * strength;
      dustPos[i * 3 + 1] = a > 0 ? Math.max(-4, 7 + Math.sin(k * Math.PI) * s.h * strength - k * 9) : -100;
      dustPos[i * 3 + 2] = Math.sin(s.a) * s.r * k * strength;
    });
    dustAttr.needsUpdate = true;
    dust.material.opacity = smooth(0.04, 0.24, age) * (1 - smooth(2.1, 3.6, age));
    dust.visible = dust.material.opacity > 0.015;
    events?.('frame', {
      flash: flare * (state.reduced ? 0.13 : 0.68),
      heat: pulse * 0.45,
      ruin,
      time: t,
      stage: !on ? '蓄光' : age < 1.55 ? '光爆' : ruin < 1 ? '岛屿崩解' : '余烬',
    });
    if (t >= D) finish();
  }
  function finish() {
    if (state.phase !== '演出') return;
    state.ruin = 1;
    world.setRuin(1, state.kind);
    state.time = state.duration;
    state.phase = '余波';
    light.intensity = 0;
    group.visible = false;
    events?.('finish', state);
  }
  function reset() {
    group.visible = false;
    light.intensity = 0;
    state.phase = 'idle';
    state.time = 0;
    state.ruin = 0;
  }
  return { start, update, finish, reset, state };
}
