export function createArcadeSound() {
  let ctx,
    master,
    vehicle,
    bass,
    engine,
    low,
    noise,
    lastMusic = 0,
    beat = 0,
    enabled = true,
    mutedForScene = false;
  try {
    enabled = localStorage.getItem('starport.sound') !== 'off';
  } catch {}
  function g(to, v) {
    const a = ctx.createGain();
    a.gain.value = v;
    a.connect(to);
    return a;
  }
  function unlock() {
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try {
        ctx = new Context();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -15;
        comp.ratio.value = 6;
        comp.connect(ctx.destination);
        master = g(comp, enabled ? 0.66 : 0);
        vehicle = g(master, 0);
        low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 220;
        low.connect(vehicle);
        engine = ctx.createOscillator();
        engine.type = 'sawtooth';
        engine.frequency.value = 38;
        engine.connect(low);
        engine.start();
        bass = ctx.createOscillator();
        bass.type = 'sine';
        bass.frequency.value = 71;
        bass.connect(vehicle);
        bass.start();
        noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
        let s = 91;
        const v = noise.getChannelData(0);
        for (let i = 0; i < v.length; i++) {
          s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
          v[i] = s / 2147483648 - 1;
        }
      } catch {
        return;
      }
    }
    if (ctx.state === 'suspended' && !mutedForScene) ctx.resume().catch(() => {});
  }
  function tone(hz, hz2, duration, volume, type = 'sine', delay = 0) {
    if (!ctx || !enabled || mutedForScene) return;
    const t = ctx.currentTime + delay,
      o = ctx.createOscillator(),
      amp = g(master, 0.0001);
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(14, hz2), t + duration);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(volume, t + Math.min(0.035, duration * 0.17));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(amp);
    o.start(t);
    o.stop(t + duration + 0.05);
    o.onended = () => {
      o.disconnect();
      amp.disconnect();
    };
  }
  function sweep(duration, vol, hz, hz2, delay = 0) {
    if (!ctx || !enabled || mutedForScene) return;
    const t = ctx.currentTime + delay,
      o = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      amp = g(master, 0.0001);
    o.buffer = noise;
    o.loop = true;
    f.type = 'lowpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(hz, t);
    f.frequency.exponentialRampToValueAtTime(hz2, t + duration);
    o.connect(f);
    f.connect(amp);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.28, duration * 0.13));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.start(t);
    o.stop(t + duration + 0.02);
    o.onended = () => {
      o.disconnect();
      f.disconnect();
      amp.disconnect();
    };
  }
  function fx(name, kind = '') {
    if (!ctx || !enabled || mutedForScene) return;
    if (name === 'ultimate') {
      tone(kind === 'hydrogen' ? 93 : 116, 43, 1.1, 0.16, 'triangle');
      tone(61, 30, 4.6, 0.34, 'sine', 0.77);
      sweep(4.8, 0.8, 3600, 95, 0.78);
      sweep(2.8, 0.36, 1250, 100, 1.75);
      if (kind === 'hydrogen') {
        tone(126, 36, 2.7, 0.19, 'sine', 2.1);
        sweep(5.3, 0.49, 2700, 138, 2.16);
      }
      lastMusic = ctx.currentTime + 10;
    } else if (name === 'fire') {
      const n = { blaster: 700, shield: 310, blade: 410, frost: 170, bow: 780, pulse: 270 }[kind] || 500;
      tone(n, n * 0.26, 0.17, 0.12, 'triangle');
      sweep(0.13, 0.2, 1850, 220);
    } else if (name === 'block') {
      tone(820, 1360, 0.24, 0.09);
      tone(555, 780, 0.22, 0.055, 'triangle');
    } else if (name === 'hit' || name === 'break') {
      sweep(0.16, 0.19, 1450, 140);
      tone(220, 80, 0.11, 0.07, 'triangle');
    } else if (name === 'reward') {
      [392, 494, 660, 784].forEach((f, i) => tone(f, f, 0.39, 0.075, 'sine', i * 0.075));
    } else if (name === 'equip' || name === 'mode') {
      tone(350, 560, 0.09, 0.035, 'triangle');
    } else if (name === 'rebuild') {
      tone(220, 660, 1.05, 0.075);
      tone(330, 990, 1.2, 0.075, 'triangle', 0.14);
    }
  }
  function update(p, active, show) {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime,
      mode = active && !show ? p?.mode : '',
      s = Math.abs(p?.speed || 0);
    vehicle.gain.setTargetAtTime(
      mode === 'car' ? 0.045 + s * 0.00065 : mode === 'plane' ? 0.065 : 0,
      t,
      0.13
    );
    const hz = mode === 'plane' ? 61 + s * 0.84 : 35 + (s % 12) * 3.8;
    engine.frequency.setTargetAtTime(hz, t, 0.09);
    bass.frequency.setTargetAtTime(hz * 1.01, t, 0.12);
    low.frequency.setTargetAtTime(160 + s * 9, t, 0.12);
    if (active && !show && t >= lastMusic && enabled && !mutedForScene) {
      const roots = [110, 98, 130.81, 87.31],
        steps = [0, 7, 12, 14, 7, 2, 9, 7];
      const f = roots[Math.floor(beat / 8) % 4] * 2 ** (steps[beat % 8] / 12);
      tone(f * 2, f * 2, 0.7, 0.025, 'triangle');
      if (beat % 4 === 0) tone(f * 0.5, f * 0.5, 0.87, 0.052);
      beat++;
      lastMusic = t + 0.48;
    }
  }
  function muteScene(v) {
    mutedForScene = v;
    if (!ctx) return;
    if (v) {
      ctx.suspend().catch(() => {});
    } else if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  return {
    unlock,
    update,
    fx,
    muteScene,
    get enabled() {
      return enabled;
    },
    toggle() {
      unlock();
      enabled = !enabled;
      if (ctx) master.gain.setTargetAtTime(enabled ? 0.66 : 0, ctx.currentTime, 0.05);
      try {
        localStorage.setItem('starport.sound', enabled ? 'on' : 'off');
      } catch {}
    },
  };
}
