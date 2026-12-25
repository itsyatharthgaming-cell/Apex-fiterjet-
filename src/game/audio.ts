// Zero-dependency procedural Web Audio engine for MACH FOUR

export class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private muted = false;
  private unlocked = false;
  private cachedVoice: SpeechSynthesisVoice | null | undefined = undefined;
  private speechTimer: number | null = null;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Continuous turbine whine
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const engFilter = this.ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 950;
      this.engineGain.connect(engFilter);
      engFilter.connect(this.masterGain);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 95;
      this.engineOsc1.connect(this.engineGain);
      this.engineOsc1.start();

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 240;
      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.25;
      this.engineOsc2.connect(osc2Gain);
      osc2Gain.connect(this.engineGain);
      this.engineOsc2.start();

      // Continuous jet roar / afterburner wind noise
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;
      noiseSource.loop = true;

      this.noiseFilter = this.ctx.createBiquadFilter();
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.frequency.value = 320;
      this.noiseFilter.Q.value = 0.65;

      this.noiseGain = this.ctx.createGain();
      this.noiseGain.gain.value = 0;

      noiseSource.connect(this.noiseFilter);
      this.noiseFilter.connect(this.noiseGain);
      this.noiseGain.connect(this.masterGain);
      noiseSource.start();

      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateEngine(active: boolean, speedRatio: number, afterburner: number, isDrafting: boolean): void {
    if (!this.ctx || !this.engineGain || !this.noiseGain || !this.engineOsc1 || !this.engineOsc2 || !this.noiseFilter) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.noiseGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const clampedSpeed = Math.max(0.1, Math.min(1.6, speedRatio));
    this.engineOsc1.frequency.setTargetAtTime(75 + clampedSpeed * 82 + afterburner * 34, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(210 + clampedSpeed * 320 + afterburner * 110, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.065 + afterburner * 0.075, t, 0.05);

    this.noiseFilter.frequency.setTargetAtTime(
      260 + clampedSpeed * 420 + afterburner * 620 + (isDrafting ? 350 : 0),
      t,
      0.06
    );
    this.noiseGain.gain.setTargetAtTime(
      0.075 + afterburner * 0.16 + (isDrafting ? 0.06 : 0),
      t,
      0.06
    );
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public playCountdown(val: number): void {
    if (val > 0) {
      this.playTone(520, 480, 0.18, 'triangle', 0.24);
    } else {
      // GO! Dual roaring chord + jet punch
      this.playTone(784, 1046, 0.36, 'sawtooth', 0.22);
      this.playTone(523, 784, 0.38, 'triangle', 0.22);
      this.playTone(130, 52, 0.45, 'sine', 0.35);
    }
  }

  public playBoostGate(streak = 1): void {
    const pitchMult = 1 + Math.min(streak - 1, 6) * 0.065;
    this.playTone(440 * pitchMult, 880 * pitchMult, 0.24, 'triangle', 0.24);
    this.playTone(660 * pitchMult, 1320 * pitchMult, 0.26, 'sine', 0.2, 0.04);
  }

  public playCheckpoint(streak = 1): void {
    const pitchMult = 1 + Math.min(streak - 1, 5) * 0.05;
    this.playTone(587 * pitchMult, 784 * pitchMult, 0.16, 'sine', 0.16);
  }

  public playBarrelRoll(): void {
    this.playTone(280, 620, 0.16, 'sawtooth', 0.12);
    this.playTone(620, 190, 0.22, 'triangle', 0.12, 0.14);
  }

  public playSonicBoom(): void {
    this.playTone(160, 38, 0.48, 'sawtooth', 0.34);
    this.playTone(92, 28, 0.55, 'sine', 0.38);
  }

  public playOvertake(): void {
    this.playTone(523, 659, 0.12, 'triangle', 0.18);
    this.playTone(659, 1046, 0.22, 'triangle', 0.2, 0.09);
  }

  public playLap(isFinal: boolean): void {
    if (isFinal) {
      this.playTone(523, 523, 0.12, 'sawtooth', 0.18, 0);
      this.playTone(659, 659, 0.12, 'sawtooth', 0.18, 0.11);
      this.playTone(784, 1046, 0.36, 'triangle', 0.26, 0.22);
    } else {
      this.playTone(440, 660, 0.18, 'triangle', 0.2);
      this.playTone(660, 880, 0.26, 'sine', 0.2, 0.12);
    }
  }

  public playBump(): void {
    this.playTone(180, 65, 0.14, 'square', 0.16);
  }

  public playFinish(position: number): void {
    const notes = position === 1 ? [523, 659, 784, 1046] : [392, 523, 659, 784];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.35, 'triangle', 0.24, idx * 0.11);
    });
  }

  public speakLine(text: string, persona: 'samay' | 'amitabh'): void {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (this.speechTimer !== null) {
      window.clearTimeout(this.speechTimer);
      this.speechTimer = null;
    }
    this.speechTimer = window.setTimeout(() => {
      this.speechTimer = null;
      if (this.muted) return;
      try {
        const synth = window.speechSynthesis;
        if (this.cachedVoice === undefined) {
          const voices = synth.getVoices();
          this.cachedVoice = voices.find((v) => /en[-_]IN|hi[-_]IN/i.test(v.lang)) ?? null;
        }
        synth.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        if (this.cachedVoice) utter.voice = this.cachedVoice;
        utter.lang = this.cachedVoice?.lang || 'en-IN';
        if (persona === 'amitabh') {
          utter.pitch = 0.56;
          utter.rate = 0.84;
          utter.volume = 1.0;
        } else {
          utter.pitch = 1.1;
          utter.rate = 1.12;
          utter.volume = 0.95;
        }
        synth.speak(utter);
      } catch {
        // Speech synthesis unavailable or blocked before gesture
      }
    }, 0);
  }

  public dispose(): void {
    try {
      if (this.speechTimer !== null) {
        window.clearTimeout(this.speechTimer);
        this.speechTimer = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
