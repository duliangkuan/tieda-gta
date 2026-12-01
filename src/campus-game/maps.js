export function createMaps(model) {
  const bs = model.buildings,
    features = model.groundFeatures,
    roads = features.filter((v) => v.kind === 'road'),
    site = model.extentRings;
  const skins = { green: '#475f4b', water: '#548388', pitch: '#608063', plaza: '#807a5e' };
  const points = (ctx, ring, x, y, close) => {
    ring.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](x(p[0]), y(p[1])));
    if (close) ctx.closePath();
  };
  let largeTransform = null;
  function draw(canvas, pose, target, route, full, selection, indoor) {
    if (!canvas) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#253c35';
    ctx.fillRect(0, 0, w, h);
    if (indoor && !full) {
      const f = pose.floor || 0,
        rings = indoor.floorParts?.[f] || [indoor.floorRings?.[f] || indoor.rings];
      const pts = rings.flat(1).flat(1),
        xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        y0 = Math.min(...ys),
        y1 = Math.max(...ys);
      const k = Math.min((w - 12) / Math.max(5, x1 - x0), (h - 10) / Math.max(4, y1 - y0)),
        X = (p) => w / 2 + (p - (x0 + x1) / 2) * k,
        Y = (p) => h / 2 - (p - (y0 + y1) / 2) * k;
      ctx.beginPath();
      for (const rs of rings) for (const r of rs) points(ctx, r, X, Y, true);
      ctx.fillStyle = '#657160';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#b7b9a0';
      ctx.stroke();
      ctx.beginPath();
      for (const wall of indoor.walls) {
        if (wall.floor === f) {
          ctx.moveTo(X(wall.a[0]), Y(wall.a[1]));
          ctx.lineTo(X(wall.b[0]), Y(wall.b[1]));
        }
      }
      ctx.strokeStyle = '#bec1a8';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      if (target) pin(ctx, X(target.x), Y(target.y), 4);
      player(ctx, X(pose.x), Y(pose.y), pose.yaw, 6);
      return;
    }
    const [x0, y0, x1, y1] = model.bounds,
      k = full ? Math.min((w - 22) / (x1 - x0), (h - 20) / (y1 - y0)) : Math.min(w / 150, h / 97);
    const cx = full ? (x0 + x1) * 0.5 : pose.x,
      cy = full ? (y0 + y1) * 0.5 : pose.y + 9,
      X = (p) => w / 2 + (p - cx) * k,
      Y = (p) => h / 2 - (p - cy) * k;
    if (full) largeTransform = { w, h, k, cx, cy };
    ctx.beginPath();
    for (const poly of site) for (const r of poly) points(ctx, r, X, Y, true);
    ctx.fillStyle = '#374f40';
    ctx.fill('evenodd');
    ctx.strokeStyle = '#838c74';
    ctx.lineWidth = 1;
    ctx.stroke();
    for (const a of features) {
      if (a.gtype !== 'Polygon' || !skins[a.kind]) continue;
      ctx.beginPath();
      for (const r of a.coords) points(ctx, r, X, Y, true);
      ctx.fillStyle = skins[a.kind];
      ctx.fill('evenodd');
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const r of roads) {
      if (r.gtype !== 'LineString') continue;
      ctx.beginPath();
      points(ctx, r.coords, X, Y, false);
      ctx.strokeStyle = r.highway === 'footway' ? '#758470' : '#89917c';
      ctx.lineWidth = Math.max(1, (r.highway === 'footway' ? 2.4 : 5.3) * k);
      ctx.stroke();
    }
    for (const b of bs) {
      if (!full && (Math.abs(b.center[0] - cx) > 140 || Math.abs(b.center[1] - cy) > 112)) continue;
      ctx.beginPath();
      for (const r of b.rings) points(ctx, r, X, Y, true);
      ctx.fillStyle = b === selection ? '#e5c67e' : b.usage === '教学' ? '#a1ad95' : '#879781';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#344c40';
      ctx.lineWidth = full ? 0.45 : 0.8;
      ctx.stroke();
    }
    if (route?.points?.length > 1) {
      ctx.beginPath();
      points(ctx, route.points, X, Y, false);
      ctx.strokeStyle = '#3e4531';
      ctx.lineWidth = full ? 4 : 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#f4cc73';
      ctx.lineWidth = full ? 2.2 : 2.55;
      ctx.stroke();
    }
    if (target) {
      let x = X(target.x),
        y = Y(target.y);
      if (!full) {
        const ax = X(pose.x),
          ay = Y(pose.y),
          dx = x - ax,
          dy = y - ay,
          t = Math.min(
            1,
            dx > 0 ? (w - 7 - ax) / dx : dx < 0 ? (7 - ax) / dx : 1,
            dy > 0 ? (h - 7 - ay) / dy : dy < 0 ? (7 - ay) / dy : 1
          );
        x = ax + dx * t;
        y = ay + dy * t;
      }
      pin(ctx, x, y, full ? 5.5 : 4.7);
    }
    player(ctx, X(pose.x), Y(pose.y), pose.yaw, full ? 7 : 6.5);
    if (full) {
      ctx.fillStyle = '#efe9cb';
      ctx.textAlign = 'left';
      ctx.font = 'bold 10px Bahnschrift, sans-serif';
      ctx.fillText('N ↑', 8, 14);
      const len = 100 * k;
      ctx.fillRect(8, h - 9, len, 1);
      ctx.fillText('100 m', 8, h - 13);
    }
  }
  function pin(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI * 0.25);
    ctx.fillStyle = '#ffd274';
    ctx.strokeStyle = '#57482d';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.strokeRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
  }
  function player(ctx, x, y, yaw, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(yaw || 0);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.69, s * 0.69);
    ctx.lineTo(0, s * 0.35);
    ctx.lineTo(-s * 0.69, s * 0.69);
    ctx.closePath();
    ctx.fillStyle = '#b8f4cf';
    ctx.strokeStyle = '#173a33';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  function selectAt(px, py) {
    if (!largeTransform) return null;
    const { w, h, k, cx, cy } = largeTransform,
      x = cx + (px - w / 2) / k,
      y = cy - (py - h / 2) / k;
    let best = null,
      d = Infinity;
    for (const b of bs) {
      const v = Math.hypot(b.center[0] - x, b.center[1] - y);
      if (v < d) {
        d = v;
        best = b;
      }
    }
    return d * k < 28 ? best : null;
  }
  return { draw, selectAt };
}
