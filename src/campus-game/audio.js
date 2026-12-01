export function createSound() {
  let ac,
    master,
    wind,
    ambient,
    melody,
    enabled = true,
    music = true,
    paused = false,
    phase = 0,
    nextBird = 0,
    nextNote = 0,
    step = 0,
    notes = 0,
    bikeLast = 0;
  try {
    enabled = localStorage.getItem('stdu.audio') !== 'off';
    music = localStorage.getItem('stdu.music') !== 'off';
  } catch {}
  function gain(v, to) {
    const g = ac.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  }
  function tone(freq, start, len, vol, type = 'sine', end = freq, dest = master) {
    if (!ac || !enabled || ac.state !== 'running') return;
    const o = ac.createOscillator(),
      g = gain(0.0001, dest);
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    o.frequency.exponentialRampToValueAtTime(Math.max(12, end), start + len);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), start + Math.min(0.025, len * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, start + len);
    o.connect(g);
    o.start(start);
    o.stop(start + len + 0.03);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
  }
  let noise;
  function texture(len, level, hz, q = 0.45) {
    if (!ac || !enabled || ac.state !== 'running') return;
    const o = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      t = ac.currentTime,
      g = gain(0.0001, master);
    o.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = hz;
    f.Q.value = q;
    o.connect(f);
    f.connect(g);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.start(t, Math.random() * 0.7, Math.min(len, 1.2));
    o.onended = () => {
      o.disconnect();
      f.disconnect();
      g.disconnect();
    };
  }
  function unlock() {
    if (!ac) {
      try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        ac = new C();
        const compressor = ac.createDynamicsCompressor();
        compressor.connect(ac.destination);
        master = gain(enabled ? 0.78 : 0, compressor);
        ambient = gain(1, master);
        melody = gain(music ? 0.75 : 0, master);
        noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const a = noise.getChannelData(0);
        let last = 0;
        for (let i = 0; i < a.length; i++) {
          last = last * 0.92 + (Math.random() * 2 - 1) * 0.18;
          a[i] = last;
        }
        const o = ac.createBufferSource(),
          f = ac.createBiquadFilter();
        o.buffer = noise;
        o.loop = true;
        f.type = 'lowpass';
        f.frequency.value = 730;
        wind = gain(0.04, ambient);
        o.connect(f);
        f.connect(wind);
        o.start();
      } catch {
        return;
      }
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  }
  function effect(n) {
    if (!ac || !enabled) return;
    const t = ac.currentTime;
    if (n === 'shutter') {
      texture(0.075, 0.41, 2100, 0.5);
      tone(260, t + 0.032, 0.065, 0.08, 'triangle', 90);
    } else if (n === 'bike-on' || n === 'bell') {
      tone(1480, t, 0.42, 0.09, 'sine', 1481);
      tone(2240, t + 0.04, 0.29, 0.03);
    } else if (n === 'door' || n === 'bike-off') texture(0.14, 0.21, 450);
    else if (['photo', 'success', 'gate'].includes(n)) {
      tone(659, t, 0.2, 0.06, 'sine');
      tone(880, t + 0.085, 0.3, 0.07, 'triangle');
    } else if (n === 'finish') {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.11, 0.6, 0.08, 'sine'));
    } else if (n === 'click') tone(640, t, 0.045, 0.025, 'sine');
  }
  function update(dt, p, closed) {
    if (!ac) return;
    const t = ac.currentTime;
    if (closed !== paused) {
      paused = closed;
      ambient.gain.setTargetAtTime(closed ? 0.25 : 1, t, 0.18);
    }
    if (!enabled || ac.state !== 'running') return;
    phase += dt;
    const indoor = !!p?.inside;
    wind.gain.setTargetAtTime(
      indoor ? 0.011 : 0.04 + 0.013 * Math.sin(phase * 0.23) + Math.min(0.03, (p?.speed || 0) * 0.002),
      t,
      0.5
    );
    if (!closed && p?.speed > 0.45) {
      step += dt * p.speed;
      if (!p.bike && step > 1.7) {
        step = 0;
        texture(0.09, 0.16, indoor ? 390 : 690);
        tone(100, t, 0.075, 0.032, 'sine', 62);
      }
      if (p.bike && phase - bikeLast > Math.max(0.12, 0.4 - p.speed * 0.014)) {
        bikeLast = phase;
        texture(0.045, 0.04, 1830);
      }
    }
    if (!indoor && phase >= nextBird && !closed) {
      nextBird = phase + 4 + Math.random() * 7;
      const f = 1800 + Math.random() * 650;
      tone(f, t, 0.105, 0.025, 'sine', f * 1.28, ambient);
      tone(f * 1.12, t + 0.12, 0.12, 0.021, 'sine', f * 0.85, ambient);
    }
    if (music && t > nextNote) {
      const intervals = [0, 7, 12, 14, 7, 5, 9, 4, 2, 9, 14, 7, 5, 12, 9, 7],
        base = [174.61, 146.83, 196, 164.81][Math.floor(notes / 8) % 4],
        f = base * 2 ** (intervals[notes % 16] / 12);
      tone(f, t + 0.015, 1.8, 0.032, 'sine', f, melody);
      tone(f * 2, t + 0.02, 0.61, 0.011, 'triangle', f * 2, melody);
      if (notes % 4 === 0) tone(base * 0.5, t, 2, 0.043, 'sine', base * 0.5, melody);
      notes++;
      nextNote = t + [0.68, 0.68, 1.35, 0.68][notes % 4];
    }
  }
  return {
    unlock,
    update,
    effect,
    toggle() {
      unlock();
      enabled = !enabled;
      if (ac) master.gain.setTargetAtTime(enabled ? 0.78 : 0, ac.currentTime, 0.06);
      try {
        localStorage.setItem('stdu.audio', enabled ? 'on' : 'off');
      } catch {}
    },
    toggleMusic() {
      unlock();
      music = !music;
      if (ac) melody.gain.setTargetAtTime(music ? 0.75 : 0, ac.currentTime, 0.15);
      try {
        localStorage.setItem('stdu.music', music ? 'on' : 'off');
      } catch {}
    },
    get enabled() {
      return enabled;
    },
    get music() {
      return music;
    },
  };
}
