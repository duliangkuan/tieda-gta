import assert from 'node:assert/strict';

import { createRig, makeCar, makePlane } from '../src/starport/rig.js';
import * as T from 'three';
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(58, 16 / 9, 0.1, 1000);
const world = {
  bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
  spawn: { x: 0, z: 65, yaw: 0 },
  groundAt: (x, z) => (Math.abs(x) > 88 || Math.abs(z) > 88 ? -0.7 : 0),
  blocked: (x, z, r) => Math.abs(x - 9) < 3 + r && Math.abs(z - 22) < 4 + r,
  obstacleTop(x, z, r) {
    return this.blocked(x, z, r) ? 12 : this.groundAt(x, z);
  },
};
const events = [],
  rig = createRig(T, scene, camera, world, { onMode: (m) => events.push(m) });
let now = 0;
const tick = (n) => {
  for (let i = 0; i < n; i++) {
    now += 1 / 60;
    rig.update(1 / 60, now);
    const p = rig.pose();
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'speed']) assert(Number.isFinite(p[k]));
    assert(Math.abs(p.forward.length() - 1) < 1e-7);
  }
};
const aim = rig.getAim();
assert(Math.abs(aim.direction.length() - 1) < 1e-7);
assert.equal(rig.pose().mode, 'foot');
rig.key('KeyW', true);
tick(65);
assert(rig.pose().z < 62);
rig.key('KeyW', false);
rig.look(0.42, 0.16);
assert(rig.getAim().direction.x > 0.25);
rig.setMode('bike');
rig.key('KeyW', true);
tick(110);
assert(rig.pose().speed > 4);
rig.key('KeyA', true);
tick(55);
assert(rig.pose().yaw < 0.1);
rig.setMode('car');
rig.reset();
rig.key('KeyW', true);
tick(110);
assert(rig.pose().speed > 14);
rig.key('KeyD', true);
rig.key('Space', true);
tick(40);
assert(rig.pose().yaw > 0.3);
assert(rig.pose().drifting);
rig.setMode('plane');
rig.reset();
assert(!rig.pose().grounded && rig.pose().y >= 8);
rig.key('Space', true);
tick(80);
assert(rig.pose().y > 14);
rig.key('Space', false);
rig.key('ControlLeft', true);
rig.key('KeyS', true);
tick(320);
assert(rig.pose().grounded);
assert(rig.pose().y < 0.2);
rig.key('ControlLeft', false);
rig.key('KeyS', false);
rig.key('Space', true);
tick(60);
assert(!rig.pose().grounded && rig.pose().y > 1);
rig.setMode('foot');
assert(rig.pose().grounded && rig.pose().y < 1);
rig.setVisible(false);
const old = rig.pose();
rig.key('KeyW', true);
tick(25);
assert.equal(rig.pose().x, old.x);
assert.equal(rig.pose().z, old.z);
rig.setVisible(true);
for (let i = 0; i < 4; i++) rig.cycle();
assert.equal(rig.pose().mode, 'foot');
const summary = {};
for (const style of [makeCar(T), makePlane(T)]) {
  style.userData.animate(0.016, { speed: 12, steer: 0.4 });
  let tris = 0,
    draws = 0;
  style.traverse((x) => {
    if (!x.geometry) return;
    draws++;
    const p = x.geometry.getAttribute('position');
    assert(p.array.every(Number.isFinite));
    tris += (x.geometry.index?.count || p.count) / 3;
  });
  assert(draws > 2 && tris > 500);
  summary[style.name] = { tris, draws };
}
console.log(JSON.stringify({ passed: true, events, art: summary }));
