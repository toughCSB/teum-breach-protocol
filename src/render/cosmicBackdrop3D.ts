import * as THREE from 'three';
import { ARENA_BOUNDS } from '../contracts/sim';

const FACILITY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FACILITY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  uniform float uBlend;
  uniform float uHasCurr;
  uniform float uHasNext;
  uniform float uChrono;
  uniform vec2 uPlaneAspect;
  uniform vec3 uTintCurr;
  uniform vec3 uTintNext;
  uniform sampler2D uTexCurr;
  uniform sampler2D uTexNext;
  varying vec2 vUv;

  vec2 coverUv(vec2 uv, float targetAspect, float texAspect) {
    vec2 centered = uv - 0.5;
    if (targetAspect > texAspect) {
      centered.y *= texAspect / targetAspect;
    } else {
      centered.x *= targetAspect / texAspect;
    }
    return centered + 0.5;
  }

  void main() {
    float t = uTime;
    float breathe = 1.0 - 0.018 * sin(t * 0.45) - uPulse * 0.022;
    vec2 baseUv = coverUv(vUv, uPlaneAspect.x, 16.0 / 9.0);
    vec2 drift = vec2(sin(t * 0.19) * 0.006, cos(t * 0.15) * 0.005);
    vec2 uv = (baseUv - 0.5) * breathe + 0.5 + drift;
    uv = clamp(uv, 0.002, 0.998);

    vec3 fallbackA = mix(vec3(0.02, 0.04, 0.08), uTintCurr * 0.22, smoothstep(0.95, 0.1, length(vUv - 0.5)));
    vec3 fallbackB = mix(vec3(0.02, 0.04, 0.08), uTintNext * 0.22, smoothstep(0.95, 0.1, length(vUv - 0.5)));

    vec3 colCurr = uHasCurr > 0.5 ? texture2D(uTexCurr, uv).rgb : fallbackA;
    vec3 colNext = uHasNext > 0.5 ? texture2D(uTexNext, uv).rgb : fallbackB;
    vec3 texCol = mix(colCurr, colNext, smoothstep(0.0, 1.0, uBlend));

    vec3 tint = mix(uTintCurr, uTintNext, smoothstep(0.0, 1.0, uBlend));
    if (uChrono > 0.01) {
      tint = mix(tint, vec3(1.0, 0.82, 0.38), uChrono * 0.65);
    }

    // 딥 인더스트리얼 톤 매핑: 디테일은 생생하게 살리되 플레이층 대비를 100% 확보
    float luma = dot(texCol, vec3(0.299, 0.587, 0.114));
    vec3 graded = mix(vec3(luma), texCol, 0.92);
    graded = graded * 0.68 + graded * tint * 0.34;

    // 2.5D 대기 원근감: 외곽 시네마틱 비네트 + 중앙 심도 암화
    vec2 c = vUv - 0.5;
    float dist = length(c * vec2(1.15, 1.0));
    float outerVignette = smoothstep(1.02, 0.24, dist);
    float centerDepth = 1.0 - 0.24 * smoothstep(0.36, 0.02, dist);
    graded *= (0.48 + 0.52 * outerVignette) * centerDepth;

    // 은은한 스윕 스캔 림 & 섹터/마일스톤 광학 파동
    float ringWave = exp(-pow((dist - fract(t * 0.14) * 0.85) * 14.0, 2.0)) * (0.04 + uPulse * 0.16);
    graded += tint * ringWave;

    // 극미세 필름 그레인 (디지털 플랫 느낌 제거)
    float grain = fract(sin(dot(vUv * 512.0 + t * 0.3, vec2(12.9898, 78.233))) * 43758.5453);
    graded += (grain - 0.5) * 0.014;

    gl_FragColor = vec4(clamp(graded, 0.0, 0.78), 1.0);
  }
