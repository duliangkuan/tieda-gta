import fs from 'node:fs';
import assert from 'node:assert/strict';

import { createQuest } from '../src/campus-game/quest.js';
import { createRoamer } from '../src/campus/roam.js';
import { createWalker } from '../src/campus/walk.js';
import { createTravel } from '../src/campus-game/travel.js';

import * as T from 'three';
const model = JSON.parse(
  fs.readFileSync(process.argv[2] || new URL('../data/campus/main-tour.json', import.meta.url))
);
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) },
  configurable: true,
});
const events = [],
  q = createQuest(T, model, (kind, data) => events.push([kind, data]));
const c = new T.PerspectiveCamera(68, 16 / 9, 0.08, 9500);
c.updateProjectionMatrix();
const outerRing = model.site.find((s) => s.kind === 'boundary').coords;
const gate = q.shots[0].aim,
  apron = [
    [
      [gate[0] - 16, gate[1] - 26],
      [gate[0] + 16, gate[1] - 26],
      [gate[0] + 16, gate[1] + 6],
      [gate[0] - 16, gate[1] + 6],
    ],
  ];
const street = createRoamer({
    camera: c,
    buildings: model.buildings,
    site: model.site,
    bounds: model.bounds,
    boundary: [outerRing, apron],
  }),
  inside = createWalker({ camera: c });
const library = model.buildings.find((b) => b.name === '图书馆'),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
let mover = street,
  mode = 'walk',
  room = '',
  time = 0;
const pose = () => ({ ...mover.pose(), mode, buildingUid: room });
function tick() {
  const dt = 1 / 45;
  mover.update(dt);
  q.update(dt, pose(), c);
  time += dt;
}
function aimAt(target) {
  const p = pose(),
    dx = target.x - p.x,
    dy = target.y - p.y;
  const yaw = Math.atan2(dx, dy),
    pitch = Math.atan2(target.height - c.position.y, Math.hypot(dx, dy));
  mover.steer(wrap(yaw - p.yaw), pitch - p.pitch);
}
function follow(points, complete = () => false) {
  assert(points.length, 'empty navigation path');
  mover.key('ShiftLeft', true);
  mover.key('KeyW', true);
  try {
    for (const [x, y] of points.slice(1)) {
      let prev = pose(),
        stuck = 0;
      for (let i = 0; i < 3000; i++) {
        let p = pose(),
          d = Math.hypot(x - p.x, y - p.y);
        if (d < 0.13 || complete()) break;
        mover.steer(wrap(Math.atan2(x - p.x, y - p.y) - p.yaw), 0);
        tick();
        const after = pose();
        stuck = Math.hypot(after.x - prev.x, after.y - prev.y) < 0.001 ? stuck + 1 : 0;
        prev = after;
        if (stuck > 12 || i === 2999)
          throw Error('A live collision controller could not follow ' + JSON.stringify({ x, y, after, d }));
      }
      if (complete()) break;
    }
  } finally {
    mover.key('KeyW', false);
    mover.key('ShiftLeft', false);
  }
}
function photograph(shot) {
  const t = q.target(pose());
  assert.equal(t.id, shot);
  q.setCamera(true);
  aimAt(t);
  const frame = q.frame(pose(), c);
  assert(frame.ok, JSON.stringify(frame));
  const out = q.shutter(pose(), c);
  assert(out.ok && out.score >= 70);
  q.setCamera(false);
  return out.score;
}
assert(street.begin(q.shots[0].stand, 0));
const start = pose();
assert(!q.shutter(start, c).ok);
q.setCamera(true);
mover.steer(Math.PI, 0);
assert(!q.frame(pose(), c).ok, 'subject behind camera accepted');
assert(photograph('gate') > 90);
assert.equal(q.state.stage, 1);
assert(!q.frame(pose(), c).ok);
const clockRoute = q.route(pose());
follow(clockRoute.points);
assert(photograph('clock') >= 90);
assert.equal(q.target(pose()).kind, 'entry');
follow(q.route(pose()).points);
assert.equal(street.nearby()?.uid, library.uid);
street.end();
mover = inside;
mode = 'indoor';
room = library.uid;
assert(inside.enter(library, true));
inside.key('KeyW', true);
for (let j = 0; j < 52; j++) tick();
inside.key('KeyW', false);
assert.equal(pose().zone, '室内');
follow(q.route(pose()).points);
const shelfScore = photograph('library');
assert(shelfScore >= 90);
assert.equal(q.target(pose()).kind, 'exit');
follow(q.route(pose()).points);
inside.exit();
mover = street;
mode = 'walk';
room = '';
assert(street.begin([library.door[0] - 2.0, library.door[1] + 0.32]));
follow(q.route(pose()).points);
photograph('arch');
assert(q.state.completed);
assert.deepEqual(
  q.state.photos.map((p) => p.id),
  ['gate', 'clock', 'library', 'arch']
);
assert.equal(events.filter(([kind]) => kind === 'complete').length, 1);
assert(createQuest(T, model).state.completed, 'campaign not saved');
assert(!q.retake('missing'));
assert(q.retake('gate'));
assert.equal(q.target(pose()).id, 'gate');
street.begin(q.shots[0].stand, 0);
q.setCamera(true);
aimAt(q.target(pose()));
street.steer(0.38, 0);
const previousGate = q.state.photos[0];
assert(!q.shutter(pose(), c).ok);
assert.strictEqual(q.state.photos[0], previousGate);
assert(q.retake('gate'));
assert(photograph('gate') >= previousGate.score);
assert.equal(q.state.photos.length, 4);
assert.equal(
  events.filter(([kind]) => kind === 'complete').length,
  1,
  'retakes should not complete the campaign a second time'
);

