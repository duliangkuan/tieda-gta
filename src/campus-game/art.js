/* Late-summer campus light, surface finishes and procedural outdoor scenery. */
function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function noiseTexture(T) {
  const size = 256,
    rand = randomGenerator(8301),
    c = makeCanvas(size, size),
    ctx = c.getContext('2d');
  const im = ctx.createImageData(size, size),
    field = (n) => Float32Array.from({ length: n * n }, rand);
  const large = field(8),
    medium = field(36),
    small = field(96),
    sample = (g, n, x, y) => {
      const X = (x * n) / size,
        Y = (y * n) / size,
        i = Math.floor(X),
        j = Math.floor(Y);
      let u = X - i,
        v = Y - j;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      const a = g[(j % n) * n + (i % n)] * (1 - u) + g[(j % n) * n + ((i + 1) % n)] * u;
      const b = g[((j + 1) % n) * n + (i % n)] * (1 - u) + g[((j + 1) % n) * n + ((i + 1) % n)] * u;
      return a * (1 - v) + b * v;
    };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = (x + y * size) * 4;
      im.data[n] = Math.floor(255 * rand());
      im.data[n + 1] = Math.floor(255 * (sample(medium, 36, x, y) * 0.64 + sample(small, 96, x, y) * 0.36));
      im.data[n + 2] = Math.floor(255 * sample(large, 8, x, y));
      im.data[n + 3] = 255;
    }
  ctx.putImageData(im, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const surfaceGroups = [
  ['车道'],
  ['人行道', '广场', '世纪钟踏石', '水岸'],
  ['地面', '绿地'],
  ['墙面', '墙面暖', '墙面灰', '内墙', '校门白石', '校门红石', '世纪钟粉石', '雕塑浅石'],
  ['砖色', '基座红石'],
  ['老楼石材', '阴影基部', '基座', '路缘', '钟体'],
  ['玻璃', '窗带', '深窗', '玻璃内'],
  ['平屋顶', '暗顶', '屋顶金属'],
  ['铝合金', '钢轨', '金属深', '纪念像铜', '金色', '列车蓝', '门框'],
  ['泳池', '水面'],
  ['球场', '跑道', '球场红', '球场蓝', '球场绿'],
  ['家具木', '台面', '家具底'],
  ['室内地面', '室内地面二', '拼花地砖'],
  ['座椅', '床品'],
  ['书脊', '书脊红', '书脊蓝', '书脊黄'],
  ['走廊灯'],
];
function glassEnvironment(T) {
  const c = makeCanvas(768, 240),
    p = c.getContext('2d'),
    r = randomGenerator(3778);
  const grad = p.createLinearGradient(0, 0, 0, 240);
  grad.addColorStop(0, '#8bb9d4');
  grad.addColorStop(0.48, '#d5dfd7');
  grad.addColorStop(0.51, '#b7b5a3');
  grad.addColorStop(1, '#79878a');
  p.fillStyle = grad;
  p.fillRect(0, 0, 768, 240);
  for (let i = 0; i < 40; i++) {
    const x = r() * 768,
      w = 14 + r() * 40,
      h = 4 + r() * 27;
    p.fillStyle = ['#9eaba8', '#acafa4', '#a1a4a2', '#bbb7a5'][i % 4];
    p.fillRect(x, 127 - h, w, h + 6);
    p.fillStyle = '#7d9194';
    for (let y = 129 - h; y < 126; y += 5) p.fillRect(x + 2, y, w - 4, 1.5);
  }
  for (let i = 0; i < 76; i++) {
    const x = r() * 768,
      h = 10 + r() * 33,
      width = 7 + r() * 19;
    p.fillStyle = '#626e64';
    p.fillRect(x - 1.2, 127 - h * 0.82, 2.3, h * 0.93);
    for (let k = 0; k < 16; k++) {
      p.fillStyle = ['#748a72', '#698173', '#788c76', '#879580'][Math.floor(r() * 4)];
      p.beginPath();
      p.ellipse(
        x + (r() - 0.5) * width,
        124 - h * 0.64 - r() * h * 0.44,
        width * (0.18 + r() * 0.32),
        h * (0.08 + r() * 0.11),
        0,
        0,
        Math.PI * 2
      );
      p.fill();
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  return tex;
}
function materialFor(T, model, grain, clock, glass, photos) {
  const names = Object.keys(model.palette),
    ids = new Map(names.map((name, i) => [name, i]));
  const groups = surfaceGroups
    .map((list, i) => {
      const tests = list.filter((k) => ids.has(k)).map((k) => 'id==' + ids.get(k));
      return tests.length ? 'if(' + tests.join('||') + ') return ' + (i + 1) + '.0;' : '';
    })
    .join('\n');
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.025,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCampusNoise = { value: grain };
    sh.uniforms.uCampusClock = clock;
    sh.uniforms.uGlassEnvironment = { value: glass };
    Object.assign(sh.uniforms, photos);
    sh.vertexShader = sh.vertexShader.replace(
      '#include <common>',
      `#include <common>
attribute float surface;
varying vec3 vCampusP;
varying vec3 vCampusN;
varying float vCampusType;
float surfaceType(int id){${groups}return 0.0;}`
    );
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vCampusP=(modelMatrix*vec4(position,1.0)).xyz;
vCampusN=normalize(mat3(modelMatrix)*normal);
vCampusType=surfaceType(int(surface+.5));`
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec3 vCampusP;
varying vec3 vCampusN;
varying float vCampusType;
uniform sampler2D uCampusNoise;
uniform sampler2D uGlassEnvironment,uCampusRoad,uCampusPaving,uCampusStone;
uniform float uPhotoReady;
uniform vec3 uPhotoMean;
uniform float uCampusClock;
float course(vec2 p,float stagger,float width){
 p.x+=mod(floor(p.y),2.0)*stagger;
 vec2 edge=.5-abs(fract(p)-.5),aa=max(fwidth(p),vec2(.0003));
 vec2 s=1.0-smoothstep(vec2(width),vec2(width)+aa*.82,edge);
 return max(s.x,s.y)*(1.0-smoothstep(.16,.70,max(aa.x,aa.y)));
}
vec3 photoFinish(vec3 base,vec3 texel,float mean,float strength){
 float l=dot(texel,vec3(.2126,.7152,.0722));
 float variation=clamp(l/max(.08,mean),.48,1.62);
 vec3 tint=clamp(texel/max(.09,l),vec3(.76),vec3(1.23));
 return base*mix(vec3(1.),vec3(variation)*mix(vec3(1.),tint,.14),strength);
}
vec3 surfaceColor(vec3 color){
 vec3 p=vCampusP,n=normalize(vCampusN);
 int id=int(vCampusType+.5);
 vec2 horizontal=vec2(dot(p.xz,normalize(vec2(n.z+.00001,-n.x+.00001))),p.y);
 vec2 uv=abs(n.y)>.64?p.xz:horizontal;
 vec4 grain=texture2D(uCampusNoise,uv*.21);
 float fine=grain.r-.5, mid=grain.g-.5, cloud=texture2D(uCampusNoise,uv*.032).b-.5;
 if(id==1){
   color=mix(color,vec3(.152,.157,.152),.70);
   color*=1.0+fine*.28+mid*.19+cloud*.16;
   color+=vec3(.033)*smoothstep(.83,.98,grain.r);
   if(uPhotoReady>.5)color=photoFinish(color,texture2D(uCampusRoad,uv*.36).rgb,uPhotoMean.x,.82);
 } else if(id==2||id==13){
   vec2 tile=uv/(id==2?vec2(.76,.43):vec2(.72,.72));
   float face=texture2D(uCampusNoise,(floor(tile)+.5)/256.0).r-.5;
   color*=1.0+fine*.135+mid*.07+face*(id==2?.115:.055)+cloud*.04;
   color*=1.0-course(tile,id==2?.5:0.,.010)*(id==2?mix(.245,.13,uPhotoReady):.19);
   if(id==2&&uPhotoReady>.5)color=photoFinish(color,texture2D(uCampusPaving,uv*.31).rgb,uPhotoMean.y,.73);
 } else if(id==3){
   float mottled=texture2D(uCampusNoise,uv*.055).g-.5;
   color=mix(color,vec3(.19,.275,.115),.32);
   color*=1.0+mottled*.22+mid*.22+fine*.23+cloud*.22;
 } else if(id==4||id==5||id==6){
   float nearGround=1.-smoothstep(.08,1.6,p.y);
   color*=1.0+fine*.074+mid*.06+cloud*.085-nearGround*.068;
   if(id==5)color*=1.-course(uv/vec2(.36,.125),.5,.023)*.19;
   if(id==6)color*=1.-course(uv/vec2(1.45,.62),.5,.009)*.13;
   if(id==4)color*=1.-course(uv/vec2(1.16,.68),0.,.005)*.045;
   if(uPhotoReady>.5)color=photoFinish(color,texture2D(uCampusStone,uv*.34).rgb,uPhotoMean.z,id==6?.63:.32);
 } else if(id==7){
   vec3 ref=reflect(normalize(p-cameraPosition),n);float sky=smoothstep(-.24,.40,ref.y);
   float margin=texture2D(uCampusNoise,vec2(horizontal.x*.026,.39)).b;
   float silhouettes=1.-smoothstep(.045,.12,ref.y+.06-margin*.17);
   vec2 pano=vec2(atan(ref.z,ref.x)*.15915494+.5+horizontal.x*.0009,.50+ref.y*.465);
   vec3 reflected=texture2D(uGlassEnvironment,pano).rgb;
   vec3 cool=mix(vec3(.095,.15,.17),vec3(.38,.57,.70),sky);
   cool=mix(cool,vec3(.105,.17,.15),silhouettes*.49);
   float fres=pow(1.-abs(dot(n,normalize(cameraPosition-p))),3.);
   color=mix(color*.74,mix(cool,reflected*vec3(.70,.80,.87),.69),.68+fres*.21);
   float pane=texture2D(uCampusNoise,(floor(horizontal/vec2(2.1,3.5))+.5)/256.).r;
   color*=.90+pane*.26;
   color+=vec3(.035,.043,.048)*smoothstep(.55,.84,texture2D(uCampusNoise,vec2(horizontal.x*.010+horizontal.y*.029,.35)).b);
 } else if(id==8){
   color*=1.+mid*.19+cloud*.16+fine*.09-course(uv/vec2(1.0,3.8),0.,.006)*.14;
 } else if(id==9){color*=1.+fine*.053+mid*.045;
 } else if(id==10){
   vec3 ref=reflect(normalize(p-cameraPosition),n);
   float a=texture2D(uCampusNoise,uv*vec2(.116,.52)+uCampusClock*vec2(.013,-.009)).g;
   float b=texture2D(uCampusNoise,uv*vec2(.19,.86)+vec2(.28,-.013*uCampusClock)).g;
   color=mix(color,vec3(.21,.36,.39),.44);
   color=color*(.92+.20*a)+vec3(.18,.19,.16)*smoothstep(.54,.80,a*.6+b*.4);
 } else if(id==11)color*=1.+mid*.10+fine*.11+cloud*.087;
 else if(id==12){
   float knots=texture2D(uCampusNoise,vec2(uv.x*.085,uv.y*.85)).b;
   float bands=sin(uv.y*44.+4.*knots+2.*sin(uv.x*.21));
   color*=1.+.067*bands*(1.-smoothstep(.04,.11,fwidth(uv.y)))+mid*.055;
 } else if(id==14||id==15)color*=1.+fine*.105+mid*.062;
 return color;
}`
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb=surfaceColor(diffuseColor.rgb);'
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
if(abs(vCampusType-7.)<.35)roughnessFactor=.24;else if(abs(vCampusType-10.)<.35)roughnessFactor=.30;else if(abs(vCampusType-9.)<.35)roughnessFactor=.42;`
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\nif(abs(vCampusType-16.)<.35)totalEmissiveRadiance+=vec3(.27,.19,.096);'
    );
  };
  mat.customProgramCacheKey = () => 'campus-summer-material-v3-' + names.length;
  return mat;
}
function skyFor(T, scene, noise, sunVector) {
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 40, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        grain: { value: noise },
        skyPlate: { value: noise },
        plateReady: { value: 0 },
        sunDir: { value: sunVector },
        phase: { value: 0 },
      },
      vertexShader: `varying vec3 direction; void main(){direction=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}`,
      fragmentShader: `uniform sampler2D grain,skyPlate;uniform vec3 sunDir;uniform float phase,plateReady;varying vec3 direction;
    void main(){vec3 d=normalize(direction);float h=max(d.y,0.);float g=max(dot(d,sunDir),0.);
    vec3 horizon=mix(vec3(.715,.795,.827),vec3(.94,.79,.605),pow(g,4.)*.63);
    vec3 col=mix(horizon,vec3(.207,.475,.735),smoothstep(-.035,.67,h));
    col=mix(col,vec3(.096,.293,.584),.38*smoothstep(.45,1.,h));
    vec2 q=d.xz/max(h+.11,.12);q.x+=q.y*.31;
    float f=texture2D(grain,q*vec2(.042,.092)+vec2(phase*.00025,.31)).b*.56+
      texture2D(grain,q*vec2(.083,.32)+.29).g*.29+texture2D(grain,q*vec2(.135,.65)+.21).g*.15;
    float vapor=smoothstep(.51,.72,f)*smoothstep(.03,.35,h)*(.42+.24*g);
    col=mix(col,vec3(.955,.941,.899),vapor);
    if(plateReady>.5){
      float az=(atan(d.z,d.x)-atan(sunDir.z,sunDir.x))*.159154943;
      float elevation=asin(clamp(h,0.,1.))*.63661977;
      // Match the pictured 38-degree sun to our late-afternoon key light.
      float v=elevation+.045*sin(3.14159265*elevation);
      vec3 day=texture2D(skyPlate,vec2(fract(.5+az),clamp(v,.012,.998))).rgb;
      float blend=smoothstep(.044,.125,h)*.81;
      col=mix(col,day*vec3(1.012,1.003,.982),blend);
    }
    col+=vec3(.37,.25,.12)*pow(g,32.)*mix(1.,.34,plateReady)
      +vec3(.70,.59,.37)*smoothstep(.9994,.99993,g)*mix(1.,.38,plateReady);
    gl_FragColor=vec4(clamp(col,0.,1.),1.);
    }`,
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10000;
  scene.add(sky);
  return sky;
}
function leafAtlas(T) {
  const c = makeCanvas(512, 512),
    p = c.getContext('2d'),
    r = randomGenerator(197883),
    size = 256;
  for (let tile = 0; tile < 4; tile++) {
    p.save();
    p.translate((tile % 2) * size, Math.floor(tile / 2) * size);
    p.beginPath();
    p.rect(3, 3, 250, 250);
    p.clip();
    const shades =
      tile === 3
        ? ['#517242', '#6d8a48', '#88a358', '#a3ad5d', '#788e45']
        : tile === 2
          ? ['#3c6043', '#577a46', '#718c4f', '#92a45d', '#658246']
          : tile === 1
            ? ['#426b41', '#587944', '#769447', '#92a652', '#658e4c']
            : ['#486642', '#658447', '#839651', '#a3ad69', '#789449'];
    const twigs = [];
    // A transparent cluster of actual leaves and twigs, with a perforated outline.
    for (let j = 0; j < 21; j++) {
      const a = r() * Math.PI * 2,
        rad = 60 + r() * 45;
      const ex = 128 + Math.cos(a) * rad,
        ey = 129 + Math.sin(a) * rad * 0.87;
      const x0 = 128 + Math.cos(a) * rad * 0.17,
        y0 = 141 + Math.sin(a) * rad * 0.18;
      twigs.push([x0, y0, ex, ey]);
      p.strokeStyle = '#5a6440';
      p.lineWidth = 1.1 + r();
      p.beginPath();
      p.moveTo(x0, y0);
      p.quadraticCurveTo((x0 + ex) * 0.5 + 5, (y0 + ey) * 0.5 + 3, ex, ey);
      p.stroke();
    }
    function leaf(x, y, ang, len, w, fill) {
      const dx = Math.cos(ang),
        dy = Math.sin(ang),
        px = -dy * w,
        py = dx * w;
      p.fillStyle = fill;
      p.beginPath();
      p.moveTo(x, y);
      p.quadraticCurveTo(x + dx * len * 0.46 + px, y + dy * len * 0.46 + py, x + dx * len, y + dy * len);
      p.quadraticCurveTo(x + dx * len * 0.52 - px * 0.7, y + dy * len * 0.52 - py * 0.7, x, y);
      p.fill();
      if (len > 12) {
        p.strokeStyle = 'rgba(177,183,107,.32)';
        p.lineWidth = 0.65;
        p.beginPath();
        p.moveTo(x, y);
        p.lineTo(x + dx * len * 0.78, y + dy * len * 0.78);
        p.stroke();
      }
    }
    for (const [x0, y0, xe, ye] of twigs) {
      const a = Math.atan2(ye - y0, xe - x0);
      for (let l = 0; l < 15; l++) {
        const t = 0.17 + l * 0.056,
          px = x0 + (xe - x0) * t,
          py = y0 + (ye - y0) * t;
        for (const side of [-1, 1]) {
          const ang = a + side * (0.35 + r() * 0.85);
          leaf(
            px + (r() - 0.5) * 8,
            py + (r() - 0.5) * 8,
            ang,
            8 + r() * 19,
            3 + r() * 4.9,
            shades[Math.floor(r() * 5)]
          );
        }
      }
    }
    p.restore();
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function treeParts(T, variant, simple = false) {
  const r = randomGenerator(38384 + variant * 255),
    v = (x, y, z) => new T.Vector3(x, y, z);
  const trunk = { p: [], n: [], c: [] },
    canopy = { p: [], n: [], c: [], uv: [] };
  const tmp = new T.Color();
  function tri(s, a, b, c, ink, normals, uv) {
    tmp.set(ink);
    const normal = normals ? null : b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const [i, pt] of [a, b, c].entries()) {
      const n = normal || normals[i];
      s.p.push(pt.x, pt.y, pt.z);
      s.n.push(n.x, n.y, n.z);
      s.c.push(tmp.r, tmp.g, tmp.b);
      if (uv) s.uv.push(...uv[i]);
    }
  }
  function branch(start, end, ra, rb, bark, base = false) {
    const d = end.clone().sub(start).normalize(),
      side = d
        .clone()
        .cross(Math.abs(d.y) > 0.92 ? v(1, 0, 0) : v(0, 1, 0))
        .normalize(),
      up = side.clone().cross(d).normalize();
    const nSide = simple ? (base ? 6 : 4) : base ? 9 : 6;
    for (let i = 0; i < nSide; i++) {
      const a = (i * Math.PI * 2) / nSide,
        b = ((i + 1) * Math.PI * 2) / nSide;
      const na = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)),
        nb = side.clone().multiplyScalar(Math.cos(b)).addScaledVector(up, Math.sin(b));
      const a0 = start.clone().addScaledVector(na, ra),
        b0 = start.clone().addScaledVector(nb, ra),
        a1 = end.clone().addScaledVector(na, rb),
        b1 = end.clone().addScaledVector(nb, rb);
      tri(trunk, a0, b0, a1, bark, [na, nb, na]);
      tri(trunk, b0, b1, a1, bark, [nb, nb, na]);
    }
  }
  const narrow = variant === 2,
    h = narrow ? 10.6 : 8.4 + variant * 0.29;
  const split = v((r() - 0.5) * 0.23, h * 0.37, (r() - 0.5) * 0.28),
    tip = v((r() - 0.5) * 0.52, h - 0.72, (r() - 0.5) * 0.64),
    foot = v(0, 0, 0);
  const lime = foot.clone().lerp(split, 0.31);
  branch(foot, lime, 0.287, 0.215, '#bdb8a2', true);
  branch(lime, split, 0.221, 0.161, '#79776a', true);
  branch(split, tip, 0.165, 0.045, '#666d59');
  const clusterCenters = [];
  const limbs = simple ? (narrow ? 10 : 12) : narrow ? 19 : 22;
  for (let j = 0; j < limbs; j++) {
    const az = j * 2.39996 + variant * 0.58 + (r() - 0.5) * 0.48;
    const t = (j + 0.5) / limbs,
      horiz =
        (0.54 + 0.46 * Math.sin(Math.PI * (t * 0.83 + 0.095))) * (narrow ? 2.05 : 3.85) * (0.78 + r() * 0.49);
    const rad = v(Math.cos(az), 0, Math.sin(az)),
      side = v(-rad.z, 0, rad.x);
    const from = split.clone().lerp(tip, t * 0.85);
    const mid = from
      .clone()
      .addScaledVector(rad, horiz * 0.55)
      .addScaledVector(side, (r() - 0.5) * 0.48);
    mid.y += 0.23 + r() * 0.7;
    const end = mid
      .clone()
      .addScaledVector(rad, horiz * 0.45)
      .addScaledVector(side, (r() - 0.5) * 0.44);
    end.y += 0.64 + r() * 0.95;
    branch(from, mid, (1 - t * 0.58) * 0.118, 0.06, '#72735e');
    branch(mid, end, 0.064, 0.028, '#78805e');
    const bud = mid
      .clone()
      .lerp(end, 0.6)
      .addScaledVector(side, (r() - 0.5) * 1.3);
    bud.y += 0.84;
    branch(mid, bud, 0.057, 0.018, '#687454');
    clusterCenters.push([end, t], [bud, t]);
  }
  clusterCenters.push([tip.clone().add(v(0, 0.72, 0)), 0.96]);
  const center = v(0, h * 0.71, 0);
  for (let j = 0; j < clusterCenters.length; j++) {
    const [bud, t] = clusterCenters[j];
    const rad = (narrow ? 0.82 : 1.18) * (0.82 + r() * 0.45);
    // A small, faceted core gives the leaves a shaded interior.
    const col = ['#4a6645', '#46633e', '#577443', '#516b3e'][Math.floor(r() * 4)];
    const lt = [],
      lb = [];
    const top = bud.clone().add(v(0, rad * 0.4, 0)),
      bottom = bud.clone().add(v(0, -rad * 0.35, 0));
    const sides = simple ? 5 : 7;
    for (let k = 0; k < sides; k++) {
      const a = (k * Math.PI * 2) / sides + 0.4 * j,
        dist = rad * (simple ? 0.58 + 0.23 * r() : 0.28 + 0.27 * r());
      lt.push(bud.clone().add(v(Math.cos(a) * dist, rad * (0.13 + 0.16 * r()), Math.sin(a) * dist)));
      lb.push(
        bud
          .clone()
          .add(
            v(Math.cos(a + 0.18) * dist * 0.95, -rad * (0.17 + 0.12 * r()), Math.sin(a + 0.18) * dist * 0.95)
          )
      );
    }
    for (let k = 0; k < sides; k++) {
      const l = (k + 1) % sides;
      for (const pts of [
        [top, lt[l], lt[k]],
        [lt[k], lt[l], lb[k]],
        [lt[l], lb[l], lb[k]],
        [lb[k], lb[l], bottom],
      ]) {
        const normals = pts.map((e) =>
          e
            .clone()
            .sub(bud)
            .add(v(0, 0.36, 0))
            .normalize()
        );
        tri(trunk, ...pts, col, normals);
      }
    }
    for (let k = 0; k < (simple ? 4 : 8); k++) {
      const a = k * 2.3999 + j * 0.64,
        xx = Math.cos(a),
        zz = Math.sin(a);
      const cy = bud.clone().add(v(xx * rad * 0.65, (r() - 0.4) * rad, zz * rad * 0.65));
      const normal = v(xx, 0.19 + r() * 0.62, zz).normalize();
      const horizontal = v(-zz, 0, xx).multiplyScalar(rad * (1.0 + r() * 0.32));
      const vertical = horizontal
        .clone()
        .normalize()
        .cross(normal)
        .normalize()
        .multiplyScalar(rad * (0.69 + r() * 0.32));
      if (vertical.y < 0) vertical.multiplyScalar(-1);
      const points = [
        cy.clone().sub(horizontal).sub(vertical),
        cy.clone().add(horizontal).sub(vertical),
        cy.clone().add(horizontal).add(vertical),
        cy.clone().sub(horizontal).add(vertical),
      ];
      const tint = ['#fbfff1', '#f5f5d8', '#e6edd1', '#faffec', '#e1eacb'][Math.floor(r() * 5)];
      const normals = points.map((pt) =>
        pt
          .clone()
          .sub(center)
          .multiplyScalar(0.35)
          .add(v(xx, 0.73, zz))
          .normalize()
      );
      const tile = (j + k + variant) % 4,
        ux = (tile % 2) * 0.5,
        uy = Math.floor(tile / 2) * 0.5;
      const uv = [
        [ux + 0.004, uy + 0.004],
        [ux + 0.496, uy + 0.004],
        [ux + 0.496, uy + 0.496],
        [ux + 0.004, uy + 0.496],
      ];
      for (const order of [
        [0, 1, 2],
        [0, 2, 3],
      ])
        tri(
          canopy,
          ...order.map((i) => points[i]),
          tint,
          order.map((i) => normals[i]),
          order.map((i) => uv[i])
        );
    }
  }
  function geometry(s) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(s.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(s.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(s.c, 3));
    if (s.uv) g.setAttribute('uv', new T.Float32BufferAttribute(s.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
  return { wood: geometry(trunk), leaf: geometry(canopy) };
}
function extractTrees(parts, matId) {
  const result = [];
  for (const p of parts.filter((o) => o.name === '示意树木' || o.group === '示意树木')) {
    const parents = new Map(),
      top = (i) => {
        let v = i;
        while (parents.get(v) !== v) v = parents.get(v);
        while (i !== v) {
          let n = parents.get(i);
          parents.set(i, v);
          i = n;
        }
        return v;
      };
    for (let i = 0; i < p.nt; i++)
      if (p.mat[i] === matId) {
        const a = p.tri[3 * i],
          b = p.tri[3 * i + 1],
          c = p.tri[3 * i + 2];
        for (const k of [a, b, c]) if (!parents.has(k)) parents.set(k, k);
        parents.set(top(b), top(a));
        parents.set(top(c), top(a));
      }
    const groups = new Map();
    for (const k of parents.keys()) {
      const key = top(k);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(k);
    }
    for (const vertices of groups.values()) {
      let x = 0,
        y = Infinity,
        z = 0,
        h = -Infinity;
      for (const i of vertices) {
        x += p.v[i * 3];
        y = Math.min(y, p.v[i * 3 + 1]);
        z += p.v[i * 3 + 2];
        h = Math.max(h, p.v[i * 3 + 1]);
      }
      if (h - y > 1) result.push({ x: x / vertices.length, z: z / vertices.length, y, h: h - y });
    }
  }
  return result;
}
function groundShadow(T) {
  const c = makeCanvas(128, 128),
    p = c.getContext('2d'),
    r = randomGenerator(1804);
  for (let i = 0; i < 110; i++) {
    const a = r() * Math.PI * 2,
      s = Math.sqrt(r()),
      x = 64 + Math.cos(a) * 38 * s,
      y = 64 + Math.sin(a) * 36 * s,
      rad = 5 + r() * 12;
    const g = p.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(40,48,34,.50)');
    g.addColorStop(0.55, 'rgba(40,48,34,.30)');
    g.addColorStop(1, 'rgba(40,48,34,0)');
    p.fillStyle = g;
    p.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export function createArt(T, renderer, scene, model) {
  const clock = { value: 0 },
    rand = randomGenerator(657917),
    grain = noiseTexture(T),
    sunDir = new T.Vector3(-0.81, 0.61, 0.37).normalize();
  const glass = glassEnvironment(T),
    photos = {
      uCampusRoad: { value: grain },
      uCampusPaving: { value: grain },
      uCampusStone: { value: grain },
      uPhotoMean: { value: new T.Vector3(0.5, 0.5, 0.5) },
      uPhotoReady: { value: 0 },
    };
  const material = materialFor(T, model, grain, clock, glass, photos),
    sky = skyFor(T, scene, grain, sunDir);
  const root = new T.Group();
  root.name = '夏末校园';
  scene.add(root);
  const fog = new T.FogExp2(0xc1ced2, 0.00168);
  scene.fog = fog;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const hemi = new T.HemisphereLight(0xdcedfc, 0xd0b996, 1.61),
    sun = new T.DirectionalLight(0xffe2b1, 2.57);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00022;
  sun.shadow.normalBias = 0.052;
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 290 });
  sun.shadow.camera.updateProjectionMatrix();
  const rim = new T.DirectionalLight(0xb8d7ec, 0.56);
  rim.position.set(95, 105, -110);
  scene.add(hemi, sun, sun.target, rim);
  const leafTex = leafAtlas(T),
    shadeTex = groundShadow(T);
  const barkMat = new T.MeshLambertMaterial({ vertexColors: true });
  const leafMat = new T.MeshLambertMaterial({
    map: leafTex,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.44,
  });
  leafMat.shadowSide = T.DoubleSide;
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCampusClock = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCampusClock;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float twig=smoothstep(2.8,9.8,position.y);
      transformed.x+=twig*.045*sin(uCampusClock*1.15+instanceMatrix[3].x*.46+position.y*.92);
      transformed.z+=twig*.025*cos(uCampusClock*.96+instanceMatrix[3].z*.38+position.x*1.52);
      #endif`
      );
    // Crown normals follow the volume of the canopy on both sides of a leaf spray.
    if (T.ShaderChunk.normal_fragment_begin)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        T.ShaderChunk.normal_fragment_begin.replace(/normal\s*\*=\s*faceDirection\s*;/g, '')
      );
  };
  const shadeMat = new T.MeshBasicMaterial({
    map: shadeTex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    fog: true,
  });
  const streetMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.83, metalness: 0.045 });
  const lampMat = new T.MeshBasicMaterial({ color: 0xffefd0 });
  const unitBox = new T.BoxGeometry(1, 1, 1),
    unitPole = new T.CylinderGeometry(0.5, 0.5, 1, 10),
    unitSphere = new T.SphereGeometry(0.5, 11, 8);
  const props = new Map(),
    tmp = new T.Object3D(),
    colors = new T.Color(),
    identity = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0);
  const treeMeshes = [],
    disposables = new Set([
      grain,
      glass,
      leafTex,
      shadeTex,
      unitBox,
      unitPole,
      unitSphere,
      streetMat,
      barkMat,
      leafMat,
      lampMat,
      shadeMat,
      material,
      sky.geometry,
      sky.material,
    ]);
  let photoGeneration = 0,
    photoLayers = [];
  let skyGeneration = 0,
    activeSkyTexture = null;
  async function setSkyPlate(source) {
    const generation = ++skyGeneration,
      uniform = sky.material.uniforms;
    if (!source) {
      uniform.plateReady.value = 0;
      return false;
    }
    let im = source.isTexture ? source.image : source;
    if (typeof im === 'string') {
      if (!im.startsWith('data:image/')) return false;
      const img = new Image();
      img.src = im;
      await img.decode();
      im = img;
    }
    if (im?.decode && !im.naturalWidth) await im.decode();
    if (generation !== skyGeneration || !(im?.width && im?.height)) return false;
    const topHeight = im.width / im.height < 2.7 ? Math.floor(im.height * 0.5) : im.height;
    const w = Math.min(1536, im.width),
      h = Math.max(1, Math.round((w * topHeight) / im.width));
    const c = makeCanvas(w, h),
      ctx = c.getContext('2d');
    ctx.drawImage(im, 0, 0, im.width, topHeight, 0, 0, w, h);
    const tx = new T.CanvasTexture(c);
    tx.wrapS = T.RepeatWrapping;
    tx.anisotropy = 4;
    if (activeSkyTexture) {
      disposables.delete(activeSkyTexture);
      activeSkyTexture.dispose();
    }
    activeSkyTexture = tx;
    disposables.add(tx);
    uniform.skyPlate.value = tx;
    uniform.plateReady.value = 1;
    return true;
  }
  async function setSurfaceAtlas(source) {
    const generation = ++photoGeneration;
    if (!source) {
      photos.uPhotoReady.value = 0;
      return false;
    }
    let im = source.isTexture ? source.image : source;
    if (typeof im === 'string') {
      if (!im.startsWith('data:image/')) return false;
      const img = new Image();
      img.src = im;
      await img.decode();
      im = img;
    }
    if (im?.decode && !im.naturalWidth) await im.decode();
    if (generation !== photoGeneration || !(im?.width >= 3 && im?.height > 0)) return false;
    const width = Math.floor(im.width / 3),
      tileSize = Math.min(width, im.height, 512),
      layers = [],
      means = [];
    for (let i = 0; i < 3; i++) {
      const tile = makeCanvas(tileSize, tileSize),
        ctx = tile.getContext('2d');
      ctx.drawImage(im, i * width, 0, width, im.height, 0, 0, tileSize, tileSize);
      const sample = makeCanvas(12, 12),
        s = sample.getContext('2d');
      s.drawImage(tile, 0, 0, 12, 12);
      const pixels = s.getImageData(0, 0, 12, 12).data;
      let lum = 0;
      for (let k = 0; k < pixels.length; k += 4)
        lum += 0.2126 * pixels[k] + 0.7152 * pixels[k + 1] + 0.0722 * pixels[k + 2];
      means.push(lum / (144 * 255));
      const tx = new T.CanvasTexture(tile);
      tx.wrapS = tx.wrapT = T.RepeatWrapping;
      tx.anisotropy = 4;
      layers.push(tx);
    }
    for (const old of photoLayers) {
      disposables.delete(old);
      old.dispose();
    }
    layers.forEach((t) => disposables.add(t));
    photoLayers = layers;
    photos.uCampusRoad.value = layers[0];
    photos.uCampusPaving.value = layers[1];
    photos.uCampusStone.value = layers[2];
    photos.uPhotoMean.value.fromArray(means);
    photos.uPhotoReady.value = 1;
    return true;
  }
  const nameToId = new Map(Object.keys(model.palette).map((k, i) => [k, i]));
  const surfaces = model.groundFeatures || model.site || [],
    features = model.site || surfaces;
  const gate = features.find((f) => f.name === '校南门' && f.gtype === 'Point');
  const gateLoc = gate?.coords || [-138.34, -221.55],
    bearing = ((gate?.outward_bearing_deg ?? 189.27) * Math.PI) / 180;
  const outward = new T.Vector3(Math.sin(bearing), 0, -Math.cos(bearing));
  const right = new T.Vector3(outward.z, 0, -outward.x);
  const gatePoint = (d, s) => ({
    x: gateLoc[0] + outward.x * d + right.x * s,
    z: -gateLoc[1] + outward.z * d + right.z * s,
  });
  const gateAngle = Math.atan2(-right.z, right.x),
    boxQuat = (a) => new T.Quaternion().setFromAxisAngle(up, a);
  function prop(geo, mat, x, y, z, w, h, d, color, rot = identity) {
    const key = geo.uuid + mat.uuid;
    if (!props.has(key)) props.set(key, { geo, mat, rows: [] });
    tmp.position.set(x, y, z);
    tmp.quaternion.copy(rot);
    tmp.scale.set(w, h, d);
    tmp.updateMatrix();
    props.get(key).rows.push([tmp.matrix.clone(), color]);
  }
  const cube = (x, y, z, w, h, d, col, a = 0) => prop(unitBox, streetMat, x, y, z, w, h, d, col, boxQuat(a));
  const post = (x, y, z, w, h, col) => prop(unitPole, streetMat, x, y, z, w, h, w, col);
  const rail = (a, b, width, color) => {
    const s = new T.Vector3(...a),
      e = new T.Vector3(...b),
      m = s.clone().lerp(e, 0.5),
      delta = e.sub(s),
      len = delta.length();
    if (len > 0.002)
      prop(
        unitPole,
        streetMat,
        m.x,
        m.y,
        m.z,
        width,
        len,
        width,
        color,
        new T.Quaternion().setFromUnitVectors(up, delta.normalize())
      );
  };
  function lamp(x, z, heading, classic = false) {
    const base = classic ? 5.8 : 6.6,
      metal = classic ? '#53615b' : '#64756e',
      dx = Math.sin(heading),
      dz = Math.cos(heading);
    post(x, 0.32, z, 0.41, 0.51, '#b0a893');
    post(x, 0.84, z, 0.27, 1.07, metal);
    post(x, base / 2 + 0.11, z, 0.115, base, metal);
    post(x, 1.25, z, 0.21, 0.17, '#8c9384');
    if (classic) {
      for (const side of [-1, 1]) {
        const a = [x, base - 0.76, z],
          b = [x + dx * 0.7 * side, base - 0.38, z + dz * 0.7 * side],
          c = [x + dx * 0.79 * side, base + 0.04, z + dz * 0.79 * side];
        rail(a, b, 0.069, metal);
        rail(b, c, 0.066, metal);
        prop(unitSphere, lampMat, c[0], base + 0.21, c[2], 0.355, 0.417, 0.355, '#fff0ce');
        post(c[0], base + 0.025, c[2], 0.22, 0.1, metal);
      }
    } else {
      const e = [x + dx * 1.5, base + 0.26, z + dz * 1.5];
      rail([x, base - 0.28, z], [x + dx * 0.43, base + 0.16, z + dz * 0.43], 0.087, metal);
      rail([x + dx * 0.43, base + 0.16, z + dz * 0.43], e, 0.087, metal);
      cube(e[0], e[1], e[2], 0.48, 0.15, 0.81, '#52625c', heading);
      prop(unitBox, lampMat, e[0], e[1] - 0.09, e[2], 0.4, 0.04, 0.66, '#fff0d2', boxQuat(heading));
    }
  }
  function bench(x, z, a) {
    const cs = Math.cos(a),
      sn = Math.sin(a),
      local = (u, v) => [x + u * cs + v * sn, z - u * sn + v * cs];
    for (let j = 0; j < 5; j++) {
      const [px, pz] = local(0, j * 0.092 - 0.18);
      cube(px, 0.61, pz, 1.87, 0.067, 0.07, '#9e7755', a);
    }
    for (let j = 0; j < 3; j++) {
      const [px, pz] = local(0, -0.275);
      cube(px, 0.77 + j * 0.127, pz, 1.87, 0.085, 0.069, '#b08b67', a);
    }
    for (const side of [-1, 1]) {
      const [px, pz] = local(side * 0.66, 0);
      cube(px, 0.34, pz, 0.062, 0.52, 0.53, '#596359', a);
      const [rx, rz] = local(side * 0.66, -0.27);
      cube(rx, 0.76, rz, 0.056, 0.73, 0.055, '#596359', a);
    }
  }
  function paveForecourt() {
    const center = gatePoint(15, 0);
    const g = new T.PlaneGeometry(36.8, 37.5);
    g.rotateX(-Math.PI / 2);
    g.rotateY(gateAngle);
    g.translate(center.x, 0.081, center.z);
    const count = g.attributes.position.count,
      attr = new Float32Array(count),
      rgb = new Float32Array(count * 3);
    attr.fill(nameToId.get('广场') ?? 0);
    const c = new T.Color('#c9c4b5');
    for (let i = 0; i < count; i++) rgb.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('surface', new T.BufferAttribute(attr, 1));
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    const m = new T.Mesh(g, material);
    m.name = '校门前庭铺装';
    m.receiveShadow = true;
    root.add(m);
    disposables.add(g);
    // The central stones are kept uninterrupted for the pedestrian approach.
    for (const side of [-1, 1]) {
      for (let d = 0; d < 32; d += 5.1) {
        const p = gatePoint(d, side * 18.86);
        cube(p.x, 0.22, p.z, 1.25, 0.36, 4.92, '#bab9a6', gateAngle);
        cube(p.x, 0.45, p.z, 1.1, 0.56, 4.8, '#697d4e', gateAngle);
        for (let k = 0; k < 9; k++) {
          const q = gatePoint(d + (rand() - 0.5) * 4.45, side * 18.86 + (rand() - 0.5) * 0.57);
          prop(
            unitSphere,
            streetMat,
            q.x,
            0.68 + rand() * 0.08,
            q.z,
            0.68,
            0.57,
            0.85,
            ['#758950', '#658148', '#89995c'][k % 3]
          );
        }
      }
      const a = gatePoint(14, side * 16.55);
      lamp(a.x, a.z, gateAngle + Math.PI / 2, true);
      const b = gatePoint(25, side * 16.9);
      bench(b.x, b.z, gateAngle + (side > 0 ? -0.5 * Math.PI : 0.5 * Math.PI));
      for (const d of [2, 29]) {
        const p = gatePoint(d, side * 16.44);
        post(p.x, 0.45, p.z, 0.32, 0.82, '#95978c');
        post(p.x, 0.65, p.z, 0.335, 0.075, '#d3bc8d');
      }
    }
    const boardPoint = gatePoint(5, -15.1);
    guideBoard(boardPoint.x, boardPoint.z, gateAngle);
    const fallen = new T.BufferGeometry();
    fallen.setAttribute(
      'position',
      new T.Float32BufferAttribute([-0.5, 0, 0, -0.04, 0.034, -0.23, 0.5, 0.008, 0, -0.11, 0.014, 0.22], 3)
    );
    fallen.setIndex([0, 2, 1, 0, 3, 2]);
    fallen.computeVertexNormals();
    disposables.add(fallen);
    for (let j = 0; j < 76; j++) {
      const d = rand() * 34 - 1,
        side = rand() > 0.5 ? 1 : -1,
        offset = side * (5 + 13 * Math.pow(rand(), 0.46)),
        p = gatePoint(d, offset),
        s = 0.1 + rand() * 0.095;
      prop(
        fallen,
        streetMat,
        p.x,
        0.09 + rand() * 0.001,
        p.z,
        s,
        s,
        s,
        ['#ad9b60', '#a69862', '#c3ac72', '#87915e'][j % 4],
        boxQuat(rand() * Math.PI * 2)
      );
    }
  }
  function guideBoard(x, z, a) {
    const c = makeCanvas(640, 410),
      g = c.getContext('2d');
    g.fillStyle = '#e3e2cd';
    g.fillRect(0, 0, 640, 410);
    g.fillStyle = '#315951';
    g.fillRect(0, 0, 640, 77);
    g.fillStyle = '#efe9d7';
    g.font = 'bold 34px "Microsoft YaHei",sans-serif';
    g.fillText('校园导览', 25, 51);
    g.font = '13px Arial';
    g.fillText('CAMPUS DIRECTORY', 416, 51);
    const b = model.bounds || [-530, -314, 541, 326],
      margin = 24,
      pad = 110,
      scale = Math.min(587 / (b[2] - b[0]), 260 / (b[3] - b[1]));
    const point = (v) => [margin + (v[0] - b[0]) * scale, pad + (b[3] - v[1]) * scale];
    g.lineCap = 'round';
    g.strokeStyle = '#919c82';
    g.lineWidth = 2.1;
    for (const f of surfaces)
      if (f.gtype === 'LineString' && f.kind === 'road') {
        g.beginPath();
        f.coords.forEach((v, i) => {
          const [px, py] = point(v);
          i ? g.lineTo(px, py) : g.moveTo(px, py);
        });
        g.stroke();
      }
    g.fillStyle = '#55796a';
    for (const b of model.buildings || []) {
      const ring = b.rings?.[0];
      if (!ring) continue;
      g.beginPath();
      ring.forEach((v, i) => {
        const [px, py] = point(v);
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      });
      g.closePath();
      g.fill();
    }
    const [px, py] = point(gateLoc);
    g.fillStyle = '#a45137';
    g.beginPath();
    g.arc(px, py, 5, 0, Math.PI * 2);
    g.fill();
    g.fillText('校南门', px + 8, py + 2);
    g.fillStyle = '#697365';
    g.font = '15px "Microsoft YaHei",sans-serif';
    g.fillText('石家庄铁道大学  ·  本部校区', 24, 390);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    const mat = new T.MeshLambertMaterial({ map: t }),
      geo = new T.PlaneGeometry(3.45, 2.0),
      sign = new T.Mesh(geo, mat);
    sign.position.set(x, 2.06, z);
    sign.rotation.y = a;
    root.add(sign);
    disposables.add(t);
    disposables.add(mat);
    disposables.add(geo);
    const frontX = Math.sin(a),
      frontZ = Math.cos(a);
    cube(x - frontX * 0.11, 2.07, z - frontZ * 0.11, 3.63, 2.18, 0.18, '#52645a', a);
    for (const k of [-1, 1]) {
      const sx = x + Math.cos(a) * 1.39 * k - frontX * 0.11,
        sz = z - Math.sin(a) * 1.39 * k - frontZ * 0.11;
      post(sx, 1.59, sz, 0.1, 3.1, '#64756a');
    }
  }
  function avenueProps() {
    const buildingPolys = (model.buildings || []).map((b) => {
      const r = b.rings?.[0] || [];
      let l = Infinity,
        s = Infinity,
        h = -Infinity,
        n = -Infinity;
      for (const v of r) {
        l = Math.min(l, v[0]);
        s = Math.min(s, v[1]);
        h = Math.max(h, v[0]);
        n = Math.max(n, v[1]);
      }
      return [l, s, h, n, b.door];
    });
    const safe = (px, py) =>
      !buildingPolys.some(
        ([l, s, r, n, d]) =>
          (l - 1 < px && px < r + 1 && s - 1 < py && py < n + 1) ||
          (d && Math.hypot(px - d[0], py - d[1]) < 4.8)
      );
    const lampPlaces = [];
    for (const f of surfaces) {
      if (f.gtype !== 'LineString' || !['residential', 'living_street'].includes(f.highway) || !f.name)
        continue;
      let running = 0;
      for (let j = 1; j < f.coords.length; j++) {
        const [x0, y0] = f.coords[j - 1],
          [x1, y1] = f.coords[j],
          dx = x1 - x0,
          dy = y1 - y0,
          len = Math.hypot(dx, dy);
        if (len < 0.15) continue;
        const ux = dx / len,
          uy = dy / len,
          angle = Math.atan2(uy, ux);
        for (let at = 2.1 + ((8.4 - (running % 8.4)) % 8.4); at < len - 1.25; at += 8.4) {
          const x = x0 + ux * at,
            z = -(y0 + uy * at);
          cube(x, 0.075, z, 2.32, 0.012, 0.089, '#c3bea3', angle);
        }
        for (let at = (41 - (running % 41)) % 41; at < len; at += 41) {
          const side = rand() > 0.48 ? 1 : -1,
            offset = 4.0,
            px = x0 + ux * at - uy * offset * side,
            py = y0 + uy * at + ux * offset * side;
          if (!safe(px, py) || lampPlaces.some((q) => Math.hypot(q[0] - px, q[1] - py) < 23)) continue;
          lampPlaces.push([px, py]);
          lamp(px, -py, Math.atan2(uy * side, ux * side));
          if (rand() < 0.13 && safe(px - uy * 1.2 * side, py + ux * 1.2 * side))
            bench(px - uy * 1.2 * side, -py - ux * 1.2 * side, angle);
        }
        running += len;
      }
    }
  }
  function surroundings() {
    const baseGeo = new T.PlaneGeometry(3800, 3800);
    baseGeo.rotateX(-Math.PI / 2);
    // Fill the environment beyond the campus edge right below its surveyed surface.
    const bgMat = new T.MeshStandardMaterial({ color: 0x97a384, roughness: 1 }),
      base = new T.Mesh(baseGeo, bgMat);
    base.position.y = -0.13;
    base.receiveShadow = true;
    root.add(base);
    disposables.add(baseGeo);
    disposables.add(bgMat);
    const b = model.bounds || [-530, -314, 541, 326],
      cf = ['#c2c1b1', '#b7bbae', '#ccc0b1', '#adb7b9', '#c1b3a4'];
    const skylineCanvas = makeCanvas(96, 128),
      d = skylineCanvas.getContext('2d');
    d.fillStyle = '#d9d9ce';
    d.fillRect(0, 0, 96, 128);
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 6; col++) {
        d.fillStyle = ['#9fa6a5', '#aab0a9', '#8e9c9f', '#d1c8b4'][Math.floor(rand() * 4)];
        d.fillRect(col * 16 + 3, row * 16 + 4, 9, 7);
        d.fillStyle = '#bec4bc';
        d.fillRect(col * 16 + 3, row * 16 + 11, 10, 1);
      }
    const fac = new T.CanvasTexture(skylineCanvas);
    fac.colorSpace = T.SRGBColorSpace;
    fac.wrapS = fac.wrapT = T.RepeatWrapping;
    fac.repeat.set(1, 2);
    const skyMat = new T.MeshLambertMaterial({ map: fac, color: 0xffffff });
    disposables.add(fac);
    disposables.add(skyMat);
    const stripY = b[3] + 54;
    for (let i = 0; i < 142; i++) {
      let x, z;
      if (i < 64) {
        x = b[0] - 84 + rand() * (b[2] - b[0] + 150);
        z = -stripY - 40 - rand() * 160;
      } else if (i < 104) {
        x = b[0] - 55 + rand() * (b[2] - b[0] + 110);
        z = -b[1] + 99 + rand() * 150;
      } else {
        x = i % 2 ? b[0] - 54 - rand() * 95 : b[2] + 55 + rand() * 105;
        z = -b[1] - (b[3] - b[1]) * rand();
      }
      const h = 10 + rand() * 43 + (i % 17 === 0 ? 21 : 0);
      prop(unitBox, skyMat, x, h * 0.5 - 0.5, z, 12 + rand() * 24, h, 11 + rand() * 18, cf[i % cf.length]);
    }
    const gateRoad = gatePoint(39, 0);
    cube(gateRoad.x, -0.015, gateRoad.z, 330, 0.12, 9.3, '#8c9290', gateAngle);
  }
  function flushProps() {
    for (const { geo, mat, rows } of props.values()) {
      const m = new T.InstancedMesh(geo, mat, rows.length);
      for (let k = 0; k < rows.length; k++) {
        m.setMatrixAt(k, rows[k][0]);
        m.setColorAt(k, colors.set(rows[k][1]));
      }
      m.castShadow = mat === streetMat;
      m.receiveShadow = mat === streetMat;
      m.computeBoundingSphere();
      root.add(m);
    }
    props.clear();
  }
  function plantTrees(parts) {
    const ts = extractTrees(parts, nameToId.get('树干'));
    const minSpacing = (q, d) => !ts.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < d);
    for (const side of [-1, 1])
      for (const [d, s] of [
        [-10, 18.9],
        [-4, 23.3],
        [5.4, 19.9],
        [18.6, 20.1],
        [31.4, 20.6],
        [36.8, 29],
      ]) {
        const q = gatePoint(d, s * side);
        if (minSpacing(q, 5)) ts.push({ x: q.x, z: q.z, y: 0.02, h: 3.45 + rand() * 0.73 });
      }
    // Narrow vertical poplars alternate with broad deciduous boughs along roads.
    const geos = Array.from({ length: 4 }, (_, j) => treeParts(T, j)),
      coarse = Array.from({ length: 4 }, (_, j) => treeParts(T, j, true)),
      cells = new Map(),
      shadowGeo = new T.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI * 0.5);
    disposables.add(shadowGeo);
    for (const g of [...geos, ...coarse]) {
      disposables.add(g.wood);
      disposables.add(g.leaf);
    }
    for (const tree of ts) {
      const j = Math.floor(rand() * 4);
      tree.s = Math.max(0.63, Math.min(1.28, tree.h / 3.5)) * (0.87 + rand() * 0.2);
      tree.rot = rand() * Math.PI * 2;
      const cx = Math.floor(tree.x / 82),
        cz = Math.floor(tree.z / 82),
        key = [cx, cz, j].join('/');
      if (!cells.has(key)) cells.set(key, { cx, cz, j, trees: [] });
      cells.get(key).trees.push(tree);
    }
    const shadowRows = [];
    for (const cell of cells.values()) {
      const { cx, cz, j, trees } = cell,
        g = geos[j];
      const ox = (cx + 0.5) * 82,
        oz = (cz + 0.5) * 82,
        m0 = new T.InstancedMesh(g.wood, barkMat, trees.length),
        m1 = new T.InstancedMesh(g.leaf, leafMat, trees.length);
      m0.position.set(ox, 0, oz);
      m1.position.copy(m0.position);
      m0.castShadow = m1.castShadow = m0.receiveShadow = m1.receiveShadow = true;
      m0.name = '乔木 · 枝干与冠心';
      m1.name = '乔木 · 叶幕';
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        tmp.position.set(t.x - ox, t.y, t.z - oz);
        tmp.rotation.set(0, t.rot, 0);
        tmp.scale.setScalar(t.s);
        tmp.updateMatrix();
        m0.setMatrixAt(i, tmp.matrix);
        m1.setMatrixAt(i, tmp.matrix);
        const c = colors.set(['#ffffff', '#f2f2df', '#f0ffed', '#fffae9'][i % 4]);
        m0.setColorAt(i, c);
        m1.setColorAt(i, c);
        tmp.position.set(t.x + 1.77 * t.s, 0.093, t.z - 0.8 * t.s);
        tmp.rotation.set(0, -0.45, 0);
        tmp.scale.set(8.2 * t.s, 1, 6.2 * t.s);
        tmp.updateMatrix();
        shadowRows.push(tmp.matrix.clone());
      }
      m0.computeBoundingSphere();
      m1.computeBoundingSphere();
      root.add(m0, m1);
      const m2 = new T.InstancedMesh(coarse[j].wood, barkMat, trees.length),
        m3 = new T.InstancedMesh(coarse[j].leaf, leafMat, trees.length);
      for (const m of [m2, m3]) {
        m.instanceMatrix = m0.instanceMatrix;
        m.instanceColor = m0.instanceColor;
        m.position.copy(m0.position);
        m.receiveShadow = true;
        m.visible = false;
        m.computeBoundingSphere();
        root.add(m);
      }
      treeMeshes.push({ wood: m0, leaf: m1, farWood: m2, farLeaf: m3, x: ox, z: oz });
    }
    const shade = new T.InstancedMesh(shadowGeo, shadeMat, shadowRows.length);
    shadowRows.forEach((m, i) => shade.setMatrixAt(i, m));
    shade.computeBoundingSphere();
    shade.renderOrder = 1;
    shade.name = '树下漫射阴影';
    root.add(shade);
    root.userData.treeCount = ts.length;
  }
  let decorated = false,
    qLevel = 'high',
    lastX = 1e5,
    lastZ = 1e5,
    lastRoom = null,
    lastTime = 0;
  const cameraView = new T.Vector3();
  function quality(level) {
    qLevel =
      level === 0 || level === 'low' || level === '省电'
        ? 'low'
        : level === 1 || level === 'medium' || level === 'balanced' || level === '标准'
          ? 'balanced'
          : 'high';
    const resolution = qLevel === 'high' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== resolution) {
      sun.shadow.mapSize.set(resolution, resolution);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    }
    renderer.shadowMap.enabled = qLevel !== 'low';
    renderer.shadowMap.needsUpdate = true;
    shadeMat.opacity = qLevel === 'low' ? 0.27 : 0.135;
    lastX = 1e5;
  }
  function decorate(parts) {
    if (decorated) return;
    decorated = true;
    surroundings();
    paveForecourt();
    avenueProps();
    plantTrees(parts);
    flushProps();
    renderer.shadowMap.needsUpdate = true;
  }
  function update(dt, camera, pose, indoors, time) {
    clock.value = Number.isFinite(time) ? time : clock.value + (dt || 0);
    sky.material.uniforms.phase.value = clock.value;
    const room = !!indoors;
    if (room !== lastRoom) {
      hemi.intensity = room ? 1.89 : 1.61;
      sun.intensity = room ? 1.6 : 2.57;
      rim.intensity = room ? 0.43 : 0.56;
      sky.visible = !room;
      fog.density = room ? 0.00075 : 0.00168;
      lastRoom = room;
    }
    const pos = camera.position,
      dir = camera.getWorldDirection(cameraView);
    const x = pos.x + dir.x * 13,
      z = pos.z + dir.z * 13;
    if (
      Math.hypot(x - lastX, z - lastZ) > (qLevel === 'high' ? 6.5 : 12) ||
      (clock.value - lastTime > 5 && Math.hypot(x - lastX, z - lastZ) > 1.8)
    ) {
      const focusX = Math.round(x / 3) * 3,
        focusZ = Math.round(z / 3) * 3;
      const y = room ? Math.max(5, pos.y) : Math.max(2, Math.min(pos.y, 15));
      sun.target.position.set(focusX, y, focusZ);
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 123);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
      lastX = x;
      lastZ = z;
      lastTime = clock.value;
    }
    const maxDistance = (qLevel === 'low' ? 148 : qLevel === 'balanced' ? 230 : 285) + (pos.y > 15 ? 70 : 0);
    for (const t of treeMeshes) {
      const ds = (t.x - pos.x) * (t.x - pos.x) + (t.z - pos.z) * (t.z - pos.z);
      const near = ds < (qLevel === 'high' ? 141 : qLevel === 'balanced' ? 108 : 80) ** 2;
      t.wood.visible = t.leaf.visible = near;
      t.farWood.visible = !near && ds < (maxDistance + 95) ** 2;
      t.farLeaf.visible = !near && ds < maxDistance ** 2;
    }
  }
  function dispose() {
    photoGeneration++;
    skyGeneration++;
    scene.remove(root, sky, hemi, sun, sun.target, rim);
    sun.shadow.map?.dispose();
    root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
    });
    for (const r of disposables) r.dispose?.();
  }
  quality('high');
  if (globalThis.CAMPUS_SURFACE_ATLAS) setSurfaceAtlas(globalThis.CAMPUS_SURFACE_ATLAS).catch(() => {});
  const skyElement = document.getElementById('sky-texture');
  const skyData =
    globalThis.CAMPUS_SKY_PLATE || skyElement?.getAttribute('src') || skyElement?.textContent?.trim();
  if (skyData)
    setSkyPlate(skyData.startsWith('data:') ? skyData : 'data:image/jpeg;base64,' + skyData).catch(() => {});
  return { material, sky, decorate, update, quality, setSurfaceAtlas, setSkyPlate, dispose };
}
