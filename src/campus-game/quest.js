import { createNavigation } from './nav.js';

const SAVE_KEY = 'stdu.light-notebook.progress.v1';
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pt = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const XY = (p) => [p.x, p.y];
const isIndoor = (p) => p?.mode === 'indoor';
const uid = (p) => p?.buildingUid || p?.bid || '';
const stamp = () => new Date().toISOString();

function catalog(model) {
  const site = model.site || [],
    bs = model.buildings || [];
  const feature = (name, fallback) =>
    site.find((s) => s.name === name && Array.isArray(s.coords) && Number.isFinite(s.coords[0]))?.coords ||
    fallback;
  const gate = feature('校南门', [-138.34, -221.55]),
    clock = feature('沁园世纪钟', [-144.73, -70.86]);
  const arch = bs.find((b) => b.name === '春晖楼'),
    library = bs.find((b) => b.name === '图书馆');
  const passage = arch?.throughPortal?.pathEndpoints || [
    [198.01, -213.53],
    [202.5, -190.21],
  ];
  const archAt = [(passage[0][0] + passage[1][0]) / 2, (passage[0][1] + passage[1][1]) / 2];
  const shelves = (library?.furniture || []).filter((o) => o.floor === 0 && o.kind === 'shelf');
  // This room/stand was walked in the released campus build. Keep the target on the actual shelf mesh.
  const shelf = shelves
    .slice()
    .sort((a, b) => distance([a.x, a.y], [-141.386, -16.441]) - distance([b.x, b.y], [-141.386, -16.441]))[0];
  const shelfAt = shelf ? [shelf.x, shelf.y] : [-141.386, -16.441];
  const face = shelf?.angle || 0;
  const standShelf = [shelfAt[0] - Math.sin(face) * 3.65, shelfAt[1] + Math.cos(face) * 3.65];
  return {
    library,
    shots: [
      {
        id: 'gate',
        title: '校名入镜',
        place: '校南门',
        name: '校南门门楣',
        detail: '在门前退开几步，把校名所在的横梁放进画框。',
        caption: '第一张留给出发的地方。',
        aim: gate,
        stand: [gate[0] - 2.8, gate[1] - 18],
        height: 6.28,
        range: [5, 35],
        ideal: 18,
      },
      {
        id: 'clock',
        title: '看见指针',
        place: '沁园世纪钟',
        name: '沁园世纪钟钟盘',
        detail: '沿园路走到世纪钟旁，稍稍抬起镜头，拍下钟盘。',
        caption: '绕过树影，抬头看一眼时间。',
        aim: clock,
        stand: [clock[0] - 2.6, clock[1] - 13.5],
        height: 10.11,
        range: [4.5, 30],
        ideal: 15,
      },
      {
        id: 'library',
        title: '书脊之间',
        place: '图书馆一层',
        name: '一层阅览室书架',
        detail: '进入图书馆一层。站在书架开放的一侧，拍下彩色书脊。',
        caption: '从室外的脚步声，走到书架之间。',
        aim: shelfAt,
        stand: standShelf,
        height: 1.06,
        range: [1.3, 8.7],
        ideal: 4.2,
        uid: library?.uid || 'B082',
        floor: 0,
        front: [-Math.sin(face), Math.cos(face)],
      },
      {
        id: 'arch',
        title: '门廊里的天光',
        place: '春晖楼',
        name: '春晖楼贯通门廊',
        detail: '来到两翼之间的门廊前，拍下柱间透出的天光。',
        caption: '最后一页，留给门廊尽头的天空。',
        aim: archAt,
        stand: [passage[1][0] + 3.3, passage[1][1] + 16.8],
        height: 6.45,
        range: [5.3, 49],
        ideal: 26,
      },
    ],
  };
}
function loadProgress(shots) {
  let s = {};
  try {
    s = JSON.parse(globalThis.localStorage?.getItem(SAVE_KEY) || '{}') || {};
  } catch (_) {}
  const photos = [];
  for (const shot of shots) {
    const found = (Array.isArray(s.photos) ? s.photos : []).find(
      (p) => p?.id === shot.id && Number.isFinite(p.score) && p.score >= 0 && p.score <= 100
    );
    if (!found) break;
    photos.push({
      id: shot.id,
      title: shot.title,
      place: shot.place,
      score: Math.round(found.score),
      capturedAt: typeof found.capturedAt === 'string' ? found.capturedAt : null,
      pose: pt(found.pose)
        ? {
            x: found.pose.x,
            y: found.pose.y,
            yaw: found.pose.yaw || 0,
            buildingUid: found.pose.buildingUid || '',
            floor: found.pose.floor || 0,
          }
        : null,
    });
  }
  return { photos, raceBest: Number.isFinite(s.raceBest) && s.raceBest > 0 ? s.raceBest : null };
}

