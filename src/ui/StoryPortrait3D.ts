import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PortraitEmotion, StorySpeakerId } from '../types';

interface SpeakerAppearance {
  skinColor: string;
  shirtColor: string;
  hairColor: string;
  hair: 'short' | 'bun' | 'bandana' | 'bob' | 'ngob' | 'cap';
  hatColor?: string;
  glasses?: boolean;
  mustache?: boolean;
  scarf?: boolean;
  faceScale: [number, number, number];
  backdropGlow: string;
}

const SPEAKER_PROFILES: Record<StorySpeakerId, SpeakerAppearance> = {
  dad: {
    skinColor: '#c99770',
    shirtColor: '#e4dcd0',
    hairColor: '#75726e',
    hair: 'short',
    glasses: true,
    mustache: true,
    scarf: true,
    faceScale: [1.06, 0.96, 1.03],
    backdropGlow: '#d48b48',
  },
  mom: {
    skinColor: '#deb18d',
    shirtColor: '#8d4f43',
    hairColor: '#28211e',
    hair: 'bun',
    scarf: true,
    faceScale: [0.97, 1.01, 0.98],
    backdropGlow: '#c96f55',
  },
  kid: {
    skinColor: '#e8c09c',
    shirtColor: '#c98c2e',
    hairColor: '#1a1412',
    hair: 'cap',
    hatColor: '#b83c28',
    faceScale: [1.05, 0.89, 1.03],
    backdropGlow: '#dfb252',
  },
  protagonist: {
    skinColor: '#d9ab84',
    shirtColor: '#f5ede0',
    hairColor: '#1b1411',
    hair: 'bandana',
    faceScale: [0.98, 1.02, 0.99],
    backdropGlow: '#d6ad72',
  },
  pa_kham: {
    skinColor: '#d1a078',
    shirtColor: '#356b38',
    hairColor: '#2c1f17',
    hair: 'ngob',
    hatColor: '#2d6134',
    scarf: true,
    faceScale: [0.97, 1.01, 0.98],
    backdropGlow: '#6ba86b',
  },
  bang_khom: {
    skinColor: '#c79268',
    shirtColor: '#8c2822',
    hairColor: '#171311',
    hair: 'bandana',
    mustache: true,
    faceScale: [1.08, 0.96, 1.04],
    backdropGlow: '#c95238',
  },
  hia_tong: {
    skinColor: '#bf8a62',
    shirtColor: '#25547a',
    hairColor: '#1b1512',
    hair: 'cap',
    hatColor: '#1d4469',
    mustache: true,
    faceScale: [1.0, 1.02, 1.0],
    backdropGlow: '#4d92cc',
  },
  lung_pran: {
    skinColor: '#c48f68',
    shirtColor: '#4d6b56',
    hairColor: '#3a332e',
    hair: 'ngob',
    hatColor: '#b8945a',
    mustache: true,
    scarf: true,
    faceScale: [1.04, 0.98, 1.02],
    backdropGlow: '#5ca87a',
  },
  ta_in: {
    skinColor: '#c79570',
    shirtColor: '#e0d4be',
    hairColor: '#96918c',
    hair: 'short',
    glasses: true,
    mustache: true,
    scarf: true,
    faceScale: [1.05, 0.96, 1.02],
    backdropGlow: '#d9a452',
  },
  yai_sri: {
    skinColor: '#cf9f7a',
    shirtColor: '#875266',
    hairColor: '#8a8580',
    hair: 'bun',
    scarf: true,
    faceScale: [0.96, 0.98, 0.97],
    backdropGlow: '#c97b96',
  },
  kid_bas: {
    skinColor: '#cf9e76',
    shirtColor: '#569e54',
    hairColor: '#1b1614',
    hair: 'cap',
    hatColor: '#c93e2e',
    faceScale: [1.04, 0.90, 1.02],
    backdropGlow: '#6cc468',
  },
  chef_keng: {
    skinColor: '#d4a37c',
    shirtColor: '#1e1d20',
    hairColor: '#1a1614',
    hair: 'bandana',
    mustache: true,
    faceScale: [1.04, 1.01, 1.02],
    backdropGlow: '#e04232',
  },
  vip_vlogger: {
    skinColor: '#e2b894',
    shirtColor: '#e09a2b',
    hairColor: '#1f1814',
    hair: 'cap',
    hatColor: '#24272c',
    glasses: true,
    faceScale: [0.98, 1.02, 0.99],
    backdropGlow: '#ffd052',
  },
};

