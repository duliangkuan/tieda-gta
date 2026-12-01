import assert from 'node:assert/strict';
import fs from 'node:fs';

import { createTravel } from '../src/campus-game/travel.js';
import { createLife } from '../src/campus-game/life.js';

import * as T from 'three';
const model = JSON.parse(fs.readFileSync(new URL('../data/campus/main-tour.json', import.meta.url)));
const gate = model.site.find((s) => s.name === '校南门');
const angle = (gate.outward_bearing_deg * Math.PI) / 180,
  dx = Math.sin(angle),
  dy = Math.cos(angle);
const dot = (along, side) => [
  gate.coords[0] + dx * along + dy * side,
  gate.coords[1] + dy * along - dx * side,
];
model.extentRings = [
  ...model.site.filter((s) => s.kind === 'boundary').map((s) => s.coords),
  [[dot(-5, -19), dot(29, -19), dot(29, 19), dot(-5, 19)]],
];
const [gx, gy] = dot(19, -0.5);
model.start = { x: gx, y: gy, yaw: angle - Math.PI };
model.bounds = [
  Math.min(model.bounds[0], gx - 10),
  Math.min(model.bounds[1], gy - 10),
  Math.max(model.bounds[2], gx + 10),
  Math.max(model.bounds[3], gy + 10),
];
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(62, 16 / 9, 0.12, 1100);
const events = [],
  travel = createTravel(T, scene, model, cam, { onInterior: (b, f) => events.push([b?.uid || null, f]) });
let time = 0;
function frames(count) {
  while (count--) {
    time += 1 / 60;
    travel.update(1 / 60, time);
  }
}
assert(travel.start());
assert(Math.hypot(travel.pose.x - gx, travel.pose.y - gy) < 0.01);
assert(travel.pose.third);
assert(travel.action('photoOn'));
assert(travel.pose.photo && !travel.pose.third);
const before = travel.pose;
travel.key('KeyW', true);
travel.look(0.15, 0.08);
frames(12);
assert(Math.hypot(before.x - travel.pose.x, before.y - travel.pose.y) < 0.001);
assert(Math.abs(cam.position.y - 1.66) < 0.001);
assert(travel.action('photoOff'));
travel.key('KeyW', false);
assert(travel.action('bike'));
travel.key('KeyW', true);
frames(100);
assert(
  travel.pose.bike &&
    travel.pose.speed > 2 &&
    Math.hypot(before.x - travel.pose.x, before.y - travel.pose.y) > 3
);
travel.key('KeyD', true);
frames(20);
travel.key('KeyD', false);
travel.key('KeyW', false);
const moving = travel.pose;
travel.pause(true);
frames(16);
assert.equal(travel.pose.x, moving.x);
travel.pause(false);
travel.action('bike');
assert(!travel.pose.bike);
travel.action('camera');
assert(!travel.pose.third);
travel.action('camera');
const faults = [];
let floors = 0;
for (const b of model.buildings) {
  const visit = travel.visit(b),
    canEnter = travel.action('enter'),
    p = travel.pose;
  if (!visit || !canEnter || !p.inside || p.bid !== b.uid)
    faults.push([b.uid, b.name, visit, canEnter, p.inside, p.bid, p.indoorZone]);
  if (canEnter) {
    for (let i = 0; i < (b.basements || 0); i++)
      if (!travel.action('floorDown')) faults.push([b.uid, 'basement', i]);
    floors++;
    while (travel.pose.floor < b.levels - 1) {
      if (!travel.action('floorUp') || !travel.pose.inside) {
        faults.push([b.uid, 'floor', travel.pose.floor]);
        break;
      }
      floors++;
    }
    assert(travel.action('exit'));
  }
}
assert.equal(faults.length, 0, JSON.stringify(faults));
assert.equal(model.buildings.length, 207);
assert.equal(floors, 637);
const life = createLife(T, scene, model),
  students = scene.getObjectByName('校园往来学生');
assert(students.userData.population >= 12 && students.userData.population <= 18);
for (const route of students.userData.roadRoutes) {
  for (let t = 0; t < 20; t += 1.3) {
    life.update(1 / 30, t, { x: route.start[0], y: route.start[1] }, false);
    for (const m of students.children) {
      assert(m.count <= m.instanceMatrix.count);
      assert(m.instanceMatrix.array.subarray(0, m.count * 16).every(Number.isFinite));
    }
    assert(students.children.at(-1).count <= 8);
  }
}
life.quality('low');
life.update(1 / 30, 1, model.start, false);
assert(students.children.at(-1).count <= 4);
life.update(1 / 30, 2, model.start, true);
assert(!students.visible);
console.log(
  JSON.stringify({
    result: 'pass',
    buildings: model.buildings.length,
    floors,
    cycling: true,
    photo: true,
    interiorEvents: events.length,
    backgroundStudents: students.userData.population,
  })
);
