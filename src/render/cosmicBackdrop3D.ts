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
  uniform float uTitleMode;
  uniform float uHasCurr;
  uniform float uHasNext;
  uniform float uHasTitleMobile;
  uniform float uChrono;
  uniform float uReducedMotion;
  uniform vec2 uPlaneAspect;
  uniform vec2 uParallax;
  uniform vec3 uTintCurr;
  uniform vec3 uTintNext;
  uniform vec3 uChassisTint;
  uniform sampler2D uTexCurr;
  uniform sampler2D uTexNext;
  uniform sampler2D uTexTitleMobile;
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

  vec3 sampleBlurred(sampler2D tex, vec2 uv, float spread) {
    vec3 c = texture2D(tex, uv).rgb * 0.36;
    c += texture2D(tex, clamp(uv + vec2( spread,  spread), 0.002, 0.998)).rgb * 0.16;
    c += texture2D(tex, clamp(uv + vec2(-spread,  spread), 0.002, 0.998)).rgb * 0.16;
    c += texture2D(tex, clamp(uv + vec2( spread, -spread), 0.002, 0.998)).rgb * 0.16;
    c += texture2D(tex, clamp(uv + vec2(-spread, -spread), 0.002, 0.998)).rgb * 0.16;
    return c;
  }

  void main() {
    float t = uTime;
    float aspect = uPlaneAspect.x;

    // ===== 1. 인게임 배경 (외부 심도 블러 + 노출 0.19 감광 -> 경기장 내부 집중 100%) =====
    vec2 gameBaseUv = coverUv(vUv, aspect, 16.0 / 9.0);
    float breathe = 1.0 - 0.012 * sin(t * 0.42) - uPulse * 0.018;
    vec2 drift = vec2(sin(t * 0.16) * 0.004, cos(t * 0.13) * 0.004);
    vec2 gameUv = clamp((gameBaseUv - 0.5) * breathe + 0.5 + drift, 0.003, 0.997);

    vec3 fallbackA = mix(vec3(0.006, 0.012, 0.028), uTintCurr * 0.08, smoothstep(0.95, 0.12, length(vUv - 0.5)));
    vec3 fallbackB = mix(vec3(0.006, 0.012, 0.028), uTintNext * 0.08, smoothstep(0.95, 0.12, length(vUv - 0.5)));

    vec3 colCurr = uHasCurr > 0.5 ? sampleBlurred(uTexCurr, gameUv, 0.0032) : fallbackA;
    vec3 colNext = uHasNext > 0.5 ? sampleBlurred(uTexNext, gameUv, 0.0032) : fallbackB;
    vec3 rawGame = mix(colCurr, colNext, smoothstep(0.0, 1.0, uBlend));

    vec3 tint = mix(uTintCurr, uTintNext, smoothstep(0.0, 1.0, uBlend));
    if (uChrono > 0.01) {
      tint = mix(tint, vec3(1.0, 0.82, 0.38), uChrono * 0.65);
    }

    vec3 compressed = rawGame / (vec3(1.0) + rawGame * 2.8);
    float luma = dot(compressed, vec3(0.299, 0.587, 0.114));
    vec3 desat = mix(vec3(luma), compressed, 0.38);
    vec3 gameBg = desat * 0.19 + tint * (0.012 + luma * 0.048);

    vec2 c = vUv - 0.5;
    float dist = length(c * vec2(1.12, 1.0));
    float outerFade = smoothstep(1.15, 0.25, dist);
    float centerPit = 1.0 - 0.45 * smoothstep(0.38, 0.04, dist);
    gameBg *= (0.42 + 0.58 * outerFade) * centerPit;

    float ringWave = exp(-pow((dist - fract(t * 0.14) * 0.92) * 14.0, 2.0)) * (0.008 + uPulse * 0.095);
    gameBg += tint * ringWave;
    gameBg = clamp(gameBg, vec3(0.004, 0.008, 0.018), vec3(0.092));

    // ===== 2. V12 모바일-퍼스트 중앙 대칭 시네마틱 포털 키아트 (9:16 & 와이드 자동 확장) =====
    // 세로(9:16) 키아트를 중앙 무대(0.5, 0.54)에 정확히 정렬하고, 와이드 화면에서는 양옆을 심연 우주+원근 링으로 자연 확장!
    float keyAspect = 9.0 / 16.0;
    vec2 centeredUv = vUv - 0.5;
    float scaleX = max(1.0, aspect / keyAspect);
    float scaleY = max(1.0, keyAspect / max(0.2, aspect));
    vec2 portalUv = vec2(centeredUv.x * scaleX, centeredUv.y * scaleY) + 0.5;
    float tZoom = 1.0 - 0.012 * sin(t * 0.38);
    portalUv = (portalUv - 0.5) * tZoom + 0.5 + uParallax * 0.012;

    // 좌우 경계 부드러운 페이드 (데스크톱 와이드에서 9:16 키아트가 심연에 매끄럽게 녹아듦)
    float sideFade = smoothstep(0.0, 0.14, portalUv.x) * smoothstep(1.0, 0.86, portalUv.x);
    vec2 clampedPortalUv = clamp(portalUv, 0.003, 0.997);

    vec3 abyssBase = vec3(0.008, 0.014, 0.032);
    vec3 texPortal = uHasTitleMobile > 0.5 ? texture2D(uTexTitleMobile, clampedPortalUv).rgb : abyssBase;
    vec3 titleCol = mix(abyssBase, texPortal, sideFade);

    // 선택된 기체 시그니처 컬러(uChassisTint)로 중앙 포털(0.5, 0.54) 실시간 컬러 그레이딩 & 호흡 발광!
    vec2 stageDelta = (vUv - vec2(0.5, 0.54)) * vec2(max(1.0, aspect), 1.0);
    float stageDist = length(stageDelta);
    float breath = uReducedMotion > 0.5 ? 0.5 : (0.5 + 0.5 * sin(t * 1.35));

    // 포털 내부 밝은 영역을 선택 기체 색조로 은은하게 동기화 (시안/퍼플/골드/에메랄드/아쿠아)
    float portalLuma = dot(titleCol, vec3(0.299, 0.587, 0.114));
    vec3 recolored = mix(titleCol, portalLuma * (uChassisTint * 1.25 + vec3(0.18)), 0.42 * smoothstep(0.14, 0.65, portalLuma));
    titleCol = mix(titleCol, recolored, 0.68);

    // 중앙 포털 뒤 볼류메트릭 에너지 글로우 + 주기적 확장 에너지 링
    float coreHalo = exp(-stageDist * 4.2) * (0.12 + 0.08 * breath);
    float pulseRing = exp(-pow((stageDist - fract(t * 0.22) * 0.55) * 26.0, 2.0)) * (uReducedMotion > 0.5 ? 0.0 : 0.12);
    titleCol += uChassisTint * (coreHalo + pulseRing);

    // 상단(로고 가독성) & 하단(엄지 PLAY/탭바 가독성) 자연스러운 심연 그라데이션
    float topGrad = smoothstep(0.98, 0.76, vUv.y);
    float botGrad = smoothstep(0.02, 0.26, vUv.y);
    titleCol *= (0.45 + 0.55 * topGrad) * (0.34 + 0.66 * botGrad);
    titleCol = clamp(titleCol, vec3(0.005, 0.009, 0.022), vec3(0.92));

    vec3 outCol = mix(gameBg, titleCol, smoothstep(0.0, 1.0, uTitleMode));
    gl_FragColor = vec4(outCol, 1.0);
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

const TITLE_MOBILE_KEYART_URL = '/assets/bg/title_mobile_breach.webp';

const SECTOR_TINTS: readonly number[] = [
  0x00deff, // 1: 크라이오 주조소
  0xff981f, // 2: 앰버 용광로
  0xa66bff, // 3: 고전압 발전소
  0xff286b, // 4: 코어 심층부
];

/**
 * V12 모바일-퍼스트 시네마틱 2.5D 백드롭:
 * - 타이틀: 9:16 중앙 대칭 티타늄 에너지 포털 키아트 + 선택 기체 고유 컬러 실시간 동기화 + 와이드 심연 자동 확장
 * - 인게임: 외부 5-tap 심도 블러 + 노출 0.19 감광으로 경기장 내부 집중 100%
 */
export class CosmicBackdrop3D {
  readonly group = new THREE.Group();

  private readonly centerX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
  private readonly centerY = -(ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2);

  private readonly planeMat: THREE.ShaderMaterial;
  private readonly planeGeo: THREE.PlaneGeometry;
  private readonly planeMesh: THREE.Mesh;

  private readonly textures: Array<THREE.Texture | null> = [null, null, null, null];
  private titleMobileTex: THREE.Texture | null = null;
  private readonly dummyTex: THREE.DataTexture;

  private activeSector = 1;
  private prevSector = 1;
  private blendProgress = 1;
  private titleBlend = 1;
  private chronoSmooth = 0;
  private parallaxX = 0;
  private parallaxY = 0;
  private targetChassisColor = new THREE.Color(0x00deff);
  private currentChassisColor = new THREE.Color(0x00deff);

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

    const pixel = new Uint8Array([4, 8, 18, 255]);
    this.dummyTex = new THREE.DataTexture(pixel, 1, 1, THREE.RGBAFormat);
    this.dummyTex.needsUpdate = true;

    this.planeMat = new THREE.ShaderMaterial({
      vertexShader: FACILITY_VERT,
      fragmentShader: FACILITY_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
        uBlend: { value: 1 },
        uTitleMode: { value: 1 },
        uHasCurr: { value: 0 },
        uHasNext: { value: 0 },
        uHasTitleMobile: { value: 0 },
        uChrono: { value: 0 },
        uReducedMotion: { value: 0 },
        uPlaneAspect: { value: new THREE.Vector2(9 / 16, 1) },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uTintCurr: { value: new THREE.Color(SECTOR_TINTS[0]) },
        uTintNext: { value: new THREE.Color(SECTOR_TINTS[0]) },
        uChassisTint: { value: this.currentChassisColor },
        uTexCurr: { value: this.dummyTex },
        uTexNext: { value: this.dummyTex },
        uTexTitleMobile: { value: this.dummyTex },
      },
      depthWrite: false,
    });

    this.planeGeo = new THREE.PlaneGeometry(2560, 1440);
    this.planeMesh = new THREE.Mesh(this.planeGeo, this.planeMat);
    this.planeMesh.position.set(0, 0, -400);
    this.group.add(this.planeMesh);

    if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
      const loader = new THREE.TextureLoader();

      loader.load(
        TITLE_MOBILE_KEYART_URL,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          this.titleMobileTex = tex;
          this.planeMat.uniforms.uTexTitleMobile.value = tex;
          this.planeMat.uniforms.uHasTitleMobile.value = 1;
        },
        undefined,
        () => {},
      );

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
          () => {},
        );
      });
    }

    const count = 90;
    this.particlePos = new Float32Array(count * 3);
    let seed = 44129;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < count; i++) {
      const x = (rand() * 2 - 1) * 620;
      const y = (rand() * 2 - 1) * 520;
      const z = -280 + rand() * 200;
      this.particles.push({
        x,
        y,
        z,
        vx: (rand() - 0.5) * 8,
        vy: 7 + rand() * 14,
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
      color: 0x63efff,
      size: 2.2,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, this.particleMat);
    this.group.add(this.particlePoints);
  }

  setViewportFit(visibleW: number, visibleH: number, offsetX = 0, offsetY = 0): void {
    const pad = 1.08;
    const w = Math.max(400, visibleW * pad);
    const h = Math.max(300, visibleH * pad);
    this.planeMesh.position.set(offsetX, offsetY, -400);
    this.planeMesh.scale.set(w / 2560, h / 1440, 1);
    (this.planeMat.uniforms.uPlaneAspect.value as THREE.Vector2).set(w / h, 1);
  }

  setPointerParallax(nx: number, ny: number): void {
    this.parallaxX = Math.max(-1, Math.min(1, nx));
    this.parallaxY = Math.max(-1, Math.min(1, ny));
  }

  setChassisAccent(hex: number | string): void {
    this.targetChassisColor.set(hex as THREE.ColorRepresentation);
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
    isTitleMode = false,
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

    const targetTitle = isTitleMode ? 1 : 0;
    this.titleBlend += (targetTitle - this.titleBlend) * 0.16;
    if (Math.abs(targetTitle - this.titleBlend) < 0.005) this.titleBlend = targetTitle;

    const targetChrono = chronoActive ? 1 : 0;
    this.chronoSmooth += (targetChrono - this.chronoSmooth) * 0.1;
    this.currentChassisColor.lerp(this.targetChassisColor, 0.12);

    this.planeMat.uniforms.uTime.value = t;
    this.planeMat.uniforms.uPulse.value = pulseStrength;
    this.planeMat.uniforms.uBlend.value = this.blendProgress;
    this.planeMat.uniforms.uTitleMode.value = this.titleBlend;
    this.planeMat.uniforms.uChrono.value = this.chronoSmooth;
    this.planeMat.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;

    const curPar = this.planeMat.uniforms.uParallax.value as THREE.Vector2;
    const tx = reducedMotion ? 0 : this.parallaxX;
    const ty = reducedMotion ? 0 : this.parallaxY;
    curPar.x += (tx - curPar.x) * 0.08;
    curPar.y += (ty - curPar.y) * 0.08;

    if (isTitleMode) {
      this.tmpColorA.copy(this.currentChassisColor).lerp(this.tmpColorB.setHex(0xffffff), 0.35);
    } else {
      const tintHex = chronoActive ? 0xffd66b : SECTOR_TINTS[clamped - 1];
      this.tmpColorA.setHex(tintHex).lerp(this.tmpColorB.setHex(0xffffff), 0.3);
    }
    this.particleMat.color.lerp(this.tmpColorA, 0.1);
    this.particleMat.opacity = isTitleMode ? 0.38 : clamped === 2 ? 0.3 : 0.2;

    if (!reducedMotion) {
      const speedMul = isTitleMode ? 0.65 : clamped === 2 ? 1.5 : clamped === 3 ? 1.1 : 0.65;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.y += p.vy * speedMul * 0.016;
        p.x += (p.vx + Math.sin(t * 0.8 + p.phase) * 5.5) * 0.016;
        if (p.y > 520) p.y = -520;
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
    this.titleMobileTex?.dispose();
    for (const tex of this.textures) {
      tex?.dispose();
    }
    this.particleGeo.dispose();
    this.particleMat.dispose();
  }
}
