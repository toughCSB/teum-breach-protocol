import * as THREE from 'three';
import { ARENA_BOUNDS } from '../contracts/sim.js';

const NEBULA_VERT = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * 4개 섹터 심연 대기 GLSL 셰이더
 * - 섹터별 고유 색온도와 깊이로 3D 기계 구조물의 실루엣을 살리고,
 *   중앙 아레나 뒤쪽은 어둡게 눌러 전투 가독성을 최우선으로 보호합니다.
 */
const NEBULA_FRAG = `varying vec2 vUv;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform float uPulse;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(1.9, 1.25);
  float dist = length(p);

  float n1 = fbm(p * 2.1 + vec2(uTime * 0.04, -uTime * 0.025));
  float n2 = fbm(p * 3.5 - vec2(uTime * 0.03, uTime * 0.045) + n1 * 0.85);
  float band = smoothstep(0.26, 0.85, n1 * 0.6 + n2 * 0.45);

  vec3 col = vec3(0.006, 0.010, 0.022);
  col += uColorA * band * 0.16;
  col += uColorB * smoothstep(0.46, 0.92, n2) * 0.14;

  float ringGlow = exp(-pow((dist - 0.54) * 3.5, 2.0));
  col += uColorC * ringGlow * (0.10 + uPulse * 0.16);

  float centerPit = smoothstep(0.10, 0.50, dist);
  col *= (0.34 + 0.66 * centerPit);

  float edgeFade = smoothstep(1.42, 0.24, dist);
  col *= (0.34 + 0.66 * edgeFade);

  gl_FragColor = vec4(col, 1.0);
}`;

interface CryoCrystal {
  group: THREE.Group;
  baseDist: number;
  baseZ: number;
  angle: number;
  phase: number;
  speed: number;
}

interface ForgeEmber {
  x: number;
  y: number;
  z: number;
  vy: number;
  vz: number;
  phase: number;
}

/**
 * 4개 섹터별 고유 3D 산업/SF 기계 구조물 & 환경 연출:
 * - 섹터 1 (크라이오 주조소): 3D PBR 냉각 배관 매니폴드 + 부유 육각 빙정 크리스탈 + 냉기 미스트 입자
 * - 섹터 2 (앰버 용광로): 거대 역회전 3D PBR 톱니 용광로 기어 링 + 가열 히트 배플 + 상승 용암 불티
 * - 섹터 3 (고전압 발전소): 외곽 8기 3D 테슬라 파일런 타워 + 실시간 지그재그 전기 아크 방전
 * - 섹터 4 (코어 심층부): 3축 교차 회전 3D 리액터 짐벌 코어 + 수렴 에너지 링
 */
export class CosmicBackdrop3D {
  readonly group = new THREE.Group();

  private readonly centerX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
  private readonly centerY = -(ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2);

  private readonly nebulaMat: THREE.ShaderMaterial;
  private readonly nebulaMesh: THREE.Mesh;

  // 섹터별 전용 3D 아키텍처 그룹
  private readonly cryoGroup = new THREE.Group();
  private readonly forgeGroup = new THREE.Group();
  private readonly voltaicGroup = new THREE.Group();
  private readonly coreGroup = new THREE.Group();

  // 1. 크라이오 구조물
  private readonly cryoCrystals: CryoCrystal[] = [];
  private readonly cryoPipeRing = new THREE.Group();
  private readonly cryoMistPoints: THREE.Points;

  // 2. 앰버 용광로 구조물
  private readonly forgeGearOuter = new THREE.Group();
  private readonly forgeGearInner = new THREE.Group();
  private readonly forgeEmbers: ForgeEmber[] = [];
  private readonly forgeEmberPos: Float32Array;
  private readonly forgeEmberAttr: THREE.BufferAttribute;
  private readonly forgeEmberPoints: THREE.Points;

  // 3. 고전압 발전소 구조물
  private readonly voltaicTowers: THREE.Group[] = [];
  private readonly voltaicTowerTips: THREE.Vector3[] = [];
  private readonly arcPos: Float32Array;
  private readonly arcPosAttr: THREE.BufferAttribute;
  private readonly arcLines: THREE.LineSegments;
  private arcRefreshTimer = 0;

