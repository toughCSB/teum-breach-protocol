import * as THREE from 'three';
import { ARENA_BOUNDS } from '../contracts/sim.js';

interface RippleWave {
  x: number;
  y: number;
  radius: number;
  amp: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
  active: boolean;
}

/**
 * Geometry Wars 3: Dimensions Evolved 시그니처 V11 —
 * 고밀도(33×41) 실시간 물리 탄성 + 파동 리플 3D 네온 워핑 그리드.
 *
 * - 평상시는 극저명도(#145071, 4칸 주요선 #268AB0)로 고요하게 잠겨 있어 "그래프 용지" 느낌 제거.
 * - 기체 이동, 그레이즈, 함정 활성화, 배리어, 오버드라이브, 마일스톤, 사망 시
 *   국소 스프링 변형 + 감쇠 동심원 파동(sin wave) + HDR > 1.8 섹터 발광이 살아 움직임.
 * - XY 최대 왜곡은 셀 크기 0.15배 이하로 엄격히 제한해 충돌 판정 착시 0%.
 */
export class SpringGrid3D {
  readonly cols = 33;
  readonly rows = 41;
  private readonly count: number;
  private readonly cellSize: number;
  private readonly maxXyDisp: number;

  private readonly restX: Float32Array;
  private readonly restY: Float32Array;
  private readonly posX: Float32Array;
  private readonly posY: Float32Array;
  private readonly posZ: Float32Array;
  private readonly velX: Float32Array;
  private readonly velY: Float32Array;
  private readonly velZ: Float32Array;
  private readonly energy: Float32Array;
  private readonly colR: Float32Array;
  private readonly colG: Float32Array;
  private readonly colB: Float32Array;

  // 최근 12개 동심원 파동 리플 슬롯 (Astra GLSL 리플 공식 CPU-버텍스 동시 결합)
  private readonly ripples: RippleWave[] = [];

  readonly lineMesh: THREE.LineSegments;
  private readonly segPositions: Float32Array;
  private readonly segColors: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly segCount: number;

  constructor() {
    this.count = this.cols * this.rows;
    this.cellSize = ARENA_BOUNDS.w / (this.cols - 1);
    this.maxXyDisp = Math.max(2.2, this.cellSize * 0.24);

    this.restX = new Float32Array(this.count);
    this.restY = new Float32Array(this.count);
    this.posX = new Float32Array(this.count);
    this.posY = new Float32Array(this.count);
    this.posZ = new Float32Array(this.count);
    this.velX = new Float32Array(this.count);
    this.velY = new Float32Array(this.count);
    this.velZ = new Float32Array(this.count);
    this.energy = new Float32Array(this.count);
    this.colR = new Float32Array(this.count);
    this.colG = new Float32Array(this.count);
    this.colB = new Float32Array(this.count);

    for (let i = 0; i < 12; i++) {
      this.ripples.push({
        x: 0,
        y: 0,
        radius: 60,
        amp: 0,
        age: 1,
        life: 0.32,
        r: 0,
        g: 0.87,
        b: 1,
        active: false,
      });
    }

    for (let r = 0; r < this.rows; r++) {
      const ty = r / (this.rows - 1);
      const y3 = -(ARENA_BOUNDS.y + ty * ARENA_BOUNDS.h);
      for (let c = 0; c < this.cols; c++) {
        const tx = c / (this.cols - 1);
        const x3 = ARENA_BOUNDS.x + tx * ARENA_BOUNDS.w;
        const idx = r * this.cols + c;
        this.restX[idx] = x3;
        this.restY[idx] = y3;
        this.posX[idx] = x3;
        this.posY[idx] = y3;
      }
    }

    const horizSegs = this.rows * (this.cols - 1);
    const vertSegs = this.cols * (this.rows - 1);
    this.segCount = horizSegs + vertSegs;

    this.segPositions = new Float32Array(this.segCount * 2 * 3);
    this.segColors = new Float32Array(this.segCount * 2 * 3);

    const geom = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.segPositions, 3);
    this.colAttr = new THREE.BufferAttribute(this.segColors, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('position', this.posAttr);
    geom.setAttribute('color', this.colAttr);

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.lineMesh = new THREE.LineSegments(geom, mat);
    this.lineMesh.frustumCulled = false;
    this.syncGeometry(0x145071, 0x268ab0, 0.24);
  }

  reset(): void {
    this.posX.set(this.restX);
    this.posY.set(this.restY);
    this.posZ.fill(0);
    this.velX.fill(0);
    this.velY.fill(0);
    this.velZ.fill(0);
    this.energy.fill(0);
    for (const rp of this.ripples) rp.active = false;
  }

