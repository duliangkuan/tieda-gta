// Vehicle sightseeing for the original campus. Its scene/controller only handles travel.
import { makeCar, makePlane } from '../starport/rig.js';
import { createRoamer } from '../campus/roam.js';
const cap = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (a, b, t) => a + (b - a) * (1 - Math.exp(-t));
function contains(r, x, y) {
  let v = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i],
      b = r[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) v = !v;
  }
  return v;
}
export function scenicTravel(T, scene, model, camera, hooks, base) {
  const group = new T.Group();
  group.visible = false;
  scene.add(group);
  const hero = scene.getObjectByName('校园通行角色'),
    dummy = new T.PerspectiveCamera();
  const roam = createRoamer({
    camera: dummy,
    buildings: model.buildings,
    site: model.site,
    bounds: model.bounds,
    boundary: model.extentRings,
  });
  const buildings = model.buildings.map((b) => {
    const rs = b.groundSolidParts || [b.rings];
    return {
      h: b.height,
      rs,
      box: [
        Math.min(...b.rings[0].map((p) => p[0])),
        Math.min(...b.rings[0].map((p) => p[1])),
        Math.max(...b.rings[0].map((p) => p[0])),
        Math.max(...b.rings[0].map((p) => p[1])),
      ],
    };
  });
  let car,
    plane,
    kind = '',
    paused = false,
    photo = false,
    x = 0,
    y = 0,
    z = 0,
    yaw = 0,
    speed = 0,
    roll = 0,
    pitch = 0,
    steer = 0,
    orbit = 0,
    tilt = 0,
    side = 0,
    forward = 0,
    snap = false;
  const keys = new Set(),
    goal = new T.Vector3(),
    focus = new T.Vector3(),
    reticle = new T.Vector3();
  function roof(px, py) {
    let top = 0;
    for (const b of buildings) {
      if (px < b.box[0] - 2 || py < b.box[1] - 2 || px > b.box[2] + 2 || py > b.box[3] + 2) continue;
      if (b.rs.some((rs) => contains(rs[0], px, py) && !rs.slice(1).some((r) => contains(r, px, py))))
        top = Math.max(top, b.h);
    }
    return top;
  }
  const still = () => {
    keys.clear();
    side = forward = 0;
  };
  function leave() {
    if (!kind) return false;
    const a = kind === 'car' ? roam.pose() : { x, y, yaw };
    if (kind === 'car') roam.end();
    const fallback = model.start;
    kind = '';
    photo = false;
    group.visible = false;
    still();
    const ok = base.start([a.x, a.y], a.yaw);
    if (!ok) base.start([fallback.x, fallback.y], fallback.yaw);
    base.pause(paused);
    hooks.onMode?.();
    return true;
  }
  function activate(next) {
    if (next === kind) return true;
    if (base.pose.bid) return false;
    if (kind) leave();
    const p = base.pose;
    if (!roam.begin([p.x, p.y], p.yaw)) return false;
    const start = roam.pose();
    x = start.x;
    y = start.y;
    yaw = p.yaw;
    z = next === 'plane' ? Math.max(27, roof(x, y) + 14) : 0.08;
    speed = next === 'plane' ? 19 : 0;
    roll = pitch = steer = orbit = tilt = 0;
    still();
    kind = next;
    paused = false;
    group.visible = true;
    snap = true;
    if (!car) {
      car = makeCar(T);
      plane = makePlane(T);
      group.add(car, plane);
    }
    car.visible = next === 'car';
    plane.visible = !car.visible;
    if (next === 'plane') roam.end();
    base.pause(true);
    if (hero) hero.visible = false;
    update(0, 0);
    hooks.onMode?.();
    return true;
  }
  function update(dt, t) {
    if (!kind) return base.update(dt, t);
    if (paused) return;
    dt = cap(dt, 0, 0.1);
    if (photo) {
      const turn = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft')),
        up = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
      orbit += turn * dt * 1.1;
      tilt = cap(tilt + up * dt * 0.9, -1.26, 1.15);
      camera.position.set(x, z + (kind === 'plane' ? 1.2 : 1.35), -y);
      camera.rotation.set(tilt, -yaw - orbit, 0, 'YXZ');
      return;
    }
    const f = cap(
        forward +
          Number(keys.has('KeyW') || keys.has('ArrowUp')) -
          Number(keys.has('KeyS') || keys.has('ArrowDown')),
        -1,
        1
      ),
      turn = cap(
        side +
          Number(keys.has('KeyD') || keys.has('ArrowRight')) -
          Number(keys.has('KeyA') || keys.has('ArrowLeft')),
        -1,
        1
      );
    steer = ease(steer, turn, dt * 5);
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (kind === 'car') {
      speed += dt * (f > 0 ? (fast ? 9 : 6.4) : f < 0 ? (speed > 0 ? -13 : -4.2) : 0);
      if (!f) speed *= Math.exp(-dt * 0.48);
      if (keys.has('Space')) speed *= Math.exp(-dt * 4);
      speed = cap(speed, -4.0, fast ? 22 : 15);
      const da =
        steer * Math.sign(speed) * Math.min(1, Math.abs(speed) / 3) * dt * (1.4 - Math.abs(speed) * 0.019);
      yaw += da;
      roam.steer(da, 0);
      const ox = x,
        oy = y,
        seg = Math.max(1, Math.ceil((Math.abs(speed) * dt) / 0.23));
      for (let i = 0; i < seg; i++) {
        const h = (speed * dt) / seg,
          dx = Math.sin(yaw),
          dy = Math.cos(yaw),
          lx = x + dx * (h + Math.sign(h) * 1.65),
          ly = y + dy * (h + Math.sign(h) * 1.65);
        if (h && [0, -0.8, 0.8].some((s) => roof(lx + dy * s, ly - dx * s) > 1.6)) {
          speed = 0;
          break;
        }
        roam.setStick(0, Math.sign(h));
        roam.update(Math.abs(h) / 3.75);
        const p = roam.pose();
        x = p.x;
        y = p.y;
      }
      if (Math.abs(speed) > 2 && dt && Math.hypot(x - ox, y - oy) < Math.abs(speed) * dt * 0.24)
        speed *= 0.68;
      car.position.set(x, 0.11, -y);
      car.rotation.set(0, -yaw, -steer * cap(speed / 16, -0.5, 1) * 0.037, 'YXZ');
      car.userData.animate?.(dt, { speed, steer, turn: steer, time: t, brake: f < 0 || keys.has('Space') });
    } else {
      const climb =
        Number(keys.has('Space') || keys.has('KeyE')) -
        Number(keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ'));
      speed = cap(speed + f * dt * 7, 10, fast ? 48 : 36);
      yaw += steer * dt * 0.76;
      roll = ease(roll, -steer * 0.47, dt * 3);
      pitch = ease(pitch, climb * 0.29, dt * 3);
      x += Math.sin(yaw) * speed * dt;
      y += Math.cos(yaw) * speed * dt;
      const b = model.bounds;
      if (x < b[0] - 30 || x > b[2] + 30 || y < b[1] - 30 || y > b[3] + 30) {
        x = cap(x, b[0] - 29, b[2] + 29);
        y = cap(y, b[1] - 29, b[3] + 29);
        yaw = Math.atan2((b[0] + b[2]) / 2 - x, (b[1] + b[3]) / 2 - y);
      }
      z = cap(
        z + climb * dt * 11,
        Math.max(15, roof(x, y) + 10, roof(x + Math.sin(yaw) * 10, y + Math.cos(yaw) * 10) + 10),
        175
      );
      plane.position.set(x, z, -y);
      plane.rotation.set(pitch, -yaw, roll, 'YXZ');
      plane.userData.animate?.(dt, { speed, steer, turn: steer, time: t, flying: true, throttle: 0.75 });
    }
    if (Math.abs(speed) > 1) orbit *= Math.exp(-dt * 0.72);
    const half = yaw + orbit,
      d = kind === 'plane' ? 13.4 : 7.7,
      e = kind === 'plane' ? 4.3 : 3.2;
    goal.set(x - Math.sin(half) * d, z + e + tilt * d * 0.45, -y + Math.cos(half) * d);
    if (kind === 'car' && roof(goal.x, -goal.z) > 1)
      goal.set(x - Math.sin(half) * 2.5, 3.25, -y + Math.cos(half) * 2.5);
    focus.set(x + Math.sin(half) * 3.5, z + (kind === 'car' ? 0.95 : 0.45), -y - Math.cos(half) * 3.5);
    const k = snap ? 1 : 1 - Math.exp(-dt * 9);
    camera.position.lerp(goal, k);
    reticle.lerp(focus, k);
    camera.lookAt(reticle);
    snap = false;
  }
  return {
    start(at, h) {
      leave();
      return base.start(at, h);
    },
    pause(v) {
      paused = !!v;
      still();
      base.pause(kind ? true : v);
    },
    update,
    key(c, down) {
      if (!kind) return base.key(c, down);
      if (!down) keys.delete(c);
      else if (!paused) keys.add(c);
      return true;
    },
    stick(a, b) {
      if (!kind) return base.stick(a, b);
      side = a;
      forward = b;
    },
    look(a, b) {
      if (!kind) return base.look(a, b);
      orbit += a;
      tilt = cap(tilt + b, photo ? -1.26 : -0.75, 1.1);
    },
    visit(b) {
      leave();
      return base.visit(b);
    },
    action(a) {
      if (a === 'car' || a === 'plane') return activate(a);
      if (a === 'onFoot') return leave();
      if (!kind) return base.action(a);
      if (a === 'bike') {
        leave();
        return base.action('bike');
      }
      if (a === 'exit' || a === 'enter') {
        leave();
        return true;
      }
      if (a === 'photoOn' || a === 'photoOff') {
        photo = a === 'photoOn';
        group.visible = !photo;
        still();
        snap = true;
        update(0, 0);
        return true;
      }
      return false;
    },
    get scenic() {
      return kind;
    },
    get pose() {
      return !kind
        ? base.pose
        : {
            x,
            y,
            yaw,
            pitch,
            floor: 0,
            bid: null,
            zone: 'outdoor',
            inside: false,
            indoorZone: null,
            speed: Math.abs(speed),
            bike: false,
            third: true,
            nearby: null,
            campusVehicle: kind,
            altitude: z,
          };
    },
  };
}