`;

interface DriftParticle {
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number;
  phase: number;
}

const SECTOR_BG_URLS: readonly string[] = [
  '/assets/bg/sector_1.webp',
  '/assets/bg/sector_2.webp',
  '/assets/bg/sector_3.webp',
  '/assets/bg/sector_4.webp',
];

const SECTOR_TINTS: readonly number[] = [
  0x38bdf8, // 1: 크라이오 주조소 (아이스 시안)
  0xf97316, // 2: 앰버 용광로 (용융 앰버)
  0xa855f7, // 3: 고전압 발전소 (일렉트릭 바이올렛)
  0x22d3ee, // 4: 코어 심층부 (딥 리액터 시안)
];

/**
 * 4개 섹터별 하이엔드 산업/SF 시설 2.5D 시네마틱 GLSL 백드롭:
 * - 로우폴리 3D 원기둥/도넛을 완전 철거하고, 4종 고해상도 산업 격리 시설 키아트 +
 *   2.5D 패럴랙스/호흡 GLSL 셰이더 + 섹터 크로스페이드 + 미세 대기 입자로 구성합니다.
 */
export class CosmicBackdrop3D {
  readonly group = new THREE.Group();

  private readonly centerX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
  private readonly centerY = -(ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2);

  private readonly planeMat: THREE.ShaderMaterial;
  private readonly planeGeo: THREE.PlaneGeometry;
  private readonly planeMesh: THREE.Mesh;

  private readonly textures: Array<THREE.Texture | null> = [null, null, null, null];
  private readonly dummyTex: THREE.DataTexture;

  private activeSector = 1;
  private prevSector = 1;
  private blendProgress = 1;
  private chronoSmooth = 0;

  // 절제된 미세 대기 입자 (냉기 미스트 / 용광로 불티 / 고전압 스파크 / 코어 더스트)
  private readonly particles: DriftParticle[] = [];
  private readonly particlePos: Float32Array;
  private readonly particleAttr: THREE.BufferAttribute;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.PointsMaterial;
  private readonly particlePoints: THREE.Points;

  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();

  constructor() {
    this.group.position.set(this.centerX, this.centerY, 0);

    // 1×1 딥 네이비 더미 텍스처 (초기 로드 및 Node 테스트 환경 안전 폴백)
    const pixel = new Uint8Array([8, 13, 24, 255]);
    this.dummyTex = new THREE.DataTexture(pixel, 1, 1, THREE.RGBAFormat);
    this.dummyTex.needsUpdate = true;

    this.planeMat = new THREE.ShaderMaterial({
      vertexShader: FACILITY_VERT,
      fragmentShader: FACILITY_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
        uBlend: { value: 1 },
        uHasCurr: { value: 0 },
        uHasNext: { value: 0 },
        uChrono: { value: 0 },
        uPlaneAspect: { value: new THREE.Vector2(16 / 9, 1) },
        uTintCurr: { value: new THREE.Color(SECTOR_TINTS[0]) },
        uTintNext: { value: new THREE.Color(SECTOR_TINTS[0]) },
        uTexCurr: { value: this.dummyTex },
        uTexNext: { value: this.dummyTex },
      },
      depthWrite: false,
    });

    this.planeGeo = new THREE.PlaneGeometry(2560, 1440);
    this.planeMesh = new THREE.Mesh(this.planeGeo, this.planeMat);
    this.planeMesh.position.set(0, 0, -400);
    this.group.add(this.planeMesh);

    // 브라우저 환경에서 4섹터 하이엔드 시설 텍스처 비동기 로드
    if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
      const loader = new THREE.TextureLoader();
      SECTOR_BG_URLS.forEach((url, idx) => {
        loader.load(
          url,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            this.textures[idx] = tex;
            this.syncSectorTextures();
          },
          undefined,
          () => {
            // 실패 시 폴백 셰이더 유지
          },
        );
      });
    }

    // 절제된 미세 대기 먼지/불티 파티클 160개
    const count = 160;
    this.particlePos = new Float32Array(count * 3);
    let seed = 44129;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < count; i++) {
      const x = (rand() * 2 - 1) * 620;
      const y = (rand() * 2 - 1) * 480;
      const z = -260 + rand() * 210;
      this.particles.push({
        x,
        y,
        z,
        vx: (rand() - 0.5) * 10,
        vy: 8 + rand() * 18,
        phase: rand() * Math.PI * 2,
      });
      this.particlePos[i * 3] = x;
      this.particlePos[i * 3 + 1] = y;
      this.particlePos[i * 3 + 2] = z;
    }
    this.particleGeo = new THREE.BufferGeometry();
    this.particleAttr = new THREE.BufferAttribute(this.particlePos, 3);
    this.particleAttr.setUsage(THREE.DynamicDrawUsage);
    this.particleGeo.setAttribute('position', this.particleAttr);
    this.particleMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 2.6,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, this.particleMat);
    this.group.add(this.particlePoints);
  }

  /**
   * 화면 종횡비가 변해도(16:9 / 1050×2076 세로 / 390×844 모바일) 배경 시설 이미지가
   * 왜곡·잘림 없이 100% 풀스크린을 채우도록 평면 스케일과 cover UV 비율을 동기화합니다.
   */
  setViewportAspect(aspect: number): void {
    const safe = Math.max(0.35, Math.min(3.5, aspect));
    const baseH = 1520;
    const w = Math.max(1520, baseH * safe * 1.18);
    const h = Math.max(1520, (w / safe) * 1.08);
    this.planeMesh.scale.set(w / 2560, h / 1440, 1);
    (this.planeMat.uniforms.uPlaneAspect.value as THREE.Vector2).set(w / h, 1);
  }

  private syncSectorTextures(): void {
    const prevIdx = Math.max(0, Math.min(3, this.prevSector - 1));
    const nextIdx = Math.max(0, Math.min(3, this.activeSector - 1));
    const prevTex = this.textures[prevIdx];
    const nextTex = this.textures[nextIdx];
    this.planeMat.uniforms.uTexCurr.value = prevTex ?? this.dummyTex;
    this.planeMat.uniforms.uTexNext.value = nextTex ?? this.dummyTex;
    this.planeMat.uniforms.uHasCurr.value = prevTex ? 1 : 0;
    this.planeMat.uniforms.uHasNext.value = nextTex ? 1 : 0;
    (this.planeMat.uniforms.uTintCurr.value as THREE.Color).setHex(SECTOR_TINTS[prevIdx]);
    (this.planeMat.uniforms.uTintNext.value as THREE.Color).setHex(SECTOR_TINTS[nextIdx]);
  }

  update(
    time: number,
    sector: number,
    chronoActive: boolean,
    pulseStrength: number,
    reducedMotion: boolean,
  ): void {
    const t = reducedMotion ? 0 : time;
    const clamped = Math.max(1, Math.min(4, Math.round(sector)));

    if (clamped !== this.activeSector) {
      this.prevSector = this.activeSector;
      this.activeSector = clamped;
      this.blendProgress = 0;
      this.syncSectorTextures();
    }
    if (this.blendProgress < 1) {
      this.blendProgress = Math.min(1, this.blendProgress + 0.025);
    }

    const targetChrono = chronoActive ? 1 : 0;
    this.chronoSmooth += (targetChrono - this.chronoSmooth) * 0.1;

    this.planeMat.uniforms.uTime.value = t;
    this.planeMat.uniforms.uPulse.value = pulseStrength;
    this.planeMat.uniforms.uBlend.value = this.blendProgress;
    this.planeMat.uniforms.uChrono.value = this.chronoSmooth;

    // 파티클 색상을 현재 섹터 톤과 부드럽게 동기화
    const tintHex = chronoActive ? 0xffd66b : SECTOR_TINTS[clamped - 1];
    this.tmpColorA.setHex(tintHex).lerp(this.tmpColorB.setHex(0xffffff), 0.35);
    this.particleMat.color.lerp(this.tmpColorA, 0.08);
    this.particleMat.opacity = clamped === 2 ? 0.62 : 0.38;

    if (!reducedMotion) {
      const speedMul = clamped === 2 ? 1.85 : clamped === 3 ? 1.25 : 0.72;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.y += p.vy * speedMul * 0.016;
        p.x += (p.vx + Math.sin(t * 0.9 + p.phase) * 7) * 0.016;
        if (p.y > 490) p.y = -490;
        if (p.x > 640) p.x = -640;
        if (p.x < -640) p.x = 640;
        this.particlePos[i * 3] = p.x;
        this.particlePos[i * 3 + 1] = p.y;
        this.particlePos[i * 3 + 2] = p.z;
      }
      this.particleAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.planeGeo.dispose();
    this.planeMat.dispose();
    this.dummyTex.dispose();
    for (const tex of this.textures) {
      tex?.dispose();
    }
    this.particleGeo.dispose();
    this.particleMat.dispose();
  }
}
