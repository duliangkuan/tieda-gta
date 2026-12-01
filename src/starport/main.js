import * as T from 'three';
import { createIsland } from './island.js';
import { createRig } from './rig.js';
import { createArcade } from './arcade.js';
import { createShow } from './show.js';
import { createArcadeSound } from './sound.js';
import { createHeldGear } from './held.js';

const $ = (id) => document.getElementById(id),
  canvas = $('islandView'),
  root = $('starport');
const str = (id, v) => {
  const s = String(v);
  if ($(id).textContent !== s) $(id).textContent = s;
};
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const MODES = {
  foot: ['步行', '飞行员', '跑动、近身挑战和街头探索'],
  bike: ['自行车', '海风单车', '轻快转向，沿木桥骑向海岸'],
  car: ['跑车', '暮光 GT', '加速、倒车和手刹漂移'],
  plane: ['飞机', '海燕特技机', '起飞、转弯，从空中巡游群岛'],
};
const shortTools = ['手枪', '盾牌', '短刃', '重锤', '光弓', '脉冲'];
const paths = {
  blaster: 'M3 8h16l2 3-2 2h-7l-2 6H6l1-7H3z M13 8v3m3-3v3',
  shield: 'M12 2 21 6l-1 7c-1 4-4 7-8 9-4-2-7-5-8-9L3 6z M12 6v12m-5-9 5 2 5-2',
  blade: 'M3 20 9 14m-3-2 6 6m-3-5 9-10 3-1-1 4-8 10z',
  frost: 'm5 21 9-12m-6-4 3-3 9 6-1 5-5 1-7-5z M12 5l4 3',
  bow: 'M5 3c9 2 13 6 15 16L5 3l5 14m-3 2 8-8m-1-1 4-1-1 4',
  pulse: 'M2 8h5l2-3h7l2 3h4v7h-7l-2 4H8l1-5H2z M6 9v4m6-6 2 4-3 2',
  car: 'M1 15l3-4 4-1 3-4h9l5 5 5 1 1 4h-4m-20 0H1m7 0h12m-8-9-2 4h12l-4-4z M8 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m19 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  plane: 'M15 2h2l1 7 13 5v2l-13-2-1 5 4 2v1l-5-1-5 1v-1l4-3-1-4-13 2v-2l13-5z',
  bike: 'M9 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0m21 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M5 16l6-8 6 8H6m5-8h11l4 8M20 4h4M8 6h5',
  foot: 'M18 3a2 2 0 1 1-4 0 2 2 0 0 1 4 0m-4 5 3-1 3 5 4 2m-9-5-3 6 5 3 2 4m-7-7-3 5-5 2m10-13-4 4-4 1',
};
function icon(id) {
  const ride = MODES[id];
  return (
    '<svg viewBox="0 0 ' +
    (ride ? '32 24' : '24 24') +
    '" aria-hidden="true"><path d="' +
    paths[id] +
    '"/></svg>'
  );
}
const row = (action, title, detail = '', main = false) =>
  '<button class="row' +
  (main ? ' main' : '') +
  '" data-action="' +
  action +
  '"><strong>' +
  esc(title) +
  '</strong><span>' +
  esc(detail) +
  '</span></button>';