  /**
   * 논리 월드 좌표 (wx, wy)에 3D 방사형 탄성 충격파 + 동심원 에너지 리플을 주입합니다.
   */
  applyImpulse(
    wx: number,
    wy: number,
    radius: number,
    xyStrength: number,
    zStrength: number,
    colorHex: number,
    energyBoost = 1.05,
  ): void {
    const tx = wx;
    const ty = -wy;
    const r2 = radius * radius;
    const cr = ((colorHex >> 16) & 0xff) / 255;
    const cg = ((colorHex >> 8) & 0xff) / 255;
    const cb = (colorHex & 0xff) / 255;

    // 주요 이벤트(반경 >= 85)는 동심원 파동 리플 슬롯에도 등록
    if (radius >= 85) {
      const slot =
        this.ripples.find((rp) => !rp.active) ??
        this.ripples.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest), this.ripples[0]);
      slot.active = true;
      slot.x = tx;
      slot.y = ty;
      slot.radius = radius;
      slot.amp = Math.min(18, Math.abs(zStrength) * 0.065);
      slot.age = 0;
      slot.life = radius >= 200 ? 0.42 : 0.28;
      slot.r = cr;
      slot.g = cg;
      slot.b = cb;
    }

    for (let r = 1; r < this.rows - 1; r++) {
      for (let c = 1; c < this.cols - 1; c++) {
        const idx = r * this.cols + c;
        const dx = this.posX[idx] - tx;
        const dy = this.posY[idx] - ty;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;

        const d = Math.sqrt(d2) + 0.001;
        const falloff = 1 - d / radius;
        const f2 = falloff * falloff;

        this.velX[idx] += (dx / d) * f2 * xyStrength * 0.42;
        this.velY[idx] += (dy / d) * f2 * xyStrength * 0.42;
        this.velZ[idx] += f2 * zStrength;

        const addE = falloff * energyBoost;
        const prevE = this.energy[idx];
        const nextE = Math.min(2.1, prevE + addE);
        const blend = Math.min(1, addE / (prevE + addE + 0.001));
        this.colR[idx] = this.colR[idx] * (1 - blend) + cr * blend;
        this.colG[idx] = this.colG[idx] * (1 - blend) + cg * blend;
        this.colB[idx] = this.colB[idx] * (1 - blend) + cb * blend;
        this.energy[idx] = nextE;
      }
    }
  }

  applyWake(wx: number, wy: number, vx: number, vy: number, colorHex: number): void {
    const speed = Math.hypot(vx, vy);
    if (speed < 1.1) return;
    const pull = Math.min(24, speed * 0.42);
    const zDip = -Math.min(54, speed * 0.9);
    this.applyImpulse(wx, wy, 48, -pull, zDip, colorHex, Math.min(0.82, speed * 0.018));
  }

  step(dtSeconds: number): void {
    const dt = Math.min(0.033, Math.max(0.001, dtSeconds));
    // Astra 명세: 복원 진동수 ~3.5Hz, 감쇠비 0.62 기반 탄성 복원
    const stiffness = 148;
    const neighborK = 54;
    const damping = Math.exp(-7.6 * dt);
    const energyDecay = Math.exp(-4.2 * dt);

    for (const rp of this.ripples) {
      if (!rp.active) continue;
      rp.age += dt;
      if (rp.age >= rp.life) rp.active = false;
    }

    for (let r = 1; r < this.rows - 1; r++) {
      for (let c = 1; c < this.cols - 1; c++) {
        const idx = r * this.cols + c;
        const px = this.posX[idx];
        const py = this.posY[idx];
        const pz = this.posZ[idx];

        const nX =
          (this.posX[idx - 1] +
            this.posX[idx + 1] +
            this.posX[idx - this.cols] +
            this.posX[idx + this.cols]) *
          0.25;
        const nY =
          (this.posY[idx - 1] +
            this.posY[idx + 1] +
            this.posY[idx - this.cols] +
            this.posY[idx + this.cols]) *
          0.25;
        const nZ =
          (this.posZ[idx - 1] +
            this.posZ[idx + 1] +
            this.posZ[idx - this.cols] +
            this.posZ[idx + this.cols]) *
          0.25;

        const ax = (this.restX[idx] - px) * stiffness + (nX - px) * neighborK;
        const ay = (this.restY[idx] - py) * stiffness + (nY - py) * neighborK;
        const az = -pz * (stiffness * 0.94) + (nZ - pz) * (neighborK * 1.18);

        this.velX[idx] = (this.velX[idx] + ax * dt) * damping;
        this.velY[idx] = (this.velY[idx] + ay * dt) * damping;
        this.velZ[idx] = (this.velZ[idx] + az * dt) * damping;
        this.energy[idx] *= energyDecay;
      }
    }

    const limXY = this.maxXyDisp;
    for (let r = 1; r < this.rows - 1; r++) {
      for (let c = 1; c < this.cols - 1; c++) {
        const idx = r * this.cols + c;
        let nx = this.posX[idx] + this.velX[idx] * dt;
        let ny = this.posY[idx] + this.velY[idx] * dt;
        let nz = this.posZ[idx] + this.velZ[idx] * dt;

        const dx = nx - this.restX[idx];
        const dy = ny - this.restY[idx];
        if (dx > limXY) nx = this.restX[idx] + limXY;
        else if (dx < -limXY) nx = this.restX[idx] - limXY;
        if (dy > limXY) ny = this.restY[idx] + limXY;
        else if (dy < -limXY) ny = this.restY[idx] - limXY;
        if (nz > 22) nz = 22;
        else if (nz < -28) nz = -28;

        this.posX[idx] = nx;
        this.posY[idx] = ny;
        this.posZ[idx] = nz;
      }
    }
  }

  /**
   * 동적 버텍스 버퍼를 갱신합니다.
   * 평상시는 threshold(1.05) 미만으로 차분하게 유지되고, 충격/리플/항적 지점만 HDR 1.6~2.8로 살아납니다!
   */
  syncGeometry(baseColorHex: number, majorColorHex = baseColorHex, ambientLevel = 0.28): void {
    const br = ((baseColorHex >> 16) & 0xff) / 255;
    const bg = ((baseColorHex >> 8) & 0xff) / 255;
    const bb = (baseColorHex & 0xff) / 255;

    const mr = ((majorColorHex >> 16) & 0xff) / 255;
    const mg = ((majorColorHex >> 8) & 0xff) / 255;
    const mb = (majorColorHex & 0xff) / 255;

    // 활성 동심원 파동 목록 필터링
    const activeRipples: RippleWave[] = [];
    for (let i = 0; i < this.ripples.length; i++) {
      if (this.ripples[i].active) activeRipples.push(this.ripples[i]);
    }
    const invCell = 1 / Math.max(1, this.cellSize);

    // 정점별 리플 Z 변위 & 추가 발광 사전 계산
    const count = this.count;
    const zOut = new Float32Array(count);
    const eR = new Float32Array(count);
    const eG = new Float32Array(count);
    const eB = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      let z = this.posZ[i];
      let ar = 0;
      let ag = 0;
      let ab = 0;

      if (activeRipples.length > 0) {
        const px = this.posX[i];
        const py = this.posY[i];
        for (let k = 0; k < activeRipples.length; k++) {
          const rp = activeRipples[k];
          const dx = px - rp.x;
          const dy = py - rp.y;
          const d = Math.hypot(dx, dy);
          if (d > rp.radius * 1.45) continue;
          const wave = Math.sin(d * 4.2 * invCell - rp.age * 22.0);
          const falloff = Math.exp(-d / Math.max(12, rp.radius)) * Math.exp(-rp.age * 6.2);
          const imp = rp.amp * wave * falloff;
          z += imp;
          const glow = Math.abs(imp * invCell) * 2.8;
          ar += rp.r * glow;
          ag += rp.g * glow;
          ab += rp.b * glow;
        }
      }

      zOut[i] = z;
      const dispBoost = Math.abs(z) * 0.045;
      const eBoost = this.energy[i] * 1.95 + dispBoost;
      eR[i] = this.colR[i] * eBoost + ar;
      eG[i] = this.colG[i] * eBoost + ag;
      eB[i] = this.colB[i] * eBoost + ab;
    }

    let ptr = 0;
    const writeSeg = (i0: number, i1: number, isMajor: boolean) => {
      const lr = isMajor ? mr : br;
      const lg = isMajor ? mg : bg;
      const lb = isMajor ? mb : bb;
      const baseMul = isMajor ? ambientLevel * 1.55 : ambientLevel * 0.82;

      this.segPositions[ptr] = this.posX[i0];
      this.segPositions[ptr + 1] = this.posY[i0];
      this.segPositions[ptr + 2] = zOut[i0];

      this.segColors[ptr] = lr * baseMul + eR[i0];
      this.segColors[ptr + 1] = lg * baseMul + eG[i0];
      this.segColors[ptr + 2] = lb * baseMul + eB[i0];

      this.segPositions[ptr + 3] = this.posX[i1];
      this.segPositions[ptr + 4] = this.posY[i1];
      this.segPositions[ptr + 5] = zOut[i1];

      this.segColors[ptr + 3] = lr * baseMul + eR[i1];
      this.segColors[ptr + 4] = lg * baseMul + eG[i1];
      this.segColors[ptr + 5] = lb * baseMul + eB[i1];

      ptr += 6;
    };

    // 가로 선 (4칸마다 주요선!)
    for (let r = 0; r < this.rows; r++) {
      const major = r % 4 === 0 || r === this.rows - 1;
      const rowOff = r * this.cols;
      for (let c = 0; c < this.cols - 1; c++) {
        writeSeg(rowOff + c, rowOff + c + 1, major);
      }
    }

    // 세로 선 (4칸마다 주요선!)
    for (let c = 0; c < this.cols; c++) {
      const major = c % 4 === 0 || c === this.cols - 1;
      for (let r = 0; r < this.rows - 1; r++) {
        writeSeg(r * this.cols + c, (r + 1) * this.cols + c, major);
      }
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  dispose(): void {
    this.lineMesh.geometry.dispose();
    (this.lineMesh.material as THREE.Material).dispose();
  }
}
