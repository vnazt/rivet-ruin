// Rivet & Ruin — every sound is synthesised with WebAudio: no files, no
// network, nothing to load. Each play() call is guarded, so the game runs
// exactly the same headless (no AudioContext) as it does with sound on.
// The context is created on the first user gesture, never before.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let master = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ctx || muted) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      // Sound is garnish: a failed note never stops the game.
    }
  }

  function noise(dur, gain, filterFreq) {
    if (!ctx || muted) return;
    try {
      const t = ctx.currentTime;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      src.start(t);
    } catch {
      // Sound is garnish: a failed burst never stops the game.
    }
  }

  return {
    ensure,
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    click() {
      ensure();
      tone(660, 0.06, 'square', 0.12);
    },
    place() {
      ensure();
      tone(440, 0.08, 'triangle', 0.2);
      tone(660, 0.08, 'triangle', 0.12);
    },
    creak() {
      ensure();
      tone(140, 0.35, 'sawtooth', 0.06, 90);
    },
    snap() {
      ensure();
      noise(0.12, 0.35, 1800);
      tone(180, 0.12, 'square', 0.2, 60);
    },
    thud(power) {
      ensure();
      noise(0.15, 0.25 * (power ?? 0.5), 500);
    },
    boom() {
      ensure();
      tone(90, 0.7, 'sine', 0.5, 28);
      noise(0.6, 0.4, 300);
    },
    launch() {
      ensure();
      noise(0.5, 0.2, 2400);
      tone(220, 0.4, 'sawtooth', 0.08, 440);
    },
    win() {
      ensure();
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => {
        setTimeout(() => tone(f, 0.28, 'triangle', 0.22), i * 130);
      });
    },
    lose() {
      ensure();
      tone(330, 0.3, 'triangle', 0.18, 165);
      tone(220, 0.5, 'triangle', 0.18, 110);
    },
  };
}
