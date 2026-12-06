/**
 * Procedural Web Audio Industrial Sound Engine (100% offline, zero external files).
 * Synthesizes:
 * - SINAMICS VFD motor hum + PWM whine proportional to belt speed (Hz)
 * - Pneumatic air-cylinder hiss on pusher extend/retract
 * - Industrial alarm buzzer when Q0.4 Fault is active
 * - Tactile relay / pushbutton clicks
 */
export class IndustrialAudio {
  private ctx: AudioContext | null = null;
  private motorOsc: OscillatorNode | null = null;
  private pwmOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private alarmOsc: OscillatorNode | null = null;
  private alarmGain: GainNode | null = null;

  public enabled = false;
  private prevPusher = false;
  private alarmPhase = 0;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Continuous motor + VFD PWM oscillators
      this.motorGain = this.ctx.createGain();
      this.motorGain.gain.value = 0;
      this.motorGain.connect(this.ctx.destination);

      this.motorOsc = this.ctx.createOscillator();
      this.motorOsc.type = 'sawtooth';
      this.motorOsc.frequency.value = 55;
      const motorFilter = this.ctx.createBiquadFilter();
      motorFilter.type = 'lowpass';
      motorFilter.frequency.value = 260;
      this.motorOsc.connect(motorFilter);
      motorFilter.connect(this.motorGain);
      this.motorOsc.start();

      this.pwmOsc = this.ctx.createOscillator();
      this.pwmOsc.type = 'sine';
      this.pwmOsc.frequency.value = 1100;
      const pwmSubGain = this.ctx.createGain();
      pwmSubGain.gain.value = 0.12;
      this.pwmOsc.connect(pwmSubGain);
      pwmSubGain.connect(this.motorGain);
      this.pwmOsc.start();

      // Fault alarm buzzer
      this.alarmGain = this.ctx.createGain();
      this.alarmGain.gain.value = 0;
      this.alarmGain.connect(this.ctx.destination);

      this.alarmOsc = this.ctx.createOscillator();
      this.alarmOsc.type = 'square';
      this.alarmOsc.frequency.value = 880;
      this.alarmOsc.connect(this.alarmGain);
      this.alarmOsc.start();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      this.playClick();
    } else if (this.motorGain && this.alarmGain && this.ctx) {
      this.motorGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.alarmGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.035);
    g.gain.setValueAtTime(0.09, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
  }

  public playPneumaticHiss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const duration = 0.18;
    const bufSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  public update(dtSec: number, speedPct: number, pusherActive: boolean, faultActive: boolean): void {
    if (!this.enabled || !this.ctx || !this.motorGain || !this.motorOsc || !this.pwmOsc || !this.alarmGain) {
      this.prevPusher = pusherActive;
      return;
    }

    const now = this.ctx.currentTime;
    const ratio = Math.max(0, Math.min(1, speedPct / 100));

    // Smooth VFD motor frequency & volume
    this.motorOsc.frequency.setTargetAtTime(42 + ratio * 92, now, 0.06);
    this.pwmOsc.frequency.setTargetAtTime(900 + ratio * 1500, now, 0.06);
    this.motorGain.gain.setTargetAtTime(ratio > 0.02 ? 0.03 + ratio * 0.045 : 0, now, 0.08);

    // Pneumatic cylinder hiss on state change
    if (pusherActive !== this.prevPusher) {
      this.playPneumaticHiss();
      this.prevPusher = pusherActive;
    }

    // Pulsing alarm buzzer on Q0.4 Fault
    if (faultActive) {
      this.alarmPhase += dtSec;
      const beep = Math.sin(this.alarmPhase * Math.PI * 3.5) > 0;
      this.alarmGain.gain.setTargetAtTime(beep ? 0.055 : 0, now, 0.02);
    } else {
      this.alarmPhase = 0;
      this.alarmGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