async function init() {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(58, 1, 0.1, 1500),
    sound = createArcadeSound();
  const island = createIsland(T, scene),
    rig = createRig(T, scene, camera, island, { onMode: () => {}, onHint: (s) => notify(s) });
  const gear = createHeldGear(T, scene, rig),
    arcade = createArcade(T, scene, island, { onEvent: arcadeEvent }),
    show = createShow(T, scene, camera, island, showEvent);
  let mode = 'home',
    panel = '',
    time = 0,
    last = 0,
    uiAt = -1,
    noticeTill = 0,
    drawStart = 0,
    fireHeld = false,
    heldAim = null,
    drag = null,
    shotSince = 0;
  let campusFrom = 'home',
    campusBusy = false,
    frame = null,
    baseCampus = '',
    previewTime = 0,
    startArmed = false,
    guardBefore = null,
    campusToken = 0;
  let scale = Math.min(devicePixelRatio || 1, 1.5),
    slow = 0,
    lastScale = 0;
  const keys = new Set();
  let soft = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const s = localStorage.getItem('starport.soft');
    if (s !== null) soft = s === '1';
  } catch {}
  show.state.reduced = soft;
  const keysForRig = [
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'ShiftLeft',
    'ShiftRight',
    'Space',
    'ControlLeft',
    'ControlRight',
    'PageUp',
    'PageDown',
  ];
  function quickGuard(on) {
    if (on) {
      if (arcade.state.equipped !== 'shield') {
        guardBefore = arcade.state.equipped;
        arcade.equip('shield');
        setSlots();
      }
      arcade.guard(true);
    } else {
      arcade.guard(false);
      if (guardBefore) {
        arcade.equip(guardBefore);
        guardBefore = null;
        setSlots();
      }
    }
  }
  function releaseKeys() {
    for (const k of keysForRig) rig.key(k, false);
    keys.clear();
    rig.stick(0, 0);
    fireHeld = false;
    heldAim = null;
    drag = null;
    quickGuard(false);
    arcade.setPaused(true);
    $('stick').firstElementChild.style.transform = '';
  }
  function notify(title, detail = '', duration = 1700) {
    if (!$('notice')) return;
    $('notice').children[0].textContent = title;
    $('notice').children[1].textContent = detail;
    $('notice').classList.add('on');
    noticeTill = performance.now() + duration;
  }
  function arcadeEvent(type, p = {}) {
    gear.react(type, p);
    if (type === 'fire' || type === 'block' || type === 'hit' || type === 'break') {
      sound.fx(type, p.item);
      if (type === 'break') notify('亮靶熄灭', p.points ? '+' + p.points + ' 分' : '连击继续', 650);
      return;
    }
    if (type === 'round') {
      if (p.phase === 'go') notify('第 ' + p.round + ' 轮', p.name || '击中悬浮训练靶');
      if (p.phase === 'cleared') {
        notify('阶段完成', p.name || '准备下一轮');
        sound.fx('reward');
      }
    }
    if (type === 'challenge' && (p.phase === 'win' || p.phase === 'fail')) {
      sound.fx(p.phase === 'win' ? 'reward' : 'break');
      setTimeout(() => {
        if (
          mode === 'play' &&
          arcade.state.challenge &&
          ['won', 'lost'].includes(arcade.state.challenge.phase)
        )
          openPanel('challengeResult');
      }, 100);
    }
  }
  function showEvent(type, p) {
    if (type === 'begin') {
      sound.fx('ultimate', p.kind);
      return;
    }
    if (type === 'frame') {
      $('flash').style.opacity = String(p.flash);
      str('showStage', p.stage);
      $('showProgress').style.width = (100 * p.ruin).toFixed(1) + '%';
      str('showRatio', Math.round(100 * p.ruin) + '%');
      return;
    }
    if (type === 'finish') {
      $('flash').style.opacity = 0;
      mode = 'ruins';
      root.dataset.mode = mode;
      $('cinema').hidden = true;
      openPanel('ruins');
    }
  }
  function modeUI() {
    root.dataset.mode = mode;
    root.dataset.panel = panel;
    const p = rig.pose();
    root.dataset.vehicle = p.mode;
    $('titleScreen').hidden = mode !== 'home';
    $('overlayHUD').hidden = mode !== 'play';
    $('cinema').hidden = mode !== 'show';
    $('campusHost').hidden = mode !== 'campus';
    const onPlane = p.mode === 'plane';
    $('upBtn').hidden = $('downBtn').hidden = !onPlane;
  }
  function begin() {
    sound.unlock();
    mode = 'play';
    closePanel();
    arcade.setVisible(true);
    rig.setVisible(true);
    if (!startArmed) {
      rig.setMode('car');
      startArmed = true;
    }
    modeUI();
    canvas.focus({ preventScroll: true });
    notify('欢迎来到星港', 'V 换载具　·　鼠标点射　·　N 选择全图大招', 2300);
  }
  function selectTool(id) {
    if (mode !== 'play') return;
    guardBefore = null;
    arcade.equip(id);
    sound.fx('equip');
    setSlots();
    hud();
  }
  function selectRide(id) {
    if (!MODES[id]) return;
    if (mode === 'home') begin();
    if (mode !== 'play') return;
    closePanel();
    rig.setMode(id);
    sound.fx('mode');
    modeUI();
    notify(MODES[id][1], id === 'plane' ? 'W/S 油门 · A/D 转向 · 空格上升 · Ctrl 下降' : MODES[id][2]);
    hud();
  }
  function setSlots() {
    [...$('slots').children].forEach((el, i) => {
      el.classList.toggle('on', arcade.items[i].id === arcade.state.equipped);
      el.setAttribute('aria-pressed', String(arcade.items[i].id === arcade.state.equipped));
    });
  }
  arcade.items.forEach((item, i) => {
    const b = document.createElement('button');
    b.dataset.tool = item.id;
    b.title = i + 1 + '　' + item.name;
    b.ariaLabel = item.name;
    b.innerHTML = '<i>' + (i + 1) + '</i>' + icon(item.id) + '<small>' + shortTools[i] + '</small>';
    $('slots').append(b);
  });
  setSlots();
  function closePanel() {
    panel = '';
    $('panels').hidden = true;
    arcade.setPaused(mode !== 'play');
    root.dataset.panel = '';
    if (mode !== 'campus') canvas.focus({ preventScroll: true });
  }
  function reduceField() {
    return (
      '<label class="checkrow"><input type="checkbox" id="soft" ' +
      (soft ? 'checked' : '') +
      '>减弱闪光与镜头震动</label>'
    );
  }
  function openPanel(kind) {
    releaseKeys();
    panel = kind;
    root.dataset.panel = kind;
    $('panels').hidden = false;
    $('closePanel').hidden = kind === 'ruins';
    const body = $('panelBody');
    const heads = {
      garage: ['载具车库', '街机驾驶'],
      specials: ['全图大招', '星港特效台'],
      menu: ['星港菜单', '铁大版GTA · 星港沙盒'],
      help: ['游戏操作', '铁大版GTA · 星港沙盒'],
      challenge: ['训练机挑战', '三轮亮靶'],
      challengeResult: ['挑战结算', '训练场'],
      ruins: ['星港已清空', '演出结束'],
      armory: ['街机装备', '道具栏'],
    };
    str('panelHead', heads[kind][0]);
    str('panelSub', heads[kind][1]);
    if (kind === 'specials') {
      const specialCard = (id, name, desc, cls) => {
        const image = $('thumb-' + id);
        return (
          '<button id="' +
          (id === 'atom' ? 'ultAtom' : 'ultHydrogen') +
          '" class="card" data-show="' +
          id +
          '"><div class="art ' +
          cls +
          '">' +
          (image
            ? '<img alt="演出实机预览" src="data:image/jpeg;base64,' + image.textContent.trim() + '">'
            : '<b>◉</b>') +
          '</div><div class="copy"><b>' +
          name +
          '</b><small>' +
          desc +
          '</small><em>启动演出　→</em></div></button>'
        );
      };
      body.innerHTML =
        '<p>选择一次全岛演出。镜头会切到海面，观看冲击环穿过街区、云柱升起，直至岛面完全崩解。</p><div class="cards">' +
        specialCard('atom', '原子弹', '琥珀色火球，单环扩散，蘑菇云升起。', '') +
        specialCard('hydrogen', '氢弹', '白金色闪光，多层光环与宽阔云冠。', 'hydro') +
        '</div>' +
        reduceField();
    } else if (kind === 'garage') {
      body.innerHTML =
        '<div class="cards">' +
        Object.entries(MODES)
          .map(
            ([id, a]) =>
              '<button class="card" data-ride="' +
              id +
              '"><div class="garage-art">' +
              icon(id) +
              '</div><div class="copy"><b>' +
              a[0] +
              '</b><small>' +
              a[2] +
              '</small><em>' +
              a[1] +
              '　→</em></div></button>'
          )
          .join('') +
        '</div>';
    } else if (kind === 'armory') {
      body.innerHTML =
        '<div class="cards toolcards">' +
        arcade.items
          .map(
            (a, i) =>
              '<button class="card" data-tool="' +
              a.id +
              '"><div class="tool-art">' +
              icon(a.id) +
              '</div><div class="copy"><b>' +
              a.name +
              '</b><small>' +
              a.hint +
              '</small><em>' +
              String(i + 1).padStart(2, '0') +
              '　装备</em></div></button>'
          )
          .join('') +
        '</div>';
    } else if (kind === 'menu') {
      body.innerHTML =
        row('close', '继续游戏', 'Esc →', true) +
        row('garage', '打开车库', '四种移动方式') +
        row('armory', '选择装备', '六种街机道具') +
        row('specials', '全图大招', '原子弹 / 氢弹') +
        row('challenge', '训练机挑战', '三轮连击') +
        row('recover', '返回环岛大道', '复位当前载具') +
        row('campus', '前往铁大本部', '摄影、骑行与观光') +
        row('sound', '游戏声音', sound.enabled ? '开启' : '关闭') +
        row('help', '操作指南', '?') +
        reduceField();
    } else if (kind === 'help') {
      body.innerHTML =
        '<div class="help">' +
        [
          ['WASD', '步行、车轮转向或飞机油门与转向'],
          ['Shift / 空格', '跑步或加速；开车时空格手刹'],
          ['空格 / Ctrl', '飞机上升 / 下降；降落后可再次起飞'],
          ['F / V', '切换下一载具 / 打开车库'],
          ['1–6 / Tab', '选装备 / 查看装备栏'],
          ['点击 / Z', '对准目标使用道具；光弓按住蓄光、松开释放'],
          ['X', '按住举盾，拦截训练机的光球'],
          ['拖动 / 右键拖动', '环顾和瞄准'],
          ['T / N / Esc', '训练场 / 全图大招 / 暂停或返回'],
        ]
          .map((a) => '<kbd>' + a[0] + '</kbd><span>' + a[1] + '</span>')
          .join('') +
        '</div><p style="margin-top:12px">触屏用左摇杆移动，拖动画面转向，点按右侧按钮使用装备。星港是原创虚构群岛，可随时清空、重建。校园入口通往本部观光与摄影游戏。</p>';
      body.insertAdjacentHTML(
        'beforeend',
        '<p><a href="https://github.com/duliangkuan/tieda-gta/tree/main/data/campus" target="_blank" rel="noopener noreferrer">校园模型数据</a> · <a href="https://github.com/duliangkuan/tieda-gta/blob/main/docs/ATTRIBUTION.md" target="_blank" rel="noopener noreferrer">资料来源与署名</a></p>'
      );
    } else if (kind === 'challenge' || kind === 'challengeResult') {
      const c = arcade.state.challenge;
      if (kind === 'challengeResult' && c) {
        str('panelHead', c.phase === 'won' ? '三轮全部完成' : '训练结束');
        body.innerHTML =
          '<div class="hero-num">' +
          Math.round(c.score || arcade.state.score) +
          '</div><p>本次挑战积分　·　个人最佳 ' +
          (arcade.state.best || 0) +
          '</p>' +
          row('startRound', '再挑战一次', '重新布置亮靶', true) +
          row('endRound', '返回自由沙盒', '继续探索');
      } else if (c && !['won', 'lost'].includes(c.phase)) {
        body.innerHTML =
          '<p>第 ' +
          c.round +
          ' 轮 / 3　·　已熄灯 ' +
          c.hits +
          ' / ' +
          c.goal +
          '</p>' +
          row('close', '继续挑战', '返回', true) +
          row('endRound', '退出挑战', '回到自由沙盒');
      } else
        body.innerHTML =
          '<p>从环岛大道出发，连续熄灭三轮悬浮训练靶。在它们发出光球时举盾反弹，也可以先用霜锤冻结，再近身挥刃。</p>' +
          row('startRound', '开始挑战', '前往训练区 →', true) +
          row('armory', '查看装备', '道具、冷却与配合');
    } else if (kind === 'ruins') {
      const atom = show.state.kind === 'atom';
      body.innerHTML =
        '<p>' +
        (atom ? '原子弹' : '氢弹') +
        '演出完成，岛面、街道、建筑、载具与训练靶均已退场。</p><div class="hero-num">0 / ' +
        island.objects.length +
        '</div><p>仍在场的可破坏物件</p><button id="rebuild" class="row main" data-action="rebuild"><strong>重建星港</strong><span>恢复全部岛屿和载具　↻</span></button>' +
        row(atom ? 'repeatHydro' : 'repeatAtom', '重建并观看' + (atom ? '氢弹' : '原子弹'), '另一场演出') +
        row('viewSea', '看看余波', '收起面板') +
        row('campus', '前往铁大本部', '校园观光');
    }
    $('soft')?.addEventListener('change', (e) => {
      soft = e.target.checked;
      show.state.reduced = soft;
      try {
        localStorage.setItem('starport.soft', soft ? '1' : '0');
      } catch {}
    });
    ($('closePanel').hidden ? body.querySelector('button') : $('closePanel'))?.focus({ preventScroll: true });
  }
  function launch(kind) {
    if (!['home', 'play', 'ruins'].includes(mode)) return;
    sound.unlock();
    releaseKeys();
    closePanel();
    if (mode === 'ruins') island.reset();
    arcade.clearField();
    arcade.setVisible(false);
    gear.update(0, time, rig.pose(), arcade.state, false);
    rig.setVisible(false);
    mode = 'show';
    panel = '';
    modeUI();
    str('showName', kind === 'hydrogen' ? '氢弹 · 极光云冠' : '原子弹 · 琥珀云柱');
    show.start(kind);
    renderer.shadowMap.needsUpdate = true;
    canvas.focus({ preventScroll: true });
  }
  function rebuild() {
    show.reset();
    island.reset();
    rig.setVisible(true);
    rig.reset();
    arcade.setVisible(true);
    arcade.reset(rig.pose());
    mode = 'play';
    closePanel();
    modeUI();
    $('flash').style.opacity = 0;
    renderer.shadowMap.needsUpdate = true;
    notify('星港已重建', '建筑、道路和训练靶已恢复。');
    sound.fx('rebuild');
  }
  function startRound() {
    if (mode === 'home') begin();
    if (mode !== 'play') return;
    closePanel();
    island.reset();
    rig.setMode('foot');
    rig.reset();
    arcade.startChallenge(rig.pose());
    modeUI();
    notify('三轮亮靶挑战', '点击亮靶或按 Z 使用装备。');
    hud();
  }
  async function enterCampus() {
    if (mode === 'show' || mode === 'campus' || campusBusy) return;
    campusBusy = true;
    campusFrom = mode;
    const token = ++campusToken;
    releaseKeys();
    closePanel();
    mode = 'campus';
    modeUI();
    sound.muteScene(true);
    try {
      if (!baseCampus) {
        const raw = Uint8Array.from(atob($('campus-data').textContent.trim()), (c) => c.charCodeAt(0));
        baseCampus = await new Response(
          new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
        ).text();
      }
      if (token !== campusToken || mode !== 'campus') return;
      frame = document.createElement('iframe');
      frame.title = '铁大本部摄影与观光';
      frame.id = 'campusFrame';
      frame.srcdoc = baseCampus;
      $('campusHost').prepend(frame);
      frame.focus();
    } catch (e) {
      leaveCampus();
      notify('校园未加载', e.message);
    } finally {
      campusBusy = false;
    }
  }
  function leaveCampus() {
    if (mode !== 'campus') return;
    campusToken++;
    if (frame) {
      frame.remove();
      frame = null;
    }
    mode = campusFrom;
    campusBusy = false;
    modeUI();
    sound.muteScene(false);
    arcade.setPaused(mode !== 'play');
    if (mode === 'ruins') openPanel('ruins');
    if (mode === 'play') notify('回到星港');
    canvas.focus({ preventScroll: true });
  }
  function action(a) {
    if (a === 'leaveCampus') {
      leaveCampus();
      return;
    }
    if (mode === 'campus') return;
    sound.unlock();
    if (a === 'campus') {
      enterCampus();
      return;
    }
    if (a === 'start') {
      begin();
      return;
    }
    if (a === 'skip') {
      if (mode === 'show') show.finish();
      return;
    }
    if (a === 'repeatAtom' || a === 'repeatHydro') {
      launch(a === 'repeatAtom' ? 'atom' : 'hydrogen');
      return;
    }
    if (a === 'rebuild') {
      rebuild();
      return;
    }
    if (a === 'viewSea') {
      closePanel();
      $('cinema').hidden = false;
      str('showStage', '群岛已清空 · 按 R 重建');
      $('cinema').querySelector('button').textContent = '重建星港　↻';
      return;
    }
    if (a === 'close') {
      if (mode === 'ruins') return;
      closePanel();
      return;
    }
    if (mode === 'show') return;
    if (['specials', 'garage', 'challenge', 'menu', 'help', 'armory'].includes(a)) {
      if (panel === a && mode !== 'ruins') closePanel();
      else openPanel(a);
      return;
    }
    if (a === 'startRound') {
      startRound();
      return;
    }
    if (a === 'endRound') {
      arcade.endChallenge();
      closePanel();
      return;
    }
    if (a === 'sound') {
      sound.toggle();
      openPanel('menu');
      return;
    }
    if (a === 'recover') {
      closePanel();
      rig.reset();
      notify('已回到环岛大道');
    }
  }
  $('cinema')
    .querySelector('button')
    .addEventListener('click', () => {
      if (mode === 'ruins') rebuild();
    });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.dataset.ride) {
      selectRide(btn.dataset.ride);
      return;
    }
    if (btn.dataset.tool) {
      if (mode === 'home') begin();
      if (panel) closePanel();
      selectTool(btn.dataset.tool);
      return;
    }
    if (btn.dataset.show) {
      $('cinema').querySelector('button').textContent = '跳至余波　→';
      launch(btn.dataset.show);
      return;
    }
    if (btn.dataset.action) action(btn.dataset.action);
  });
  $('panels').addEventListener('click', (e) => {
    if (e.target === $('panels') && mode !== 'ruins') closePanel();
  });
  function aimAt(e) {
    if (!e) return rig.getAim();
    const r = canvas.getBoundingClientRect(),
      mouse = new T.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        1 - ((e.clientY - r.top) / r.height) * 2
      ),
      ray = new T.Raycaster();
    ray.setFromCamera(mouse, camera);
    return { origin: ray.ray.origin, direction: ray.ray.direction };
  }
  function shoot(on, aim = null) {
    if (mode !== 'play' || panel) return;
    const item = arcade.state.equipped;
    sound.unlock();
    if (item === 'shield') {
      arcade.guard(on);
      if (on) arcade.fire(aim || rig.getAim(), rig.pose(), true);
      return;
    }
    if (item === 'bow') {
      arcade.fire(aim || rig.getAim(), rig.pose(), on);
      fireHeld = on;
      return;
    }
    if (on) {
      arcade.fire(aim || rig.getAim(), rig.pose());
      shotSince = time;
      fireHeld = true;
      heldAim = aim;
    } else {
      fireHeld = false;
      heldAim = null;
    }
  }
  canvas.onpointerdown = (e) => {
    if (mode !== 'play' || panel) return;
    sound.unlock();
    canvas.focus({ preventScroll: true });
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      start: performance.now(),
      look: false,
      button: e.button,
      type: e.pointerType,
    };
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse' && e.button === 0 && arcade.state.equipped === 'bow') shoot(true, aimAt(e));
  };
  canvas.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId || panel || mode !== 'play') return;
    if (drag.button === 2 || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.look = true;
    if (drag.look) {
      const k = drag.type === 'touch' ? 0.0055 : 0.0043;
      rig.look((e.clientX - drag.lastX) * k, (drag.lastY - e.clientY) * k);
    }
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
  };
  canvas.onpointerup = (e) => {
    const d = drag;
    drag = null;
    if (!d || d.id !== e.pointerId || panel || mode !== 'play') return;
    if (d.button === 0 && d.type === 'mouse' && arcade.state.equipped === 'bow') shoot(false, aimAt(e));
    else if (d.button === 0 && !d.look) {
      shoot(true, aimAt(e));
      shoot(false, aimAt(e));
    } else {
      fireHeld = false;
      heldAim = null;
    }
  };
  canvas.onpointercancel = () => {
    drag = null;
    fireHeld = false;
    arcade.guard(false);
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || mode === 'campus') return;
    const c = e.code;
    if (c === 'Escape') {
      e.preventDefault();
      if (mode === 'show') show.finish();
      else if (mode === 'ruins') openPanel('ruins');
      else if (panel) closePanel();
      else if (mode === 'play') openPanel('menu');
      return;
    }
    if (mode === 'ruins') {
      if (c === 'KeyR') {
        e.preventDefault();
        rebuild();
      }
      return;
    }
    if (panel) {
      if (
        (c === 'KeyV' && panel === 'garage') ||
        (c === 'KeyN' && panel === 'specials') ||
        (c === 'Tab' && panel === 'armory')
      ) {
        e.preventDefault();
        closePanel();
      }
      return;
    }
    if (mode === 'show') return;
    if (mode === 'home') {
      if (c === 'Enter') {
        e.preventDefault();
        begin();
      } else if (c === 'KeyN') action('specials');
      return;
    }
    if (['KeyV', 'KeyN', 'KeyT', 'Tab', 'Slash'].includes(c)) {
      e.preventDefault();
      if (!e.repeat)
        action({ KeyV: 'garage', KeyN: 'specials', KeyT: 'challenge', Tab: 'armory', Slash: 'help' }[c]);
      return;
    }
    if (c === 'KeyF') {
      e.preventDefault();
      if (!e.repeat) {
        rig.cycle();
        modeUI();
        hud();
      }
      return;
    }
    if (/^Digit[1-6]$/.test(c)) {
      e.preventDefault();
      selectTool(arcade.items[Number(c.slice(-1)) - 1].id);
      return;
    }
    if (c === 'KeyX' || c === 'KeyZ') {
      e.preventDefault();
      if (!e.repeat) {
        if (c === 'KeyX') quickGuard(true);
        else shoot(true);
      }
      return;
    }
    if (keysForRig.includes(c)) {
      e.preventDefault();
      keys.add(c);
      sound.unlock();
      rig.key(c, true);
    }
  });
  addEventListener('keyup', (e) => {
    if (mode !== 'play') return;
    keys.delete(e.code);
    rig.key(e.code, false);
    if (e.code === 'KeyX') quickGuard(false);
    if (e.code === 'KeyZ') shoot(false);
  });
  const stick = $('stick');
  let sid = null;
  function moveStick(e) {
    const b = stick.getBoundingClientRect(),
      xx = (e.clientX - b.left - b.width / 2) / (b.width * 0.38),
      yy = (b.top + b.height / 2 - e.clientY) / (b.height * 0.38),
      d = Math.max(1, Math.hypot(xx, yy));
    rig.stick(xx / d, yy / d);
    stick.firstElementChild.style.transform = 'translate(' + (xx / d) * 18 + 'px,' + (-yy / d) * 18 + 'px)';
  }
  stick.onpointerdown = (e) => {
    e.preventDefault();
    sid = e.pointerId;
    sound.unlock();
    stick.setPointerCapture(sid);
    moveStick(e);
  };
  stick.onpointermove = (e) => {
    if (e.pointerId === sid) moveStick(e);
  };
  stick.onlostpointercapture = () => {
    sid = null;
    rig.stick(0, 0);
    stick.firstElementChild.style.transform = '';
  };
  document.querySelectorAll('[data-hold]').forEach((btn) => {
    let held = false;
    const k = btn.dataset.hold;
    btn.onpointerdown = (e) => {
      e.preventDefault();
      if (mode !== 'play' || panel) return;
      btn.setPointerCapture(e.pointerId);
      held = true;
      if (k === 'guard') quickGuard(true);
      else if (k === 'fire') shoot(true);
      else rig.key(k === 'up' ? 'Space' : 'ControlLeft', true);
    };
    btn.onlostpointercapture = () => {
      if (!held) return;
      held = false;
      if (k === 'guard') quickGuard(false);
      else if (k === 'fire') shoot(false);
      else rig.key(k === 'up' ? 'Space' : 'ControlLeft', false);
    };
  });
  function blur() {
    if (mode === 'play' && !panel) openPanel('menu');
    else if (mode === 'show') {
      releaseKeys();
    }
  }
  addEventListener('blur', blur);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) blur();
    last = performance.now();
  });
  const map = $('radar'),
    mapCtx = map.getContext('2d'),
    back = document.createElement('canvas');
  back.width = 338;
  back.height = 230;
  const mapScale = 0.95,
    MX = (x) => 169 + x * mapScale,
    MZ = (z) => 115 + z * mapScale;
  function mapBase() {
    const c = back.getContext('2d');
    c.fillStyle = '#254855';
    c.fillRect(0, 0, 338, 230);
    for (let z = -119; z <= 119; z += 3)
      for (let x = -155; x <= 155; x += 3)
        if (island.groundAt(x, z) > -1) {
          c.fillStyle = '#5e7a75';
          c.fillRect(MX(x), MZ(z), 3, 3);
        }
    c.strokeStyle = '#b3b09a';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(MX(0), MZ(-91));
    c.lineTo(MX(0), MZ(97));
    c.stroke();
    c.strokeStyle = '#cad1b6';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(MX(-92), MZ(-67));
    c.lineTo(MX(-92), MZ(67));
    c.stroke();
  }
  function drawRadar(p) {
    const w = map.clientWidth,
      h = map.clientHeight,
      dpr = Math.min(2, devicePixelRatio || 1);
    if (map.width !== Math.round(w * dpr) || map.height !== Math.round(h * dpr)) {
      map.width = Math.round(w * dpr);
      map.height = Math.round(h * dpr);
    }
    const c = mapCtx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.drawImage(back, 0, 0, w, h);
    const X = (x) => (MX(x) * w) / 338,
      Y = (z) => (MZ(z) * h) / 230;
    c.fillStyle = '#899e8b';
    for (const o of island.objects) {
      if (!o.active || (o.kind !== 'building' && o.kind !== 'tower')) continue;
      const rr = Math.max(1, o.radius * 0.58) * mapScale;
      c.fillRect(X(o.x) - (rr * w) / 338, Y(o.z) - (rr * h) / 230, (rr * 2 * w) / 338, (rr * 1.7 * h) / 230);
    }
    for (const d of arcade.getTargets()) {
      c.beginPath();
      c.arc(X(d.x), Y(d.z), 1.9, 0, Math.PI * 2);
      c.fillStyle = '#ffab85';
      c.fill();
    }
    c.save();
    c.translate(X(p.x), Y(p.z));
    c.rotate(p.yaw);
    c.beginPath();
    c.moveTo(0, -5.5);
    c.lineTo(3.7, 3.8);
    c.lineTo(0, 1.9);
    c.lineTo(-3.7, 3.8);
    c.closePath();
    c.fillStyle = '#dcffe4';
    c.strokeStyle = '#23414a';
    c.lineWidth = 1.1;
    c.fill();
    c.stroke();
    c.restore();
    c.fillStyle = '#fff4d8';
    c.font = 'bold 9px sans-serif';
    c.fillText('N ↑', 4, 10);
  }
  mapBase();
  function hud() {
    if (mode !== 'play') return;
    const p = rig.pose(),
      s = arcade.state,
      c = s.challenge,
      item = arcade.items.find((t) => t.id === s.equipped),
      d = arcade.getLock(rig.getAim(), p);
    str('score', String(Math.round(s.score)).padStart(4, '0'));
    str('combo', s.combo > 1 ? '×' + s.combo + ' 连击' : '');
    const loc =
      p.x < -62
        ? '西侧飞行场'
        : p.x > 58
          ? '东岸货港'
          : p.z > 40
            ? '南湾大道'
            : p.z < -35
              ? '北港街区'
              : '环岛中庭';
    str('district', loc);
    str('vehicleType', MODES[p.mode][1]);
    str('velocity', String(Math.round(Math.abs(p.speed) * 3.6)).padStart(3, '0'));
    str('altitude', p.mode === 'plane' ? '高度 ' + Math.round(p.y) + ' m' : '');
    $('upBtn').hidden = $('downBtn').hidden = p.mode !== 'plane';
    const alive = island.objects.reduce((n, o) => n + Number(o.active), 0);
    str('taskKind', c ? '亮靶挑战' : '自由沙盒');
    str('taskNo', c ? c.round + ' / 3' : '');
    str(
      'taskTitle',
      c
        ? c.phase === 'countdown'
          ? '训练准备'
          : c.phase === 'between'
            ? '准备下一轮'
            : c.phase === 'won'
              ? '全部完成'
              : c.phase === 'lost'
                ? '挑战结束'
                : c.name || '熄灭亮靶'
        : loc
    );
    str(
      'taskText',
      c
        ? '亮靶 ' +
            c.hits +
            ' / ' +
            c.goal +
            '　·　护罩 ' +
            Math.round(c.hp) +
            '　·　' +
            Math.ceil(c.remaining || 0) +
            ' 秒'
        : p.mode === 'plane'
          ? 'W/S 油门 · A/D 转弯 · 空格上升 · Ctrl 下降'
          : p.mode === 'car'
            ? 'W/S 加减速 · A/D 转向 · 空格手刹'
            : p.mode === 'bike'
              ? 'W 前进 · A/D 转向 · Shift 加速'
              : '点击悬浮靶使用道具，按住 X 举盾。'
    );
    $('taskBar').hidden = !c;
    $('taskBar').firstElementChild.style.width = c ? clamp(c.hp, 0, 100) + '%' : '0';
    $('toolInfo').firstElementChild.textContent = item?.name || '';
    $('toolInfo').lastElementChild.textContent = s.guarding
      ? '举盾中'
      : s.charge > 0
        ? '蓄光 ' + Math.round(s.charge * 100) + '%'
        : s.cooldown > 0.15
          ? '冷却 ' + s.cooldown.toFixed(1) + ' s'
          : '点击 / Z 使用';
    const en = document.querySelector('.energy');
    en.querySelector('b').style.width = s.energy + '%';
    en.querySelector('span').textContent = Math.round(s.energy);
    $('aim').classList.toggle('lock', !!d);
    $('lock').hidden = !d;
    if (d) str('lock', d.name + '　' + Math.ceil(d.hp) + ' / ' + d.maxHp);
    $('garage').title = alive + ' / ' + island.objects.length + ' 个岛上物件在场';
    drawRadar(p);
    root.dataset.vehicle = p.mode;
    root.dataset.tool = s.equipped;
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  modeUI();
  function preview() {
    const a = -0.24 + Math.sin(previewTime * 0.078) * 0.14;
    camera.fov = camera.aspect < 0.78 ? 62 : 51;
    camera.near = 0.24;
    camera.updateProjectionMatrix();
    camera.position.set(
      33 + Math.sin(a) * 92,
      27 + Math.sin(previewTime * 0.09) * 1.2,
      102 + Math.cos(a) * 13
    );
    camera.lookAt(-13, 12, -10);
  }
  function tick(now) {
    requestAnimationFrame(tick);
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    if (document.hidden || mode === 'campus') return;
    const dt = Math.min(0.1, Math.max(0, raw));
    if (!panel || mode === 'ruins') {
      time += dt;
      if (mode === 'home') {
        previewTime += dt;
        preview();
        island.update(dt, time);
      } else if (mode === 'play') {
        rig.update(dt, time);
        island.update(dt, time);
        arcade.update(dt, time, rig.pose());
        gear.update(dt, time, rig.pose(), arcade.state, true);
        if (
          fireHeld &&
          arcade.state.equipped !== 'bow' &&
          arcade.state.equipped !== 'shield' &&
          time - shotSince > 0.1
        ) {
          shotSince = time;
          arcade.fire(heldAim || rig.getAim(), rig.pose());
        }
      } else if (mode === 'show') {
        island.update(dt, time);
        show.update(dt);
      } else if (mode === 'ruins') island.update(dt, time);
      renderer.render(scene, camera);
      if (mode === 'play' && now - uiAt > 80) {
        uiAt = now;
        hud();
      }
    }
    sound.update(rig.pose(), mode === 'play' && !panel, mode === 'show' || mode === 'ruins');
    if (noticeTill && now > noticeTill) {
      $('notice').classList.remove('on');
      noticeTill = 0;
    }
    if (mode === 'play' && !panel && raw > 0.054 && ++slow > 70 && scale > 0.78 && now - lastScale > 3000) {
      lastScale = now;
      slow = 0;
      scale = Math.max(0.76, scale - 0.15);
      resize();
    } else if (raw < 0.026) slow = Math.max(0, slow - 1);
  }
  if (location.hash === '#inspect')
    Object.defineProperty(window, 'starportStatus', {
      value: () => {
        camera.updateMatrixWorld();
        const p = rig.pose(),
          a = arcade.state;
        return {
          mode,
          panel,
          vehicle: p.mode,
          pose: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, speed: p.speed, grounded: p.grounded },
          equipped: a.equipped,
          guarding: a.guarding,
          charge: a.charge,
          energy: a.energy,
          score: a.score,
          combo: a.combo,
          challenge: a.challenge ? { ...a.challenge } : null,
          targets: arcade.getTargets().map((o) => {
            const q = new T.Vector3(o.x, o.y, o.z).project(camera);
            return { ...o, ndc: [q.x, q.y, q.z] };
          }),
          projectiles: a.projectiles,
          cinematic: { ...show.state },
          sceneCount: island.objects.filter((o) => o.active).length,
          total: island.objects.length,
          landProbe: island.groundAt(0, 55),
          render: { ...renderer.info.render },
          lock: arcade.getLock(rig.getAim(), p),
        };
      },
    });
  preview();
  rig.setVisible(false);
  arcade.setVisible(false);
  renderer.render(scene, camera);
  $('loader').hidden = true;
  requestAnimationFrame(tick);
}
init().catch((e) => {
  console.error(e);
  $('loader').hidden = false;
  str('loadNote', '请使用启用硬件加速的新版 Edge 或 Chrome。' + e.message);
});
