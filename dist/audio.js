// All timings are on the audio clock. The render loop is only a look-ahead
// scheduler, so a dropped frame never changes the pitch of a note or a sweep.
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const limit = n => Math.max(0, Math.min(1, n || 0));
const random = (a, b) => a + (b - a) * Math.random();
const floorGain = 0.00001;

// Bass, inner voices and upper extensions. The journey opens and closes in D.
// Sustained A, D and F# let tails of neighboring regions ring through one another.
const scores = [
  [[38,50,57,61,66], [43,50,57,59,66], [47,54,57,62,66], [45,52,57,59,64]], // Sun
  [[45,52,59,61,64], [42,49,57,61,64], [40,52,55,62,66], [38,50,57,61,64]], // Mercury
  [[43,50,54,59,62], [40,47,55,59,66], [38,50,57,64,66], [45,52,57,59,62]], // Venus
  [[38,50,57,64,66], [42,49,57,61,64], [43,50,57,59,62], [38,50,54,59,64]], // Earth / Moon
  [[35,47,54,57,62], [43,50,54,59,61], [40,47,55,59,62], [42,49,52,59,61]], // Mars
  [[42,49,52,57,61], [42,50,54,57,62], [40,47,55,59,62], [35,47,54,61,62]], // Main belt
  [[38,45,54,57,64], [31,43,50,59,66], [35,47,54,62,66], [33,45,52,59,62]], // Jupiter
  [[43,50,54,59,61], [38,50,57,61,66], [40,47,55,62,66], [45,52,57,59,64]], // Saturn
  [[40,52,55,62,66], [43,50,57,61,66], [38,50,54,59,64], [45,52,59,62,64]], // Uranus
  [[35,47,54,61,62], [40,47,55,59,66], [43,50,54,59,61], [42,49,52,59,61]], // Neptune
  [[38,50,57,64,66], [43,50,54,59,62], [45,52,57,59,62], [38,50,57,62,66]]  // Heliopause
];
// Measures are in seconds. Stereo width, note density, engine color and pulse
// count are independent, so a quieter section can still feel expansive.
const regions = [
  {bar: 8.4, cutoff:2350, width:0.91, motif:0, pulses:0, engine:1.04},
  {bar: 6.9, cutoff:1950, width:0.78, motif:1, pulses:4, engine:1.12},
  {bar: 9.2, cutoff:1590, width:1.04, motif:3, pulses:0, engine:0.97},
  {bar:10.2, cutoff:1280, width:1.11, motif:4, pulses:0, engine:0.85},
  {bar: 7.4, cutoff:1170, width:0.92, motif:2, pulses:4, engine:0.96},
  {bar: 5.8, cutoff:1490, width:0.82, motif:5, pulses:8, engine:1.15},
  {bar: 9.3, cutoff:2120, width:1.27, motif:0, pulses:0, engine:0.87},
  {bar: 9.7, cutoff:2450, width:1.32, motif:6, pulses:0, engine:0.95},
  {bar: 8.9, cutoff:1730, width:1.36, motif:3, pulses:0, engine:0.93},
  {bar: 9.4, cutoff: 990, width:1.24, motif:4, pulses:3, engine:0.83},
  {bar:10.5, cutoff:2640, width:1.39, motif:7, pulses:0, engine:1.02}
];
// Positions in eighths of a measure, chord voice, octave displacement.
const motifs = [
  [[1,3,1],[4,2,1],[5,4,1]],
  [[0,1,1],[3,4,1],[4,3,1],[6,2,1]],
  [[1,2,1],[2,3,1],[4,4,1],[7,1,1]],
  [[2,3,1],[3,2,1],[6,1,2]],
  [[0.5,2,1],[2.5,4,1],[5,3,1]],
  [[0,1,1],[1.5,2,1],[3,3,1],[4,1,1],[5.5,4,1],[7,2,1]],
  [[0,1,2],[1,3,1],[2.5,4,1],[4,2,1],[6,3,1]],
  [[0,2,1],[1.5,3,1],[2.5,4,1],[4,2,2],[6.5,1,2]]
];