interface FaceRigRefs {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Object3D | null;
  lowerLipPivot: THREE.Object3D | null;
  lowerLipOrigY: number;
  upperLip: THREE.Object3D | null;
  upperLipOrigY: number;
  mouthCavity: THREE.Object3D | null;
  mouthTeeth: THREE.Object3D | null;
  eyelidL: THREE.Object3D | null;
  eyelidR: THREE.Object3D | null;
  eyelidLOrigY: number;
  eyelidROrigY: number;
  eyebrowL: THREE.Object3D | null;
  eyebrowR: THREE.Object3D | null;
  eyebrowLOrigY: number;
  eyebrowROrigY: number;
}

/**
 * Interactive 3D Character Portrait with Real-Time MP3 Audio Lip-Sync,
 * Natural Eye Blinks, Eyebrow Expression & Subtle Head Motion.
 */
export class StoryPortrait3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rimLight: THREE.PointLight;
  private template: THREE.Group | null = null;
  private loadingPromise: Promise<void> | null = null;
  private activeSpeaker: StorySpeakerId | null = null;
  private activeAudioUrl: string | null = null;
  private emotion: PortraitEmotion = 'warm';
  private baseBodyY = 0;
  private refs: FaceRigRefs | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private isPlayingAudio = false;
  private isMuted = false;
  private synthTalkTimer = 0;

  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private mouthOpen = 0;
  private nextBlinkAt = 2.4;
  private blinkTimer = 0;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(196, 224);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'story-portrait-canvas';

    this.scene = new THREE.Scene();

    // 3/4 headshot bust camera framed cleanly with headroom for hat/hair bun + scarf shoulders
    this.camera = new THREE.PerspectiveCamera(28, 196 / 224, 0.1, 12);
    this.camera.position.set(0.16, 1.54, 1.24);
    this.camera.lookAt(0, 1.52, 0);

    const hemi = new THREE.HemisphereLight('#ffe7c4', '#3b281c', 1.15);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff0da', 2.45);
    key.position.set(1.2, 2.2, 2.4);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight('#a8c4eb', 0.65);
    fill.position.set(-1.4, 1.6, 1.4);
    this.scene.add(fill);

    this.rimLight = new THREE.PointLight('#d48b48', 3.4, 5.0);
    this.rimLight.position.set(-1.1, 1.85, -0.65);
    this.scene.add(this.rimLight);
  }

  private async ensureTemplate(): Promise<void> {
    if (this.template) return;
    if (!this.loadingPromise) {
      this.loadingPromise = new Promise((resolve) => {
        new GLTFLoader().load(
          './models/character_human.glb',
          (gltf) => {
            this.template = gltf.scene;
            resolve();
          },
          undefined,
          () => resolve()
        );
      });
    }
    return this.loadingPromise;
  }

  async attachAndPlay(
    host: HTMLElement,
    speaker: StorySpeakerId,
    audioUrl: string,
    muted: boolean,
    emotion: PortraitEmotion = 'warm'
  ): Promise<void> {
    this.isMuted = muted;
    this.emotion = emotion;
    if (this.renderer.domElement.parentElement !== host) {
      host.innerHTML = '';
      host.appendChild(this.renderer.domElement);
    }

    await this.ensureTemplate();

    if (this.activeSpeaker !== speaker || !this.refs) {
      this.activeSpeaker = speaker;
      this.buildBust(speaker);
    }

    // Tint rim light gently for spicy/excited emotions
    if (this.emotion === 'spicy') {
      this.rimLight.color.set('#ff5028');
      this.rimLight.intensity = 4.5;
    } else if (this.emotion === 'excited') {
      this.rimLight.color.set('#ffd25a');
      this.rimLight.intensity = 4.2;
    } else {
      this.rimLight.color.set(SPEAKER_PROFILES[speaker]?.backdropGlow ?? '#d48b48');
      this.rimLight.intensity = 3.4;
    }

    if (audioUrl) {
      if (this.activeAudioUrl !== audioUrl) {
        this.activeAudioUrl = audioUrl;
        this.synthTalkTimer = 0;
        this.playVoice(audioUrl);
      } else if (this.audioEl) {
        this.audioEl.muted = muted;
      }
    } else {
      // NPC dialogue without pre-recorded MP3: gentle natural lip animation for 3.2s
      this.stopAudio();
      this.activeAudioUrl = null;
      this.synthTalkTimer = 3.2;
    }

    this.startLoop();
  }

  replayVoice(): void {
    if (!this.activeAudioUrl) return;
    this.playVoice(this.activeAudioUrl);
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.audioEl) this.audioEl.muted = muted;
  }

  private playVoice(url: string): void {
    this.stopAudio();
    const audio = new Audio(url);
    audio.crossOrigin = 'anonymous';
    audio.muted = this.isMuted;
    this.audioEl = audio;

    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx) this.audioCtx = new AC();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const src = this.audioCtx.createMediaElementSource(audio);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.52;
      src.connect(analyser);
      analyser.connect(this.audioCtx.destination);
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      this.analyser = null;
      this.freqData = null;
    }

    audio.onplay = () => {
      this.isPlayingAudio = true;
    };
    audio.onended = () => {
      this.isPlayingAudio = false;
    };
    audio.onpause = () => {
      this.isPlayingAudio = false;
    };
    void audio.play().catch(() => {
      this.isPlayingAudio = false;
    });
  }

  private stopAudio(): void {
    this.isPlayingAudio = false;
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    this.analyser = null;
    this.freqData = null;
  }

  stop(): void {
    this.stopAudio();
    this.activeAudioUrl = null;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private buildBust(speaker: StorySpeakerId): void {
    if (this.refs) {
      this.scene.remove(this.refs.root);
      this.refs = null;
    }
    if (!this.template) return;

    const app = SPEAKER_PROFILES[speaker];
    this.rimLight.color.set(app.backdropGlow);

    const clone = this.template.clone(true);
    const shirtMat = new THREE.MeshStandardMaterial({ color: app.shirtColor, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: app.skinColor, roughness: 0.52 });
    const hairMat = new THREE.MeshStandardMaterial({ color: app.hairColor, roughness: 0.45 });
    const hatMat = app.hatColor ? new THREE.MeshStandardMaterial({ color: app.hatColor, roughness: 0.65 }) : null;
    const scarfMat = new THREE.MeshStandardMaterial({ color: speaker === 'dad' ? '#584434' : '#8c3127', roughness: 0.85 });

    const headGrp = clone.getObjectByName('HeadGroup') ?? null;
    if (headGrp) {
      headGrp.scale.set(app.faceScale[0], app.faceScale[1], app.faceScale[2]);
    }

    clone.traverse((child) => {
      if (child.name === 'Hair_Short') {
        child.visible = app.hair === 'short' || app.hair === 'bandana' || app.hair === 'cap';
      }
      if (child.name.startsWith('HairBang_')) {
        child.visible = app.hair !== 'cap' && app.hair !== 'ngob';
      }
      if (child.name === 'Hair_Bun') child.visible = app.hair === 'bun';
      if (child.name === 'Hair_Bandana') child.visible = app.hair === 'bandana';
      if (child.name === 'Hair_Bob') child.visible = app.hair === 'bob';
      if (child.name === 'Hair_NgobHat') child.visible = app.hair === 'ngob';
      if (child.name === 'Hair_Cap') child.visible = app.hair === 'cap';
      if (child.name === 'ApronGroup') child.visible = false;
      if (child.name === 'Acc_Glasses') child.visible = Boolean(app.glasses);
      if (child.name === 'Acc_Mustache') child.visible = Boolean(app.mustache);
      if (child.name === 'Acc_CrossbodyBag') child.visible = false;
      if (child.name === 'Acc_NeckScarf') child.visible = Boolean(app.scarf);
      if (child.name === 'LeftLeg' || child.name === 'RightLeg') child.visible = false;

      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        const nm = m.name;
        if (nm.includes('TorsoShirt') || nm.includes('ShirtCollar') || nm.includes('Sleeve')) m.material = shirtMat;
        else if (
          nm.includes('HeadMesh') ||
          nm.includes('Neck') ||
          nm.includes('Nose') ||
          nm.includes('Ear') ||
          nm.includes('Eyelid') ||
          nm.includes('Forearm') ||
          nm.includes('Hand') ||
          nm.includes('Thumb')
        ) {
          m.material = skinMat;
        } else if (nm.includes('ScarfCollar') || nm.includes('ChefBandana')) {
          m.material = scarfMat;
        } else if (hatMat && nm.includes('StreetCap')) {
          m.material = hatMat;
        } else if (
          nm.includes('HairShort') ||
          nm.includes('HairBang') ||
          nm.includes('HairBun') ||
          nm.includes('HairBob') ||
          nm.includes('MustacheMesh') ||
          nm.includes('Eyebrow')
        ) {
          m.material = hairMat;
          if (nm === 'HairShortCap' || nm === 'HairBunCap' || nm === 'HairBobCap') {
            if (app.hair === 'cap' || app.hair === 'ngob') {
              m.scale.set(0.92, 0.92, 0.92);
            } else {
              m.scale.set(1.06, 1.05, 1.07);
              m.position.z -= 0.004;
            }
          }
        }
      }
    });

    const root = new THREE.Group();
    root.rotation.y = -0.16;
    root.add(clone);
    this.scene.add(root);

    const body = (clone.getObjectByName('CharBody') as THREE.Group) ?? clone;
    this.baseBodyY = body.position.y;
    const lowerLipPivot = clone.getObjectByName('LowerLipPivot') ?? null;
    const upperLip = clone.getObjectByName('UpperLip') ?? null;
    const mouthCavity = clone.getObjectByName('MouthCavityPivot') ?? null;
    const mouthTeeth = clone.getObjectByName('MouthTeethPivot') ?? null;
    const eyelidL = clone.getObjectByName('EyelidPivot_-1') ?? null;
    const eyelidR = clone.getObjectByName('EyelidPivot_1') ?? null;
    const eyebrowL = clone.getObjectByName('Eyebrow_-1') ?? null;
    const eyebrowR = clone.getObjectByName('Eyebrow_1') ?? null;

    if (eyelidL) eyelidL.scale.set(1, 0.25, 1);
    if (eyelidR) eyelidR.scale.set(1, 0.25, 1);
    if (mouthCavity) mouthCavity.visible = false;
    if (mouthTeeth) mouthTeeth.visible = false;

    this.refs = {
      root,
      body,
      head: headGrp,
      lowerLipPivot,
      lowerLipOrigY: lowerLipPivot ? lowerLipPivot.position.y : 0.069,
      upperLip,
      upperLipOrigY: upperLip ? upperLip.position.y : 0.073,
      mouthCavity,
      mouthTeeth,
      eyelidL,
      eyelidR,
      eyelidLOrigY: eyelidL ? eyelidL.position.y : 0.153,
      eyelidROrigY: eyelidR ? eyelidR.position.y : 0.153,
      eyebrowL,
      eyebrowR,
      eyebrowLOrigY: eyebrowL ? eyebrowL.position.y : 0.166,
      eyebrowROrigY: eyebrowR ? eyebrowR.position.y : 0.166,
    };
  }

  private startLoop(): void {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const step = (ts: number) => {
      this.rafId = requestAnimationFrame(step);
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private update(dt: number): void {
    this.elapsed += dt;
    if (!this.refs) return;

    // 1. Sample speech energy from real playing MP3 OR gentle synthesized cadence for NPC text dialogue
    let targetOpen = 0;
    if (this.isPlayingAudio && this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      // Focus on human speech formants (bins 2..36 ≈ 170Hz..3.1kHz)
      let sum = 0;
      const start = 2;
      const end = Math.min(36, this.freqData.length);
      for (let i = start; i < end; i++) sum += this.freqData[i];
      const avg = sum / Math.max(1, end - start);
      const norm = THREE.MathUtils.clamp((avg - 14) / 92, 0, 1);
      // Slight syllable cadence ripple so sustained vowels feel articulate
      const cadence = 0.84 + 0.16 * Math.sin(this.elapsed * 26.0);
      targetOpen = Math.pow(norm, 0.85) * cadence;
    } else if (this.synthTalkTimer > 0) {
      this.synthTalkTimer = Math.max(0, this.synthTalkTimer - dt);
      const env = Math.min(1, this.synthTalkTimer * 1.4);
      targetOpen = Math.max(0, (Math.sin(this.elapsed * 13.5) * 0.42 + Math.sin(this.elapsed * 21.0) * 0.28 + 0.35) * 0.72 * env);
    }

    const lerpRate = targetOpen > this.mouthOpen ? 24 : 16;
    this.mouthOpen = THREE.MathUtils.lerp(this.mouthOpen, targetOpen, 1 - Math.exp(-dt * lerpRate));

    // 2. Apply articulated lip-sync (lower lip hinge + cavity + teeth + upper lip)
    const open = this.mouthOpen;
    if (this.refs.lowerLipPivot) {
      this.refs.lowerLipPivot.rotation.x = open * 0.44;
      this.refs.lowerLipPivot.position.y = this.refs.lowerLipOrigY - open * 0.015;
    }
    if (this.refs.upperLip) {
      this.refs.upperLip.position.y = this.refs.upperLipOrigY + open * 0.0022;
    }
    if (this.refs.mouthCavity) {
      this.refs.mouthCavity.visible = open > 0.05;
      this.refs.mouthCavity.scale.set(1.0 + open * 0.14, 0.15 + open * 1.65, 1.0);
    }
    if (this.refs.mouthTeeth) {
      this.refs.mouthTeeth.visible = open > 0.10;
      this.refs.mouthTeeth.scale.set(1.0, 0.25 + open * 0.85, 1.0);
    }

    // 3. Natural expressive head nods, tilt, breathing & 6-emotion eyebrow acting!
    const talkPower = this.isPlayingAudio || this.synthTalkTimer > 0 ? 1.0 : 0.25;
    const emo = this.emotion;
    const speedMult = emo === 'excited' || emo === 'spicy' ? 1.55 : emo === 'worried' ? 0.65 : 1.0;

    // Gentle living shoulder breathing
    this.refs.body.position.y = this.baseBodyY + Math.sin(this.elapsed * 2.3) * 0.006 + open * 0.008;

    if (this.refs.head) {
      const baseNod = emo === 'worried' ? 0.07 : emo === 'smug' ? -0.04 : 0;
      const baseTilt = emo === 'smug' ? -0.09 : emo === 'happy' ? 0.04 : 0;
      const nod = baseNod + Math.sin(this.elapsed * 3.2 * speedMult) * 0.032 * talkPower + open * 0.052;
      const tilt = baseTilt + Math.sin(this.elapsed * 1.8 * speedMult) * 0.042 * talkPower;
      const turn = Math.sin(this.elapsed * 1.15) * 0.075;
      this.refs.head.rotation.set(nod, turn, tilt);
    }
    if (this.refs.eyebrowL && this.refs.eyebrowR) {
      const baseLift =
        emo === 'excited' ? 0.0065 : emo === 'happy' ? 0.0038 : emo === 'spicy' ? 0.005 : emo === 'worried' ? -0.002 : 0.001;
      const liftL = open * 0.0045 + baseLift + (emo === 'smug' ? 0.006 : 0);
      const liftR = open * 0.0045 + baseLift + (emo === 'smug' ? -0.002 : 0);
      this.refs.eyebrowL.position.y = this.refs.eyebrowLOrigY + liftL;
      this.refs.eyebrowR.position.y = this.refs.eyebrowROrigY + liftR;
      const browRot = emo === 'worried' ? 0.22 : emo === 'spicy' ? -0.22 : emo === 'smug' ? -0.12 : 0.04;
      this.refs.eyebrowL.rotation.z = browRot;
      this.refs.eyebrowR.rotation.z = -browRot;
    }

    // 4. Natural periodic eye blinks
    if (this.elapsed >= this.nextBlinkAt) {
      this.blinkTimer = 0.15;
      this.nextBlinkAt = this.elapsed + 2.4 + Math.random() * 2.5;
    }
    let blinkAmt = 0;
    if (this.blinkTimer > 0) {
      this.blinkTimer = Math.max(0, this.blinkTimer - dt);
      blinkAmt = Math.sin((this.blinkTimer / 0.15) * Math.PI);
    }
    const lidScaleY = 0.14 + blinkAmt * 1.75;
    const lidDrop = blinkAmt * 0.009;
    if (this.refs.eyelidL) {
      this.refs.eyelidL.scale.set(1, lidScaleY, 1);
      this.refs.eyelidL.position.y = this.refs.eyelidLOrigY - lidDrop;
    }
    if (this.refs.eyelidR) {
      this.refs.eyelidR.scale.set(1, lidScaleY, 1);
      this.refs.eyelidR.position.y = this.refs.eyelidROrigY - lidDrop;
    }
  }
}
