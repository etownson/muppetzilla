// All voices are synthesized on the user's device. One stereo room and one
// dynamics bus keep consecutive impacts in the same acoustic space.
export class SoundEngine {
  enabled = false;
  paused = false;

  toggle() {
    if (!this.ctx) {
      this.init(new AudioContext());
      setInterval(() => this.score(),120);
    }
    this.enabled = !this.enabled;
    this.sync();
    return this.enabled;
  }

  setPaused(value) {
    this.paused = value;
    this.sync();
  }

  sync() {
    if (!this.ctx) return;
    const live = this.enabled && !this.paused;
    clearTimeout(this.sleep);
    if (live) { this.ctx.resume(); this.score(); }
    const volume = this.master.gain;
    volume.cancelScheduledValues(this.ctx.currentTime);
    volume.setTargetAtTime(live ? 0.72 : 0,this.ctx.currentTime,0.035);
    if (!live) this.sleep = setTimeout(() => this.ctx.suspend(),220);
  }

  init(c) {
    this.ctx = c;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);
    this.bus = c.createDynamicsCompressor();
    this.bus.threshold.value = -10;
    this.bus.knee.value = 8;
    this.bus.ratio.value = 6;
    this.bus.attack.value = 0.002;
    this.bus.release.value = 0.19;
    this.bus.connect(this.master);
    // Route the entire score through one fader, including already scheduled notes.
    this.music = c.createGain();
    const musicEQ = c.createBiquadFilter();
    musicEQ.type = 'highpass';
    musicEQ.frequency.value = 94;
    musicEQ.Q.value = 0.58;
    this.music.connect(musicEQ).connect(this.bus);
    this.lastAlarm = -Infinity;
    this.room = c.createConvolver();
    const impulse = c.createBuffer(2,Math.round(c.sampleRate*2.7),c.sampleRate);
    for (let channel=0;channel<2;channel++) {
      const samples = impulse.getChannelData(channel);
      for (let i=0;i<samples.length;i++) {
        const t = i/c.sampleRate;
        if (t > 0.055) samples[i] = (Math.random()*2-1)*Math.exp(-t*2.95);
      }
      for (const t of [0.09,0.172,0.293]) samples[Math.floor((t+channel*0.011)*c.sampleRate)] = 8;
    }
    this.room.buffer = impulse;
    const send = c.createGain();
    send.gain.value = 0.36;
    musicEQ.connect(this.room);
    this.room.connect(send).connect(this.bus);
    this.noise = c.createBuffer(1,c.sampleRate*5,c.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
    this.nextBeat = c.currentTime;
    this.beat = 0;
  }

  // Decay in two stages. Holding the body of each sound before fading
  // the tail keeps low notes audible for several cycles.
  voice(type, t, from, to, level, attack, length, pan=0, options={}) {
    const { cutoff=2400, pitchTime=length*0.78, decay=0.25, music=false, dry=false } = options;
    const c = this.ctx;
    const noise = type === 'noise';
    const src = noise ? c.createBufferSource() : c.createOscillator();
    const filter = c.createBiquadFilter();
    if (noise) {
      src.buffer = this.noise;
      src.loop = true;
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
    } else {
      src.type = type;
      filter.frequency.value = cutoff;
      filter.Q.value = 0.22;
    }
    const pitch = noise ? filter.frequency : src.frequency;
    pitch.setValueAtTime(from,t);
    pitch.exponentialRampToValueAtTime(to,t+pitchTime);
    const envelope = c.createGain();
    const gain = envelope.gain;
    gain.setValueAtTime(0,t);
    gain.linearRampToValueAtTime(level,t+attack);
    gain.exponentialRampToValueAtTime(level*0.27,t+attack+(length-attack)*decay);
    gain.exponentialRampToValueAtTime(0.00001,t+length);
    const stereo = c.createStereoPanner();
    stereo.pan.value = pan;
    src.connect(filter).connect(envelope).connect(stereo);
    stereo.connect(music ? this.music : this.bus);
    if (!music && !dry) stereo.connect(this.room);
    if (noise) src.start(t,Math.random()*4);
    else src.start(t);
    src.stop(t+length+0.02);
  }

  score(until) {
    if (!this.enabled || this.paused) return;
    const now = this.ctx.currentTime;
    until ??= now + 0.35;
    // Skip missed ticks after tab throttling without bunching them together.
    const tick = 60 / 88 / 4;
    const missed = Math.max(0,Math.ceil((now-this.nextBeat)/tick));
    this.nextBeat += missed*tick;
    this.beat += missed;
    while (this.nextBeat < until) {
      this.playTick(this.beat++,this.nextBeat);
      this.nextBeat += tick;
    }
  }

