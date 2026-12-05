// Audio.js — efectos sintetizados con WebAudio (dueño: core)

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.5;
    const unlock = () => {
      this._ensure();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
      window.addEventListener(ev, unlock, { passive: true });
    }
  }

  _ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    } catch (_) { this.ctx = null; }
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  _tone(freq, dur, { type = 'square', vol = 0.3, delay = 0, slideTo = null, attack = 0.005 } = {}) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, { vol = 0.3, delay = 0, filter = 1200 } = {}) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = filter;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(ctx.currentTime + delay);
  }

  play(name) {
    if (this.muted) return;
    const ctx = this._ensure();
    if (!ctx || ctx.state !== 'running') return;
    try {
      switch (name) {
        case 'jump': this._tone(300, 0.15, { type: 'square', vol: 0.12, slideTo: 620 }); break;
        case 'land': this._noise(0.08, { vol: 0.15, filter: 500 }); break;
        case 'coin':
          this._tone(988, 0.08, { type: 'square', vol: 0.12 });
          this._tone(1319, 0.25, { type: 'square', vol: 0.12, delay: 0.07 });
          break;
        case 'checkpoint':
          [523, 659, 784].forEach((f, i) => this._tone(f, 0.18, { type: 'triangle', vol: 0.25, delay: i * 0.08 }));
          break;
        case 'hit':
          this._tone(220, 0.25, { type: 'sawtooth', vol: 0.2, slideTo: 80 });
          this._noise(0.15, { vol: 0.2, filter: 900 });
          break;
        case 'lose':
          [392, 330, 262, 196].forEach((f, i) => this._tone(f, 0.28, { type: 'triangle', vol: 0.25, delay: i * 0.18 }));
          break;
        case 'win':
          [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
            this._tone(f, i === 5 ? 0.5 : 0.15, { type: 'square', vol: 0.12, delay: i * 0.11 }));
          break;
        case 'tick': this._tone(660, 0.12, { type: 'sine', vol: 0.3 }); break;
        case 'go': this._tone(1320, 0.4, { type: 'sine', vol: 0.3 }); break;
        case 'portal':
          this._tone(200, 0.6, { type: 'sine', vol: 0.25, slideTo: 1200 });
          this._tone(300, 0.6, { type: 'triangle', vol: 0.1, slideTo: 1800, delay: 0.05 });
          break;
        case 'click': this._tone(800, 0.05, { type: 'square', vol: 0.08 }); break;
        case 'laser':
          this._tone(1480, 0.09, { type: 'sine', vol: 0.16, slideTo: 1860 });
          break;
        case 'motor':
          this._tone(110, 0.14, { type: 'triangle', vol: 0.10, slideTo: 125 });
          break;
        case 'xray':
          // Giro del tubo de rayos X + disparo de exposición
          this._tone(180, 0.85, { type: 'sawtooth', vol: 0.09, slideTo: 520 });
          this._tone(880, 0.18, { type: 'sine', vol: 0.18, delay: 0.85 });
          this._tone(440, 1.15, { type: 'triangle', vol: 0.11, delay: 1.05, slideTo: 420 });
          this._tone(1047, 0.22, { type: 'sine', vol: 0.16, delay: 2.2 });
          break;
        case 'beep':
          this._tone(920, 0.08, { type: 'sine', vol: 0.14 });
          break;
        case 'star':
          [659, 880, 1175].forEach((f, i) =>
            this._tone(f, 0.2, { type: 'triangle', vol: 0.2, delay: i * 0.09 }));
          break;
        default: break;
      }
    } catch (_) { /* nunca romper el juego por el audio */ }
  }
}
