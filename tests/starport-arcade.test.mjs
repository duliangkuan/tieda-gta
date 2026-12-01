import assert from 'node:assert/strict';

import { createArcade } from '../src/starport/arcade.js';

import * as T from 'three';
const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, String(v)) },
  configurable: true,
});
const scene = new T.Scene(),
  events = [],
  impacts = [];
const world = {
  groundAt: () => 0,
  blocked: () => false,
  damageAt: (x, z, r, power) => {
    impacts.push({ x, z, r, power });
    return 1;
  },
  trainingPads: [
    { x: -5, z: 38 },
    { x: 5, z: 31 },
    { x: 0, z: 20 },
    { x: -11, z: -1 },
    { x: 10, z: -6 },
    { x: 0, z: -16 },
  ],
};
const game = createArcade(T, scene, world, { onEvent: (type, e) => events.push({ type, ...e }) });
let pose = { x: 0, y: 0, z: 65, yaw: 0, pitch: 0, mode: 'foot' },
  time = 0;
const step = (s) => {
  for (let i = 0; i < Math.ceil(s * 60); i++) game.update(1 / 60, (time += 1 / 60), pose);
};
const aim = (p) => ({
  origin: new T.Vector3(pose.x, pose.y + 1.7, pose.z),
  direction: new T.Vector3(p.x - pose.x, p.y - pose.y - 1.7, p.z - pose.z).normalize(),
});
const first = () => game.getTargets()[0];
const data = () => {
  const t = first();
  return game.getTargets().find((x) => x.id === t.id);
};

assert.equal(game.state.targets, 4);
assert.equal(game.items.length, 6);
step(0.1);
let target = data();
const one = game.fire(aim(target), pose);
assert(one.ok && one.hit && one.results[0].damage === 1);
assert(!game.fire(aim(target), pose).ok);
step(0.2);
target = data();
assert.equal(game.getLock(aim(target), pose)?.id, target.id);
const two = game.fire(aim(target), pose);
assert(two.results[0].kill);
assert.equal(game.state.combo, 1);

// The two proximity toys work together, including the shatter bonus.
target = data();
pose = { ...pose, x: target.x + 1, z: target.z + 3 };
step(0.25);
game.equip('frost');
const freeze = game.fire(aim(target), pose);
assert(freeze.results.some((r) => r.targetId === target.id && r.frozen));
assert(impacts.some((i) => i.r > 4));
game.equip('blade');
const blade = game.fire(aim(target), pose);
assert(blade.results.some((r) => r.shattered));
assert(impacts.some((i) => i.r < 3));

pose = { x: 0, y: 0, z: 65, yaw: 0, pitch: 0 };
assert(game.startChallenge(pose).ok);
step(2.55);
assert.equal(game.state.challenge.phase, 'active');
const group = game.getTargets();
target = group.find((a) => group.some((b) => b !== a && Math.hypot(a.x - b.x, a.z - b.z) < 9));
assert(target);
game.equip('bow');
assert(game.fire(aim(target), pose, true).charging);
step(1.18);
assert.equal(game.state.charge, 1);
const bow = game.fire(aim(target), pose, false);
assert(bow.ok && bow.charge === 1 && bow.hits >= 2);
assert.equal(game.state.charge, 0);
game.equip('pulse');
target = data();
const pulse = game.fire(aim(target), pose);
assert(pulse.ok && pulse.hits >= 1 && pulse.sceneHits === 1);
game.endChallenge();
assert.equal(game.state.challenge, null);

// Stand still in the optional training round until the shield catches a real moving light orb.
game.startChallenge(pose);
step(2.6);
game.equip('shield');
assert(game.guard(true));
for (let i = 0; i < 900 && !events.some((e) => e.type === 'block'); i++) step(1 / 60);
assert(events.some((e) => e.type === 'block' && e.reflected && e.hit));
assert(game.state.challenge.reflections > 0);
game.guard(false);
const before = game.state.challenge.remaining;
game.setPaused(true);
step(2);
assert.equal(game.state.challenge.remaining, before);
assert(!game.fire(aim(first()), pose).ok);
game.setPaused(false);

game.startChallenge(pose);
game.equip('blaster');
step(2.55);
for (let i = 0; i < 240 && game.state.challenge.phase !== 'won'; i++) {
  if (game.state.challenge.phase === 'active' && first()) game.fire(aim(first()), pose);
  step(0.23);
}
assert.equal(game.state.challenge.phase, 'won');
assert.equal(game.state.challenge.totalHits, 12);
assert(game.state.best > 100);
const saved = game.state.best;
const other = createArcade(T, new T.Scene(), world);
assert.equal(other.state.best, saved);
other.dispose();
// Timeout and stability depletion both report a retryable end to a wave.
game.startChallenge(pose);
pose = { ...pose, x: 120, z: 140 };
step(49);
assert.equal(game.state.challenge.phase, 'lost');
assert.match(game.state.challenge.reason, /倒计时/);
pose = { x: 0, y: 0, z: 65, yaw: 0, pitch: 0 };
const stability = createArcade(T, new T.Scene(), world);
stability.startChallenge(pose);
for (let n = 0; n < 3150; n++) stability.update(1 / 60, n / 60, pose);
assert.equal(stability.state.challenge.phase, 'lost');
assert.equal(stability.state.challenge.hp, 0);
stability.dispose();
game.startChallenge(pose);
step(7);
game.clearField();
step(20);
assert.equal(game.state.targets, 0);
assert.equal(game.state.projectiles, 0);
assert(game.state.cleared);
assert(!game.fire(aim({ x: 0, y: 2, z: 40 }), pose).ok);
game.reset(pose);
assert.equal(game.state.targets, 4);
assert.equal(game.state.score, 0);
assert.equal(game.state.best, saved);
game.setVisible(false);
assert(!game.fire(aim(first()), pose).ok);
game.setVisible(true);
step(0.1);
assert.equal(scene.children.length, 1);
const draws = scene.children[0].children.filter((m) => m.visible && m.count).length;
assert(draws <= 13);
console.log(
  JSON.stringify({
    tools: game.items.map((x) => x.id),
    storedBest: saved,
    fullChargeHits: bow.hits,
    reflected: events.filter((e) => e.type === 'block').length,
    freeDrawCalls: draws,
    clearReset: true,
    timeoutAndRetry: true,
  })
);
game.dispose();
assert.equal(scene.children.length, 0);