export class Soundscape {
  constructor() {
    this.muted = false;
    this.sector = 0;
    this.menu = true;
    this.paused = false;
    this.measureIndex = 0;
    this.scoreSector = -1;
    this.lastMeasure = -Infinity;
    this.progress = 0;
    this.brake = 0;
    this.lastGate = -1;
    this.chord = scores[0][0];
    this.queue = [];
    this.lastWarp = -1;
    this.lastUI = this.lastRing = this.lastUpdate = -1;
    this.shot = 0;
    this.boost = 0;
  }

  // Invoke in a trusted user gesture. It is safe to call this on every click.
  start() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!this.ctx) {
      try { this.ctx = new Audio({latencyHint:'interactive'}); }
      catch { return; }
      this._build();
    }
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(value) {
    this.muted = Boolean(value);
    if (this.ctx) this._target(this.master.gain, this.muted ? 0 : 0.9, 0.014);
  }

  _target(param, value, tau) {
    // Don't fill the automation queue with identical events at display rate.
    if (param._destinationValue === value) return;
    param._destinationValue = value;
    param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  _gain(level, output) {
    const node = this.ctx.createGain();
    node.gain.value = level;
    if (output) node.connect(output);
    return node;
  }

  _filter(type, frequency, q, output) {
    const node = this.ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    if (output) node.connect(output);
    return node;
  }

  _pan(pan, output) {
    const node = this.ctx.createStereoPanner();
    node.pan.value = pan;
    node.connect(output);
    return node;
  }

  _wave(harmonics) {
    return this.ctx.createPeriodicWave(new Float32Array(harmonics.length),
      new Float32Array(harmonics));
  }

  _osc(shape, frequency, output) {
    const node = this.ctx.createOscillator();
    if (typeof shape === 'string') node.type = shape;
    else node.setPeriodicWave(shape);
    node.frequency.value = frequency;
    node.connect(output);
    return node;
  }

  _lfo(rate, amount, target) {
    this._osc('sine', rate, this._gain(amount, target)).start();
  }

  _build() {
    const ctx = this.ctx;
    this.master = this._gain(this.muted ? 0 : 0.9, ctx.destination);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 10;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.24;
    // Transparent at ordinary levels. Catch the first few milliseconds of
    // coincident transients before the dynamics compressor has reacted.
    const guard = ctx.createWaveShaper();
    guard.curve = Float32Array.from({length:2049}, (_,i)=>{
      const x = i / 1024 - 1, a = Math.abs(x);
      return a <= 0.64 ? x : Math.sign(x) * (0.64 + 0.31 * Math.tanh((a - 0.64) / 0.31));
    });
    compressor.connect(guard); guard.connect(this.master);
    const mix = this._filter('highpass', 25, 0.5, compressor);
    this.musicFilter = this._filter('lowpass', 4650, 0.52, mix);
    this.music = this._gain(0.82, this.musicFilter);
    this.sfx = this._gain(0.76, mix);
    this.interface = this._gain(0.7, mix);
    this.flight = this._gain(0, mix);
    this.duck = this._gain(1, this.music);
    this.notes = this._gain(1, this.duck);
    this.pad = this._gain(1, this.duck);
    this.haze = this._wave([0,1,0.27,0.16,0.12,0.05,0.035,0.018,0.012]);
    this.glass = this._wave([0,1,0.16,0.025,0.055,0.01,0.002,0.005]);
    this.chorale = this._wave([0,1,0.38,0.28,0.108,0.072,0.04,0.032,0.012,0.006]);
    this.turbine = this._wave([0,1,0.41,0.18,0.21,0.045,0.033,0.03,0.015]);

    // A shared diffuse space with different early reflections in each ear.
    const room = ctx.createConvolver();
    const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.25), ctx.sampleRate);
    this.noise = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 4.1), ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      const noise = this.noise.getChannelData(channel);
      for (let i = 0; i < noise.length; i++) noise[i] = 2 * Math.random() - 1;
      let diffuse = 0;
      for (let i = Math.floor(ctx.sampleRate * 0.021); i < data.length; i++) {
        const t = i / ctx.sampleRate;
        diffuse = diffuse * 0.73 + random(-0.27, 0.27);
        data[i] = diffuse * Math.exp(-t * 2.13) * Math.min(1, (t - 0.021) * 25);
      }
      for (const t of [0.037,0.056,0.083,0.121,0.159]) {
        data[Math.floor((t + random(0,0.009)) * ctx.sampleRate)] = random(0.65,1.1);
      }
    }
    room.buffer = impulse;
    const roomIn = this._filter('highpass', 180, 0.5, room);
    room.connect(this._filter('lowpass', 5300, 0.6, this._gain(0.49, mix)));
    this.duck.connect(this._gain(0.62, roomIn));
    this.sfx.connect(this._gain(0.32, roomIn));
    this.interface.connect(this._gain(0.26, roomIn));
    // Tape-like alternating echoes only on the high notes, clear of the bass.
    const echoL = ctx.createDelay(1), echoR = ctx.createDelay(1);
    echoL.delayTime.value = 0.39;
    echoR.delayTime.value = 0.367;
    this.notes.connect(this._gain(0.29, echoL));
    echoL.connect(this._pan(-0.66, this.duck));
    echoR.connect(this._pan(0.66, this.duck));
    echoL.connect(this._gain(0.66, echoR));
    echoR.connect(this._filter('lowpass', 2200, 0.5, this._gain(0.37, echoL)));

    // Steady power train. Two detuned fundamentals beat together, while
    // independent moving bands of stereo noise carry the change in speed.
    this.humLevel = this._gain(0, this.flight);
    this.hum = this._osc(this.turbine, 45, this._pan(-0.24, this.humLevel));
    this.hum2 = this._osc(this.turbine, 45.47, this._pan(0.24, this.humLevel));
    this.whineLevel = this._gain(0, this.flight);
    this.whine = this._osc(this.glass, 135, this.whineLevel);
    this.hum.start(); this.hum2.start(); this.whine.start();
    this._lfo(0.43, 1.7, this.whine.frequency);
    this.windLevel = this._gain(0, this.flight);
    this.airLevel = this._gain(0, this.flight);
    this.wind = this._filter('lowpass', 260, 0.75, this.windLevel);
    this.air = this._filter('bandpass', 1500, 0.66, this.airLevel);
    this._lfo(0.22, 65, this.air.frequency);
    // A descending electrical whirr and soft pressure hiss follow analog brake
    // strength. No new sources are needed for taps or a prolonged hold.
    this.brakeLevel = this._gain(0, this.flight);
    this.retarder = this._osc(this.glass, 245, this.brakeLevel);
    this.retarder.start();
    this._lfo(2.45, 2.4, this.retarder.frequency);
    this.hissLevel = this._gain(0, this.flight);
    this.hiss = this._filter('bandpass', 1620, 1.8, this.hissLevel);
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    wind.connect(this.wind); wind.connect(this.air); wind.connect(this.hiss);
    wind.start();
    this.nextMeasure = ctx.currentTime + 0.04;
  }

  // Every short-lived source is explicitly stopped. No timers or JS callbacks
  // retain its filter/panner chain once the audio graph releases the source.
  _env(output, t, level, attack, duration) {
    const env = this._gain(0, output);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + attack);
    env.gain.exponentialRampToValueAtTime(floorGain, t + duration);
    env.gain.linearRampToValueAtTime(0, t + duration + 0.01);
    return env;
  }

  _tone(shape, from, to, t, duration, level, output, pan = 0, attack = 0.009, sweep = 0.82) {
    const env = this._env(pan ? this._pan(pan, output) : output, t, level, attack, duration);
    const osc = this._osc(shape, from, env);
    if (from !== to) {
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + duration * sweep);
    }
    osc.start(t);
    osc.stop(t + duration + 0.02);
    return osc;
  }

  _rush(from, to, t, duration, level, output, attack = 0.01, q = 0.7, type = 'bandpass') {
    const filter = this._filter(type, from, q, this._env(output, t, level, attack, duration));
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration * 0.86);
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.connect(filter);
    source.start(t, random(0, this.noise.duration));
    source.stop(t + duration + 0.02);
  }

  _swell(t, chord, length, sector) {
    const region = regions[sector], broad = sector === 6 || sector === 7;
    const clear = sector === 3 || sector >= 8;
    const pan = [0, -0.43, 0.44, -0.65, 0.63];
    const volume = [0.067, 0.045, 0.038, 0.039, 0.027];
    this.currentPad = this._gain(1, this.pad);
    const filter = this._filter('lowpass', 430, 0.52, this.currentPad);
    const cutoff = region.cutoff * (0.94 + this.progress * 0.14);
    filter.frequency.setValueAtTime(430, t);
    filter.frequency.exponentialRampToValueAtTime(cutoff, t + length * 0.51);
    filter.frequency.exponentialRampToValueAtTime(505, t + length + 2.4);
    chord.forEach((midi, voice) => {
      const start = t + voice * 0.057;
      const env = this._gain(0, filter);
      const level = volume[voice] * (clear ? 0.89 : 1);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(level, start + 1.7 + 0.13 * voice);
      env.gain.linearRampToValueAtTime(level * 0.81, t + length - 0.23);
      env.gain.linearRampToValueAtTime(0, t + length + 2.45);
      const frequency = hz(midi);
      const place = pan[voice] * region.width;
      const shape = broad ? this.chorale : clear && voice > 0 ? this.glass : this.haze;
      const carrier = this._osc(shape, frequency, this._pan(place, env));
      carrier.start(start); carrier.stop(t + length + 2.5);
      if (voice > 0) {
        const ghost = this._osc(this.glass, frequency, this._pan(-place, this._gain(0.58, env)));
        ghost.detune.value = (voice % 2 ? 1 : -1) * (sector === 3 ? 2.3 : random(3.6, 7.3));
        ghost.start(start); ghost.stop(t + length + 2.5);
      }
      // Slow upper-register harmonics bloom over the giants. At the edge of
      // the system the same layer moves up another octave and becomes pure.
      if (sector >= 6 && (voice === 1 || voice === 3)) {
        const high = sector === 8 || sector === 10;
        const top = this._osc(broad ? this.haze : 'sine', frequency * (high ? 4 : 2),
          this._pan(voice === 1 ? 0.84 : -0.84, this._gain(high ? 0.22 : 0.34, env)));
        top.detune.value = voice === 1 ? 1.6 : -2.3;
        top.start(start); top.stop(t + length + 2.5);
      }
    });
  }

  _score(now) {
    const s = this.sector, region = regions[s];
    // Change harmony on arrival, even mid-bar. Limit rapid menu preview
    // changes so only a bounded number of dissolving pads can coexist.
    const change = s !== this.scoreSector && now - this.lastMeasure >= 1.6;
    if (change || now + 0.15 >= this.nextMeasure) {
      const t = change ? now + 0.025 : Math.max(now + 0.012, this.nextMeasure);
      if (s !== this.scoreSector) {
        if (this.currentPad) {
          this.currentPad.gain.setValueAtTime(1,t);
          this.currentPad.gain.linearRampToValueAtTime(0,t + 2.05);
        }
        this.scoreSector = s;
        this.measureIndex = 0;
      }
      const i = this.measureIndex++, bar = region.bar;
      this.lastMeasure = t;
      this.chord = scores[s][i % 4];
      this._swell(t, this.chord, bar, s);
      this.queue = [];
      const motif = motifs[i % 4 === 3 ? (region.motif + 1) % motifs.length : region.motif];
      for (const [at, voice, octave] of motif) {
        const pitch = this.chord[voice] + octave * 12;
        const pan = random(-0.63,0.63) * region.width;
        const when = t + at * bar / 8;
        this.queue.push({t:when, pitch, pan});
        if ((s === 3 && voice === 4) || (s === 7 && voice === 3) || s === 10) {
          this.queue.push({t:when + 0.56, pitch:pitch + (s === 3 ? -12 : 12), pan:-pan, answer:true});
        }
      }
      for (let k = 0; k < region.pulses; k++) {
        const when = t + k * bar / region.pulses;
        const pitch = s === 5 && k % 4 === 3 ? this.chord[1] : this.chord[0] + (k % 3 ? 12 : 0);
        this.queue.push({t:when, pitch, bass:true, level:s===5 ? 0.048 : 0.027});
        if (s === 5) this.queue.push({t:when+bar/16, tick:true, pan:k%2 ? 0.45 : -0.45});
      }
      this.queue.sort((a,b) => a.t - b.t);
      this.nextMeasure = t + bar;
    }
    while (this.queue.length && this.queue[0].t <= now + 0.15) {
      const n = this.queue.shift();
      if (n.t < now - 0.15) continue;
      const t = Math.max(n.t, now + 0.003);
      if (n.tick) {
        this._rush(2200, 590, t, 0.205, 0.055, this._pan(n.pan,this.pad), 0.01, 2.3);
        continue;
      }
      const f = hz(n.pitch);
      if (n.bass) this._tone(this.haze, f * 1.008, f, t, 1.05, n.level, this.pad, 0, 0.06);
      else if (n.answer) this._tone('sine', f * 1.001, f, t, 4.9, 0.015, this.notes, n.pan, 0.21);
      else {
        const quiet = s === 3 || s === 9;
        this._tone(this.glass, f, f, t, s===5 ? 2.2 : 5.6, quiet ? 0.032 : 0.037, this.notes, n.pan, quiet ? 0.19 : 0.093);
        this._tone('sine', f * 2.003, f * 2, t, 2.8, quiet ? 0.005 : 0.009, this.notes, -n.pan, 0.043);
      }
    }
  }

  update(dt, {speed = 0, boost = 0, brake = 0, sector = 0, progress = 0, paused = false, menu = false, air = null, city = null} = {}) {
    this.paused = paused;
    this.menu = menu;
    this.sector = Math.min(regions.length - 1, Math.max(0, sector | 0));
    this.progress = limit(progress);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - this.lastUpdate < 0.023) return;
    this.lastUpdate = t;
    this._score(t);
    const b = limit(boost), v = limit(speed), r = limit(brake);
    const active = !paused && !menu;
    if(city&&!this.rainLevel){
      this.rainLevel=this._gain(0,this.sfx);
      const drops=this.ctx.createBufferSource();
      drops.buffer=this.noise;drops.loop=true;
      drops.connect(this._filter('bandpass',2350,.65,this.rainLevel));
      drops.connect(this._filter('lowpass',540,.55,this.rainLevel));drops.start();
    }
    if(this.rainLevel)this._target(this.rainLevel.gain,active&&city ? .063*(1-city.airMix) : 0,.48);
    if(active&&city?.stage==='street'){
      const step=Math.floor(city.foot/Math.PI);
      if(!city.driving&&city.grounded&&city.speed>.8&&this.stepIndex!==step){
        this._rush(900,175,t,.14,.075,this._pan(step%2?.16:-.16,this.sfx),.007);
        this._tone('sine',96,51,t,.09,.042,this.sfx);
      }
      if(city.hover&&!this.floating)this._rush(220,1290,t,.73,.13,this.sfx,.085);
      this.floating=city.hover;this.stepIndex=step;
    }
    if(city&&!this.driveLevel){
      this.driveLevel=this._gain(0,this.sfx);
      this.rotor=this.ctx.createOscillator();this.rotor.setPeriodicWave(this.turbine);
      this.rotor.connect(this.driveLevel);this.rotor.start();
    }
    if(this.driveLevel){
      const v=city?.speed||0,boost=city?.surge||0;
      this._target(this.driveLevel.gain,active&&city?.driving ? .031+v*.00065+boost*.021 : active&&city?.hover ? .023+.024*boost : 0,.098);
      this._target(this.rotor.frequency,city?.driving?47+v*2.52+boost*33:78+v*.92+boost*23,.086);
      if(city?.impact&&city.impact!==this.lastThud){
        this.lastThud=city.impact;
        this._rush(3600,210,t,.4,.19*city.impact.force,this.sfx,.01);
        this._tone('sine',107,38,t,.25,.125*city.impact.force,this.sfx);
      }
    }
    if(air&&!this.entryLevel){
      this.entryLevel=this._gain(0,this.sfx);
      this.airFilter=this._filter('bandpass',350,.79,this.entryLevel);
      const wind=this.ctx.createBufferSource();
      wind.buffer=this.noise;wind.loop=true;wind.connect(this.airFilter);
      this.shearLevel=this._gain(0,this.sfx);
      this.shear=this._filter('bandpass',1900,.84,this.shearLevel);
      this._lfo(.85,157,this.shear.frequency);wind.connect(this.shear);
      this.buffetLevel=this._gain(0,this.sfx);
      this.buffet=this._filter('lowpass',107,1.55,this.buffetLevel);
      this._lfo(7.3,13,this.buffet.frequency);wind.connect(this.buffet);wind.start();
    }
    if(this.entryLevel){
      const wind=air&&active?air.blend*(.042+.13*air.heat+.024*air.surfaceSpeed/air.velocity):0;
      const flightMix=city?city.airMix:1;
      const earth=air?.kind===0&&active?air.blend*flightMix:0;
      const transfer=city&&city.stage!=='street'&&active?Math.sin(Math.min(1,city.airMix)*Math.PI):0;
      const rush=earth*(air?.heat||0),layer=earth*Math.exp(-Math.abs((air?.h||0)-5.2)*.32);
      this._target(this.entryLevel.gain,wind*flightMix+transfer*.065,.18);
      this._target(this.shearLevel.gain,rush*.111+layer*.043+transfer*.057,.125);
      this._target(this.shear.frequency,1040+1770*rush+layer*540+transfer*850,.17);
      this._target(this.buffetLevel.gain,.35*rush+.133*layer+.16*transfer,.19);
      if(air)this._target(this.airFilter.frequency,air.heat*660+(air.giant?155:320)+55*Math.sin(air.age*2.2),.1);
    }
    if (this.boost < 0.12 && b >= 0.12 && active && !this.muted) {
      this._rush(165, 2700, t, 1.18, 0.35, this.sfx, 0.23, 0.85);
      this._tone(this.turbine, 56, 152, t, 1.05, 0.14, this.sfx, 0, 0.095);
    }
    this.boost = b;
    this.brake = r;
    this._target(this.flight.gain, active ? (city ? .13+.87*city.airMix : 1) : 0, 0.09);
    this._target(this.sfx.gain, paused ? 0 : 0.76, 0.04);
    this._target(this.music.gain, paused ? 0.32 : menu ? 0.89 : 0.78 - b * 0.13, 0.23);
    this._target(this.musicFilter.frequency, paused ? 560 : 4650, 0.18);
    // Allow each region's engine coloration to drift in, independent of throttle.
    const timbre = regions[this.sector].engine;
    const arrival = Math.round(limit((this.progress - 0.74) / 0.26) * 40) / 40;
    const pitch = 39 + v * 17 + b * 23 - r * 5 + (timbre - 1) * 11;
    this._target(this.hum.frequency, pitch, 0.14);
    this._target(this.hum2.frequency, pitch + 0.52 + b * 2, 0.15);
    this._target(this.whine.frequency, (118 + v * 71 + b * 171 + arrival * 22) * timbre, 0.28);
    this._target(this.whineLevel.gain, 0.002 + 0.002 * v + 0.009 * b + arrival * 0.003, 0.18);
    this._target(this.humLevel.gain, 0.017 + v * 0.012 + b * 0.024 - r * 0.007, 0.13);
    this._target(this.wind.frequency, (190 + v * 140 + b * 580) * timbre, 0.17);
    this._target(this.air.frequency, (910 + v * 390 + b * 1400 + arrival * 220) * timbre, 0.26);
    this._target(this.windLevel.gain, 0.105 + v * 0.105 + b * 0.28 - r * 0.042, 0.16);
    this._target(this.airLevel.gain, 0.009 + v * 0.018 + b * 0.061 + arrival * 0.006, 0.16);
    this._target(this.retarder.frequency, 245 - r * 142 + v * 23, 0.15);
    this._target(this.brakeLevel.gain, r * 0.025, 0.075);
    this._target(this.hiss.frequency, 1720 - r * 1130, 0.16);
    this._target(this.hissLevel.gain, r * 0.113, 0.09);
  }

  _duck(t, amount, duration) {
    const p = this.duck.gain;
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
    else { const current = p.value; p.cancelScheduledValues(t); p.setValueAtTime(current, t); }
    p.linearRampToValueAtTime(amount, t + 0.04);
    p.linearRampToValueAtTime(1, t + duration);
  }

  arrival() {
    if (!this.ctx || this.muted || this.paused) return;
    const t = this.ctx.currentTime;
    if (t - this.lastRing < 0.065) return;
    this.lastRing = t;
    const index = 0;
    const chord = this.chord.slice(1);
    const pitch = n => hz(chord[n % 4] + 12 * (1 + Math.floor(n / 4)));
    for (let k = 0; k < 3; k++) {
      const f = pitch(index + k);
      this._tone(this.glass, f * 0.996, f, t + k * 0.077, 1.5, 0.104 - k * 0.014, this.sfx, (k - 1) * 0.32, 0.012, 0.055);
    }
    this._rush(660, 3800, t, 0.91, 0.135, this.sfx, 0.092);
  }

  // Course rings climb a pentatonic scale, the finish resolves it.
  ring(index = 0, total = 12) {
    if (!this.ctx || this.muted || this.paused) return;
    const t = this.ctx.currentTime, scale = [0,2,4,7,9], step = Math.round(index / Math.max(1,total - 1) * 11);
    const f = hz(67 + scale[step % 5] + 12 * Math.floor(step / 5));
    this._tone(this.glass, f, f, t, .62, .1, this.sfx, 0, .004);
    this._tone('sine', f * 2.01, f * 2, t + .012, .3, .034, this.sfx, 0, .003);
    this._rush(900, 4200, t, .24, .05, this.sfx, .02);
  }
  finish(record = false) {
    if (!this.ctx || this.muted || this.paused) return;
    const t = this.ctx.currentTime;
    (record ? [67,71,74,79,86] : [67,71,74,79]).forEach((m,i) => this._tone(this.glass, hz(m), hz(m), t + i * .085, 1.6, .1 - i * .01, this.sfx, (i - 2) * .2, .006));
    this._rush(500, 5200, t, 1.1, .12, this.sfx, .1);
  }
  shutter() {
    if (!this.ctx || this.muted || this.paused) return;
    const t = this.ctx.currentTime;
    this._rush(3900, 1500, t, .05, .2, this.sfx, .002, 1.4);
    this._rush(2500, 900, t + .075, .07, .16, this.sfx, .002, 1.2);
    this._tone('sine', 1244, 1244, t + .1, .42, .034, this.sfx, 0, .004);
  }
  reentry(out=false) {
    if(!this.ctx||this.muted)return;
    const t=this.ctx.currentTime;
    this._rush(out?260:90,out?1500:710,t,2.85,.57,this.sfx,.42,.72,'lowpass');
    this._rush(out?320:2500,out?2500:180,t+.17,2.72,.28,this.sfx,.44,.9);
    this._tone(this.turbine,out?40:104,out?155:36,t,2.4,.14,this.sfx,0,.32,.62);
  }
  pressureAlert(){
    if(!this.ctx||this.muted)return;
    for(const d of [0,.29,.78])this._tone(this.glass,535,487,this.ctx.currentTime+d,.27,.095,this.sfx,0,.015,.25);
  }
  warp(gate = this.sector === 10 && this.progress >= 0.9) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (gate && this.sector === 10) {
      if (t - this.lastGate < 3) return;
      this.lastGate = this.lastWarp = t;
      this._duck(t, 0.31, 3.8);
      // The final gate glides into a high D major add9 chord. Let the long
      // echoes reach the results screen even after the flight bus closes.
      this._rush(180, 3700, t, 1.9, 0.42, this.interface, 0.53);
      this._rush(1070, 67, t+0.44, 2.8, 0.74, this.interface, 0.18, 0.68, 'lowpass');
      this._tone(this.chorale, 92, 36.71, t+0.35, 3.4, 0.28, this.interface, 0, 0.21, 0.28);
      [50,57,64,66,74,81].forEach((midi,i)=>{
        const f = hz(midi);
        this._tone(this.glass, f * 0.75, f, t + i * 0.115, 4.8, 0.064 - i * 0.005,
          this.interface, (i%2 ? 1 : -1) * (0.09+i*0.13), 0.51, 0.105);
      });
      return;
    }
    if (t - this.lastWarp < 0.34) return;
    this.lastWarp = t;
    this._duck(t, 0.31, 2.6);
    this._rush(110, 5100, t, 1.48, 0.53, this.sfx, 0.6, 0.64);
    this._rush(1400, 61, t + 0.55, 2.3, 0.96, this.sfx, 0.16, 0.65, 'lowpass');
    this._tone(this.turbine, 79, 33, t + 0.52, 2.12, 0.38, this.sfx, 0, 0.102, 0.34);
    for (let k = 0; k < 3; k++) {
      const f = hz(this.chord[k + 1] + 12);
      this._tone(this.glass, f * 0.52, f, t + k * 0.085, 2.93, 0.077, this.sfx, (k - 1) * 0.58, 0.54, 0.25);
    }
  }

  ui() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (t - this.lastUI < 0.063) return;
    this.lastUI = t;
    this._tone('sine', 766, 838, t, 0.115, 0.053, this.interface, 0, 0.004, 0.24);
    this._tone('sine', 1149, 1149, t + 0.041, 0.159, 0.028, this.interface, 0, 0.005);
  }
}
