import { RADIO_STATIONS } from './types';

/**
 * Procedural Web Audio synthesizer + Spatial Isan Counter Radio Player for Krua Isan 3D.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private radioEl: HTMLAudioElement | null = null;
  private radioFilter: BiquadFilterNode | null = null;
  private radioGain: GainNode | null = null;
  private radioOn = false;
  private radioStation = 0;
  private radioSpatialFactor = 1.0; // 1.0 in restaurant -> 0.25 across street
  private onRadioEndedCb: (() => void) | null = null;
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
    // Punchy warm master dynamics compressor so mortar impacts feel loud, crisp & physical without clipping!
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 14;
    comp.ratio.value = 5.5;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    const bus = this.ctx.createGain();
    bus.gain.value = 1.15;
    bus.connect(comp);
    comp.connect(this.ctx.destination);
    this.sfxBus = bus;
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

  setOnRadioEnded(cb: () => void): void {
    this.onRadioEndedCb = cb;
  }

  /** Toggle / switch the 3D Isan Counter Radio playlist (auto-advances when song ends!) */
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
      audio.loop = false;
      audio.crossOrigin = 'anonymous';
      audio.muted = this.muted;
      audio.onended = () => {
        if (this.radioOn && this.onRadioEndedCb) {
          this.onRadioEndedCb();
        }
      };
      this.radioEl = audio;
      if (this.ctx) {
        try {
          const src = this.ctx.createMediaElementSource(audio);
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 18000;
          const gain = this.ctx.createGain();
          gain.gain.value = this.muted ? 0 : 0.36;
          src.connect(lp);
          lp.connect(gain);
          gain.connect(this.ctx.destination);
          this.radioFilter = lp;
          this.radioGain = gain;
        } catch {
          audio.volume = 0.36;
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

  /**
   * Realistic 5-layer Thai Terracotta Mortar & Hardwood Pestle pound ("ป๊อก! ซวบ!")
   * Includes clay cavity knock, counter sub-thump, woody pestle transient, wet papaya-lime squish,
   * and double-tap mortar-rim clack on Sweet-Spot hits!
   */
  playMortarPound(intensity = 1, fillRatio = 0.55, isSweet = false): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const out = this.sfxBus ?? this.ctx.destination;
    const t = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;
    // Fuller mortar sounds slightly deeper & juicier!
    const fillDrop = 1.0 - Math.min(1, Math.max(0, fillRatio)) * 0.14;
    const gainScale = Math.min(1.45, Math.max(0.85, intensity));

    // Layer 1: Chesty wooden counter & terracotta base sub-thump (150Hz -> 58Hz)
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(158 * pitchJitter * fillDrop, t);
    sub.frequency.exponentialRampToValueAtTime(56 * fillDrop, t + 0.085);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.001, t);
    subG.gain.linearRampToValueAtTime(0.68 * gainScale, t + 0.003);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.115);
    sub.connect(subG);
    subG.connect(out);
    sub.start(t);
    sub.stop(t + 0.125);

    // Layer 2: Authentic hollow terracotta clay cavity "ป๊อก!" resonance (370Hz -> 185Hz + 790Hz overtone)
    const clay1 = this.ctx.createOscillator();
    clay1.type = 'triangle';
    clay1.frequency.setValueAtTime(385 * pitchJitter * fillDrop, t);
    clay1.frequency.exponentialRampToValueAtTime(182 * pitchJitter * fillDrop, t + 0.055);
    const clay1Bp = this.ctx.createBiquadFilter();
    clay1Bp.type = 'bandpass';
    clay1Bp.frequency.value = 340 * fillDrop;
    clay1Bp.Q.value = 2.4;
    const clay1G = this.ctx.createGain();
    clay1G.gain.setValueAtTime(0.001, t);
    clay1G.gain.linearRampToValueAtTime(0.75 * gainScale, t + 0.002);
    clay1G.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    clay1.connect(clay1Bp);
    clay1Bp.connect(clay1G);
    clay1G.connect(out);
    clay1.start(t);
    clay1.stop(t + 0.105);

    const clay2 = this.ctx.createOscillator();
    clay2.type = 'sine';
    clay2.frequency.setValueAtTime(840 * pitchJitter, t);
    clay2.frequency.exponentialRampToValueAtTime(490 * pitchJitter, t + 0.038);
    const clay2G = this.ctx.createGain();
    clay2G.gain.setValueAtTime(0.28 * gainScale, t);
    clay2G.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    clay2.connect(clay2G);
    clay2G.connect(out);
    clay2.start(t);
    clay2.stop(t + 0.055);

    // Layer 3: Sharp hardwood pestle impact crack ("ป๊อก!" crisp attack transient)
    const knock = this.ctx.createBufferSource();
    knock.buffer = this.noiseBuffer;
    const knockBp = this.ctx.createBiquadFilter();
    knockBp.type = 'bandpass';
    knockBp.frequency.value = 1750 * pitchJitter;
    knockBp.Q.value = 2.2;
    const knockG = this.ctx.createGain();
    knockG.gain.setValueAtTime(0.001, t);
    knockG.gain.linearRampToValueAtTime(0.62 * gainScale, t + 0.002);
    knockG.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    knock.connect(knockBp);
    knockBp.connect(knockG);
    knockG.connect(out);
    knock.start(t, Math.random() * 0.8, 0.04);

    // Layer 4: Juicy Som Tam papaya-tomato-lime wet squish & crunch ("แฉะ! ซวบ!")
    if (fillRatio > 0.05) {
      const wetAmt = 0.32 + Math.min(1, fillRatio) * 0.42;
      const squish = this.ctx.createBufferSource();
      squish.buffer = this.noiseBuffer;
      const sqBp = this.ctx.createBiquadFilter();
      sqBp.type = 'bandpass';
      sqBp.frequency.setValueAtTime(680 * pitchJitter, t + 0.008);
      sqBp.frequency.exponentialRampToValueAtTime(2450 * pitchJitter, t + 0.075);
      sqBp.frequency.exponentialRampToValueAtTime(920, t + 0.135);
      sqBp.Q.value = 1.9;
      const sqG = this.ctx.createGain();
      sqG.gain.setValueAtTime(0.001, t + 0.006);
      sqG.gain.linearRampToValueAtTime(wetAmt * gainScale, t + 0.022);
      sqG.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
      squish.connect(sqBp);
      sqBp.connect(sqG);
      sqG.connect(out);
      squish.start(t + 0.006, Math.random() * 0.9, 0.16);
    }

    // Layer 5: On Sweet-Spot hit, authentic double-tap wooden pestle-rim clack ("ป๊อก-แกร๊ก!")
    if (isSweet) {
      const t2 = t + 0.052;
      const rim = this.ctx.createOscillator();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(1180 * pitchJitter, t2);
      rim.frequency.exponentialRampToValueAtTime(690 * pitchJitter, t2 + 0.03);
      const rimG = this.ctx.createGain();
      rimG.gain.setValueAtTime(0.32, t2);
      rimG.gain.exponentialRampToValueAtTime(0.001, t2 + 0.042);
      rim.connect(rimG);
      rimG.connect(out);
      rim.start(t2);
      rim.stop(t2 + 0.048);

      const rimNoise = this.ctx.createBufferSource();
      rimNoise.buffer = this.noiseBuffer;
      const rBp = this.ctx.createBiquadFilter();
      rBp.type = 'bandpass';
      rBp.frequency.value = 2850;
      rBp.Q.value = 3.2;
      const rG = this.ctx.createGain();
      rG.gain.setValueAtTime(0.36, t2);
      rG.gain.exponentialRampToValueAtTime(0.001, t2 + 0.025);
      rimNoise.connect(rBp);
      rBp.connect(rG);
      rG.connect(out);
      rimNoise.start(t2, Math.random() * 0.7, 0.032);
    }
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

  playFirework(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Deep warm boom + sparkling crackle burst!
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.32);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t + 0.04);
    ng.gain.linearRampToValueAtTime(0.16, t + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.ctx.destination);
    src.start(t + 0.04);
    src.stop(t + 0.62);
  }

  playHorn(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Iconic Thai motorbike double-beep horn ("ปิ๊น-ปิ๊น!")
    [0, 0.14].forEach((off) => {
      [440, 554.37].forEach((freq) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        const bp = this.ctx!.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1150;
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(0.001, t + off);
        g.gain.linearRampToValueAtTime(0.08, t + off + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.11);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.ctx!.destination);
        osc.start(t + off);
        osc.stop(t + off + 0.12);
      });
    });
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
