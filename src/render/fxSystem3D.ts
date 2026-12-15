import * as THREE from 'three';

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  age: number;
  life: number;
  tailScale: number;
}

interface EnergyRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  coreRing: THREE.LineLoop;
  coreMat: THREE.LineBasicMaterial;
  x: number;
  y: number;
  z: number;
  startR: number;
  endR: number;
  age: number;
  life: number;
  active: boolean;
}

interface EnergySphere {
  mesh: THREE.Mesh;
  wire: THREE.LineSegments;
  mat: THREE.MeshBasicMaterial;
  wireMat: THREE.LineBasicMaterial;
  startR: number;
  endR: number;
  age: number;
  life: number;
  active: boolean;
}

/**
 * Geometry Wars 3: Dimensions Evolved 시그니처 이펙트 시스템
 * - 최대 800개 GPU LineSegments 속도 스트레칭 네온 벡터 스파크 (1 draw call!)
 * - 눈부신 3D 이중 에너지 링 & Fresnel 느낌 홀로그램 폭발 구체
 * - 3D 기체 에너지 리본 트레일
 */
export class FxSystem3D {
  readonly group = new THREE.Group();

  // 1. 800개 벡터 스파크 시스템 (단일 BufferGeometry LineSegments)
  private readonly maxSparks = 800;
  private readonly sparks: Spark[] = [];
  private readonly sparkPos: Float32Array;
  private readonly sparkCol: Float32Array;
  private readonly sparkPosAttr: THREE.BufferAttribute;
  private readonly sparkColAttr: THREE.BufferAttribute;
  private readonly sparkMesh: THREE.LineSegments;

  // 2. 3D 에너지 충격파 링 풀 (최대 20개)
  private readonly rings: EnergyRing[] = [];
  private readonly sharedRingGeo: THREE.RingGeometry;
  private readonly sharedCircleGeo: THREE.BufferGeometry;

  // 3. 3D 에너지 폭발 구체 풀 (최대 6개 — 무적 발동/배리어 파괴/사망/마일스톤)
  private readonly spheres: EnergySphere[] = [];
  private readonly sharedSphereGeo: THREE.IcosahedronGeometry;
  private readonly sharedSphereEdges: THREE.EdgesGeometry;

  // 4. 기체 3D 네온 에너지 리본 트레일
  private readonly maxTrailVerts = 64;
  private readonly trailPos: Float32Array;
  private readonly trailCol: Float32Array;
  private readonly trailPosAttr: THREE.BufferAttribute;
  private readonly trailColAttr: THREE.BufferAttribute;
  private readonly trailMesh: THREE.Mesh;

  // 5. 고스트 경로(사망 1초 전 재조종) & 포인터 가이드 라인
  private readonly ghostPos: Float32Array;
  private readonly ghostPosAttr: THREE.BufferAttribute;
  private readonly ghostLine: THREE.Line;

  constructor() {
    // --- 스파크 ---
    this.sparkPos = new Float32Array(this.maxSparks * 2 * 3);
    this.sparkCol = new Float32Array(this.maxSparks * 2 * 3);
    const sGeo = new THREE.BufferGeometry();
    this.sparkPosAttr = new THREE.BufferAttribute(this.sparkPos, 3);
    this.sparkColAttr = new THREE.BufferAttribute(this.sparkCol, 3);
    this.sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkColAttr.setUsage(THREE.DynamicDrawUsage);
    sGeo.setAttribute('position', this.sparkPosAttr);
    sGeo.setAttribute('color', this.sparkColAttr);
    sGeo.setDrawRange(0, 0);

    const sMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.LineSegments(sGeo, sMat);
    this.sparkMesh.frustumCulled = false;
    this.group.add(this.sparkMesh);

    // --- 3D 에너지 링 풀 (날렵한 레이저 충격파 링) ---
    this.sharedRingGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    const circPts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      circPts.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
    }
    this.sharedCircleGeo = new THREE.BufferGeometry().setFromPoints(circPts);

    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x36a3ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
      mesh.visible = false;

      const coreMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreRing = new THREE.LineLoop(this.sharedCircleGeo, coreMat);
      coreRing.visible = false;

