import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeMeshGroup, withGateForecourt } from '../scripts/build-model.mjs';

test('mesh format preserves local axes, millimetres, triangulation and face materials', () => {
  const mesh = {
    name: 'Example floor',
    group: 'Interior',
    part: '室内',
    uid: 'BTEST',
    floor: 0,
    v: [
      [10, 2, 0.25],
      [12, 2, 0.25],
      [12, 3, 1.25],
      [10, 3, 0.25],
    ],
    f: [
      [0, 1, 2, 3],
      [3, 2, 1],
    ],
    m: [2, 1],
  };
  const raw = encodeMeshGroup([mesh], 3);
  const n = raw.readUInt32LE(0);
  const header = JSON.parse(raw.toString('utf8', 4, 4 + n));
  assert.deepEqual(header, [['Example floor', 'Interior', '室内', 'BTEST', 0, 4, 3, 0]]);
  const vs = [];
  let pos = n + 4;
  for (let c = 0; c < 3; c++) {
    let acc = 0;
    for (let i = 0; i < 4; i++) {
      acc += raw.readInt32LE(pos);
      pos += 4;
      (vs[i] ??= [])[c] = acc / 1000;
    }
  }
  assert.deepEqual(vs, [
    [10, 0.25, -2],
    [12, 0.25, -2],
    [12, 1.25, -3],
    [10, 0.25, -3],
  ]);
  const tri = [[], [], []];
  let first = 0;
  for (let i = 0; i < 3; i++) {
    first += raw.readInt32LE(pos + i * 4);
    tri[i] = [first, first + raw.readInt32LE(pos + (3 + i) * 4), first + raw.readInt32LE(pos + (6 + i) * 4)];
  }
  assert.deepEqual(tri, [
    [0, 1, 2],
    [0, 2, 3],
    [3, 2, 1],
  ]);
  assert.deepEqual([...raw.subarray(pos + 36)], [2, 2, 1]);
  assert.throws(() => encodeMeshGroup([{ ...mesh, m: [2, 99] }], 3), /Bad|Invalid/);
});

test('the south-gate forecourt connects to the surveyed grounds, retaining metre coordinates', () => {
  const ring = [
    [-50, 0],
    [0, 0],
    [50, 0],
    [50, 100],
    [-50, 100],
  ];
  const model = withGateForecourt(
    {
      bounds: [-50, 0, 50, 100],
      site: [
        { kind: 'boundary', gtype: 'Polygon', coords: [ring] },
        { kind: 'landmark', gtype: 'Point', name: '校南门', coords: [0, 0], outward_bearing_deg: 180 },
      ],
    },
    { road: 'cccccc' }
  );
  assert.equal(model.extentRings.length, 1);
  assert.deepEqual(model.bounds, [-50, -29, 50, 100]);
  assert(Math.abs(model.start.x - 0.5) < 1e-6 && Math.abs(model.start.y + 19) < 1e-6);
  assert.equal(model.start.yaw, 0);
  assert.deepEqual(model.palette, { road: 'cccccc' });
});