const before = JSON.stringify(q.state.photos);
const race = q.startRace();
mode = 'bike';
street.begin(race.spawn, race.spawn.yaw);
while (q.state.race.phase === 'countdown') tick();
for (let i = 0; i < 5; i++) {
  assert.equal(q.state.race.index, i);
  const r = q.route(pose());
  assert(r.reachable);
  follow(r.points, () => !q.state.race || q.state.race.index !== i);
}
assert(!q.state.race);
assert(q.state.raceBest > 10 && q.state.raceBest < 105);
assert.equal(JSON.stringify(q.state.photos), before);
assert.equal(createQuest(T, model).state.raceBest, q.state.raceBest);
const record = q.state.raceBest;
q.startRace();
street.begin(race.spawn, race.spawn.yaw);
q.update(3.1, pose());
q.update(106, pose());
assert(!q.state.race);
assert.equal(record, q.state.raceBest);
q.startRace();
q.cancelRace();
assert.equal(q.state.stage, 4);
assert.equal(q.state.race, null);
q.startRace();
street.begin(race.spawn, race.spawn.yaw);
q.update(3.1, pose());
q.update(0.04, { ...pose(), x: pose().x + 100 });
assert.equal(q.state.race, null);
assert.equal(q.state.raceBest, record);
const failed = [];
const origin = { ...start, x: gate[0], y: gate[1] + 5 };
for (const building of model.buildings) if (!q.route(origin, building).reachable) failed.push(building.uid);
assert.deepEqual(failed, [], 'Unreachable entrance routes');
// Repeat with the actual bicycle's acceleration, steering inertia and outdoor collisions.
const rideCam = new T.PerspectiveCamera(64, 16 / 9, 0.08, 6000),
  travel = createTravel(T, new T.Scene(), model, rideCam),
  rideEvents = [];
const racing = createQuest(T, model, (kind, payload) => {
  if (kind === 'race') rideEvents.push(payload);
});
const startRace = racing.startRace();
travel.start(startRace.spawn, startRace.spawn.yaw);
travel.action('bike');
let oldGate = -1,
  path = [],
  way = 0,
  lastYaw = travel.pose.yaw;
const dt = 1 / 45;
for (let n = 0; n < 5200 && racing.state.race; n++) {
  const p = travel.pose,
    r = racing.state.race;
  if (r.phase === 'running') {
    if (oldGate !== r.index) {
      oldGate = r.index;
      path = racing.route({ ...p, mode: 'bike' }).points;
      way = 1;
    }
    while (way < path.length - 1 && Math.hypot(path[way][0] - p.x, path[way][1] - p.y) < 6) way++;
    const to = path[way] || racing.course[r.index].at,
      dx = to[0] - p.x,
      dy = to[1] - p.y;
    const turn = wrap(Math.atan2(dx, dy) - p.yaw) - (wrap(p.yaw - lastYaw) / dt) * 0.18;
    lastYaw = p.yaw;
    let speed = Math.abs(turn) > 0.65 ? 3.7 : 8.1;
    if (Math.hypot(dx, dy) < 15 && way === path.length - 1) speed = Math.min(speed, 6);
    travel.key('KeyW', p.speed < speed);
    travel.key('KeyS', p.speed > speed + 1.5);
    travel.key('KeyA', turn < -0.043);
    travel.key('KeyD', turn > 0.043);
    travel.key('ShiftLeft', true);
  }
  travel.update(dt, n * dt);
  racing.update(dt, { ...travel.pose, mode: 'bike' }, rideCam);
}
const finish = rideEvents.at(-1);
assert.equal(finish.phase, 'finish');
assert(finish.time < 105);
console.log(
  JSON.stringify(
    {
      photos: q.state.photos.map((p) => [p.id, p.score]),
      doors: model.buildings.length,
      raceSeconds: record,
      realBikeSeconds: finish.time,
      events: events.filter(([t]) => t === 'race').map(([, e]) => e.phase),
      simulatedSeconds: Math.round(time),
    },
    null,
    2
  )
);
