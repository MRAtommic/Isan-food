import { RADIO_STATIONS } from './types';

/**
 * Procedural Web Audio synthesizer + Spatial Isan Counter Radio Player for Krua Isan 3D.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private radioEl: HTMLAudioElement | null = null;
  private radioFilter: BiquadFilterNode | null = null;
  private radioGain: GainNode | null = null;
  private radioOn = false;
  private radioStation = 0;
  private radioSpatialFactor = 1.0; // 1.0 in restaurant -> 0.25 across street
  private rainActive = false;
  private muted = false;
  private started = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.noiseBuffer = this.createNoiseBuffer(2.0);
    this.startAmbience();
    this.started = true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(muted ? 0 : 0.045, this.ctx.currentTime, 0.15);
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(!muted && this.rainActive ? 0.095 : 0, this.ctx.currentTime, 0.25);
    }
    if (this.radioEl) {
      this.radioEl.muted = muted;
    }
    this.applyRadioSpatial();
  }

  /** Toggle / switch the 3D Isan Counter Radio station */
  setRadio(on: boolean, stationIndex: number): void {
    this.unlock();
    const stIdx = ((stationIndex % RADIO_STATIONS.length) + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    const changedStation = stIdx !== this.radioStation;
    this.radioOn = on;
    this.radioStation = stIdx;

    if (!on) {
      if (this.radioEl) this.radioEl.pause();
      return;
    }

    const st = RADIO_STATIONS[stIdx];
    if (!this.radioEl) {
      const audio = new Audio(st.url);
      audio.loop = true;
      audio.crossOrigin = 'anonymous';
      audio.muted = this.muted;
      this.radioEl = audio;
      if (this.ctx) {
        try {
          const src = this.ctx.createMediaElementSource(audio);
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 18000;
          const gain = this.ctx.createGain();
          gain.gain.value = this.muted ? 0 : 0.34;
          src.connect(lp);
          lp.connect(gain);
          gain.connect(this.ctx.destination);
          this.radioFilter = lp;
          this.radioGain = gain;
        } catch {
          audio.volume = 0.34;
        }
      }
      void audio.play().catch(() => {});
    } else {
      if (changedStation) {
        this.radioEl.src = st.url;
        this.radioEl.currentTime = 0;
      }
      this.radioEl.muted = this.muted;
      void this.radioEl.play().catch(() => {});
    }
    this.applyRadioSpatial();
  }

  /** Smoothly attenuate and muffle counter radio as chef walks across the street */
  setRadioDistance(distMeters: number): void {
    const f = Math.max(0.18, Math.min(1.0, 1.0 - (distMeters - 5.0) / 18.0));
    if (Math.abs(f - this.radioSpatialFactor) < 0.02) return;
    this.radioSpatialFactor = f;
    this.applyRadioSpatial();
  }

  private applyRadioSpatial(): void {
    if (!this.radioOn) return;
    if (this.radioGain && this.radioFilter && this.ctx) {
      const targetVol = this.muted ? 0 : 0.34 * this.radioSpatialFactor;
      const targetFreq = 950 + this.radioSpatialFactor * 17050;
      this.radioGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.12);
      this.radioFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.12);
    } else if (this.radioEl) {
      this.radioEl.volume = Math.max(0, Math.min(1, 0.34 * this.radioSpatialFactor));
    }
  }

  setRainActive(active: boolean): void {
    this.rainActive = active;
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(!this.muted && active ? 0.095 : 0, this.ctx.currentTime, 0.4);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(duration: number): AudioBuffer {
    const ctx = this.ctx!;
    const size = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < size; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private startAmbience(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.045;
    this.ambienceGain = gain;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    // Soft tropical rain patter on zinc roof (faded in during rain weather)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1850;
    rainFilter.Q.value = 0.55;
    const rGain = this.ctx.createGain();
    rGain.gain.value = !this.muted && this.rainActive ? 0.095 : 0;
    this.rainGain = rGain;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rGain);
    rGain.connect(this.ctx.destination);
    rainSrc.start();
  }

  /** Authentic wooden pestle hitting clay mortar (โป๊ก!) */
  playMortarPound(intensity = 1): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    // Resonant terracotta thump
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(245 * pitchJitter, t);
    osc.frequency.exponentialRampToValueAtTime(92 * pitchJitter, t + 0.095);

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.32 * intensity, t);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    osc.connect(g1);
    g1.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);

    // Woody slap transient
    const click = this.ctx.createBufferSource();
    click.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150 * pitchJitter;
    bp.Q.value = 3.2;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.18 * intensity, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

    click.connect(bp);
    bp.connect(g2);
    g2.connect(this.ctx.destination);
    click.start(t);
    click.stop(t + 0.055);
  }

  playIngredientDrop(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 360 + Math.random() * 140;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, t + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  playSizzle(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.36);
  }

  playPlate(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    [880, 1320].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, t + idx * 0.055);
      g.gain.linearRampToValueAtTime(0.09, t + idx * 0.055 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.25);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.28);
    });
  }

  playServeSuccess(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Warm Thai brass bell + coin shimmer
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = idx === 3 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const g = this.ctx!.createGain();
      const start = t + idx * 0.05;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.085, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  playUpgrade(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx!.createGain();
      const start = t + i * 0.065;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.11, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  }

  playError(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(130, t + 0.14);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  playRadioClick(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 4.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.05);
  }

  playSweetHit(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    [660, 990, 1320].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, t + i * 0.025);
      g.gain.linearRampToValueAtTime(0.11, t + i * 0.025 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.025 + 0.22);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(t + i * 0.025);
      osc.stop(t + i * 0.025 + 0.25);
    });
  }
}
