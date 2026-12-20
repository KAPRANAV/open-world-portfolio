import { VehicleMode } from '../types/portfolio';

/**
 * Zero-dependency Web Audio procedural sound engine supporting:
 * - Deep realistic 4x4 Overland engine purr + gravel/river splash noise
 * - Authentic Helicopter rotor blade-pass thump + smooth turboshaft turbine whine
 * - Tactile impacts & horn
 */
export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private masterGain: GainNode | null = null;

  // Car nodes
  private carOsc1: OscillatorNode | null = null;
  private carOsc2: OscillatorNode | null = null;
  private carGain: GainNode | null = null;

  // Helicopter nodes (rotor thump LFO + turbine)
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliTurbineGain: GainNode | null = null;
  private heliRotorLfo: OscillatorNode | null = null;
  private heliRotorGain: GainNode | null = null;

  // Surface noise (drift / water splash)
  private surfaceNoiseGain: GainNode | null = null;
  private surfaceFilter: BiquadFilterNode | null = null;
  private sharedNoiseBuf: AudioBuffer | null = null;

  public toggle(): boolean {
    if (this.enabled) {
      this.disable();
      return false;
    }
    this.enable();
    return true;
  }

  public enable(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.22;
      this.masterGain.connect(this.ctx.destination);

      // Shared white-noise buffer
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      this.sharedNoiseBuf = noiseBuf;

      // 1) Car deep 4x4 engine
      const carFilter = this.ctx.createBiquadFilter();
      carFilter.type = 'lowpass';
      carFilter.frequency.value = 220;

      this.carGain = this.ctx.createGain();
      this.carGain.gain.value = 0.06;

      this.carOsc1 = this.ctx.createOscillator();
      this.carOsc1.type = 'sawtooth';
      this.carOsc1.frequency.value = 48;

      this.carOsc2 = this.ctx.createOscillator();
      this.carOsc2.type = 'triangle';
      this.carOsc2.frequency.value = 24;

      this.carOsc1.connect(carFilter);
      this.carOsc2.connect(carFilter);
      carFilter.connect(this.carGain);
      this.carGain.connect(this.masterGain);
      this.carOsc1.start();
      this.carOsc2.start();

      // 2) Helicopter rhythmic rotor thump (low-pass filtered noise pulsed by blade-pass LFO!)
      const rotorNoise = this.ctx.createBufferSource();
      rotorNoise.buffer = noiseBuf;
      rotorNoise.loop = true;

      const rotorLP = this.ctx.createBiquadFilter();
      rotorLP.type = 'lowpass';
      rotorLP.frequency.value = 165;

      const rotorPulseGain = this.ctx.createGain();
      rotorPulseGain.gain.value = 0.55;

      this.heliRotorLfo = this.ctx.createOscillator();
      this.heliRotorLfo.type = 'sine';
      this.heliRotorLfo.frequency.value = 11; // blade pass Hz
      const lfoDepth = this.ctx.createGain();
      lfoDepth.gain.value = 0.45;
      this.heliRotorLfo.connect(lfoDepth);
      lfoDepth.connect(rotorPulseGain.gain);
      this.heliRotorLfo.start();

      this.heliRotorGain = this.ctx.createGain();
      this.heliRotorGain.gain.value = 0;

      rotorNoise.connect(rotorLP);
      rotorLP.connect(rotorPulseGain);
      rotorPulseGain.connect(this.heliRotorGain);
      this.heliRotorGain.connect(this.masterGain);
      rotorNoise.start();

      // Turboshaft subtle turbine tone
      this.heliTurbineOsc = this.ctx.createOscillator();
      this.heliTurbineOsc.type = 'sine';
      this.heliTurbineOsc.frequency.value = 390;
      this.heliTurbineGain = this.ctx.createGain();
      this.heliTurbineGain.gain.value = 0;
      this.heliTurbineOsc.connect(this.heliTurbineGain);
      this.heliTurbineGain.connect(this.masterGain);
      this.heliTurbineOsc.start();

      // 3) Surface noise (gravel drift / shallow river wading splash)
      const surfNoise = this.ctx.createBufferSource();
      surfNoise.buffer = noiseBuf;
      surfNoise.loop = true;
      this.surfaceFilter = this.ctx.createBiquadFilter();
      this.surfaceFilter.type = 'bandpass';
      this.surfaceFilter.frequency.value = 950;
      this.surfaceFilter.Q.value = 1.6;
      this.surfaceNoiseGain = this.ctx.createGain();
      this.surfaceNoiseGain.gain.value = 0;
      surfNoise.connect(this.surfaceFilter);
      this.surfaceFilter.connect(this.surfaceNoiseGain);
      this.surfaceNoiseGain.connect(this.masterGain);
      surfNoise.start();
    }

    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.06);
    }
    this.enabled = true;
  }

  public disable(): void {
    this.enabled = false;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
    }
  }

  public update(
    mode: VehicleMode,
    speedAbs: number,
    rotorRpm: number,
    isBoosting: boolean,
    isDrifting: boolean,
    inWater: boolean,
  ): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (mode === 'car') {
      const f = 46 + speedAbs * 3.4 + (isBoosting ? 28 : 0);
      this.carOsc1?.frequency.setTargetAtTime(f, now, 0.05);
      this.carOsc2?.frequency.setTargetAtTime(f * 0.5, now, 0.05);
      this.carGain?.gain.setTargetAtTime(0.065 + Math.min(speedAbs / 30, 0.14), now, 0.06);
      this.heliRotorGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.heliTurbineGain?.gain.setTargetAtTime(0.0001, now, 0.08);

      if (inWater && speedAbs > 1.2) {
        this.surfaceFilter?.frequency.setTargetAtTime(620, now, 0.05);
        this.surfaceNoiseGain?.gain.setTargetAtTime(Math.min(0.24, speedAbs * 0.025), now, 0.05);
      } else if (isDrifting) {
        this.surfaceFilter?.frequency.setTargetAtTime(1150, now, 0.05);
        this.surfaceNoiseGain?.gain.setTargetAtTime(0.14, now, 0.05);
      } else {
        this.surfaceNoiseGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      }
    } else {
      // Helicopter mode: realistic rhythmic rotor blade slap + turbine hum
      this.carGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.surfaceNoiseGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.heliRotorLfo?.frequency.setTargetAtTime(3.5 + rotorRpm * 13.5, now, 0.08);
      this.heliRotorGain?.gain.setTargetAtTime(0.08 + rotorRpm * 0.34, now, 0.08);
      this.heliTurbineOsc?.frequency.setTargetAtTime(240 + rotorRpm * 280 + speedAbs * 2, now, 0.08);
      this.heliTurbineGain?.gain.setTargetAtTime(0.015 + rotorRpm * 0.045, now, 0.08);
    }
  }

  public playHorn(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const freq of [349.23, 440]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }

  public playImpact(intensity: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110 + intensity * 55, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    gain.gain.setValueAtTime(Math.min(0.4, 0.1 + intensity * 0.3), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /**
   * Procedural rolling thunderclap for rainy season storms.
   */
  public playThunder(intensity = 1.0): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.sharedNoiseBuf) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.4, Math.min(1.4, intensity));

    // Filtered noise crack + rolling rumble
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.sharedNoiseBuf;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(540 * clamped, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(48, now + 2.5);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.48 * clamped, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.18 * clamped, now + 0.45);
    env.gain.linearRampToValueAtTime(0.24 * clamped, now + 0.72);
    env.gain.exponentialRampToValueAtTime(0.001, now + 2.65);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 2.7);

    // Sub-bass pressure wave
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(58, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 1.8);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.32 * clamped, now + 0.08);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.95);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