  playTick(beat,t) {
    const bar = Math.floor(beat/16)%12;
    const step = beat%16;
    const build = Math.min(bar/9,1);
    const note = semitones => 146.832 * 2**(semitones/12);
    const bass = [0,0,-4,-4,-5,-5,-4,-2,0,1,-5,-5][bar];
    const high = [7,9,10,12,10,9,12,14,15,17,16,13][bar];
    const strings = (hz,level,attack,duration,pan,cutoff) => {
      this.voice('sawtooth',t,hz*0.996,hz*1.002,level,attack,duration,pan,
        {music:true,cutoff,decay:0.5});
    };

    if (step === 0) {
      // Hold the pedal tone under shifting harmonies. Leave the last bar sparse.
      strings(note(bass),0.041,0.55,3.85,-0.38,370);
      strings(note(0),0.028,1.02,3.45,0.48,460);
      if (bar >= 2) {
        strings(note(high),0.014+build*0.011,1.38,3.6,0.4,840);
        strings(note(high)*1.007,0.012,1.04,3.85,-0.52,830);
      }
      // Street ambience and weather stay outside the music fader.
      this.voice('noise',t,315,180,0.092,1.34,5.6,-0.45);
      this.voice('noise',t,760,530,0.034,1.57,5.5,0.6);
      if (this.raining) {
        for (const side of [-0.85,0.85]) this.voice('noise',t,3600,2400,0.048,1.6,5.7,side);
      }
    }

    if (bar === 11) return;
    // A syncopated cello pulse grows into eighth notes and a higher answer.
    const accent = step === 0 || step === 6 || step === 12;
    if (accent || (bar >= 3 && step%4 === 0) || (bar >= 6 && step%2 === 0)) {
      const hz = note(step === 6 ? 7 : step === 12 ? bass : 0);
      const level = accent ? 0.059 : 0.034;
      strings(hz,level,0.024,0.4,step%4 ? 0.29 : -0.29,510+build*300);
      this.voice('noise',t,1550,450,0.036,0.013,0.19,0.17,{music:true});
    }
    if (bar >= 7 && step%4 === 3) {
      const answer = [12,high,19,high][Math.floor(step/4)];
      strings(note(answer),0.023,0.021,0.28,0.52,1080);
    }
  }

  duck(t,level,hold) {
    const fader = this.music.gain;
    fader.cancelScheduledValues(t);
    fader.setTargetAtTime(level,t,0.012);
    fader.setTargetAtTime(1,t+hold,0.26);
  }

  playStep(pan, weight) {
    if (!this.enabled || this.paused) return;
    const t = this.ctx.currentTime;
    this.voice('triangle',t,91,42,0.115*weight,0.014,0.43,pan,{cutoff:210});
    this.voice('noise',t,340,75,0.22*weight,0.009,0.36,pan);
  }

  playLaunchWhoosh(launch,pan) {
    if (!this.enabled || this.paused) return;
    const t = this.ctx.currentTime;
    if (!launch) {
      // The lift strains and creaks. Save the displacement of air for release.
      this.voice('noise',t,120,350,0.35,0.48,1.25,pan);
      this.voice('triangle',t,73,124,0.119,0.39,1.14,pan,{cutoff:305});
      for (let i=0;i<6;i++) {
        this.voice('noise',t+0.11+i*0.067,690+i*63,210,0.14,0.013,0.19,pan);
      }
      return;
    }
    const rise = 0.14 + Math.random()*0.063;
    this.voice('noise',t,125,870,0.39,rise,rise+0.49,pan,{pitchTime:rise});
    this.voice('noise',t+rise*0.72,460,73,0.63,0.09,1.12,pan*0.56,{pitchTime:0.55});
    this.voice('noise',t+rise,1650,370,0.09,0.018,0.52,-pan*0.48);
    this.voice('triangle',t,174,68,0.086,rise,rise+0.68,pan,{cutoff:340});
  }

