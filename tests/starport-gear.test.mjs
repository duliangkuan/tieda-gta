import assert from 'node:assert/strict';

import { createRig } from '../src/starport/rig.js';
import { createHeldGear } from '../src/starport/held.js';
import * as T from 'three';
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(58, 1, 0.1, 100);
const island = {
  spawn: { x: 0, z: 0, yaw: 0 },
  bounds: { minX: -20, minZ: -20, maxX: 20, maxZ: 20 },
  groundAt: () => 0,
  blocked: () => false,
  obstacleTop: () => 0,
};
const rig = createRig(T, scene, camera, island),
  gear = createHeldGear(T, scene, rig),
  stage = rig.rigs.foot.getObjectByName('星港飞行员 · 手持装备');
const modelSizes = {};
for (const id of ['blaster', 'shield', 'blade', 'frost', 'bow', 'pulse']) {
  rig.update(0.016, 2);
  gear.update(0.016, 2, rig.pose(), { equipped: id, guarding: true, charge: 0.65 }, true);
  assert(stage.visible);
  const vv = stage.children.filter((x) => x.visible);
  assert.equal(vv.length, 1);
  const toy = vv[0];
  assert.equal(toy.name, '手持 ' + id);
  assert(toy.position.y > 1.0 && toy.position.y < 1.43, 'must be in a gloved hand above waist');
  scene.updateMatrixWorld();
  const dim = new T.Box3().setFromObject(toy).getSize(new T.Vector3());
  assert(Math.max(dim.x, dim.y, dim.z) > 0.4);
  modelSizes[id] = dim.toArray().map((x) => +x.toFixed(2));
  const before = toy.children.at(-1).scale.clone();
  gear.react('fire', { item: id });
  gear.update(0.06, 2.06, rig.pose(), { equipped: id, guarding: false, charge: 0 }, true);
  assert(before.distanceTo(toy.children.at(-1).scale) > 0.002);
}
for (const mode of ['bike', 'car', 'plane']) {
  rig.setMode(mode);
  gear.update(0.02, 3, rig.pose(), { equipped: 'pulse' }, true);
  assert(!stage.visible);
}
rig.setMode('foot');
gear.update(0.02, 4, rig.pose(), { equipped: 'shield' }, false);
assert(!stage.visible);
gear.dispose();
assert.equal(stage.parent, null);
console.log('six wrist-mounted tools, switch, use, vehicle/show hiding, disposal: pass', modelSizes);