  // 4. 코어 심층부 구조물
  private readonly coreGimbalA = new THREE.Group();
  private readonly coreGimbalB = new THREE.Group();
  private readonly coreGimbalC = new THREE.Group();

  // 공통 원거리 심도 입자
  private readonly starPoints: THREE.Points;
  private readonly starGeo: THREE.BufferGeometry;
  private readonly starMat: THREE.PointsMaterial;

  private readonly colA = new THREE.Color(0x0b58dc);
  private readonly colB = new THREE.Color(0x3a20b8);
  private readonly colC = new THREE.Color(0x28c8ff);

  // 공유 재질 (해제 추적)
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  constructor() {
    this.group.position.set(this.centerX, this.centerY, 0);

    // 0. GLSL 심연 배경 평면 (Z = -440)
    this.nebulaMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: this.colA.clone() },
        uColorB: { value: this.colB.clone() },
        uColorC: { value: this.colC.clone() },
        uPulse: { value: 0 },
      },
      depthWrite: false,
    });
    const nebulaGeo = this.trackGeo(new THREE.PlaneGeometry(2600, 1900));
    this.nebulaMesh = new THREE.Mesh(nebulaGeo, this.nebulaMat);
    this.nebulaMesh.position.set(0, 0, -440);
    this.group.add(this.nebulaMesh);

    // ==================== 섹터 1: 크라이오 주조소 (냉각 배관 + 육각 빙정) ====================
    const cryoMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e334a,
        metalness: 0.85,
        roughness: 0.28,
        emissive: 0x062038,
        emissiveIntensity: 0.45,
      }),
    );
    const cryoTubeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x162b42,
        metalness: 0.78,
        roughness: 0.22,
        emissive: 0x1890e8,
        emissiveIntensity: 0.55,
      }),
    );
    const cryoIceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x164a78,
        metalness: 0.35,
        roughness: 0.14,
        emissive: 0x1ca8ff,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.62,
      }),
    );
    const cryoWireMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: new THREE.Color(0x52dcff).multiplyScalar(1.2),
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    // 8방향 방사형 산업 냉각 배관 매니폴드 + 플랜지 링
    const pipeGeo = this.trackGeo(new THREE.CylinderGeometry(7, 7, 250, 10));
    const collarGeo = this.trackGeo(new THREE.CylinderGeometry(11.5, 11.5, 14, 8));
    const manifoldRingGeo = this.trackGeo(new THREE.TorusGeometry(305, 5.5, 8, 48));
    const manifoldRing = new THREE.Mesh(manifoldRingGeo, cryoMetalMat);
    manifoldRing.position.z = -95;
    this.cryoPipeRing.add(manifoldRing);

    const innerConduitGeo = this.trackGeo(new THREE.TorusGeometry(278, 2.2, 6, 48));
    const innerConduit = new THREE.Mesh(innerConduitGeo, cryoTubeMat);
    innerConduit.position.z = -84;
    this.cryoPipeRing.add(innerConduit);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const arm = new THREE.Group();
      const pipe = new THREE.Mesh(pipeGeo, cryoMetalMat);
      pipe.rotation.z = Math.PI / 2;
      arm.add(pipe);
      for (const offset of [-55, 15, 78]) {
        const col = new THREE.Mesh(collarGeo, cryoTubeMat);
        col.rotation.z = Math.PI / 2;
        col.position.x = offset;
        arm.add(col);
      }
      arm.rotation.z = ang;
      arm.position.set(Math.cos(ang) * 415, Math.sin(ang) * 415, -108);
      this.cryoPipeRing.add(arm);
    }
    this.cryoGroup.add(this.cryoPipeRing);

    // 부유하는 12개 육각 빙정 크리스탈 기둥
    const hexGeo = this.trackGeo(new THREE.CylinderGeometry(14, 10, 150, 6));
    const hexEdges = this.trackGeo(new THREE.EdgesGeometry(hexGeo));
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(hexGeo, cryoIceMat);
      const wire = new THREE.LineSegments(hexEdges, cryoWireMat);
      mesh.rotation.z = Math.PI / 2;
      wire.rotation.z = Math.PI / 2;
      g.add(mesh, wire);

      const baseDist = i % 2 === 0 ? 390 : 352;
      const baseZ = i % 2 === 0 ? -78 : -158;
      g.rotation.z = ang;
      g.rotation.y = (i % 2 === 0 ? 0.22 : -0.28) * (Math.cos(ang) >= 0 ? -1 : 1);
      g.position.set(Math.cos(ang) * baseDist, Math.sin(ang) * baseDist, baseZ);
      this.cryoGroup.add(g);
      this.cryoCrystals.push({
        group: g,
        baseDist,
        baseZ,
        angle: ang,
        phase: i * 0.7,
        speed: 0.55 + (i % 4) * 0.14,
      });
    }

    // 차가운 크라이오 냉기 입자
    const mistCount = 260;
    const mistPos = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const a = (i / mistCount) * Math.PI * 2 + (i % 7) * 0.19;
      const r = 210 + ((i * 73) % 340);
      mistPos[i * 3] = Math.cos(a) * r;
      mistPos[i * 3 + 1] = Math.sin(a) * r;
      mistPos[i * 3 + 2] = -210 + ((i * 41) % 240);
    }
    const mistGeo = this.trackGeo(new THREE.BufferGeometry());
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    const mistMat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0x8be9ff,
        size: 3.4,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.cryoMistPoints = new THREE.Points(mistGeo, mistMat);
    this.cryoGroup.add(this.cryoMistPoints);
    this.group.add(this.cryoGroup);

    // ==================== 섹터 2: 앰버 용광로 (역회전 거대 PBR 기어 + 상승 불티) ====================
    const forgeIronMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b2418,
        metalness: 0.88,
        roughness: 0.34,
        emissive: 0x4a1604,
        emissiveIntensity: 0.42,
      }),
    );
    const forgeHotMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7a2b0a,
        metalness: 0.55,
        roughness: 0.25,
        emissive: 0xff6e1a,
        emissiveIntensity: 1.05,
      }),
    );
    const forgeEdgeMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: new THREE.Color(0xffa038).multiplyScalar(1.25),
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    // 외곽 거대 용광로 기어 링 + 16개 중장갑 기어 톱니
    const outerGearRim = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(330, 14, 8, 48)),
      forgeIronMat,
    );
    this.forgeGearOuter.add(outerGearRim);
    const toothGeo = this.trackGeo(new THREE.BoxGeometry(48, 24, 30));
    const toothEdges = this.trackGeo(new THREE.EdgesGeometry(toothGeo));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const tg = new THREE.Group();
      const tm = new THREE.Mesh(toothGeo, i % 2 === 0 ? forgeIronMat : forgeHotMat);
      const tw = new THREE.LineSegments(toothEdges, forgeEdgeMat);
      tg.add(tm, tw);
      tg.rotation.z = a;
      tg.position.set(Math.cos(a) * 358, Math.sin(a) * 358, 0);
      this.forgeGearOuter.add(tg);
    }
    this.forgeGearOuter.position.z = -115;
    this.forgeGroup.add(this.forgeGearOuter);

    // 내부 역회전 열교환 배플 링 (10개 방사형 용광 슬래브)
    const innerRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(265, 7, 8, 36)),
      forgeHotMat,
    );
    this.forgeGearInner.add(innerRing);
    const baffleGeo = this.trackGeo(new THREE.BoxGeometry(92, 14, 18));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const b = new THREE.Mesh(baffleGeo, forgeIronMat);
      b.rotation.z = a + 0.25;
      b.position.set(Math.cos(a) * 295, Math.sin(a) * 295, 0);
      this.forgeGearInner.add(b);
    }
    this.forgeGearInner.position.z = -175;
    this.forgeGroup.add(this.forgeGearInner);

    // 아래에서 위로 치솟는 220개 용광로 불티(Embers)
    const emberCount = 220;
    this.forgeEmberPos = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (170 + ((i * 59) % 340));
      const y = -420 + ((i * 83) % 840);
      const z = -220 + ((i * 47) % 240);
      this.forgeEmbers.push({
        x,
        y,
        z,
        vy: 38 + (i % 7) * 14,
        vz: 12 + (i % 5) * 6,
        phase: i * 0.5,
      });
      this.forgeEmberPos[i * 3] = x;
      this.forgeEmberPos[i * 3 + 1] = y;
      this.forgeEmberPos[i * 3 + 2] = z;
    }
    const emberGeo = this.trackGeo(new THREE.BufferGeometry());
    this.forgeEmberAttr = new THREE.BufferAttribute(this.forgeEmberPos, 3);
    this.forgeEmberAttr.setUsage(THREE.DynamicDrawUsage);
    emberGeo.setAttribute('position', this.forgeEmberAttr);
    const emberMat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xffb347,
        size: 4.2,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.forgeEmberPoints = new THREE.Points(emberGeo, emberMat);
    this.forgeGroup.add(this.forgeEmberPoints);
    this.forgeGroup.visible = false;
    this.group.add(this.forgeGroup);

    // ==================== 섹터 3: 고전압 발전소 (8기 테슬라 코일 타워 + 실시간 3D 전기 아크) ====================
    const voltTowerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e1838,
        metalness: 0.86,
        roughness: 0.24,
        emissive: 0x3b1278,
        emissiveIntensity: 0.55,
      }),
    );
    const voltCoilMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6236cc,
        metalness: 0.4,
        roughness: 0.2,
        emissive: 0xac73ff,
        emissiveIntensity: 1.1,
      }),
    );
    const pylonBodyGeo = this.trackGeo(new THREE.CylinderGeometry(8, 16, 150, 6));
    const coilRingGeo = this.trackGeo(new THREE.TorusGeometry(19, 3.2, 6, 16));
    const tipSphereGeo = this.trackGeo(new THREE.OctahedronGeometry(11, 0));

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const dist = 345;
      const tg = new THREE.Group();
      const body = new THREE.Mesh(pylonBodyGeo, voltTowerMat);
      body.rotation.z = Math.PI / 2;
      tg.add(body);

      for (const cx of [-42, -14, 14, 42]) {
        const ring = new THREE.Mesh(coilRingGeo, voltCoilMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.x = cx;
        tg.add(ring);
      }
      const tip = new THREE.Mesh(tipSphereGeo, voltCoilMat);
      tip.position.x = -76;
      tg.add(tip);

      tg.rotation.z = a;
      const tx = Math.cos(a) * dist;
      const ty = Math.sin(a) * dist;
      const tz = -88 - (i % 2) * 32;
      tg.position.set(tx, ty, tz);
      this.voltaicGroup.add(tg);
      this.voltaicTowers.push(tg);
      // 아크가 튈 타워 안쪽 팁 위치
      this.voltaicTowerTips.push(
        new THREE.Vector3(Math.cos(a) * (dist - 76), Math.sin(a) * (dist - 76), tz),
      );
    }

    // 타워 사이를 지직거리며 연결하는 8개 지그재그 전기 아크 (각 6세그먼트 = 48선분 = 96정점)
    this.arcPos = new Float32Array(8 * 6 * 2 * 3);
    const arcGeo = this.trackGeo(new THREE.BufferGeometry());
    this.arcPosAttr = new THREE.BufferAttribute(this.arcPos, 3);
    this.arcPosAttr.setUsage(THREE.DynamicDrawUsage);
    arcGeo.setAttribute('position', this.arcPosAttr);
    const arcMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: new THREE.Color(0xcfa6ff).multiplyScalar(1.55),
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.arcLines = new THREE.LineSegments(arcGeo, arcMat);
    this.arcLines.frustumCulled = false;
    this.voltaicGroup.add(this.arcLines);
    this.voltaicGroup.visible = false;
    this.group.add(this.voltaicGroup);

    // ==================== 섹터 4: 코어 심층부 (3축 리액터 짐벌 + 수렴 에너지 아키텍처) ====================
    const coreAlloyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x26354a,
        metalness: 0.92,
        roughness: 0.18,
        emissive: 0x104068,
        emissiveIntensity: 0.55,
      }),
    );
    const coreWireMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: new THREE.Color(0x7cf8ff).multiplyScalar(1.35),
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const buildGimbalRing = (radius: number, tube: number, segs: number, target: THREE.Group) => {
      const torusGeo = this.trackGeo(new THREE.TorusGeometry(radius, tube, 8, segs));
      const torusEdges = this.trackGeo(new THREE.EdgesGeometry(torusGeo, 24));
      target.add(new THREE.Mesh(torusGeo, coreAlloyMat));
      target.add(new THREE.LineSegments(torusEdges, coreWireMat));
      const nodeGeo = this.trackGeo(new THREE.OctahedronGeometry(tube * 2.2, 0));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const n = new THREE.Mesh(nodeGeo, coreAlloyMat);
        n.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
        target.add(n);
      }
    };
    buildGimbalRing(295, 7, 36, this.coreGimbalA);
    buildGimbalRing(348, 8.5, 42, this.coreGimbalB);
    buildGimbalRing(405, 10, 48, this.coreGimbalC);
    this.coreGimbalA.position.z = -110;
    this.coreGimbalB.position.z = -155;
    this.coreGimbalC.position.z = -205;
    this.coreGroup.add(this.coreGimbalA, this.coreGimbalB, this.coreGimbalC);
    this.coreGroup.visible = false;
    this.group.add(this.coreGroup);

    // ==================== 공통 심도 별빛 파티클 ====================
    const starCount = 640;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    let seed = 88421;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < starCount; i++) {
      const r = 160 + rand() * 740;
      const a = rand() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.sin(a) * r;
      positions[i * 3 + 2] = -380 + rand() * 440;

      const tint = rand();
      if (tint < 0.55) {
        colors[i * 3] = 0.55;
        colors[i * 3 + 1] = 0.85;
        colors[i * 3 + 2] = 1.35;
      } else if (tint < 0.85) {
        colors[i * 3] = 0.82;
        colors[i * 3 + 1] = 0.52;
        colors[i * 3 + 2] = 1.3;
      } else {
        colors[i * 3] = 1.2;
        colors[i * 3 + 1] = 1.25;
        colors[i * 3 + 2] = 1.35;
      }
    }
    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.starPoints = new THREE.Points(this.starGeo, this.starMat);
    this.group.add(this.starPoints);

    this.rebuildVoltaicArcs(0);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  private rebuildVoltaicArcs(time: number): void {
    let idx = 0;
    const n = this.voltaicTowerTips.length;
    for (let i = 0; i < n; i++) {
      const a = this.voltaicTowerTips[i];
      const b = this.voltaicTowerTips[(i + 1) % n];
      const segs = 6;
      let prevX = a.x;
      let prevY = a.y;
      let prevZ = a.z;
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        let nx = a.x + (b.x - a.x) * f;
        let ny = a.y + (b.y - a.y) * f;
        let nz = a.z + (b.z - a.z) * f;
        if (s < segs) {
          const jitter = 22 * Math.sin(f * Math.PI);
          const h1 = Math.sin(time * 29 + i * 7.1 + s * 13.7);
          const h2 = Math.cos(time * 37 + i * 5.3 + s * 11.3);
          nx += h1 * jitter;
          ny += h2 * jitter;
          nz += (h1 - h2) * jitter * 0.5;
        }
        this.arcPos[idx++] = prevX;
        this.arcPos[idx++] = prevY;
        this.arcPos[idx++] = prevZ;
        this.arcPos[idx++] = nx;
        this.arcPos[idx++] = ny;
        this.arcPos[idx++] = nz;
        prevX = nx;
        prevY = ny;
        prevZ = nz;
      }
    }
    this.arcPosAttr.needsUpdate = true;
  }

  update(
    time: number,
    sector: number,
    chronoActive: boolean,
    pulseStrength: number,
    reducedMotion: boolean,
  ): void {
    const t = reducedMotion ? 0 : time;
    this.nebulaMat.uniforms.uTime.value = t;
    this.nebulaMat.uniforms.uPulse.value = pulseStrength;

    // 1. 섹터별 고유 3D 환경 그룹 전환 (단순 색 변경 X — 아키텍처 자체가 교체됨!)
    const clampedSector = Math.max(1, Math.min(4, Math.round(sector)));
    this.cryoGroup.visible = clampedSector === 1;
    this.forgeGroup.visible = clampedSector === 2;
    this.voltaicGroup.visible = clampedSector === 3;
    this.coreGroup.visible = clampedSector >= 4;

    if (chronoActive) {
      this.colA.setHex(0xb87412);
      this.colB.setHex(0x4b2478);
      this.colC.setHex(0xffd66b);
    } else if (clampedSector === 2) {
      this.colA.setHex(0xc84e14);
      this.colB.setHex(0x6e1432);
      this.colC.setHex(0xff9a38);
    } else if (clampedSector === 3) {
      this.colA.setHex(0x6c24e8);
      this.colB.setHex(0x1644c8);
      this.colC.setHex(0xc070ff);
    } else if (clampedSector >= 4) {
      this.colA.setHex(0x18a6ff);
      this.colB.setHex(0x7c38ff);
      this.colC.setHex(0x88faff);
    } else {
      this.colA.setHex(0x0b58dc);
      this.colB.setHex(0x3a20b8);
      this.colC.setHex(0x28c8ff);
    }

    (this.nebulaMat.uniforms.uColorA.value as THREE.Color).lerp(this.colA, 0.08);
    (this.nebulaMat.uniforms.uColorB.value as THREE.Color).lerp(this.colB, 0.08);
    (this.nebulaMat.uniforms.uColorC.value as THREE.Color).lerp(this.colC, 0.08);

    // 2. 섹터별 고유 환경 애니메이션
    if (this.cryoGroup.visible) {
      this.cryoPipeRing.rotation.z = t * 0.032;
      this.cryoMistPoints.rotation.z = -t * 0.04;
      for (const c of this.cryoCrystals) {
        const dist = c.baseDist + Math.sin(t * c.speed + c.phase) * 14 + pulseStrength * 22;
        c.group.position.set(
          Math.cos(c.angle) * dist,
          Math.sin(c.angle) * dist,
          c.baseZ + Math.cos(t * c.speed * 0.7 + c.phase) * 12,
        );
        c.group.rotation.x = t * 0.25 + c.phase;
      }
    } else if (this.forgeGroup.visible) {
      this.forgeGearOuter.rotation.z = t * 0.095;
      this.forgeGearInner.rotation.z = -t * 0.145;
      if (!reducedMotion) {
        for (let i = 0; i < this.forgeEmbers.length; i++) {
          const em = this.forgeEmbers[i];
          em.y += em.vy * 0.016;
          em.z += em.vz * 0.016;
          if (em.y > 430) em.y = -430;
          if (em.z > 60) em.z = -220;
          this.forgeEmberPos[i * 3] = em.x + Math.sin(t * 2.2 + em.phase) * 14;
          this.forgeEmberPos[i * 3 + 1] = em.y;
          this.forgeEmberPos[i * 3 + 2] = em.z;
        }
        this.forgeEmberAttr.needsUpdate = true;
      }
    } else if (this.voltaicGroup.visible) {
      for (let i = 0; i < this.voltaicTowers.length; i++) {
        this.voltaicTowers[i].rotation.x = Math.sin(t * 1.4 + i) * 0.12;
      }
      this.arcRefreshTimer += 0.016;
      if (!reducedMotion && this.arcRefreshTimer >= 0.09) {
        this.arcRefreshTimer = 0;
        this.rebuildVoltaicArcs(t);
      }
    } else if (this.coreGroup.visible) {
      this.coreGimbalA.rotation.set(t * 0.16, t * 0.22, t * 0.12);
      this.coreGimbalB.rotation.set(-t * 0.12, t * 0.14, -t * 0.18);
      this.coreGimbalC.rotation.set(t * 0.08, -t * 0.1, t * 0.09);
    }

    this.starPoints.rotation.z = t * 0.016;
  }

  dispose(): void {
    this.nebulaMat.dispose();
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.starGeo.dispose();
    this.starMat.dispose();
  }
}
