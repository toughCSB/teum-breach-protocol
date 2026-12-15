import {
  ARENA_BOUNDS,
  type MaterialKind,
  type SimEvent,
  type VisualArchetype,
} from '../contracts/sim';

export interface AudioSettings {
  music: number;
  effects: number;
  ui: number;
  muted: boolean;
}

type SampleKey = 'click' | 'warning' | 'laser' | 'impact' | 'death';

const SAMPLE_FILES: SampleKey[] = ['click', 'warning', 'laser', 'impact', 'death'];

/** 연속 근접 회피 시 반음계 상승 비율 (7단계) */
const GRAZE_SEMITONES = [1, 1.05946, 1.12246, 1.18921, 1.25992, 1.33484, 1.41421];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private buffers = new Map<SampleKey, AudioBuffer>();

  private settings: AudioSettings = {
    music: 0.5,
    effects: 0.75,
    ui: 0.7,
    muted: false,
  };

  private playing = false;
  private chronoDamped = false;
  private currentSector = 1;
  private lastWarnAt = -Infinity;
  private lastActivateAt = -Infinity;
  private lastGrazeAt = -Infinity;
  private disposed = false;
  private stopTimer: ReturnType<typeof setTimeout> | undefined;
  private drillTimer: ReturnType<typeof setTimeout> | undefined;
  private milestoneTimer: ReturnType<typeof setTimeout> | undefined;
  private pulseTimer: ReturnType<typeof setInterval> | undefined;
  private pulseStep = 0;

  unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;

      const ctx = new Ctor();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.musicGain = ctx.createGain();
      this.effectsGain = ctx.createGain();
      this.uiGain = ctx.createGain();
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -12;
      this.compressor.ratio.value = 5;

      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 1800;
      this.musicFilter.Q.value = 0.85;

      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.compressor);
      this.effectsGain.connect(this.compressor);
      this.uiGain.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      try {
        const music = new Audio('/audio/ambience.mp3');
        music.loop = true;
        music.preload = 'auto';
        this.musicEl = music;
        const src = ctx.createMediaElementSource(music);
        src.connect(this.musicFilter);
      } catch {
        // 헤드리스 테스트 환경에서는 MediaElementSource 실패 허용
      }

      this.applySettings(this.settings);
      void this.loadSamples();
    }

    this.ctx.resume().catch(() => {});
  }

  private async loadSamples(): Promise<void> {
    if (!this.ctx) return;
    const ctx = this.ctx;
    await Promise.allSettled(
      SAMPLE_FILES.map(async (key) => {
        const res = await fetch(`/audio/${key}.mp3`);
        if (!res.ok) return;
        const buf = await ctx.decodeAudioData(await res.arrayBuffer());
        if (!this.disposed) {
          this.buffers.set(key, buf);
        }
      }),
    );
  }

  applySettings(next: AudioSettings): void {
    this.settings = { ...next };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(next.muted ? 0 : 0.82, now, 0.03);
    this.effectsGain?.gain.setTargetAtTime(next.effects, now, 0.03);
    this.uiGain?.gain.setTargetAtTime(next.ui, now, 0.03);
    this.musicGain?.gain.setTargetAtTime(this.playing ? next.music * 0.38 : 0, now, 0.08);
  }

  startRun(): void {
    this.unlock();
    clearTimeout(this.stopTimer);
    clearTimeout(this.drillTimer);
    clearTimeout(this.milestoneTimer);
    this.playing = true;
    this.chronoDamped = false;
    this.currentSector = 1;
    this.lastWarnAt = -Infinity;
    this.lastActivateAt = -Infinity;
    this.lastGrazeAt = -Infinity;

    if (this.musicEl) {
      this.musicEl.currentTime = 0;
      this.musicEl.volume = 1;
      this.musicEl.play().catch(() => {});
    }
    if (this.ctx && this.musicFilter) {
      const now = this.ctx.currentTime;
      this.musicFilter.frequency.cancelScheduledValues(now);
      this.musicFilter.frequency.setTargetAtTime(1750, now, 0.12);
    }
    this.applySettings(this.settings);
    this.startReactivePulse();
    this.playRestartBreath();
  }

  resumeRun(): void {
    this.unlock();
    clearTimeout(this.stopTimer);
    this.playing = true;
    if (this.musicEl) {
      this.musicEl.volume = 1;
      this.musicEl.play().catch(() => {});
    }
    this.applySettings(this.settings);
    this.startReactivePulse();
  }

  private startReactivePulse(): void {
    clearInterval(this.pulseTimer);
    this.pulseStep = 0;
    // 섹터 2~4 / 20초 이상 구간에서 음악 긴장감을 끌어올리는 절제된 신스 펄스 레이어
    this.pulseTimer = setInterval(() => {
      if (!this.playing || this.disposed || this.settings.muted || this.settings.music <= 0.02) {
        return;
      }
      const step = this.pulseStep++;
      if (this.currentSector <= 1 && step % 4 !== 0) return;
      const scaleBySector = [
        [55, 55, 65.41, 73.42],
        [65.41, 77.78, 87.31, 98.0],
        [73.42, 87.31, 110.0, 98.0],
        [82.41, 110.0, 123.47, 146.83],
      ];
      const notes = scaleBySector[Math.max(0, Math.min(3, this.currentSector - 1))];
      const baseFreq = notes[step % notes.length];
      const freq = this.chronoDamped ? baseFreq * 0.5 : baseFreq;
      const gain =
        this.settings.music * (this.currentSector === 1 ? 0.045 : 0.065 + (this.currentSector - 1) * 0.014);
      this.playTone({
        freq,
        endFreq: freq * 0.985,
        duration: this.chronoDamped ? 0.24 : 0.14,
        type: this.currentSector >= 3 ? 'sawtooth' : 'triangle',
        gain,
        bus: 'music',
      });
    }, 240);
  }

  stopRun(died = false): void {
    this.playing = false;
    this.chronoDamped = false;
    clearInterval(this.pulseTimer);

    if (died) {
      // 충돌 순간의 묵직한 충격음 + 즉각적인 짧은 정적(BGM 컷오프 다이브)
      this.playSample('death', 0.76, 1, 0);
      this.playTone({ freq: 110, endFreq: 38, duration: 0.18, type: 'sawtooth', gain: 0.24 });
      if (this.ctx && this.musicFilter && this.musicGain) {
        const now = this.ctx.currentTime;
        this.musicFilter.frequency.cancelScheduledValues(now);
        this.musicFilter.frequency.setTargetAtTime(240, now, 0.025);
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(0.0001, now);
        this.musicGain.gain.linearRampToValueAtTime(this.settings.music * 0.12, now + 0.22);
      }
      clearTimeout(this.stopTimer);
      this.stopTimer = setTimeout(() => {
        if (!this.playing) {
          this.musicEl?.pause();
        }
      }, 900);
      return;
    }

    if (this.ctx && this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(0, now, 0.08);
    }
    this.musicEl?.pause();
  }

  updateWorldState(sector: number, worldSeconds: number, chronoActive: boolean): void {
    if (!this.ctx || !this.musicFilter || !this.playing) return;
    const now = this.ctx.currentTime;
    const chronoChanged = chronoActive !== this.chronoDamped;
    this.chronoDamped = chronoActive;
    this.currentSector = sector;
    // 20초 이후 점진적 긴장감 상승 + 섹터 전환별 필터 개방
    const tensionRamp = worldSeconds >= 20 ? Math.min(1, (worldSeconds - 20) / 70) * 680 : 0;
    const baseCutoff = Math.min(4800, 1700 + (sector - 1) * 780 + tensionRamp);
    const target = chronoActive ? 580 : baseCutoff;
    this.musicFilter.frequency.setTargetAtTime(target, now, chronoChanged ? 0.05 : 0.35);
  }

  /** 생존 구간 돌파(10초 / 20초 / 30초 / 60초) 절제된 마일스톤 피드백 음 */
  playMilestone(seconds: number): void {
    this.unlock();
    const base = seconds >= 60 ? 587.33 : seconds >= 30 ? 493.88 : seconds >= 20 ? 440 : 392;
    this.playTone({ freq: base, endFreq: base, duration: 0.14, type: 'triangle', gain: 0.12 });
    clearTimeout(this.milestoneTimer);
    this.milestoneTimer = setTimeout(() => {
      if (this.disposed) return;
      this.playTone({
        freq: base * 1.5,
        endFreq: base * 1.5,
        duration: 0.22,
        type: 'sine',
        gain: 0.13,
      });
    }, 75);
  }

  /** 최고 기록 돌파 성취 효과음 */
  playPbBreak(): void {
    this.unlock();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        if (this.disposed) return;
        this.playTone({
          freq,
          endFreq: freq * 1.01,
          duration: 0.18,
          type: idx === notes.length - 1 ? 'triangle' : 'sine',
          gain: 0.15,
        });
      }, idx * 65);
    });
  }

  playUiHover(): void {
    this.unlock();
    this.playTone({
      freq: 620,
      endFreq: 700,
      duration: 0.028,
      type: 'sine',
      gain: 0.055,
      bus: 'ui',
    });
  }

  playUiConfirm(): void {
    this.unlock();
    if (!this.playSample('click', 0.34, 1.05, 0, 'ui')) {
      this.playTone({
        freq: 520,
        endFreq: 860,
        duration: 0.065,
        type: 'triangle',
        gain: 0.13,
        bus: 'ui',
      });
    }
  }

  handleSimEvents(events: readonly SimEvent[]): void {
    if (!events.length) return;
    this.unlock();
    for (const ev of events) {
      const pan = this.xToPan(ev.x);
      switch (ev.type) {
        case 'warning':
          this.onWarning(ev.archetype, pan);
          break;
        case 'countdown_tick':
          this.onCountdownTick(ev.level ?? 1, pan);
          break;
        case 'activate':
          this.onActivate(ev.material ?? 'HEAVY', ev.archetype, pan);
          break;
        case 'graze':
          this.onGraze(ev.level ?? 1, pan);
          break;
        case 'wave_clear':
          this.onWaveClearCadence();
          break;
        case 'skill_cast':
          this.onSkillCast(ev.chassis ?? ev.kind ?? 'vanguard', pan);
          break;
        case 'skill_ward_block':
          this.playTone({
            freq: 980,
            endFreq: 1480,
            duration: 0.09,
            type: 'triangle',
            gain: 0.22,
            pan,
          });
          break;
        case 'phase_pass':
          this.playTone({
            freq: 1260,
            endFreq: 420,
            duration: 0.14,
            type: 'sine',
            gain: 0.22,
            pan,
          });
          this.playTone({
            freq: 630,
            endFreq: 1480,
            duration: 0.16,
            type: 'triangle',
            gain: 0.16,
            pan,
          });
          break;
        case 'barrier_break':
          this.onBarrierBreak(pan);
          break;
        case 'sector_advance':
          this.onSectorStinger(ev.level ?? 2);
          break;
        case 'drill_clear':
          this.onDrillClear();
          break;
        case 'death':
          break;
      }
    }
  }

  private xToPan(x?: number): number {
    if (typeof x !== 'number') return 0;
    const mid = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const norm = (x - mid) / (ARENA_BOUNDS.w / 2);
    return Math.max(-0.68, Math.min(0.68, norm * 0.65));
  }

  private onWarning(archetype: VisualArchetype | undefined, pan: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWarnAt < 0.14) return;
    this.lastWarnAt = now;

    // BGM 사이드체인 덕킹으로 예고음 명료도 확보
    if (this.playing && this.musicGain) {
      const g = this.musicGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(this.settings.music * 0.22, now);
      g.linearRampToValueAtTime(this.settings.music * 0.38, now + 0.24);
    }

    if (archetype === 'beam') {
      // 광선 에너지 집속 예고음
      this.playTone({ freq: 520, endFreq: 960, duration: 0.14, type: 'sine', gain: 0.13, pan });
    } else if (archetype === 'hatch') {
      // 바닥 해치 충전 예고음
      this.playTone({ freq: 310, endFreq: 420, duration: 0.11, type: 'triangle', gain: 0.13, pan });
    } else if (!this.playSample('warning', 0.26, 1.08, pan)) {
      this.playTone({ freq: 440, endFreq: 510, duration: 0.09, type: 'triangle', gain: 0.13, pan });
    }
  }

  private onCountdownTick(step: number, pan: number): void {
    const freqs = [540, 680, 860];
    const f = freqs[Math.max(0, Math.min(2, step - 1))];
    this.playTone({
      freq: f,
      endFreq: f * 1.03,
      duration: 0.036,
      type: 'sine',
      gain: 0.1,
      pan,
    });
  }

  private onActivate(
    material: MaterialKind,
    archetype: VisualArchetype | undefined,
    pan: number,
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastActivateAt < 0.085) return;
    this.lastActivateAt = now;

    if (archetype === 'beam') {
      if (!this.playSample('laser', 0.62, 0.98 + Math.random() * 0.05, pan)) {
        this.playTone({ freq: 1220, endFreq: 390, duration: 0.15, type: 'sawtooth', gain: 0.18, pan });
      }
    } else if (archetype === 'shard' || material === 'ENERGY') {
      // 소나기/탄막 날카로운 발사음
      this.playTone({ freq: 920, endFreq: 360, duration: 0.08, type: 'triangle', gain: 0.16, pan });
      this.playTone({ freq: 1480, endFreq: 720, duration: 0.06, type: 'sine', gain: 0.1, pan });
    } else if (material === 'FLOOR') {
      // 바닥 전기 방전음
      this.playSample('impact', 0.4, 1.2, pan);
      this.playTone({ freq: 280, endFreq: 115, duration: 0.11, type: 'square', gain: 0.11, pan });
    } else if (archetype === 'rotor') {
      // 회전날 금속 가동음
      this.playTone({ freq: 220, endFreq: 380, duration: 0.12, type: 'sawtooth', gain: 0.11, pan });
      this.playSample('impact', 0.34, 1.12, pan);
    } else if (archetype === 'drone') {
      // 추적 드론 돌진 경보음
      this.playTone({ freq: 320, endFreq: 640, duration: 0.12, type: 'sawtooth', gain: 0.14, pan });
    } else {
      // 이동 벽 / 피스톤 / 셔터 묵직한 강철 유압 충격음
      this.playSample('impact', 0.56, 0.9 + Math.random() * 0.06, pan);
      this.playTone({ freq: 118, endFreq: 48, duration: 0.13, type: 'triangle', gain: 0.22, pan });
    }
  }

  private onGraze(step: number, pan: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGrazeAt < 0.045) return;
    this.lastGrazeAt = now;

    const idx = Math.max(0, Math.min(GRAZE_SEMITONES.length - 1, step - 1));
    const ratio = GRAZE_SEMITONES[idx];
    this.playTone({
      freq: 1240 * ratio,
      endFreq: 1760 * ratio,
      duration: 0.06,
      type: 'triangle',
      gain: 0.17,
      pan,
    });
    this.playTone({
      freq: 620 * ratio,
      endFreq: 930 * ratio,
      duration: 0.05,
      type: 'sine',
      gain: 0.1,
      pan,
    });
  }

  private onWaveClearCadence(): void {
    this.playTone({ freq: 330, endFreq: 330, duration: 0.2, type: 'sine', gain: 0.1 });
    this.playTone({ freq: 495, endFreq: 495, duration: 0.22, type: 'triangle', gain: 0.075 });
  }

  private onSkillCast(chassis: string, pan: number): void {
    switch (chassis) {
      case 'phantom':
        this.playTone({ freq: 920, endFreq: 280, duration: 0.11, type: 'sine', gain: 0.22, pan });
        break;
      case 'oracle':
        this.playTone({ freq: 620, endFreq: 210, duration: 0.24, type: 'triangle', gain: 0.2, pan });
        break;
      case 'bulwark':
        this.playTone({ freq: 240, endFreq: 480, duration: 0.16, type: 'sine', gain: 0.2, pan });
        break;
      case 'nova':
        this.playTone({ freq: 587.33, endFreq: 1174.66, duration: 0.19, type: 'triangle', gain: 0.23, pan });
        this.playTone({ freq: 880, endFreq: 1318.5, duration: 0.22, type: 'sine', gain: 0.17, pan });
        break;
      default:
        this.playTone({ freq: 340, endFreq: 680, duration: 0.09, type: 'triangle', gain: 0.18, pan });
        break;
    }
  }

  private onBarrierBreak(pan: number): void {
    this.playSample('impact', 0.65, 0.82, pan);
    this.playTone({ freq: 880, endFreq: 190, duration: 0.22, type: 'sawtooth', gain: 0.2, pan });
  }

  private onSectorStinger(sector: number): void {
    const root = sector === 2 ? 293.66 : sector === 3 ? 329.63 : 392.0;
    this.playTone({ freq: root, endFreq: root, duration: 0.28, type: 'triangle', gain: 0.14 });
    this.playTone({ freq: root * 1.5, endFreq: root * 1.5, duration: 0.34, type: 'sine', gain: 0.12 });
  }

  private onDrillClear(): void {
    this.playTone({ freq: 523.25, endFreq: 659.25, duration: 0.14, type: 'triangle', gain: 0.16 });
    clearTimeout(this.drillTimer);
    this.drillTimer = setTimeout(() => {
      this.playTone({ freq: 783.99, endFreq: 1046.5, duration: 0.22, type: 'triangle', gain: 0.18 });
    }, 90);
  }

  private playRestartBreath(): void {
    this.playTone({
      freq: 260,
      endFreq: 560,
      duration: 0.13,
      type: 'sine',
      gain: 0.1,
      bus: 'ui',
    });
  }

  private playSample(
    key: SampleKey,
    gainVal: number,
    rate: number,
    pan: number,
    bus: 'effects' | 'ui' = 'effects',
  ): boolean {
    const ctx = this.ctx;
    const buf = this.buffers.get(key);
    const targetBus = bus === 'ui' ? this.uiGain : this.effectsGain;
    if (!ctx || !buf || !targetBus || ctx.state !== 'running') return false;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);

    if (typeof ctx.createStereoPanner === 'function' && pan !== 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, now);
      src.connect(gain);
      gain.connect(panner);
      panner.connect(targetBus);
    } else {
      src.connect(gain);
      gain.connect(targetBus);
    }

    src.start(now);
    return true;
  }

  private playTone(opts: {
    freq: number;
    endFreq: number;
    duration: number;
    type: OscillatorType;
    gain: number;
    pan?: number;
    bus?: 'effects' | 'ui' | 'music';
  }): void {
    const ctx = this.ctx;
    const targetBus =
      opts.bus === 'ui'
        ? this.uiGain
        : opts.bus === 'music'
          ? this.musicFilter ?? this.musicGain
          : this.effectsGain;
    if (!ctx || !targetBus || this.disposed || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(30, opts.freq), now);
    if (opts.endFreq !== opts.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), now + opts.duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.gain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(opts.pan, now);
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(targetBus);
    } else {
      osc.connect(gain);
      gain.connect(targetBus);
    }

    osc.start(now);
    osc.stop(now + opts.duration + 0.01);
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.stopTimer);
    clearTimeout(this.drillTimer);
    clearTimeout(this.milestoneTimer);
    clearInterval(this.pulseTimer);
    this.stopRun(false);
    if (this.musicEl) {
      this.musicEl.removeAttribute('src');
      this.musicEl.load();
    }
    this.ctx?.close().catch(() => {});
    this.buffers.clear();
  }
}
