import * as THREE from 'three';
import { ARENA_BOUNDS } from '../contracts/sim.js';

/**
 * Geometry Wars 3: Dimensions Evolved 핵심 시그니처 —
 * 진짜 3D X/Y/Z 물리 탄성 와이어프레임 스프링 그리드.
 *
 * 논리 좌표 (wx, wy) -> Three.js 3D 좌표 (wx, -wy, z) 매핑.
 * 기체 항적, 근접 회피, 함정 활성화, 무적 돌파, 충돌 시
 * X/Y 파동과 Z축 깊이 함몰·융기가 3D 공간에서 물리적으로 출렁이며 HDR 발광합니다.
 */
export class SpringGrid3D {
  readonly cols = 25;
  readonly rows = 31;
  private readonly count: number;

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

  readonly lineMesh: THREE.LineSegments;
  private readonly segPositions: Float32Array;
  private readonly segColors: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly segCount: number;

  constructor() {
    this.count = this.cols * this.rows;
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

    // 가로 세그먼트 + 세로 세그먼트 총 개수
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
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.lineMesh = new THREE.LineSegments(geom, mat);
    this.lineMesh.frustumCulled = false;
    this.syncGeometry(0x1b66c9, 0.32);
  }

  reset(): void {
    this.posX.set(this.restX);
    this.posY.set(this.restY);
    this.posZ.fill(0);
    this.velX.fill(0);
    this.velY.fill(0);
    this.velZ.fill(0);
    this.energy.fill(0);
  }

  /**
   * 논리 월드 좌표 (wx, wy)에 3D 방사형 충격파(X/Y 밀어냄 + Z축 깊은 함몰/솟구침)를 주입합니다.
   */
  applyImpulse(
    wx: number,
    wy: number,
    radius: number,
    xyStrength: number,
    zStrength: number,
    colorHex: number,
    energyBoost = 0.95,
  ): void {
    const tx = wx;
    const ty = -wy;
    const r2 = radius * radius;
    const cr = ((colorHex >> 16) & 0xff) / 255;
    const cg = ((colorHex >> 8) & 0xff) / 255;
    const cb = (colorHex & 0xff) / 255;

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

        this.velX[idx] += (dx / d) * f2 * xyStrength;
        this.velY[idx] += (dy / d) * f2 * xyStrength;
        this.velZ[idx] += f2 * zStrength;

        const addE = falloff * energyBoost;
        const prevE = this.energy[idx];
        const nextE = Math.min(1.5, prevE + addE);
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
    if (speed < 1.2) return;
    const pull = Math.min(34, speed * 0.55);
    const zDip = -Math.min(58, speed * 0.95);
    this.applyImpulse(wx, wy, 56, -pull, zDip, colorHex, Math.min(0.65, speed * 0.014));
  }

  step(dtSeconds: number): void {
    const dt = Math.min(0.033, Math.max(0.001, dtSeconds));
    const stiffness = 128;
    const neighborK = 48;
    const damping = Math.exp(-6.8 * dt);
    const energyDecay = Math.exp(-3.1 * dt);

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
        const az = -pz * (stiffness * 0.92) + (nZ - pz) * (neighborK * 1.15);

        this.velX[idx] = (this.velX[idx] + ax * dt) * damping;
        this.velY[idx] = (this.velY[idx] + ay * dt) * damping;
        this.velZ[idx] = (this.velZ[idx] + az * dt) * damping;
        this.energy[idx] *= energyDecay;
      }
    }

    for (let r = 1; r < this.rows - 1; r++) {
      for (let c = 1; c < this.cols - 1; c++) {
        const idx = r * this.cols + c;
        let nx = this.posX[idx] + this.velX[idx] * dt;
        let ny = this.posY[idx] + this.velY[idx] * dt;
        let nz = this.posZ[idx] + this.velZ[idx] * dt;

        const dx = nx - this.restX[idx];
        const dy = ny - this.restY[idx];
        if (dx > 16) nx = this.restX[idx] + 16;
        else if (dx < -16) nx = this.restX[idx] - 16;
        if (dy > 16) ny = this.restY[idx] + 16;
        else if (dy < -16) ny = this.restY[idx] - 16;
        if (nz > 28) nz = 28;
        else if (nz < -34) nz = -34;

        this.posX[idx] = nx;
        this.posY[idx] = ny;
        this.posZ[idx] = nz;
      }
    }
  }

  /**
   * 동적 버텍스 버퍼를 갱신합니다. (에너지를 받은 지점은 HDR > 1.0으로 빛나 UnrealBloomPass에 강렬히 반응!)
   */
  syncGeometry(baseColorHex: number, ambientLevel = 0.28): void {
    const br = ((baseColorHex >> 16) & 0xff) / 255;
    const bg = ((baseColorHex >> 8) & 0xff) / 255;
    const bb = (baseColorHex & 0xff) / 255;

    let ptr = 0;

    const writeSeg = (i0: number, i1: number, isMajor: boolean) => {
      const baseMul = isMajor ? ambientLevel * 1.65 : ambientLevel * 0.72;

      const e0 = this.energy[i0];
      const e1 = this.energy[i1];
      const disp0 = Math.abs(this.posZ[i0]) * 0.032;
      const disp1 = Math.abs(this.posZ[i1]) * 0.032;
      const boost0 = e0 * 1.85 + disp0;
      const boost1 = e1 * 1.85 + disp1;

      this.segPositions[ptr] = this.posX[i0];
      this.segPositions[ptr + 1] = this.posY[i0];
      this.segPositions[ptr + 2] = this.posZ[i0];

      this.segColors[ptr] = br * baseMul + this.colR[i0] * boost0;
      this.segColors[ptr + 1] = bg * baseMul + this.colG[i0] * boost0;
      this.segColors[ptr + 2] = bb * baseMul + this.colB[i0] * boost0;

      this.segPositions[ptr + 3] = this.posX[i1];
      this.segPositions[ptr + 4] = this.posY[i1];
      this.segPositions[ptr + 5] = this.posZ[i1];

      this.segColors[ptr + 3] = br * baseMul + this.colR[i1] * boost1;
      this.segColors[ptr + 4] = bg * baseMul + this.colG[i1] * boost1;
      this.segColors[ptr + 5] = bb * baseMul + this.colB[i1] * boost1;

      ptr += 6;
    };

    // 가로 선
    for (let r = 0; r < this.rows; r++) {
      const major = r % 3 === 0 || r === this.rows - 1;
      const rowOff = r * this.cols;
      for (let c = 0; c < this.cols - 1; c++) {
        writeSeg(rowOff + c, rowOff + c + 1, major);
      }
    }

    // 세로 선
    for (let c = 0; c < this.cols; c++) {
      const major = c % 3 === 0 || c === this.cols - 1;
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
