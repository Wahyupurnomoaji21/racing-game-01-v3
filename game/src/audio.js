// Neon Coast GP — synthesized sound. No audio files: every sound is a WebAudio
// oscillator / noise node built in code (engine hum follows speed, skid is filtered
// noise, countdown beeps, boost whoosh, collision thud, finish fanfare arpeggio).
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.skidSrc = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: two detuned saws through a low-pass, gain follows throttle.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 28;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 900; filt.Q.value = 2;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filt); this.engineOsc2.connect(filt);
    filt.connect(this.engineGain); this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start(); this.engineOsc2.start();
    // Skid: looped white noise through a band-pass.
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = this.ctx.createBufferSource();
    this.skidSrc.buffer = buf; this.skidSrc.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 850; bp.Q.value = 1.2;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(bp); bp.connect(this.skidGain); this.skidGain.connect(this.ctx.destination);
    this.skidSrc.start();
  }

  setEngine(speedNorm, throttle, active) {
    if (!this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      return;
    }
    const t = this.ctx.currentTime;
    const freq = 52 + speedNorm * 210 + (throttle ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 3, t, 0.06);
    const target = active ? 0.045 + speedNorm * 0.05 + (throttle ? 0.02 : 0) : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
  }

  setSkid(amount) {
    if (!this.ctx) return;
    const target = this.muted ? 0 : Math.min(0.14, amount * 0.14);
    this.skidGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  beep(freq = 440, dur = 0.14, type = 'sine', vol = 0.22) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  countdownBeep(final) { this.beep(final ? 880 : 440, final ? 0.5 : 0.16, 'square', 0.18); }

  boost() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(720, t + 0.5);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.6);
  }

  thud() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.25);
  }

  fanfare() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.34, 'triangle', 0.22), i * 130);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    if (this.skidGain) this.skidGain.gain.value = 0;
    return this.muted;
  }
}