// Gate centres are surveyed road vertices (彩虹路 → 京九道 → 夏鑫路 → 青藏路 → 彩虹路).
const raceCourse = [
  { at: [-69.84, -182.73], name: '彩虹路转角', detail: '沿彩虹路向东，路口左转进京九道。' },
  { at: [-44.87, -54.78], name: '京九道转角', detail: '向北直行，到沁园北侧的十字路口左转。' },
  { at: [-163.71, -31.93], name: '沁园北侧', detail: '沿沁园北侧向西骑，到青藏路口左转。' },
  { at: [-185.19, -160.42], name: '青藏路南口', detail: '沿青藏路向南，左转回彩虹路。' },
  { at: [-128.75, -171.34], name: '南门冲线', detail: '沿彩虹路向东，通过南门内的终点。' },
];
const startAt = { x: -121.8, y: -172.68, yaw: Math.atan2(51.96, -10.05) },
  raceLimit = 105;

export function createQuest(T, model, events = () => {}) {
  const { shots, library } = catalog(model),
    stored = loadProgress(shots),
    nav = createNavigation(model),
    ids = new Map((model.buildings || []).map((b) => [b.uid, b]));
  const state = {
    stage: stored.photos.length,
    completed: stored.photos.length === shots.length,
    photos: stored.photos,
    cameraOn: false,
    race: null,
    raceBest: stored.raceBest,
    retakeId: null,
  };
  const ray = new T.Vector3(),
    studio = new Map(shots.map((s) => [s.id, s]));
  let lastPose = null,
    previousRacePoint = null,
    waitMove = false;
  const emit = (type, payload) => {
    if (typeof events === 'function') events(type, payload);
  };
  function persist() {
    try {
      globalThis.localStorage?.setItem(
        SAVE_KEY,
        JSON.stringify({ photos: state.photos, raceBest: state.raceBest })
      );
    } catch (_) {
      /* Current session remains playable. */
    }
  }
  const current = () => (state.retakeId ? studio.get(state.retakeId) : shots[state.stage] || null);
  const doorStand = (b) => {
    const d = b.door,
      i = b.inside || b.center || d,
      dx = d[0] - i[0],
      dy = d[1] - i[1],
      l = Math.hypot(dx, dy) || 1;
    return [d[0] + (dx / l) * 1.65, d[1] + (dy / l) * 1.65];
  };
  function item(id, name, kind, xy, height, detail, stand = xy, extra = {}) {
    return {
      id,
      name,
      title: name,
      kind,
      x: xy[0],
      y: xy[1],
      height,
      z: height,
      detail,
      stand: { x: stand[0], y: stand[1] },
      radius: extra.radius ?? 2.7,
      ...extra,
    };
  }
  function exitTarget(p) {
    const b = ids.get(uid(p));
    if (!b?.door) return null;
    const xy = (p.floor || 0) !== 0 ? b.floorLifts?.[String(p.floor)] || b.lift || b.inside : b.inside;
    return item(
      'exit-' + b.uid,
      p.floor || 0 ? '返回一层' : '回到校园',
      'exit',
      xy,
      1.3,
      '从楼内返回室外，继续沿校园路线前往取景点。',
      xy,
      { buildingUid: b.uid, action: 'exit' }
    );
  }
  function target(pose = lastPose) {
    const r = state.race;
    if (r) {
      const g = raceCourse[r.index];
      return item('race-' + (r.index + 1), g.name, 'gate', g.at, 1.3, g.detail, g.at, {
        index: r.index,
        total: r.total,
        radius: 8.5,
      });
    }
    const shot = current();
    if (!shot) return null;
    if (shot.uid) {
      const b = library;
      if (isIndoor(pose) && uid(pose) !== shot.uid) return exitTarget(pose);
      if (!isIndoor(pose) || pose.zone === '外侧') {
        if (!b) return null;
        return item(
          'entry-' + shot.id,
          '图书馆入口',
          'entry',
          b.door,
          1.6,
          isIndoor(pose) ? '按前进穿过门洞，进入图书馆。' : '到图书馆门前下车，进入一层阅览室。',
          isIndoor(pose) ? b.inside : doorStand(b),
          { buildingUid: b.uid, shotId: shot.id, action: 'enter' }
        );
      }
      if ((pose.floor || 0) !== shot.floor) {
        const xy = b.floorLifts?.[String(pose.floor)] || b.lift || b.inside;
        return item('floor-library', '返回图书馆一层', 'entry', xy, 1.45, '把楼层切到1F，再去阅览室。', xy, {
          buildingUid: b.uid,
          action: 'floor',
          floor: 0,
        });
      }
    } else if (isIndoor(pose)) return exitTarget(pose);
    return item(shot.id, shot.name, 'photo', shot.aim, shot.height, shot.detail, shot.stand, {
      title: shot.title,
      place: shot.place,
      caption: shot.caption,
      buildingUid: shot.uid || '',
      radius: shot.range[1],
      range: shot.range,
      ideal: shot.ideal,
    });
  }
  function frame(pose = lastPose, cam) {
    const shot = current(),
      t = target(pose);
    const answer = {
      ok: false,
      reason: '',
      score: 0,
      center: null,
      distance: null,
      range: shot?.range || [0, 0],
      title: shot?.title || '',
      id: shot?.id || '',
      target: t,
    };
    if (state.race) {
      answer.reason = '先完成计时赛或退出挑战，再继续取景。';
      return answer;
    }
    if (!shot) {
      answer.reason = '四张照片已收入相簿。';
      return answer;
    }
    if (!pt(pose) || !t) {
      answer.reason = '进入校园后开始取景。';
      return answer;
    }
    if (t.kind !== 'photo') {
      answer.reason = t.detail;
      return answer;
    }
    const player = XY(pose),
      d = distance(player, shot.aim);
    answer.distance = d;
    if (cam) {
      cam.updateMatrixWorld?.();
      ray.set(t.x, t.height, -t.y).project(cam);
      if ([ray.x, ray.y, ray.z].every(Number.isFinite)) answer.center = [ray.x, ray.y];
    }
    if (!state.cameraOn) {
      answer.reason = '举起相机开始取景。';
      return answer;
    }
    if (d > shot.range[1]) {
      answer.reason = '离主体还远，沿引导线再靠近一些。';
      return answer;
    }
    if (d < shot.range[0]) {
      answer.reason = '距离太近，向后退几步。';
      return answer;
    }
    if (shot.front) {
      const fx = player[0] - t.x,
        fy = player[1] - t.y;
      if ((fx * shot.front[0] + fy * shot.front[1]) / Math.max(0.01, d) < 0.15) {
        answer.reason = '绕到书架开放的一侧，让书脊入镜。';
        return answer;
      }
    }
    const clear = shot.uid
      ? nav.floorGraph(shot.uid, 0)?.viewLine(player, shot.aim)
      : nav.exteriorSight(player, shot.aim);
    if (!clear) {
      answer.reason = '主体被墙挡住了，沿引导线换个位置。';
      return answer;
    }
    if (!cam || !answer.center || ray.z <= -1 || ray.z >= 1) {
      answer.reason = '转动镜头，让主体进入画面。';
      return answer;
    }
    const [sx, sy] = answer.center;
    if (Math.abs(sx) > 0.8 || Math.abs(sy) > 0.78) {
      answer.reason =
        Math.abs(sx) > 0.8
          ? sx > 0
            ? '镜头向右转一点。'
            : '镜头向左转一点。'
          : sy > 0
            ? '镜头再抬高一点。'
            : '镜头再压低一点。';
      return answer;
    }
    const centering = clamp(1 - Math.hypot(sx / 0.94, (sy - 0.025) / 0.91), 0, 1);
    const rangeFit = clamp(1 - Math.abs(Math.log(d / shot.ideal)) / 1.65, 0, 1);
    answer.score = clamp(Math.round(55 + 28 * centering + 17 * rangeFit), 55, 100);
    answer.ok = true;
    answer.reason = answer.score >= 90 ? '构图很好，可以按下快门。' : '主体已入镜，可以拍摄。';
    return answer;
  }
  function shutter(pose = lastPose, cam) {
    const f = frame(pose, cam);
    if (!f.ok) {
      emit('shutter', { ok: false, reason: f.reason });
      return { ...f, photo: null, completed: state.completed };
    }
    const shot = studio.get(f.id),
      existing = state.photos.find((p) => p.id === shot.id),
      retake = !!existing;
    if (retake && f.score < existing.score) {
      state.retakeId = null;
      return {
        ...f,
        ok: false,
        reason: '原照片评分更高，已保留原片。',
        photo: existing,
        completed: state.completed,
      };
    }
    const photo = {
      id: shot.id,
      title: shot.title,
      place: shot.place,
      score: f.score,
      capturedAt: stamp(),
      pose: { x: pose.x, y: pose.y, yaw: pose.yaw || 0, floor: pose.floor || 0, buildingUid: uid(pose) },
    };
    if (existing) state.photos[state.photos.indexOf(existing)] = photo;
    else state.photos.push(photo);
    state.retakeId = null;
    const firstComplete = !state.completed && state.photos.length === shots.length;
    state.stage = state.photos.length;
    state.completed = state.stage === shots.length;
    persist();
    emit('photo', { ...photo, retake, stage: state.stage, total: shots.length });
    if (firstComplete)
      emit('complete', {
        total: shots.length,
        average: Math.round(state.photos.reduce((n, p) => n + p.score, 0) / shots.length),
        photos: state.photos.slice(),
      });
    return {
      ...f,
      reason: retake ? '相簿已换上新照片。' : '已收入相簿。',
      photo,
      completed: state.completed,
    };
  }
  function setCamera(on) {
    state.cameraOn = !!on && !state.race;
    return state.cameraOn;
  }
  function retake(id) {
    if (state.race || !state.photos.some((p) => p.id === id)) return false;
    state.retakeId = id;
    return true;
  }
  function startRace() {
    state.cameraOn = false;
    state.retakeId = null;
    waitMove = false;
    previousRacePoint = null;
    state.race = {
      phase: 'countdown',
      countdown: 3,
      remaining: raceLimit,
      elapsed: 0,
      index: 0,
      total: raceCourse.length,
      duration: raceLimit,
      best: state.raceBest,
    };
    const payload = { spawn: { ...startAt }, duration: raceLimit, total: raceCourse.length };
    emit('race', { phase: 'start', ...payload });
    return payload;
  }
  function endRace(phase, reason = '') {
    const r = state.race;
    if (!r) return false;
    state.race = null;
    previousRacePoint = null;
    waitMove = false;
    const time = Math.round(r.elapsed * 100) / 100,
      record = phase === 'finish' && (state.raceBest === null || time < state.raceBest);
    if (record) {
      state.raceBest = time;
      persist();
    }
    emit('race', {
      phase,
      reason,
      time,
      elapsed: time,
      best: state.raceBest,
      record,
      passed: r.index,
      total: r.total,
    });
    return true;
  }
  function update(dt, pose, cam) {
    if (pt(pose)) lastPose = pose;
    const r = state.race;
    if (!r || !pt(pose) || pose.paused || !(dt > 0) || !Number.isFinite(dt)) return;
    const p = XY(pose);
    if (r.phase === 'countdown') {
      if (pose.mode !== 'bike' || distance(p, [startAt.x, startAt.y]) > 9) {
        r.countdown = 3;
        if (!waitMove) {
          waitMove = true;
          emit('race', { phase: 'align', reason: '骑上车并回到起点，三秒后发车。' });
        }
        return;
      }
      waitMove = false;
      r.countdown = Math.max(0, r.countdown - dt);
      previousRacePoint = p;
      if (r.countdown > 0) return;
      r.phase = 'running';
      emit('race', { phase: 'go', total: r.total });
      return;
    }
    if (pose.mode !== 'bike') {
      endRace('cancel', '已离开骑行，挑战结束。');
      return;
    }
    const moved = previousRacePoint ? distance(previousRacePoint, p) : 0;
    if (moved > Math.max(18, dt * 42 + 4)) {
      endRace('cancel', '位置发生跳转，本次计时结束。');
      return;
    }
    r.elapsed += dt;
    r.remaining = Math.max(0, r.duration - r.elapsed);
    if (r.remaining <= 0) {
      endRace('timeout', '计时结束，取景进度已保留。');
      return;
    }
    const g = raceCourse[r.index],
      last = previousRacePoint || p,
      dx = p[0] - last[0],
      dy = p[1] - last[1];
    const u = clamp(((g.at[0] - last[0]) * dx + (g.at[1] - last[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    previousRacePoint = p;
    if (Math.hypot(g.at[0] - last[0] - u * dx, g.at[1] - last[1] - u * dy) <= 8.5) {
      r.index++;
      if (r.index >= r.total) {
        endRace('finish');
        return;
      }
      emit('race', {
        phase: 'gate',
        passed: r.index,
        total: r.total,
        name: g.name,
        next: raceCourse[r.index].name,
      });
    }
  }
  function route(pose = lastPose, overrideTarget = null) {
    if (!pt(pose)) return { points: [], distance: 0, reachable: false, destination: null };
    let t = overrideTarget || target(pose);
    if (!t) return { points: [], distance: 0, reachable: false, destination: null };
    if (overrideTarget?.door || (overrideTarget?.uid && !pt(overrideTarget))) {
      const b = ids.get(overrideTarget.uid) || overrideTarget;
      if (!b.door) return { points: [], distance: 0, reachable: false, destination: null };
      t = isIndoor(pose)
        ? exitTarget(pose)
        : item(b.uid, b.name, 'entry', b.door, 1.4, '前往建筑入口。', doorStand(b), { buildingUid: b.uid });
    } else if (
      overrideTarget &&
      isIndoor(pose) &&
      overrideTarget.kind !== 'exit' &&
      overrideTarget.buildingUid !== uid(pose)
    )
      t = exitTarget(pose);
    if (!t) return { points: [], distance: 0, reachable: false, destination: null };
    const dest = t.stand || t;
    const b = ids.get(uid(pose));
    let points = [];
    if (isIndoor(pose) && pose.zone === '外侧' && t.kind === 'entry' && b) {
      points = [XY(pose), b.door, b.inside];
    } else {
      const scope = isIndoor(pose) && b ? { uid: b.uid, floor: pose.floor || 0 } : 'outdoor';
      points = nav.route(XY(pose), XY(dest), scope);
    }
    const length = points.reduce((n, p, i) => n + (i ? distance(p, points[i - 1]) : 0), 0);
    return {
      points,
      distance: length,
      reachable: points.length > 0,
      destination: { x: dest.x, y: dest.y, name: t.name, id: t.id, kind: t.kind },
    };
  }
  return {
    state,
    shots,
    course: raceCourse,
    update,
    target,
    frame,
    shutter,
    setCamera,
    retake,
    cancelRetake() {
      state.retakeId = null;
    },
    route,
    startRace,
    cancelRace() {
      return endRace('cancel', '已退出计时赛，取景进度已保留。');
    },
  };
}
