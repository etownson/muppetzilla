/**
 * Procedural Web Audio Soundscape driven strictly by real physics impact outcomes.
 * Zero external audio assets required — unlocks cleanly on user interaction.
 */

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.masterGain = null;
  }

  toggle() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.45;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.enabled = !this.enabled;
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.45 : 0.0, this.ctx.currentTime, 0.05);
    return this.enabled;
  }

  _createNoiseBuffer(durationSec = 0.6) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * durationSec);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playLaunchWhoosh(isScream = true) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Giant plush air-displacement whoosh!
    const noise = this.ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(0.55);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(780, now + 0.24);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.52);
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);

    if (isScream) {
      this._playMuppetWarble();
    }
  }

  playImpact(impactResult) {
    if (!this.enabled || !this.ctx) return;
    const { outcomeCode } = impactResult;

    if (outcomeCode === 'HARMLESS_SQUISH' || outcomeCode === 'MUPPET_BOUNCE' || outcomeCode === 'PILLOW_BOOP') {
      this._playFoamFwomp();
      if (Math.random() < 0.65) this._playMuppetWarble();
    } else if (outcomeCode === 'GLASS_SMUDGE') {
      this._playFoamFwomp();
      this._playGlassSqueak();
    } else if (outcomeCode === 'CAR_BOUNCED') {
      this._playFoamFwomp();
      this._playCarAlarm();
    } else if (outcomeCode === 'CAR_DENTED' || outcomeCode === 'CAR_CRUSHED') {
      this._playHeavyCrunch();
      this._playCarAlarm();
    } else if (outcomeCode === 'GLASS_SHATTER') {
      this._playGlassShatter();
    } else if (outcomeCode === 'CONCRETE_SHATTER') {
      this._playHeavyCrunch();
      this._playGlassShatter();
    } else if (outcomeCode === 'POLE_BENT' || outcomeCode === 'POLE_SNAPPED') {
      this._playMetalTwang();
    } else {
      this._playFoamFwomp();
    }
  }

  /** Soft muffled giant-sofa-cushion FWOMP! */
  _playFoamFwomp() {
    const now = this.ctx.currentTime;
    // Low pillow thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    gain.gain.setValueAtTime(0.65, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);

    // Fluffy air-puff whoosh
    const noise = this.ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(0.32);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.28);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
  }

  /** Squeaky nylon-fleece rub on office skyscraper glass! */
  _playGlassSqueak() {
    const now = this.ctx.currentTime + 0.08;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.linearRampToValueAtTime(1180, now + 0.14);
    osc.frequency.linearRampToValueAtTime(890, now + 0.26);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Hilarious warbly Muppet monster bellow! */
  _playMuppetWarble() {
    const now = this.ctx.currentTime + 0.05;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const baseFreq = 145 + Math.random() * 85;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.linearRampToValueAtTime(baseFreq * 1.38, now + 0.18);
    osc.frequency.linearRampToValueAtTime(baseFreq * 0.78, now + 0.55);

    lfo.frequency.value = 18;
    lfoGain.gain.value = 22;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 2.8;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.65);
    lfo.stop(now + 0.65);
  }

  /** Classic NYC car alarm chirps! */
  _playCarAlarm() {
    const now = this.ctx.currentTime + 0.12;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.34;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(495, t);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.19);
    }
  }

  _playMetalTwang() {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.45);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  _playGlassShatter() {
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(0.7);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2200;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  _playHeavyCrunch() {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    gain.gain.setValueAtTime(0.75, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.62);
  }
}
