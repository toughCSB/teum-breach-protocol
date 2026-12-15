import * as THREE from 'three';
import { ARENA_BOUNDS } from '../contracts/sim.js';

const NEBULA_VERT = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * Geometry Wars 3 스타일 우주 네뷸라 + 딥 사이버 공간 GLSL 배경 셰이더
 * - 섹터별 고유 색상(크라이오 시안-블루 / 용광로 앰버-딥레드 / 고전압 바이올렛-마젠타 / 코어 프리즘 화이트-시안)
 * - 중앙 아레나 시인성을 극대화하기 위해 명도는 절제하고 깊고 황홀한 우주적 입체감 제공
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

  float n1 = fbm(p * 2.1 + vec2(uTime * 0.045, -uTime * 0.03));
  float n2 = fbm(p * 3.4 - vec2(uTime * 0.035, uTime * 0.05) + n1 * 0.9);
  float band = smoothstep(0.28, 0.86, n1 * 0.6 + n2 * 0.45);

  // 깊은 칠흑 우주 바탕 (#02030A — Geometry Wars 3 OLED 블랙 대비!)
  vec3 col = vec3(0.004, 0.007, 0.018);
  col += uColorA * band * 0.14;
  col += uColorB * smoothstep(0.48, 0.92, n2) * 0.14;

  // 아레나 외곽으로 절제된 우주 성운 오로라
  float ringGlow = exp(-pow((dist - 0.56) * 3.8, 2.0));
  col += uColorC * ringGlow * (0.09 + uPulse * 0.14);

  // 아레나 정중앙 뒤쪽은 어둡게 눌러 전경 3D 네온 대비 극대화
  float centerPit = smoothstep(0.08, 0.48, dist);
  col *= (0.35 + 0.65 * centerPit);

  // 외곽 자연스러운 우주 암전
  float edgeFade = smoothstep(1.38, 0.25, dist);
  col *= (0.32 + 0.68 * edgeFade);

  gl_FragColor = vec4(col, 1.0);
}`;

interface PillarItem {
  group: THREE.Group;
  fillMat: THREE.MeshBasicMaterial;
  edgeMat: THREE.LineBasicMaterial;
  baseDist: number;
  baseZ: number;
  angle: number;
  phase: number;
  speed: number;
}

/**
 * Geometry Wars 3: Dimensions Evolved 시그니처 3D 우주 배경 아키텍처:
 * 1) GLSL 우주 성운/오로라 셰이더 돔
 * 2) 사방으로 뻗어 나온 20개의 3D 반투명 와이어프레임 프리즘 기둥 (geometry_wars3.jpg 시그니처!)
 * 3) 아레나 하부 깊은 심연에서 반대 회전하는 3겹 거대 3D 홀로그램 기하학 링
 * 4) 900개 3D 깊이 부유 별빛/에너지 입자
 */
export class CosmicBackdrop3D {
  readonly group = new THREE.Group();

  private readonly centerX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
  private readonly centerY = -(ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2);

  private readonly nebulaMat: THREE.ShaderMaterial;
  private readonly nebulaMesh: THREE.Mesh;

  private readonly pillars: PillarItem[] = [];
  private readonly deepRings: Array<{ mesh: THREE.LineLoop; mat: THREE.LineBasicMaterial; speed: number }> = [];
  private readonly starPoints: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly starGeo: THREE.BufferGeometry;

  private readonly colA = new THREE.Color(0x0b52c9);
  private readonly colB = new THREE.Color(0x5b2be0);
  private readonly colC = new THREE.Color(0x18c7ff);

  constructor() {
    this.group.position.set(this.centerX, this.centerY, 0);

    // 1. GLSL 우주 성운 배경 평면 (Z = -420)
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
    const nebulaGeo = new THREE.PlaneGeometry(2400, 1800);
    this.nebulaMesh = new THREE.Mesh(nebulaGeo, this.nebulaMat);
    this.nebulaMesh.position.set(0, 0, -420);
    this.group.add(this.nebulaMesh);

    // 2. 사방으로 방사형 뻗어 나가는 20개의 반투명 3D 와이어프레임 프리즘 기둥 (Geometry Wars 3 시그니처!)
    const pillarCount = 20;
    const baseBox = new THREE.BoxGeometry(1, 1, 1);
    const baseEdges = new THREE.EdgesGeometry(baseBox);

    for (let i = 0; i < pillarCount; i++) {
      const ang = (i / pillarCount) * Math.PI * 2 + (i % 2 === 0 ? 0.06 : -0.04);
      const isOuter = i % 2 === 0;
      const len = isOuter ? 210 + (i % 3) * 48 : 155 + (i % 4) * 35;
      const width = isOuter ? 24 + (i % 3) * 7 : 18 + (i % 2) * 8;
      const depth = isOuter ? 42 + (i % 3) * 14 : 28 + (i % 2) * 12;

      const fillMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x0b48c4),
        transparent: true,
        opacity: isOuter ? 0.11 : 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const edgeMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0x28b8ff).multiplyScalar(1.05),
        transparent: true,
        opacity: isOuter ? 0.58 : 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const body = new THREE.Mesh(baseBox, fillMat);
      body.scale.set(len, width, depth);
      const wire = new THREE.LineSegments(baseEdges, edgeMat);
      wire.scale.set(len, width, depth);

      // 내부를 가로지르는 광선 코어 바
      const innerWire = new THREE.LineSegments(baseEdges, edgeMat);
      innerWire.scale.set(len * 0.94, width * 0.22, depth * 0.22);

      const pGroup = new THREE.Group();
      pGroup.add(body, wire, innerWire);

      // 아레나 바깥쪽 3D 공간에 방사형 배치 (아레나 안쪽 그리드 가독성 침범 0%!)
      const baseDist = isOuter ? 405 : 370;
      const baseZ = isOuter ? -95 - (i % 3) * 35 : -165 - (i % 4) * 28;
      pGroup.rotation.z = ang;
      pGroup.rotation.y = (isOuter ? 0.24 : 0.34) * (Math.cos(ang) >= 0 ? -1 : 1);
      pGroup.rotation.x = 0.14 * Math.sin(ang);
      pGroup.position.set(Math.cos(ang) * baseDist, Math.sin(ang) * baseDist, baseZ);

      this.group.add(pGroup);
      this.pillars.push({
        group: pGroup,
        fillMat,
        edgeMat,
        baseDist,
        baseZ,
        angle: ang,
        phase: i * 0.65,
        speed: 0.45 + (i % 5) * 0.14,
      });
    }

    // 3. 아레나 하부 깊은 3D 심연에서 회전하는 3겹 다각형 에너지 링
    const ringConfigs = [
      { radius: 225, sides: 8, z: -72, speed: 0.14, opacity: 0.36 },
      { radius: 315, sides: 12, z: -150, speed: -0.1, opacity: 0.28 },
      { radius: 420, sides: 6, z: -240, speed: 0.065, opacity: 0.22 },
    ];
    for (const cfg of ringConfigs) {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < cfg.sides; s++) {
        const a = (s / cfg.sides) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius, 0));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0x2eb8ff).multiplyScalar(1.35),
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const loop = new THREE.LineLoop(geo, mat);
      loop.position.z = cfg.z;
      this.group.add(loop);
      this.deepRings.push({ mesh: loop, mat, speed: cfg.speed });
    }

    // 4. 900개 3D 깊이 우주 입자 (시차 패럴랙스)
    const starCount = 900;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    let seed = 88421;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < starCount; i++) {
      const r = 130 + rand() * 760;
      const a = rand() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.sin(a) * r;
      positions[i * 3 + 2] = -360 + rand() * 460;

      const tint = rand();
      if (tint < 0.55) {
        colors[i * 3] = 0.55;
        colors[i * 3 + 1] = 0.85;
        colors[i * 3 + 2] = 1.4;
      } else if (tint < 0.85) {
        colors[i * 3] = 0.85;
        colors[i * 3 + 1] = 0.5;
        colors[i * 3 + 2] = 1.35;
      } else {
        colors[i * 3] = 1.25;
        colors[i * 3 + 1] = 1.3;
        colors[i * 3 + 2] = 1.4;
      }
    }
    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.starMat = new THREE.PointsMaterial({
      size: 2.8,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.starPoints = new THREE.Points(this.starGeo, this.starMat);
    this.group.add(this.starPoints);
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

    // 섹터별 극적인 3D 우주 공간 색상 전환!
    if (chronoActive) {
      this.colA.setHex(0xb87412);
      this.colB.setHex(0x4b2478);
      this.colC.setHex(0xffd66b);
    } else if (sector === 2) {
      // 앰버 용광로 — 뜨거운 우주 용광로 골드/오렌지/마젠타
      this.colA.setHex(0xc85214);
      this.colB.setHex(0x6e1446);
      this.colC.setHex(0xff9a38);
    } else if (sector === 3) {
      // 고전압 발전소 — 강렬한 바이올렛/일렉트릭 마젠타/시안
      this.colA.setHex(0x6e28e8);
      this.colB.setHex(0x1055d8);
      this.colC.setHex(0xba68ff);
    } else if (sector >= 4) {
      // 코어 심층부 — 특이점 아이스 시안/화이트/네온 바이올렛
      this.colA.setHex(0x18a6ff);
      this.colB.setHex(0x8838ff);
      this.colC.setHex(0x7cf8ff);
    } else {
      // 섹터 1 크라이오 주조소 — Geometry Wars 3 시그니처 일렉트릭 블루/시안/딥 바이올렛!
      this.colA.setHex(0x0b58dc);
      this.colB.setHex(0x5220c8);
      this.colC.setHex(0x28c8ff);
    }

    (this.nebulaMat.uniforms.uColorA.value as THREE.Color).lerp(this.colA, 0.08);
    (this.nebulaMat.uniforms.uColorB.value as THREE.Color).lerp(this.colB, 0.08);
    (this.nebulaMat.uniforms.uColorC.value as THREE.Color).lerp(this.colC, 0.08);

    const fillTarget = this.nebulaMat.uniforms.uColorA.value as THREE.Color;
    const edgeTarget = this.nebulaMat.uniforms.uColorC.value as THREE.Color;

    // 20개 3D 프리즘 기둥 호흡 & 색상 연동
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      const breathe = Math.sin(t * p.speed + p.phase) * 18 + pulseStrength * 24;
      const dist = p.baseDist + breathe;
      p.group.position.set(
        Math.cos(p.angle) * dist,
        Math.sin(p.angle) * dist,
        p.baseZ + Math.cos(t * p.speed * 0.7 + p.phase) * 14,
      );
      p.fillMat.color.copy(fillTarget);
      p.edgeMat.color.copy(edgeTarget).multiplyScalar(1.0 + pulseStrength * 0.45);
    }

    // 하부 3겹 3D 기하학 링 회전
    for (const r of this.deepRings) {
      r.mesh.rotation.z = t * r.speed;
      r.mat.color.copy(edgeTarget).multiplyScalar(0.95 + pulseStrength * 0.5);
    }

    // 3D 우주 입자 회전
    this.starPoints.rotation.z = t * 0.018;
  }

  dispose(): void {
    this.nebulaMesh.geometry.dispose();
    this.nebulaMat.dispose();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    for (const p of this.pillars) {
      p.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          if (!disposedGeos.has(obj.geometry)) {
            obj.geometry.dispose();
            disposedGeos.add(obj.geometry);
          }
        }
      });
      if (!disposedMats.has(p.fillMat)) {
        p.fillMat.dispose();
        disposedMats.add(p.fillMat);
      }
      if (!disposedMats.has(p.edgeMat)) {
        p.edgeMat.dispose();
        disposedMats.add(p.edgeMat);
      }
    }
    for (const r of this.deepRings) {
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    this.starGeo.dispose();
    this.starMat.dispose();
  }
}