  playImpact(result,pan=0,tag) {
    if (!this.enabled || this.paused) return;
    const t = this.ctx.currentTime;
    const {targetType, kineticEnergyKJ, visualSpectacle} = result;
    // A pole may get clipped on the same frame as a landing. Let it rattle
    // without stacking a second full-strength bass hit on that landing.
    if (targetType === 'lamppost') {
      for (const f of [214,359,587]) this.voice('triangle',t,f,f*0.83,0.074,0.006,1.22,pan);
      return;
    }
    const jab = tag === 'JAB';
    const body = targetType === 'muppet';
    const wall = tag === 'WALL_SLAM' || tag === 'TOWER_PUNCH';
    const ground = tag === 'BODY_LANDING' || tag === 'TAXI_STOMP';
    const slam = ground || wall;
    const energy = Math.min(1,Math.sqrt(kineticEnergyKJ/1300));
    const weight = (0.46 + 0.23*visualSpectacle + 0.38*energy) * (jab ? 0.55 : 1);
    const pitch = (jab ? 1.53 : ground ? 0.89 : wall ? 0.97 : 1.13) * (0.96+Math.random()*0.08);
    const tail = jab ? 0.46 : ground ? 1.78 : wall ? 1.39 : 0.98;
    this.duck(t,jab ? 0.72 : slam ? 0.33 : 0.46,jab ? 0.07 : 0.23);

    // Contact, then a fast drop into the resonant thud. Keep the deep
    // pressure wave centered, with an audible octave for small speakers.
    this.voice('noise',t,body ? 900 : 1800,320,weight*0.83,0.003,0.21,pan,{pitchTime:0.072});
    this.voice('sine',t,154*pitch,56*pitch,weight*0.9,0.007,0.42,pan*0.4,
      {pitchTime:0.082,dry:true});
    this.voice('triangle',t+0.016,181*pitch,98*pitch,weight*0.39,0.018,tail*0.66,pan*0.25,
      {cutoff:360,pitchTime:0.14});
    this.voice('sine',t+0.05,54*pitch,36*pitch,weight*0.68,0.048,tail,0,
      {decay:0.36,dry:true});
    this.voice('noise',t+0.013,320,72,weight*1.82,0.026,tail,pan*0.45,{pitchTime:0.24});
    if (!jab) {
      // Irregular, delayed rolls off the two sides of the street.
      for (const side of [-1,1]) {
        const echo = t + (side < 0 ? 0.106 : 0.173);
        this.voice('noise',echo,232,68,weight*0.79,0.057,tail*1.23,side*0.69,
          {pitchTime:0.51,decay:0.44});
        this.voice('noise',echo+0.18,530,1180,weight*0.062,0.36,2.24,side*0.81);
      }
    }
    if (ground) {
      // A second wave rolls through the road, followed by settling grit.
      this.voice('noise',t+0.24,145,53,weight*1.04,0.13,1.85,pan*0.31,{decay:0.4});
      for (let i=0;i<13;i++) {
        const at = t+0.21+Math.random()**2*0.85;
        this.voice('noise',at,980+Math.random()*2100,410,0.11*weight,0.002,0.13,Math.random()*1.6-0.8);
      }
    }
    this.materialSound(result,t,pan,weight);
  }

  materialSound(result,t,pan,weight) {
    const code = result.outcomeCode;
    if (result.targetType === 'muppet') {
      this.voice('noise',t+0.019,580,165,weight*0.86,0.035,0.63,pan);
      this.voice('triangle',t+0.058,225,93,weight*0.135,0.023,0.36,pan,{cutoff:500});
    }
    if (result.alarmTriggered) {
      const crushed = code === 'CAR_CRUSHED';
      for (const f of [165,289,476,824]) {
        this.voice('triangle',t+0.04,f,f*(crushed ? 0.48 : 0.88),0.087,0.006,0.83,pan);
      }
      if (crushed) {
        for (let i=0;i<7;i++) {
          this.voice('noise',t+0.04+i*0.043,2350,380,0.27,0.003,0.29,pan,{pitchTime:0.07});
        }
      }
      if (t-this.lastAlarm > 4) {
        this.lastAlarm = t;
        for (let i=0;i<2;i++) this.voice('square',t+0.5+i*0.39,580,548,0.031,0.02,0.22,pan,{cutoff:1000});
      }
    }
    if (code === 'CONCRETE_SHATTER') {
      for (let i=0;i<10;i++) {
        this.voice('noise',t+Math.random()*0.71,375+Math.random()*750,108,0.5,0.006,0.52,pan);
      }
    } else if (code === 'GLASS_SHATTER') {
      this.voice('noise',t+0.035,5400,1100,0.34,0.029,1.29,pan);
      for (let i=0;i<16;i++) {
        const f = Math.random()*3100+1300;
        this.voice('sine',t+Math.random()*1.21,f,f*0.98,0.024,0.003,0.36,pan,{cutoff:5600});
      }
    } else if (code === 'GLASS_SMUDGE') {
      // Flexing panes and a short descending squeak from the fleece.
      for (const f of [321,508,718]) this.voice('sine',t+0.07,f,f*0.97,0.073,0.021,1.36,pan);
      this.voice('triangle',t+0.19,867,328,0.079,0.066,0.48,pan,{cutoff:1310,pitchTime:0.27});
    }
  }
}
