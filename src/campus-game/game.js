import { scenicTravel } from './scenic.js';
import * as T from 'three';
import { loadModel, createCampus } from './model.js';
import { createArt } from './art.js';
import { createTravel } from './travel.js';
import { createQuest } from './quest.js';
import { createSound } from './audio.js';
import { createMaps } from './maps.js';
import { createLife } from './life.js';

const $ = (id) => document.getElementById(id),
  canvas = $('screen'),
  game = $('game');
const text = (id, value) => {
  const el = $(id),
    s = String(value);
  if (el.textContent !== s) el.textContent = s;
};
const safe = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) + ' 秒' : '暂无纪录');
const level = (f) => (f < 0 ? 'B' + -f : f + 1 + 'F');
const icon = (name) => '<svg aria-hidden="true"><use href="#ic-' + name + '"></use></svg>';
const stored = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const put = (key, val) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
};
const sound = createSound();
async function init() {
  const model = await loadModel(),
    byId = new Map(model.buildings.map((b) => [b.uid, b])),
    maps = createMaps(model);
  text('loadText', '正在布置校园光影…');
  await new Promise((r) => requestAnimationFrame(r));
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  let qMode = stored('stdu.game.quality', 'auto');
  if (!['auto', 'high', 'balanced', 'low'].includes(qMode)) qMode = 'auto';
  let pixelScale = Math.min(devicePixelRatio || 1, 1.55);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(58, 1, 0.09, 1900);
  const art = createArt(T, renderer, scene, model),
    campus = await createCampus(scene, model, art, renderer),
    life = createLife(T, scene, model);
  if ($('stone-textures') && art.setSurfaceAtlas)
    await art.setSurfaceAtlas('data:image/jpeg;base64,' + $('stone-textures').textContent.trim());
  if ($('game-sky-image') && art.setSkyPlate)
    await art.setSkyPlate('data:image/jpeg;base64,' + $('game-sky-image').textContent.trim());
  let baseExposure = renderer.toneMappingExposure;
  let mode = 'home',
    panel = '',
    photo = false,
    free = false,
    albumId = '',
    override = null,
    selected = null,
    indoor = null,
    loadingInterior = false,
    inToken = 0,
    travel = null,
    started = false;
  let currentTarget = null,
    currentRoute = null,
    routeAt = -99,
    routeKey = '',
    time = 0,
    last = 0,
    lastUI = -1,
    lastSave = -1,
    activeLens = 0,
    ev = 0,
    grid = true,
    toastUntil = 0,
    printUntil = 0,
    showFinish = false;
  const imagesKey = 'stdu.light-notebook.album.v1',
    savedImages = stored(imagesKey, {}),
    shotsDB = Object.create(null);
  if (savedImages && typeof savedImages === 'object')
    for (const [id, data] of Object.entries(savedImages)) {
      if (
        /^(gate|clock|library|arch|s[a-z0-9]{5,18})$/.test(id) &&
        typeof data === 'string' &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(data)
      )
        shotsDB[id] = data;
    }
  let freeShots = stored('stdu.light-notebook.free.v1', []);
  freeShots = Array.isArray(freeShots)
    ? freeShots
        .filter((p) => p && /^s[a-z0-9]{5,18}$/.test(p.id) && typeof p.title === 'string' && shotsDB[p.id])
        .slice(0, 12)
    : [];
  const photoKinds = [
    { mm: 28, fov: 64 },
    { mm: 40, fov: 49 },
    { mm: 60, fov: 35 },
  ];
  const stocks = [
    ['日光', 'none'],
    ['暖调', 'sepia(.23) saturate(.92) contrast(1.07)'],
    ['银盐', 'grayscale(1) contrast(1.18) brightness(1.025)'],
  ];
  let stock = 0;
  const oldFilm = stored('stdu.light-notebook.negative.v1', {}),
    filmInfo = oldFilm && typeof oldFilm === 'object' && !Array.isArray(oldFilm) ? oldFilm : {};
  const quest = createQuest(T, model, (t, o) => {
    if (t === 'photo') {
      override = null;
      routeAt = -99;
      sound.effect('success');
    }
    if (t === 'complete') {
      showFinish = true;
      sound.effect('finish');
    }
    if (t === 'race') {
      routeAt = -99;
      if (o.phase === 'go') {
        travel?.pause(false);
        sound.effect('bell');
        toast('出发', '沿金色路线穿过五个检查点', 1500);
      }
      if (o.phase === 'gate') {
        sound.effect('gate');
        toast('过门 ' + o.passed + ' / ' + o.total, '下一站 · ' + o.next, 1050);
      }
      if (o.phase === 'finish' || o.phase === 'timeout' || o.phase === 'cancel') {
        travel?.pause(false);
        if (o.phase === 'finish') sound.effect('finish');
        if (o.phase !== 'cancel') setTimeout(() => raceResults(o), 90);
        else if (o.reason) toast('计时已结束', o.reason);
      }
    }
  });
  const waymarks = new T.Group();
  scene.add(waymarks);
  const navigationMesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      color: 0xffdb84,
      transparent: true,
      opacity: 0.66,
      side: T.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  navigationMesh.frustumCulled = false;
  waymarks.add(navigationMesh);
  const finishGate = new T.Group(),
    checked = document.createElement('canvas');
  checked.width = 256;
  checked.height = 48;
  const ck = checked.getContext('2d');
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 12; i++) {
      ck.fillStyle = (i + j) % 2 ? '#f5d780' : '#344b3d';
      ck.fillRect((i * 256) / 12, j * 24, 256 / 12 + 0.6, 24);
    }
  const ft = new T.CanvasTexture(checked);
  ft.colorSpace = T.SRGBColorSpace;
  const banner = new T.Mesh(
    new T.PlaneGeometry(8.4, 0.65),
    new T.MeshBasicMaterial({ map: ft, side: T.DoubleSide })
  );
  banner.position.y = 3.85;
  finishGate.add(banner);
  const poleM = new T.MeshStandardMaterial({ color: 0xe2b762, roughness: 0.55 });
  for (const s of [-1, 1]) {
    const pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.13, 3.85, 8), poleM);
    pole.position.set(s * 4.1, 1.925, 0);
    finishGate.add(pole);
  }
  waymarks.add(finishGate);
  const indoorLight = new T.PointLight(0xffe4b9, 0, 12, 2);
  scene.add(indoorLight);
  function toast(a, b = '', ms = 2300) {
    $('toast').firstElementChild.textContent = a;
    $('toast').lastElementChild.textContent = b;
    $('toast').classList.add('show');
    toastUntil = performance.now() + ms;
  }
  function transitionInterior(b, f) {
    const token = ++inToken;
    indoor = b || null;
    loadingInterior = !!b;
    campus
      .indoor(b, f ?? 0)
      .catch((err) => toast('楼层读取失败', err.message))
      .finally(() => {
        if (token === inToken) {
          loadingInterior = false;
          routeAt = -99;
        }
      });
    routeAt = -99;
  }
  const travelHooks = {
    onInterior: transitionInterior,
    onHint: toast,
    onSound: (n) => sound.effect(n),
    onMode: () => {
      routeAt = -99;
    },
  };
  travel = scenicTravel(
    T,
    scene,
    model,
    camera,
    travelHooks,
    createTravel(T, scene, model, camera, travelHooks)
  );
  const origin = model.start,
    gate = model.site.find((f) => f.name === '校南门').coords;
  const marks = model.site.filter(
    (f) => f.kind === 'landmark' && f.gtype === 'Point' && f.coords.length === 2
  );
  function norm() {
    const s = travel.pose || {},
      bd = s.bid || '',
      inter = s.zone === 'indoor' || !!bd;
    return {
      ...s,
      x: Number.isFinite(s.x) ? s.x : origin.x,
      y: Number.isFinite(s.y) ? s.y : origin.y,
      yaw: s.yaw || 0,
      floor: s.floor || 0,
      mode: inter ? 'indoor' : s.bike ? 'bike' : 'walk',
      inside: inter && (s.inside === true || s.indoorZone === '室内'),
      zone: inter ? s.indoorZone || (s.inside ? '室内' : '外侧') : '室外',
      buildingUid: bd,
      bid: bd,
    };
  }
  function closeTo(p) {
    if (p.mode === 'indoor') return byId.get(p.bid)?.name || '楼内';
    let name = '校园步道',
      d = 45;
    for (const m of marks) {
      const len = Math.hypot(m.coords[0] - p.x, m.coords[1] - p.y);
      if (len < d) {
        d = len;
        name = m.name;
      }
    }
    return name;
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(pixelScale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (panel === 'map') paintLarge();
  }
  function quality(which) {
    const requested =
      which === 'auto' ? (matchMedia('(pointer:coarse)').matches ? 'balanced' : 'high') : which;
    pixelScale = Math.min(
      devicePixelRatio || 1,
      requested === 'high' ? 1.75 : requested === 'balanced' ? 1.25 : 1
    );
    art.quality?.(requested);
    life.quality(requested);
    resize();
    qMode = which;
    put('stdu.game.quality', which);
  }
  function homeView(t) {
    const yaw = origin.yaw,
      dx = Math.sin(yaw),
      dy = Math.cos(yaw),
      swing = -9.5 + Math.sin(t * 0.095) * 2.2,
      dist = 31 + Math.sin(t * 0.076);
    camera.fov = camera.aspect < 0.77 ? 65 : 48;
    camera.near = 0.15;
    camera.updateProjectionMatrix();
    camera.position.set(
      gate[0] - dx * dist + dy * swing,
      4.15 + 0.22 * Math.sin(t * 0.1),
      -(gate[1] - dy * dist - dx * swing)
    );
    // Frame the gateway on the right third, leaving the title over foreground shade.
    const shift = camera.aspect > 1.12 ? -4.2 : -0.8;
    camera.lookAt(gate[0] + dy * shift, 4.35, -(gate[1] - dx * shift));
  }
  function setRaceGate(t) {
    finishGate.visible = t?.kind === 'gate';
    if (!finishGate.visible) return;
    const i = quest.state.race?.index || 0,
      prev = i ? quest.course[i - 1].at : [-121.8, -172.68];
    finishGate.position.set(t.x, 0, -t.y);
    finishGate.rotation.y = -Math.atan2(t.x - prev[0], t.y - prev[1]);
  }
  function trail(path, p) {
    const verts = [];
    if (path?.length > 1) {
      let along = 0,
        next = 3.1,
        base = p.mode === 'indoor' ? ((byId.get(p.bid)?.floorZ || {})[p.floor] ?? 0) + 0.177 : 0.145;
      for (let i = 1; i < path.length && next < 60; i++) {
        const a = path[i - 1],
          b = path[i],
          xx = b[0] - a[0],
          yy = b[1] - a[1],
          len = Math.hypot(xx, yy);
        if (len < 0.01) continue;
        const ux = xx / len,
          uy = yy / len;
        while (next < along + len && next < 60) {
          const x = a[0] + ux * (next - along),
            y = a[1] + uy * (next - along),
            sz = p.mode === 'indoor' ? 0.33 : 0.55;
          const point = (forward, side) => [
            x + ux * forward + uy * side,
            base,
            -(y + uy * forward - ux * side),
          ];
          const tip = point(sz, 0),
            back = point(-0.12, 0);
          verts.push(
            ...tip,
            ...point(-sz * 0.6, sz * 0.57),
            ...back,
            ...tip,
            ...back,
            ...point(-sz * 0.6, -sz * 0.57)
          );
          next += p.mode === 'indoor' ? 1.8 : 4.8;
        }
        along += len;
      }
    }
    navigationMesh.geometry.dispose();
    navigationMesh.geometry = new T.BufferGeometry();
    navigationMesh.geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  }
  function updateRoute(p) {
    const t = quest.target(p);
    currentTarget = quest.state.race
      ? t
      : override
        ? p.mode === 'indoor'
          ? {
              id: 'exit-' + p.bid,
              name: '返回室外',
              x: byId.get(p.bid)?.door?.[0] ?? p.x,
              y: byId.get(p.bid)?.door?.[1] ?? p.y,
              height: 1.4,
              kind: 'exit',
            }
          : {
              id: override.uid,
              name: override.name,
              x: override.door[0],
              y: override.door[1],
              height: 1.5,
              kind: 'entry',
            }
        : free
          ? null
          : t;
    if (override && p.bid === override.uid && p.inside) {
      override = null;
      routeAt = -99;
      return updateRoute(p);
    }
    const key = (currentTarget?.id || '') + ':' + p.mode + ':' + p.floor;
    if (time - routeAt > 0.42 || routeKey !== key) {
      currentRoute = currentTarget ? quest.route(p, quest.state.race ? null : override) : null;
      trail(currentRoute?.points, p);
      routeAt = time;
      routeKey = key;
    }
    setRaceGate(currentTarget);
  }
  function start(modeFree) {
    sound.unlock();
    sound.effect('click');
    free = modeFree;
    mode = 'play';
    started = true;
    game.dataset.mode = 'play';
    $('homeScreen').hidden = true;
    const saved = stored('stdu.light-notebook.last-place', null);
    const spot =
      quest.state.stage > 0 && !free && saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
        ? saved
        : origin;
    travel.start([spot.x, spot.y], spot.yaw);
    camera.fov = camera.aspect < 0.78 ? 69 : 60;
    camera.near = 0.085;
    camera.updateProjectionMatrix();
    travel.pause(false);
    panel = '';
    $('hud').hidden = false;
    $('touchUI').hidden = false;
    routeAt = -99;
    canvas.focus({ preventScroll: true });
    updateUI(norm());
    toast(
      free ? '自由探索' : quest.state.completed ? '手记已收齐' : '校园采风',
      free
        ? '打开地图可以定位并前往建筑门前。'
        : quest.state.completed
          ? '可以重拍旧照片，或挑战校园骑行。'
          : '按 P 举起相机，拖动画面，把校名放进画框。',
      3300
    );
  }
  function setPhoto(on) {
    if (mode !== 'play' || panel || (on && quest.state.race)) return;
    if (photo === on) return;
    photo = on;
    game.dataset.photo = on ? '1' : '0';
    quest.setCamera(on);
    travel.action(on ? 'photoOn' : 'photoOff');
    if (on) {
      activeLens = 0;
      ev = 0;
    }
    renderer.toneMappingExposure = baseExposure * 2 ** ev;
    renderer.shadowMap.needsUpdate = true;
    canvas.style.filter = on ? stocks[stock][1] : 'none';
    $('photoHud').hidden = !on;
    $('hud').hidden = on;
    $('touchUI').hidden = on;
    $('floorbar').hidden = on || !indoor;
    waymarks.visible = !on;
    $('grid').hidden = !grid;
    canvas.focus({ preventScroll: true });
    if (!on) updateUI(norm());
  }
  function captureFrame() {
    renderer.render(scene, camera);
    const snap = document.createElement('canvas');
    snap.width = 800;
    snap.height = Math.round((snap.width * canvas.height) / canvas.width);
    if (snap.height > 1040) {
      snap.height = 1040;
      snap.width = Math.round((snap.height * canvas.width) / canvas.height);
    }
    const ctx = snap.getContext('2d', { alpha: false });
    ctx.filter = stocks[stock][1];
    ctx.drawImage(canvas, 0, 0, snap.width, snap.height);
    return snap.toDataURL('image/jpeg', 0.82);
  }
  function storePhoto(id, url) {
    shotsDB[id] = url;
    if (put(imagesKey, shotsDB)) return;
    while (freeShots.length > 1) {
      const old = freeShots.pop();
      delete shotsDB[old.id];
      if (put(imagesKey, shotsDB)) break;
    }
    put('stdu.light-notebook.free.v1', freeShots);
  }
  function printPhoto(url, title, detail) {
    $('print').querySelector('img').src = url;
    $('print').querySelector('b').textContent = title;
    $('print').querySelector('span').textContent = detail;
    $('print').hidden = false;
    printUntil = performance.now() + 2450;
  }
  function shoot() {
    if (!photo || panel || loadingInterior) return;
    const p = norm();
    const open = free || (quest.state.completed && !quest.state.retakeId);
    const checked = open ? null : quest.frame(p, camera);
    if (checked && !checked.ok) {
      text('frameStatus', checked.reason);
      $('frameStatus').classList.remove('ready');
      return;
    }
    const jpg = captureFrame();
    let id, title, label;
    if (open) {
      id = 's' + Date.now().toString(36);
      title = closeTo(p);
      label = '自由摄影';
      freeShots.unshift({ id, title, capturedAt: new Date().toISOString() });
      if (freeShots.length > 12) {
        delete shotsDB[freeShots.pop().id];
      }
      put('stdu.light-notebook.free.v1', freeShots);
    } else {
      const shot = quest.shutter(p, camera);
      if (!shot.ok) {
        if (shot.photo) {
          setPhoto(false);
          toast('保留原片', shot.reason);
        } else text('frameStatus', shot.reason);
        return;
      }
      id = shot.id;
      title = shot.title;
      label = shot.score + ' 分';
    }
    storePhoto(id, jpg);
    filmInfo[id] = { mm: photoKinds[activeLens].mm, ev, stock: stocks[stock][0] };
    for (const k of Object.keys(filmInfo)) if (!shotsDB[k]) delete filmInfo[k];
    put('stdu.light-notebook.negative.v1', filmInfo);
    sound.effect('shutter');
    $('flash').classList.remove('fire');
    void $('flash').offsetWidth;
    $('flash').classList.add('fire');
    setPhoto(false);
    printPhoto(jpg, title, label);
    if (showFinish) {
      showFinish = false;
      setTimeout(() => {
        if (!panel && mode === 'play') openPanel('complete');
      }, 1500);
    }
  }
  const menuButton = (act, a, b = '', cls = '') =>
    '<button class="menu-button ' +
    cls +
    '" data-do="' +
    act +
    '"><strong>' +
    safe(a) +
    '</strong><span>' +
    safe(b) +
    '</span></button>';
  const summary = (title, detail) =>
    '<div class="summary"><b>' + safe(title) + '</b><small>' + safe(detail) + '</small></div>';
  function openPanel(which) {
    panel = which;
    $('overlay').hidden = false;
    travel.pause(true);
    $('touchUI').hidden = true;
    $('print').hidden = true;
    const names = {
      pause: ['游戏暂停', '铁大版GTA · 追光手记'],
      map: ['校园地图', '步行与骑行'],
      album: ['我的相簿', '校园摄影'],
      help: ['操作指南', '铁大版GTA · 追光手记'],
      settings: ['声音与画质', '设置'],
      about: ['模型与来源', '制作说明'],
      complete: ['四页手记，收齐了', '摄影委托完成'],
      race: ['校园骑行计时赛', '活动'],
      result: ['骑行成绩', '计时赛'],
      detail: ['照片', '我的相簿'],
    };
    const [title, top] = names[which] || names.pause;
    text('panelTitle', title);
    text('panelTop', top);
    const box = $('content');
    if (which === 'garage') {
      text('panelTitle', '校园观光车库');
      text('panelTop', '自由通行');
      box.innerHTML =
        '<p>跑车沿校园道路行驶，观光机可以俯瞰本部。驾驶中按 U 返回地面步行。</p>' +
        menuButton('car', '驾驶跑车', 'J · WASD，加速 Shift，空格手刹', 'main') +
        menuButton('plane', '驾驶观光机', 'L · WASD，空格上升、Ctrl 下降') +
        menuButton('bikeChoice', '骑自行车', '返回地面骑行') +
        menuButton('onFoot', '下车步行', 'U');
    } else if (which === 'pause') {
      const q = quest.state;
      box.innerHTML =
        summary(
          free ? '自由探索' : q.completed ? '已集齐四张委托照片' : quest.shots[q.stage].title,
          '相簿 ' + q.photos.length + ' / 4　·　' + (q.race ? '计时赛进行中' : '校园步行与骑行')
        ) +
        menuButton('close', '继续游戏', 'ESC →', 'main') +
        menuButton('album', '打开相簿', '查看实拍照片') +
        menuButton('garage', '校园观光车库', '跑车 · 观光机 · 单车') +
        menuButton('race', '校园骑行计时赛', q.race ? '挑战进行中' : '五个检查点') +
        menuButton(
          'switch',
          free ? '返回摄影主线' : '切换自由探索',
          free ? '继续当前委托' : '自由取景／地图快移'
        ) +
        menuButton('settings', '声音与画质', '设置') +
        menuButton('help', '操作指南', '按键与触控');
    } else if (which === 'help') {
      box.innerHTML =
        '<div class="help-grid">' +
        [
          ['WASD / ↑↓←→', '移动或转向，按住 Shift 快跑或加速骑行'],
          ['拖动 / 方向键', '环顾四周；取景时调整镜头'],
          ['B / C', '上下自行车 / 切换第一与第三人称'],
          ['P / 空格', '举起或收起相机 / 拍摄当前画面'],
          ['X / V / T / G', '取景时调整焦段、曝光、胶片色调和三分网格'],
          ['F / Q E', '在楼门前互动或离楼 / 室内切换楼层'],
          ['M / Tab / Esc', '校园地图 / 相簿 / 暂停或返回'],
        ]
          .map((row) => '<kbd>' + safe(row[0]) + '</kbd><span>' + safe(row[1]) + '</span>')
          .join('') +
        '</div><p style="margin-top:12px">触屏用左摇杆移动，拖动右侧画面看方向，点相机图标取景。委托需要在目标附近亲自拍摄；举机后按画面提示调整。</p>' +
        menuButton('about', '查看模型来源与精度', '→');
    } else if (which === 'about') {
      box.innerHTML =
        '<p>校园几何沿用本次复原的铁大本部模型，共 207 个可进入的建筑或分区、637 个楼层。外形结合校方 69 个 VR 机位、校园地图与工程资料。室内隔间、门位及部分高度采用可玩的示意还原。摄影委托、人物、单车、树冠光影与计时赛为原创游戏设计。</p><p class="team-credits">地理数据 © OpenStreetMap contributors（ODbL 1.0）、Overture Maps Foundation、Qian Shi 等（东亚建筑，CC BY 4.0）。部分高度依据 Wanben Wu 的 CNBH-10m（CC BY 4.0）。Three.js r160（MIT）。路面、混凝土与粉刷表面取自 ambientCG 的 Asphalt031、Concrete049、Plaster001，天空结合其 DaySkyHDRI023A 上半球影像。四项均以 CC0 授权，已离线内嵌。</p><p><a href="https://www.redian720.com/pano/demo/sjztddx/" target="_blank" rel="noopener">校方全景原站 ↗</a> · <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noopener">数据署名 ↗</a> · <a href="https://docs.ambientcg.com/license/" target="_blank" rel="noopener">材质来源 ↗</a></p>';
      box.insertAdjacentHTML(
        'beforeend',
        '<p><a href="https://github.com/duliangkuan/tieda-gta/tree/main/data/campus" target="_blank" rel="noopener noreferrer">校园模型数据</a> · <a href="https://github.com/duliangkuan/tieda-gta/blob/main/docs/ATTRIBUTION.md" target="_blank" rel="noopener noreferrer">资料来源与署名</a></p>'
      );
    } else if (which === 'settings') {
      box.innerHTML =
        menuButton('sound', '游戏声音', sound.enabled ? '开启' : '关闭') +
        menuButton('music', '原创配乐', sound.music ? '开启' : '关闭') +
        menuButton(
          'quality',
          '画质',
          ['自动', '高', '均衡', '低'][['auto', 'high', 'balanced', 'low'].indexOf(qMode)]
        ) +
        menuButton('about', '模型与制作', '来源和精度');
    } else if (which === 'race') {
      box.innerHTML =
        summary('沁园环线', '约 492 米　/　5 个检查点　/　限时 105 秒') +
        '<p>从彩虹路发车，沿京九道、夏鑫路和青藏路绕行。穿过旗门后继续骑，最后回到彩虹路冲线。中途下车将结束本次计时。</p>' +
        summary('个人最佳', fmt(quest.state.raceBest)) +
        (quest.state.race
          ? menuButton('close', '继续骑行', '返回赛道', 'main') +
            menuButton('endRace', '放弃本次计时', '保留拍摄进度')
          : menuButton('beginRace', '前往起点并发车', '3 秒倒数 →', 'main'));
    } else if (which === 'result') {
      const r = lastRaceResult || {};
      box.innerHTML =
        summary(
          r.phase === 'finish' ? (r.record ? '新的个人纪录' : '完成沁园环线') : '本次挑战结束',
          r.phase === 'finish'
            ? fmt(r.time) + '　·　最佳 ' + fmt(r.best)
            : '已通过 ' + (r.passed || 0) + ' / 5 个检查点'
        ) +
        menuButton('beginRace', '再骑一圈', '返回起点', 'main') +
        menuButton('close', '返回校园', '继续');
    } else if (which === 'map') {
      mapPanel();
    } else if (which === 'album' || which === 'complete') {
      const card = (s, meta) => {
        const pic = shotsDB[s.id];
        return (
          '<button class="card" data-photo="' +
          safe(s.id) +
          '" ' +
          (meta ? '' : 'disabled') +
          '>' +
          (pic
            ? '<img src="' + pic + '" alt="' + safe(s.title) + '">'
            : '<div class="unexposed">' + (meta ? '✓' : '◇') + '</div>') +
          '<div><b>' +
          safe(s.title) +
          '</b><small>' +
          safe(meta ? (meta.score != null ? meta.score + ' 分' : '已拍') : s.place) +
          '</small></div></button>'
        );
      };
      const av = quest.state.photos.length
        ? Math.round(quest.state.photos.reduce((n, p) => n + p.score, 0) / quest.state.photos.length)
        : 0;
      box.innerHTML =
        (which === 'complete'
          ? summary('本部摄影手记', '四张实拍已存入相簿　·　平均 ' + av + ' 分')
          : '<p>委托照片 ' + quest.state.photos.length + ' / 4。点击照片可放大、保存或重拍。</p>') +
        '<div class="album-grid">' +
        quest.shots
          .map((s) =>
            card(
              s,
              quest.state.photos.find((p) => p.id === s.id)
            )
          )
          .join('') +
        '</div>' +
        (freeShots.length
          ? '<h3 class="group-title">自由摄影</h3><div class="album-grid">' +
            freeShots.map((s) => card(s, s)).join('') +
            '</div>'
          : '');
    } else if (which === 'detail') {
      const meta =
          quest.state.photos.find((p) => p.id === albumId) || freeShots.find((p) => p.id === albumId),
        pic = shotsDB[albumId];
      text('panelTitle', meta?.title || '照片');
      box.innerHTML =
        (pic
          ? '<img class="hero-photo" src="' + pic + '" alt="' + safe(meta?.title) + '">'
          : '<p>这台浏览器仅保有拍摄记录，可以重拍取得照片。</p>') +
        '<div class="photo-foot"><span>' +
        safe(meta?.place || '自由摄影') +
        (meta?.score != null ? '　·　' + meta.score + ' 分' : '') +
        '</span>' +
        (pic
          ? '<a class="paper-btn" href="' +
            pic +
            '" download="' +
            safe(meta?.title || '校园照片') +
            '.jpg">保存照片</a>'
          : '') +
        '</div>' +
        (quest.shots.some((p) => p.id === albumId)
          ? menuButton('retake', '重拍这张', '保留更高分的作品')
          : '') +
        menuButton('album', '返回相簿', '←');
      if (filmInfo[albumId]) {
        const f = filmInfo[albumId],
          el = document.createElement('p');
        el.textContent = f.mm + ' mm　·　EV ' + f.ev + '　·　' + f.stock;
        box.querySelector('.photo-foot').after(el);
      }
    }
    $('overlay').querySelector('.close').focus({ preventScroll: true });
  }
  function closePanel() {
    panel = '';
    $('overlay').hidden = true;
    travel.pause(mode === 'home' || quest.state.race?.phase === 'countdown');
    $('touchUI').hidden = mode !== 'play' || photo;
    canvas.focus({ preventScroll: true });
  }
  function raceResults(o) {
    lastRaceResult = o;
    openPanel('result');
  }
  let lastRaceResult = null;
  function mapPanel() {
    const el = $('content');
    el.innerHTML =
      '<div class="map-select"><input id="find" placeholder="搜索楼名或编号" aria-label="搜索建筑"></div><canvas id="largeMap" aria-label="校园道路与建筑图"></canvas><div class="map-legend">青色箭头为当前位置，金色线为建议路线。</div><div class="map-info"><b id="mapName"></b><div><button class="paper-btn" data-do="nav" id="navBtn">设为目的地</button><button class="paper-btn" data-do="teleport" id="visitBtn">前往楼门</button></div></div><div class="map-list" id="buildingList"></div><button class="menu-button" data-do="unnav"><strong>跟随当前委托</strong><span>清除自选路线</span></button>';
    selected = selected || override || byId.get('B082') || model.buildings[0];
    function pickList() {
      const q = $('find').value.trim().toLowerCase(),
        list = $('buildingList');
      list.replaceChildren();
      const items = model.buildings
        .filter((b) => !q || (b.name + b.uid).toLowerCase().includes(q))
        .sort(
          (a, b) =>
            Number(/^未命名|^附属/.test(a.name)) - Number(/^未命名|^附属/.test(b.name)) ||
            a.name.localeCompare(b.name, 'zh-CN', { numeric: true })
        );
      for (const b of items) {
        const e = document.createElement('button');
        e.textContent = b.name;
        e.classList.toggle('chosen', b === selected);
        e.onclick = () => {
          selected = b;
          pickList();
          paintLarge();
        };
        list.append(e);
      }
      if (!items.length) list.textContent = '未找到匹配建筑。';
      text('mapName', selected.name + '　' + selected.uid);
      $('visitBtn').hidden = !free || !!quest.state.race;
      $('navBtn').disabled = !!quest.state.race;
    }
    $('find').oninput = pickList;
    $('largeMap').onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect(),
        b = maps.selectAt(e.clientX - r.left, e.clientY - r.top);
      if (b) {
        selected = b;
        pickList();
        paintLarge();
      }
    };
    pickList();
    paintLarge();
  }
  function paintLarge() {
    if (!$('largeMap')) return;
    maps.draw($('largeMap'), norm(), currentTarget, currentRoute, true, selected, null);
  }
  function action(a) {
    sound.unlock();
    if (a === 'close') {
      closePanel();
      return;
    }
    if (a === 'help') {
      openPanel('help');
      return;
    }
    if (a === 'about' || a === 'settings') {
      openPanel(a);
      return;
    }
    if (a === 'start' || a === 'free') {
      start(a === 'free');
      return;
    }
    if (mode !== 'play') return;
    if (['car', 'plane', 'onFoot', 'bikeChoice', 'garage'].includes(a)) {
      if (mode !== 'play') return;
      if (quest.state.race) {
        toast('计时赛进行中', '退出或完成本轮计时后可以换乘。');
        return;
      }
      if (photo) setPhoto(false);
      if (a === 'garage') {
        openPanel('garage');
        return;
      }
      closePanel();
      if (a === 'bikeChoice') {
        travel.action('onFoot');
        if (!travel.pose.bike) travel.action('bike');
        return;
      }
      if (a === 'onFoot') {
        if (travel.scenic) travel.action('onFoot');
        else if (travel.pose.bike) travel.action('bike');
        return;
      }
      if (!travel.action(a)) toast('请先走到室外');
      else
        toast(
          a === 'car' ? '校园观光跑车' : '校园观光机',
          a === 'car'
            ? 'W/S 加减速，A/D 转弯，空格手刹，U 下车。'
            : 'W/S 油门，A/D 转弯，空格上升、Ctrl 下降，U 返回地面。'
        );
      return;
    }
    if (['map', 'album', 'pause', 'race'].includes(a)) {
      if (photo) setPhoto(false);
      if (panel === a) closePanel();
      else openPanel(a);
      return;
    }
    if (a === 'sound') {
      sound.toggle();
      openPanel('settings');
      return;
    }
    if (a === 'music') {
      sound.toggleMusic();
      openPanel('settings');
      return;
    }
    if (a === 'quality') {
      const q = ['auto', 'high', 'balanced', 'low'];
      quality(q[(q.indexOf(qMode) + 1) % 4]);
      openPanel('settings');
      return;
    }
    if (a === 'beginRace') {
      closePanel();
      if (photo) setPhoto(false);
      override = null;
      const r = quest.startRace();
      travel.start([r.spawn.x, r.spawn.y], r.spawn.yaw);
      if (!travel.pose.bike) travel.action('bike');
      travel.pause(true);
      return;
    }
    if (a === 'endRace') {
      quest.cancelRace();
      closePanel();
      return;
    }
    if (a === 'switch') {
      if (quest.state.race) quest.cancelRace();
      free = !free;
      override = null;
      routeAt = -99;
      closePanel();
      toast(free ? '自由探索' : '返回摄影委托');
      return;
    }
    if (a === 'nav' || a === 'unnav' || a === 'teleport') {
      if (quest.state.race) {
        toast('骑行计时中', '当前路线由检查点决定。');
        return;
      }
      if (a === 'teleport' && free && selected) travel.visit(selected);
      override = a === 'nav' ? selected : null;
      routeAt = -99;
      closePanel();
      return;
    }
    if (a === 'retake') {
      if (quest.retake(albumId)) {
        free = false;
        override = null;
        routeAt = -99;
      }
      closePanel();
      return;
    }
    if (panel) return;
    if (a === 'photo') {
      if (quest.state.race) toast('计时赛中', '完成骑行后可以取景。');
      else setPhoto(!photo);
      return;
    }
    if (a === 'shutter') {
      shoot();
      return;
    }
    if (photo) {
      if (a === 'lens') activeLens = (activeLens + 1) % photoKinds.length;
      else if (a === 'exposure') ev = ev === 0 ? 0.4 : ev > 0 ? -0.4 : 0;
      else if (a === 'stock') {
        stock = (stock + 1) % stocks.length;
        canvas.style.filter = stocks[stock][1];
      } else if (a === 'grid') {
        grid = !grid;
        $('grid').hidden = !grid;
      }
      return;
    }
    if (a === 'interact') {
      if (travel.scenic) {
        travel.action('onFoot');
        return;
      }
      const p = norm();
      if (p.mode === 'indoor') travel.action('exit');
      else if (p.nearby) travel.action('enter');
      else toast('靠近楼门可以进入', '地图可搜索全部建筑。');
      return;
    }
    if (['bike', 'camera', 'floorUp', 'floorDown'].includes(a)) travel.action(a);
  }
  document.addEventListener('click', (e) => {
    const p = e.target.closest('button.card[data-photo]');
    if (p && !p.disabled) {
      albumId = p.dataset.photo;
      openPanel('detail');
      return;
    }
    const el = e.target.closest('[data-do]');
    if (el && !el.disabled) action(el.dataset.do);
  });
  $('overlay').addEventListener('click', (e) => {
    if (e.target === $('overlay')) closePanel();
  });
  function updateUI(p) {
    const q = quest.state,
      t = currentTarget,
      track = q.race,
      shot = quest.shots.find((s) => s.id === (q.retakeId || quest.shots[q.stage]?.id));
    text('albumCount', q.photos.length + ' / 4');
    text('location', closeTo(p));
    text('area', p.mode === 'indoor' ? '室内示意　/　' + level(p.floor) : '石家庄铁道大学　/　本部');
    text(
      'moveLabel',
      p.campusVehicle === 'plane'
        ? '观光飞行 · ' + Math.round(p.altitude) + ' m'
        : p.campusVehicle === 'car'
          ? '观光跑车'
          : p.bike
            ? '骑行'
            : p.mode === 'indoor'
              ? '室内'
              : '步行'
    );
    text('speed', Math.round(Math.abs(p.speed || 0) * 3.6));
    $('travelIcon').firstElementChild.setAttribute('href', p.bike ? '#ic-bike' : '#ic-walk');
    text('touchBike', p.bike ? '下车' : '骑车');
    text('touchUse', p.mode === 'indoor' ? '出楼' : '入楼');
    $('touchUse').disabled = !p.campusVehicle && p.mode !== 'indoor' && !p.nearby;
    if (p.campusVehicle) text('touchUse', '下车');
    $('touchBike').disabled = p.mode === 'indoor';
    $('floorbar').hidden = photo || !!panel || p.mode !== 'indoor';
    const climb = document.getElementById('scenicClimb');
    if (climb) climb.hidden = p.campusVehicle !== 'plane' || photo || !!panel;
    text('floorLabel', level(p.floor));
    const distance = currentRoute?.distance || 0;
    const cue = $('navCue');
    cue.hidden = !t;
    if (t) {
      const next = currentRoute?.points?.find(
          (xy, i) => i > 0 && Math.hypot(xy[0] - p.x, xy[1] - p.y) > 2
        ) || [t.x, t.y],
        a = Math.atan2(next[0] - p.x, next[1] - p.y) - p.yaw,
        angle = Math.atan2(Math.sin(a), Math.cos(a));
      const dir = Math.abs(angle) > 2.55 ? '转身' : angle > 0.65 ? '向右' : angle < -0.65 ? '向左' : '向前';
      cue.textContent =
        distance < 4 && currentRoute?.reachable
          ? t.kind === 'photo'
            ? '◎　推荐取景处'
            : '◇　已到目标附近'
          : '◇　' +
            (currentRoute?.reachable
              ? Math.round(distance) + ' m　·　' + dir
              : '直线 ' + Math.round(Math.hypot(t.x - p.x, t.y - p.y)) + ' m');
    }
    text(
      'questLabel',
      track
        ? '校园骑行计时赛'
        : override
          ? '自选目的地'
          : free
            ? '自由探索'
            : q.retakeId
              ? '重拍委托'
              : '摄影委托'
    );
    text(
      'questStep',
      track
        ? track.index + 1 + ' / ' + track.total
        : free || override
          ? ''
          : q.completed && !q.retakeId
            ? '4 / 4'
            : String(quest.shots.findIndex((s) => s.id === shot?.id) + 1).padStart(2, '0') + ' / 04'
    );
    text(
      'questTitle',
      track
        ? track.phase === 'countdown'
          ? '发车倒数 ' + Math.ceil(track.countdown)
          : track.remaining.toFixed(1) + ' 秒'
        : override
          ? override.name
          : free
            ? '在校园里走走'
            : shot?.title || '手记已集齐'
    );
    text(
      'questDetail',
      track
        ? t?.detail || '穿过旗门'
        : override
          ? '沿金色路线前往楼门。'
          : free
            ? '随时举起相机，也可在地图中前往任意楼门。'
            : t?.detail || '打开相簿查看四张作品，也可以重拍。'
    );
    const cap = track ? track.total : free || override ? 0 : 4,
      done = track ? track.index : q.photos.length,
      prog = $('progress');
    if (prog.children.length !== cap) prog.innerHTML = '<i></i>'.repeat(cap);
    [...prog.children].forEach((e, i) => (e.className = i < done ? 'done' : i === done ? 'now' : ''));
    const ctxt = $('contextBtn');
    ctxt.hidden = !p.nearby && p.mode !== 'indoor';
    ctxt.textContent =
      p.mode === 'indoor' ? 'F　离楼 · ' + level(p.floor) : p.nearby ? 'F　进入 ' + p.nearby.name : '';
    if (t && !photo && !panel) {
      const above = new T.Vector3(t.x, t.height + (track ? 2.8 : 0.65), -t.y).project(camera);
      const visible = above.z > -1 && above.z < 1 && Math.abs(above.x) < 0.87 && Math.abs(above.y) < 0.73;
      $('tracker').hidden = !visible;
      if (visible) {
        $('tracker').style.left = (above.x + 1) * 50 + '%';
        $('tracker').style.top = (1 - above.y) * 50 + '%';
        text('targetDist', t.name + '　' + Math.round(Math.hypot(t.x - p.x, t.y - p.y)) + ' m');
      }
    } else $('tracker').hidden = true;
    if (!photo && !panel)
      maps.draw($('mini'), p, t, currentRoute, false, null, p.mode === 'indoor' ? byId.get(p.bid) : null);
    if (photo) {
      const open = free || (q.completed && !q.retakeId),
        f = open ? { ok: true, reason: '自由摄影' } : quest.frame(p, camera);
      $('frameStatus').classList.toggle('ready', f.ok);
      $('reticle').classList.toggle('ready', f.ok);
      text(
        'frameStatus',
        open ? '自由摄影 · 按快门保存' : f.ok ? '合焦　' + f.title + '　·　按快门' : f.reason
      );
      text('lensBtn', photoKinds[activeLens].mm + ' mm');
      text('evBtn', 'EV ' + (ev > 0 ? '+' : '') + ev);
      text('stockBtn', stocks[stock][0]);
      text('filmCount', open ? '自由摄影' : quest.shots.findIndex((s) => s.id === f.id) + 1 + ' / 4');
    }
  }
  const pressed = new Set(),
    movement = [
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
    ];
  const short = {
    KeyJ: 'car',
    KeyL: 'plane',
    KeyU: 'onFoot',
    KeyK: 'garage',
    KeyP: 'photo',
    KeyB: 'bike',
    KeyC: 'camera',
    KeyF: 'interact',
    KeyE: 'floorUp',
    KeyQ: 'floorDown',
    KeyM: 'map',
    Tab: 'album',
    KeyX: 'lens',
    KeyV: 'exposure',
    KeyT: 'stock',
    KeyG: 'grid',
  };
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey && !['ControlLeft', 'ControlRight'].includes(e.code)) || e.altKey || e.metaKey) return;
    if (e.target instanceof HTMLInputElement && e.code !== 'Escape') return;
    if (e.code === 'Escape') {
      e.preventDefault();
      if (panel) closePanel();
      else if (photo) setPhoto(false);
      else if (mode === 'play') openPanel('pause');
      return;
    }
    if (mode === 'home') {
      if (e.code === 'Enter' && !panel) {
        e.preventDefault();
        start(false);
      }
      return;
    }
    if (panel) {
      if ((panel === 'map' && e.code === 'KeyM') || (panel === 'album' && e.code === 'Tab')) {
        e.preventDefault();
        closePanel();
      }
      return;
    }
    if (travel.scenic && ['ControlLeft', 'ControlRight', 'KeyE', 'KeyQ'].includes(e.code)) {
      e.preventDefault();
      travel.key(e.code, true);
      return;
    }
    if (movement.includes(e.code)) {
      e.preventDefault();
      sound.unlock();
      pressed.add(e.code);
      travel.key(e.code, true);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (photo && !e.repeat) shoot();
      else if (!photo) travel.key(e.code, true);
      return;
    }
    const a = short[e.code];
    if (a) {
      e.preventDefault();
      if (!e.repeat) action(a);
    }
  });
  addEventListener('keyup', (e) => {
    pressed.delete(e.code);
    travel.key(e.code, false);
  });
  let drag = null;
  canvas.onpointerdown = (e) => {
    if (mode !== 'play' || panel) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    sound.unlock();
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId || panel) return;
    const scale = photo ? 0.0024 : 0.0046;
    travel.look((e.clientX - drag.x) * scale, (drag.y - e.clientY) * scale);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (photo && !panel) {
        e.preventDefault();
        activeLens = (activeLens + (e.deltaY > 0 ? 1 : 2)) % 3;
      }
    },
    { passive: false }
  );
  const joy = $('joystick');
  let stickId = null;
  function stick(e) {
    const r = joy.getBoundingClientRect(),
      a = (e.clientX - r.left - r.width / 2) / (r.width * 0.4),
      b = (r.top + r.height / 2 - e.clientY) / (r.height * 0.4),
      m = Math.max(1, Math.hypot(a, b));
    travel.stick(a / m, b / m);
    joy.firstElementChild.style.transform = 'translate(' + (a / m) * 19 + 'px,' + (-b / m) * 19 + 'px)';
  }
  joy.onpointerdown = (e) => {
    stickId = e.pointerId;
    joy.setPointerCapture(stickId);
    e.preventDefault();
    sound.unlock();
    stick(e);
  };
  joy.onpointermove = (e) => {
    if (stickId === e.pointerId) stick(e);
  };
  joy.onlostpointercapture = () => {
    stickId = null;
    travel.stick(0, 0);
    joy.firstElementChild.style.transform = '';
  };
  function unfocus() {
    pressed.clear();
    drag = null;
    travel.stick(0, 0);
    if (mode === 'play' && !panel) {
      if (photo) setPhoto(false);
      openPanel('pause');
    }
  }
  addEventListener('blur', unfocus);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) unfocus();
  });
  let slow = 0,
    lastAdaptive = 0,
    balanced = false,
    lastShadow = -5;
  function tick(now) {
    requestAnimationFrame(tick);
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    const dt = Math.min(0.095, raw);
    if (document.hidden) return;
    if (!panel) {
      time += dt;
      if (mode === 'home') homeView(time);
      else {
        travel.update(dt, time);
        const p = norm();
        const goalFov =
          (photo
            ? photoKinds[activeLens].fov
            : p.bike
              ? 60 + Math.min(8, p.speed * 0.6)
              : p.inside
                ? 65
                : p.third
                  ? 60
                  : 64) + (camera.aspect < 0.78 ? 9 : 0);
        if (Math.abs(camera.fov - goalFov) > 0.035) {
          camera.fov = photo ? goalFov : camera.fov + (goalFov - camera.fov) * (1 - Math.exp(-dt * 10));
          camera.updateProjectionMatrix();
        }
        camera.updateMatrixWorld();
        quest.update(dt, p, camera);
        updateRoute(p);
        if (time - lastSave > 4 && !quest.state.race && p.mode !== 'indoor') {
          lastSave = time;
          put('stdu.light-notebook.last-place', { x: p.x, y: p.y, yaw: p.yaw });
        }
      }
    }
    const p = mode === 'play' ? norm() : { ...origin, speed: 0, bike: false, inside: false };
    art.update(dt, camera, p, !!p.inside, time);
    if (!panel) life.update(dt, time, p, !!p.inside);
    if (photo) renderer.toneMappingExposure = baseExposure * 2 ** ev;
    indoorLight.intensity = p.inside ? 18 : 0;
    if (p.inside) {
      indoorLight.position.copy(camera.position);
      indoorLight.position.y += 0.36;
    }
    if (
      !panel &&
      !photo &&
      mode === 'play' &&
      renderer.shadowMap.enabled &&
      !p.inside &&
      time - lastShadow > (p.speed > 0.4 ? 0.24 : 1.4)
    ) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = time;
    }
    waymarks.visible = mode === 'play' && !photo && !panel;
    sound.update(dt, p, !!panel || mode === 'home');
    if (!panel) {
      renderer.render(scene, camera);
      if (mode === 'play' && now - lastUI > 80) {
        lastUI = now;
        updateUI(p);
      }
    }
    if (printUntil && now > printUntil) {
      $('print').hidden = true;
      printUntil = 0;
    }
    if (toastUntil && now > toastUntil) {
      $('toast').classList.remove('show');
      toastUntil = 0;
    }
    if (qMode === 'auto' && !panel && mode === 'play' && !photo) {
      slow = raw > 0.043 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 45 && now - lastAdaptive > 3500) {
        slow = 0;
        lastAdaptive = now;
        if (!balanced) {
          art.quality?.('balanced');
          life.quality('balanced');
          balanced = true;
        } else if (pixelScale > 0.74) {
          pixelScale = Math.max(0.72, pixelScale - 0.15);
          resize();
        }
      }
    }
  }
  let inspecting = location.hash === '#inspect';
  if (!inspecting && parent !== window) {
    try {
      inspecting = parent.location.hash === '#inspect';
    } catch {
      /* Cross-origin embedding has no inspector bridge. */
    }
  }
  if (inspecting)
    Object.defineProperty(window, 'campusStatus', {
      value: () => {
        const p = norm(),
          { nearby, ...rest } = p;
        const t = currentTarget;
        return {
          mode,
          overlay: panel,
          photo,
          pose: { ...rest, nearbyUid: nearby?.uid || null },
          target: t && { ...t },
          route: (currentRoute?.points || []).map((r) => r.slice()),
          stage: quest.state.stage,
          photos: quest.state.photos.map((o) => o.id),
          race: quest.state.race ? { ...quest.state.race } : null,
          started,
          loadingInterior,
          frame: photo ? quest.frame(p, camera) : null,
          camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z, fov: camera.fov },
          draw: { ...renderer.info.render },
          quality: qMode,
        };
      },
    });
  quality(qMode);
  homeView(0);
  model.groundFeatures && art.update(0, camera, { ...origin, bike: false, speed: 0 }, false, 0);
  if (quest.state.stage > 0)
    $('start').innerHTML = (quest.state.completed ? '重访校园' : '继续采风') + ' <span>→</span>';
  document.querySelectorAll('[data-lift]').forEach((el) => {
    el.onpointerdown = (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      travel.key(el.dataset.lift, true);
    };
    el.onlostpointercapture = () => travel.key(el.dataset.lift, false);
  });
  game.dataset.mode = 'home';
  game.dataset.photo = '0';
  renderer.render(scene, camera);
  $('loading').hidden = true;
  addEventListener('resize', resize);
  requestAnimationFrame(tick);
}
init().catch((err) => {
  console.error(err);
  $('loading').hidden = false;
  text('loadText', '场景未启动，请用启用硬件加速的新版 Edge 或 Chrome 打开。' + err.message);
});