      this.group.add(mesh, coreRing);
      this.rings.push({
        mesh,
        mat,
        coreRing,
        coreMat,
        x: 0,
        y: 0,
        z: 4,
        startR: 4,
        endR: 40,
        age: 1,
        life: 1,
        active: false,
      });
    }

    // --- 3D 에너지 폭발 구체 풀 (Geometry Wars 3 폭발 구체!) ---
    this.sharedSphereGeo = new THREE.IcosahedronGeometry(1, 2);
    this.sharedSphereEdges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1));
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xac73ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedSphereGeo, mat);
      mesh.visible = false;

      const wireMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wire = new THREE.LineSegments(this.sharedSphereEdges, wireMat);
      wire.visible = false;

      this.group.add(mesh, wire);
      this.spheres.push({
        mesh,
        wire,
        mat,
        wireMat,
        startR: 8,
        endR: 90,
        age: 1,
        life: 1,
        active: false,
      });
    }

    // --- 3D 기체 에너지 리본 트레일 ---
    const quadCount = this.maxTrailVerts;
    this.trailPos = new Float32Array(quadCount * 6 * 3);
    this.trailCol = new Float32Array(quadCount * 6 * 3);
    const tGeo = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(this.trailPos, 3);
    this.trailColAttr = new THREE.BufferAttribute(this.trailCol, 3);
    this.trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailColAttr.setUsage(THREE.DynamicDrawUsage);
    tGeo.setAttribute('position', this.trailPosAttr);
    tGeo.setAttribute('color', this.trailColAttr);
    tGeo.setDrawRange(0, 0);

    const tMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.trailMesh = new THREE.Mesh(tGeo, tMat);
    this.trailMesh.frustumCulled = false;
    this.group.add(this.trailMesh);

    // --- 고스트 경로 ---
    this.ghostPos = new Float32Array(512 * 3);
    const gGeo = new THREE.BufferGeometry();
    this.ghostPosAttr = new THREE.BufferAttribute(this.ghostPos, 3);
    this.ghostPosAttr.setUsage(THREE.DynamicDrawUsage);
    gGeo.setAttribute('position', this.ghostPosAttr);
    gGeo.setDrawRange(0, 0);
    const gMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xffb020).multiplyScalar(1.6),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ghostLine = new THREE.Line(gGeo, gMat);
    this.ghostLine.frustumCulled = false;
    this.group.add(this.ghostLine);
  }

  reset(): void {
    this.sparks.length = 0;
    this.sparkMesh.geometry.setDrawRange(0, 0);
    this.trailMesh.geometry.setDrawRange(0, 0);
    this.ghostLine.geometry.setDrawRange(0, 0);
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
      r.coreRing.visible = false;
    }
    for (const s of this.spheres) {
      s.active = false;
      s.mesh.visible = false;
      s.wire.visible = false;
    }
  }

  /**
   * 3D 방사형 네온 스파크 폭발 (논리 좌표 wx, wy 입력 -> Three.js (wx, -wy, z) 배치)
   */
  spawnSparks(
    wx: number,
    wy: number,
    count: number,
    colorHex: number,
    speed: number,
    life: number,
    zBase = 8,
    hdrBoost = 2.4,
  ): void {
    const cr = (((colorHex >> 16) & 0xff) / 255) * hdrBoost;
    const cg = (((colorHex >> 8) & 0xff) / 255) * hdrBoost;
    const cb = ((colorHex & 0xff) / 255) * hdrBoost;

    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= this.maxSparks) this.sparks.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.32 + Math.random() * 1.15);
      const vz = (Math.random() - 0.15) * speed * 0.65;
      const whiteMix = Math.random() < 0.25 ? 0.55 : 0;
      this.sparks.push({
        x: wx,
        y: -wy,
        z: zBase,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz,
        r: cr + (hdrBoost - cr) * whiteMix,
        g: cg + (hdrBoost - cg) * whiteMix,
        b: cb + (hdrBoost - cb) * whiteMix,
        age: 0,
        life: life * (0.65 + Math.random() * 0.55),
        tailScale: 0.048 + Math.random() * 0.036,
      });
    }
  }

  /**
   * 방향성 스침(Graze) 네온 스파크 스트림
   */
  spawnDirectionalSparks(
    wx: number,
    wy: number,
    angleRad: number,
    count: number,
    colorHex: number,
    speed: number,
    life: number,
    hdrBoost = 2.6,
  ): void {
    const cr = (((colorHex >> 16) & 0xff) / 255) * hdrBoost;
    const cg = (((colorHex >> 8) & 0xff) / 255) * hdrBoost;
    const cb = ((colorHex & 0xff) / 255) * hdrBoost;
    // 논리 Y 아래+ -> Three Y 위+ 이므로 각도 부호 반전
    const ang3 = -angleRad;

    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= this.maxSparks) this.sparks.shift();
      const spread = ang3 + (Math.random() - 0.5) * 0.95;
      const spd = speed * (0.55 + Math.random() * 0.85);
      this.sparks.push({
        x: wx,
        y: -wy,
        z: 10,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        vz: (Math.random() - 0.2) * 75,
        r: cr,
        g: cg,
        b: cb,
        age: 0,
        life: life * (0.7 + Math.random() * 0.5),
        tailScale: 0.055 + Math.random() * 0.035,
      });
    }
  }

  spawnRing(
    wx: number,
    wy: number,
    startR: number,
    endR: number,
    colorHex: number,
    life: number,
    z = 5,
  ): void {
    const slot = this.rings.find((r) => !r.active) ?? this.rings[0];
    slot.active = true;
    slot.x = wx;
    slot.y = -wy;
    slot.z = z;
    slot.startR = startR;
    slot.endR = endR;
    slot.age = 0;
    slot.life = life;
    slot.mat.color.setHex(colorHex).multiplyScalar(1.38);
    slot.coreMat.color.setHex(0xffffff).multiplyScalar(1.42);
    slot.mesh.position.set(slot.x, slot.y, z);
    slot.coreRing.position.set(slot.x, slot.y, z + 0.5);
    slot.mesh.visible = true;
    slot.coreRing.visible = true;
  }

  spawnBurstSphere(
    wx: number,
    wy: number,
    startR: number,
    endR: number,
    colorHex: number,
    life: number,
  ): void {
    const slot = this.spheres.find((s) => !s.active) ?? this.spheres[0];
    slot.active = true;
    slot.startR = startR;
    slot.endR = endR;
    slot.age = 0;
    slot.life = life;
    slot.mat.color.setHex(colorHex).multiplyScalar(0.62);
    slot.wireMat.color.setHex(colorHex).lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(1.55);
    slot.mesh.position.set(wx, -wy, 10);
    slot.wire.position.set(wx, -wy, 10);
    slot.mesh.visible = true;
    slot.wire.visible = true;
  }

  step(dtSeconds: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtSeconds));
    const drag = Math.exp(-3.4 * dt);

    // 1. 스파크 물리 & 버퍼 동기화
    let writeIdx = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vx *= drag;
      s.vy *= drag;
      s.vz = s.vz * drag - 65 * dt; // 미세 중력으로 심연 쪽 낙하
      if (s.z < -22) s.z = -22;

      const fade = 1 - s.age / s.life;
      const tailX = s.x - s.vx * s.tailScale;
      const tailY = s.y - s.vy * s.tailScale;
      const tailZ = s.z - s.vz * s.tailScale;

      const p = writeIdx * 6;
      this.sparkPos[p] = s.x;
      this.sparkPos[p + 1] = s.y;
      this.sparkPos[p + 2] = s.z;
      this.sparkPos[p + 3] = tailX;
      this.sparkPos[p + 4] = tailY;
      this.sparkPos[p + 5] = tailZ;

      this.sparkCol[p] = s.r * fade;
      this.sparkCol[p + 1] = s.g * fade;
      this.sparkCol[p + 2] = s.b * fade;
      this.sparkCol[p + 3] = s.r * fade * 0.12;
      this.sparkCol[p + 4] = s.g * fade * 0.12;
      this.sparkCol[p + 5] = s.b * fade * 0.12;

      writeIdx++;
    }
    this.sparkMesh.geometry.setDrawRange(0, writeIdx * 2);
    this.sparkPosAttr.needsUpdate = true;
    this.sparkColAttr.needsUpdate = true;

    // 2. 3D 에너지 링 갱신
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        r.coreRing.visible = false;
        continue;
      }
      const t = r.age / r.life;
      const ease = 1 - (1 - t) * (1 - t) * (1 - t);
      const rad = r.startR + (r.endR - r.startR) * ease;
      const alpha = (1 - t) * (1 - t);
      r.mesh.scale.set(rad, rad, 1);
      r.coreRing.scale.set(rad * 0.96, rad * 0.96, 1);
      r.mat.opacity = alpha * 0.46;
      r.coreMat.opacity = alpha * 0.78;
    }

    // 3. 3D 폭발 구체 갱신
    for (const sp of this.spheres) {
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.active = false;
        sp.mesh.visible = false;
        sp.wire.visible = false;
        continue;
      }
      const t = sp.age / sp.life;
      const ease = 1 - (1 - t) * (1 - t);
      const rad = sp.startR + (sp.endR - sp.startR) * ease;
      const fade = (1 - t) * (1 - t);
      sp.mesh.scale.setScalar(rad);
      sp.wire.scale.setScalar(rad * 1.03);
      sp.wire.rotation.x += dt * 2.2;
      sp.wire.rotation.y += dt * 1.8;
      sp.mat.opacity = fade * 0.16;
      sp.wireMat.opacity = fade * 0.86;
    }
  }

  /**
   * 3D 기체 에너지 리본 트레일을 업데이트합니다.
   */
  updatePlayerTrail(
    points: ReadonlyArray<{ x: number; y: number; timeMs: number }>,
    headX: number,
    headY: number,
    nowMs: number,
    colorHex: number,
    visible: boolean,
  ): void {
    if (!visible || points.length === 0) {
      this.trailMesh.geometry.setDrawRange(0, 0);
      return;
    }
    const cr = (((colorHex >> 16) & 0xff) / 255) * 2.0;
    const cg = (((colorHex >> 8) & 0xff) / 255) * 2.0;
    const cb = ((colorHex & 0xff) / 255) * 2.0;

    let quads = 0;
    const total = Math.min(points.length, this.maxTrailVerts);
    for (let i = 0; i < total; i++) {
      const a = points[i];
      if (a.timeMs > nowMs) continue;
      const b = i + 1 < points.length ? points[i + 1] : { x: headX, y: headY, timeMs: nowMs };
      const dx = b.x - a.x;
      const dy = -(b.y - a.y);
      const dist = Math.hypot(dx, dy);
      if (dist < 0.3 || dist > 32) continue;

      const lifeA = Math.max(0, Math.min(1, 1 - (nowMs - a.timeMs) / 145));
      const lifeB = Math.max(0, Math.min(1, 1 - (nowMs - b.timeMs) / 145));
      const nx = -dy / dist;
      const ny = dx / dist;
      const wA = 0.8 + lifeA * 5.2;
      const wB = 0.8 + lifeB * 5.2;

      const ax = a.x;
      const ay = -a.y;
      const bx = b.x;
      const by = -b.y;
      const z = 8.5;

      const p = quads * 18;
      // Tri 1
      this.trailPos[p] = ax + nx * wA;
      this.trailPos[p + 1] = ay + ny * wA;
      this.trailPos[p + 2] = z;
      this.trailPos[p + 3] = ax - nx * wA;
      this.trailPos[p + 4] = ay - ny * wA;
      this.trailPos[p + 5] = z;
      this.trailPos[p + 6] = bx + nx * wB;
      this.trailPos[p + 7] = by + ny * wB;
      this.trailPos[p + 8] = z;
      // Tri 2
      this.trailPos[p + 9] = bx + nx * wB;
      this.trailPos[p + 10] = by + ny * wB;
      this.trailPos[p + 11] = z;
      this.trailPos[p + 12] = ax - nx * wA;
      this.trailPos[p + 13] = ay - ny * wA;
      this.trailPos[p + 14] = z;
      this.trailPos[p + 15] = bx - nx * wB;
      this.trailPos[p + 16] = by - ny * wB;
      this.trailPos[p + 17] = z;

      const fillC = (offset: number, l: number) => {
        this.trailCol[offset] = cr * l;
        this.trailCol[offset + 1] = cg * l;
        this.trailCol[offset + 2] = cb * l;
      };
      fillC(p, lifeA * 0.78);
      fillC(p + 3, lifeA * 0.78);
      fillC(p + 6, lifeB * 0.92);
      fillC(p + 9, lifeB * 0.92);
      fillC(p + 12, lifeA * 0.78);
      fillC(p + 15, lifeB * 0.92);

      quads++;
    }

    this.trailMesh.geometry.setDrawRange(0, quads * 6);
    this.trailPosAttr.needsUpdate = true;
    this.trailColAttr.needsUpdate = true;
  }

  updateGhostTrajectory(points?: ReadonlyArray<{ x: number; y: number }>): void {
    if (!points || points.length < 2) {
      this.ghostLine.geometry.setDrawRange(0, 0);
      return;
    }
    const count = Math.min(points.length, 512);
    for (let i = 0; i < count; i++) {
      const pt = points[i];
      this.ghostPos[i * 3] = pt.x;
      this.ghostPos[i * 3 + 1] = -pt.y;
      this.ghostPos[i * 3 + 2] = 6;
    }
    this.ghostLine.geometry.setDrawRange(0, count);
    this.ghostPosAttr.needsUpdate = true;
  }

  dispose(): void {
    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.sharedRingGeo.dispose();
    this.sharedCircleGeo.dispose();
    for (const r of this.rings) {
      r.mat.dispose();
      r.coreMat.dispose();
    }
    this.sharedSphereGeo.dispose();
    this.sharedSphereEdges.dispose();
    for (const sp of this.spheres) {
      sp.mat.dispose();
      sp.wireMat.dispose();
    }
    this.trailMesh.geometry.dispose();
    (this.trailMesh.material as THREE.Material).dispose();
    this.ghostLine.geometry.dispose();
    (this.ghostLine.material as THREE.Material).dispose();
  }
}
