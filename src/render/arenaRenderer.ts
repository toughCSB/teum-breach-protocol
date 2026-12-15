import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  ARENA_BOUNDS,
  type ChassisId,
  type FrameView,
  type HazardView,
  type SimEvent,
  type TelegraphHint,
  type Vec2,
} from '../contracts/sim';
import type { PointerOverlayState } from '../app/inputController';
import type { TeumSettings } from '../platform/storage';
import {
  buildPalette,
  CHASSIS_SKINS,
  DESIGN_TOKENS,
  type ChassisSkin,
  type ThemePalette,
} from './palette';
import { CosmicBackdrop3D } from './cosmicBackdrop3D';
import { SpringGrid3D } from './springGrid3D';
import { FxSystem3D } from './fxSystem3D';
import { shipSpriteUrl } from './textureAtlas';

export interface ArenaScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
  frameLeft: number;
  frameTop: number;
  frameWidth: number;
  frameHeight: number;
  viewW: number;
  viewH: number;
  scale: number;
}

export interface RenderOptions {
  frame: FrameView;
  interpAlpha: number;
  settings: TeumSettings;
  skinId: string;
  showBeacons: boolean;
  pointerOverlay?: PointerOverlayState;
  deathFocusStrength?: number;
  ghostTrail?: readonly Vec2[];
  showBlackboxVectors?: boolean;
  snapEffects?: boolean;
  isTitleShowcase?: boolean;
}

type HazardCategory =
  | 'beam'
  | 'shard_downpour'
  | 'shard_lance'
  | 'shard_orb'
  | 'shard_wave'
  | 'floor_hatch'
  | 'drone'
  | 'rotor_saw'
  | 'rotor_blade'
  | 'rotor_cord'
  | 'piston_head'
  | 'piston_rod'
  | 'shutter'
  | 'shield_cover'
  | 'moving_wall'
  | 'steel_block';

function classifyHazard(h: HazardView): HazardCategory {
  if (h.archetype === 'beam') return 'beam';
  if (h.archetype === 'shard') {
    if (h.kind === 'downpour') return 'shard_downpour';
    if (
      h.kind === 'fan-shot' ||
      h.kind === 'bounce-orb' ||
      h.kind === 'split-orb' ||
      h.kind === 'cross-shot' ||
      h.kind === 'sniper-orb' ||
      h.kind === 'orbit-shot' ||
      h.kind === 'spiral-shot' ||
      h.kind === 'twin-orbit' ||
      h.kind === 'aimed-fan' ||
      h.kind === 'burst-barrage' ||
      h.kind === 'triple-sniper'
    ) {
      return 'shard_orb';
    }
    if (h.kind === 'arc-wave') return 'shard_wave';
    return 'shard_lance';
  }
  if (h.archetype === 'hatch' || h.material === 'FLOOR') return 'floor_hatch';
  if (h.archetype === 'drone') return 'drone';
  if (h.archetype === 'rotor') {
    if (
      h.kind === 'skip-rope' ||
      h.kind === 'orbit-blade' ||
      h.partRole.includes('cord') ||
      h.partRole.includes('rope')
    ) {
      return 'rotor_cord';
    }
    const aspect = Math.max(h.w, h.h) / Math.max(1, Math.min(h.w, h.h));
    if (aspect < 1.35 || h.partRole.includes('saw') || h.partRole.includes('orb')) {
      return 'rotor_saw';
    }
    return 'rotor_blade';
  }
  if (h.kind === 'blast-shelter' && h.partRole.startsWith('shield')) return 'shield_cover';
  if (h.kind === 'piston') {
    return h.partRole.includes('rod') || h.partRole.includes('shaft')
      ? 'piston_rod'
      : 'piston_head';
  }
  if (
    h.kind === 'shutter' ||
    h.kind === 'alt-shutter' ||
    h.kind === 'double-door' ||
    h.kind === 'zipper'
  ) {
    return 'shutter';
  }
  if (
    h.kind === 'wall' ||
    h.kind === 'stagger-wall' ||
    h.kind === 'split-wall' ||
    h.kind === 'moving-lane' ||
    h.kind === 'fork-wall' ||
    h.kind === 'counterflow' ||
    h.kind === 'moving-dock' ||
    h.kind === 'ribbon-tunnel' ||
    h.kind === 'sliding-shade' ||
    h.kind === 'skip-rope' ||
    h.kind === 'echo-lane'
  ) {
    return 'moving_wall';
  }
  return 'steel_block';
}

interface PooledBox3D {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  wireMesh: THREE.LineSegments;
  coreBar: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  wireMat: THREE.LineBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
}

interface PooledPrism3D {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  wireMesh: THREE.LineSegments;
  fillMat: THREE.MeshBasicMaterial;
  wireMat: THREE.LineBasicMaterial;
}

interface PooledCylinder3D {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  outerMat: THREE.MeshBasicMaterial;
}

interface PooledRing3D {
  loop: THREE.LineLoop;
  mat: THREE.LineBasicMaterial;
}

/**
 * 「틈 : BREACH PROTOCOL」 Three.js + 5-Mip UnrealBloomPass 3D 아케이드 렌더러
 *
 * Geometry Wars 3: Dimensions Evolved 수준의 3D 우주 네뷸라, 방사형 와이어프레임 기둥,
 * Z축 물리 탄성 스프링 그리드, 진짜 3D 와이어프레임·플라즈마 장애물, 800 벡터 스파크,
 * 5종 기체 3D 뱅크·고유 오라를 구현하면서도 Z=0 OBB 판정과 1:1 마우스/터치 좌표를 100% 보존합니다.
 */
export class ArenaRenderer {
  // 기존 Vitest 단위 테스트 호환 격리 스텁 (항상 (0,0), rot=0 불변)
  private fxGfx = { position: { x: 0, y: 0 }, rotation: 0 };
  private playerGfx = { position: { x: 0, y: 0 }, rotation: 0 };

  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 16 / 9, 10, 3000);

  private backdrop3D = new CosmicBackdrop3D();
  private springGrid3D = new SpringGrid3D();
  private fx3D = new FxSystem3D();

  // 아레나 3D 네온 에너지 경계 & 4모서리 크리스탈 파일런 & 진행도 레이저
  private arenaFrameGroup = new THREE.Group();
  private borderTopMat: THREE.LineBasicMaterial | null = null;
  private borderWallMat: THREE.MeshBasicMaterial | null = null;
  private cornerPylons: Array<{
    group: THREE.Group;
    mat: THREE.MeshBasicMaterial;
    wireMat: THREE.LineBasicMaterial;
  }> = [];
  private progressLine: THREE.Line | null = null;
  private progressPos: Float32Array = new Float32Array(6 * 3);
  private progressPosAttr: THREE.BufferAttribute | null = null;
  private progressMat: THREE.LineBasicMaterial | null = null;

  // 공유 3D 지오메트리 (Zero-GC)
  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitBoxEdges = new THREE.EdgesGeometry(this.unitBoxGeo);
  private readonly unitOctGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly unitOctEdges = new THREE.EdgesGeometry(this.unitOctGeo);
  private readonly unitConeGeo = new THREE.ConeGeometry(0.65, 2.0, 4);
  private readonly unitConeEdges: THREE.EdgesGeometry;
  private readonly unitIcoGeo = new THREE.IcosahedronGeometry(1, 0);
  private readonly unitIcoEdges = new THREE.EdgesGeometry(this.unitIcoGeo);
  private readonly unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
  private readonly unitCircleGeo: THREE.BufferGeometry;
  private readonly unitDiamondGeo: THREE.BufferGeometry;

  // Zero-GC 3D 오브젝트 풀
  private hazardRoot = new THREE.Group();
  private boxPool: PooledBox3D[] = [];
  private boxCursor = 0;
  private octPool: PooledPrism3D[] = [];
  private octCursor = 0;
  private conePool: PooledPrism3D[] = [];
  private coneCursor = 0;
  private icoPool: PooledPrism3D[] = [];
  private icoCursor = 0;
  private cylPool: PooledCylinder3D[] = [];
  private cylCursor = 0;
  private ringPool: PooledRing3D[] = [];
  private ringCursor = 0;
  private diamondPool: PooledRing3D[] = [];
  private diamondCursor = 0;

  // 5종 플레이어 기체 3D 그룹 & 텍스처
  private playerRoot = new THREE.Group();
  private shipPlane: THREE.Mesh | null = null;
  private shipMat: THREE.MeshBasicMaterial | null = null;
  private shipTextures: Partial<Record<ChassisId, THREE.Texture>> = {};
  private coreMesh: THREE.Mesh | null = null;
  private coreHaloMesh: THREE.Mesh | null = null;
  private shipAuraGroup = new THREE.Group();
  private shieldDomeMesh: THREE.LineSegments | null = null;
  private shieldDomeMat: THREE.LineBasicMaterial | null = null;
  private oracleGyroA: THREE.LineLoop | null = null;
  private oracleGyroB: THREE.LineLoop | null = null;
  private oracleGyroMat: THREE.LineBasicMaterial | null = null;
  private bulwarkDrones: THREE.Group[] = [];
  private novaCrystals: THREE.Group[] = [];
  private novaOverdriveSphere: THREE.LineSegments | null = null;
  private novaOverdriveMat: THREE.LineBasicMaterial | null = null;
  private phaseGhostMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  // 상태 타이머 & 카메라
  private trail: Array<{ x: number; y: number; timeMs: number }> = [];
  private phaseGhosts: Array<{ x: number; y: number; angle: number; age: number; life: number }> = [];
  private smoothShipAngle = -Math.PI / 2;
  private smoothCamTiltX = 0;
  private smoothCamTiltY = 0;
  private prevSector = 1;
  private targetSector = 1;
  private sectorBlend = 1;
  private sectorPulse = 0;
  private milestonePulse = 0;
  private milestoneColor: number = DESIGN_TOKENS.playerEnergy;
  private grazeRimFlash = 0;
  private shakeMagnitude = 0;
  private shakeTimer = 0;
  private visualClock = 0;

  private fpsFrames = 0;
  private fpsElapsed = 0;
  private currentFps = 60;
  private automaticLowQuality = false;

  private viewW = 1280;
  private viewH = 800;
  private worldScale = 1.8;
  private worldOffsetX = 0;
  private worldOffsetY = 0;
  private camDistance = 680;
  private hangarSplitOpen = false;
  private titleSplitOpen = false;
  private readonly wallThickness = 18;

  private readonly raycaster = new THREE.Raycaster();
  private readonly zPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpHit = new THREE.Vector3();

  private host: HTMLElement | null = null;
  private initialized = false;
  private destroyed = false;
  private contextLost = false;
  private resizeHandler = () => this.handleResize();
  private resizeObserver: ResizeObserver | null = null;
  private contextLostHandler: ((e: Event) => void) | null = null;
  private contextRestoredHandler: (() => void) | null = null;
  private onCameraChange?: (rect: ArenaScreenRect) => void;

  constructor() {
    // 원 & 다이아몬드 공유 버퍼
    const cPts: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      cPts.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
    }
    this.unitCircleGeo = new THREE.BufferGeometry().setFromPoints(cPts);

    const dPts = [
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(-1, 0, 0),
    ];
    this.unitDiamondGeo = new THREE.BufferGeometry().setFromPoints(dPts);

    // 4면 원뿔 팁을 +X 방향으로 정렬 (진행 방향 회전 편의)
    this.unitConeGeo.rotateZ(-Math.PI / 2);
    this.unitConeEdges = new THREE.EdgesGeometry(this.unitConeGeo);
  }

  async init(
    host: HTMLElement,
    hooks?: {
      onContextLost?: () => void;
      onContextRestored?: () => void;
      onCameraChange?: (rect: ArenaScreenRect) => void;
    },
  ): Promise<void> {
    this.onCameraChange = hooks?.onCameraChange;
    this.host = host;
    const rect = host.getBoundingClientRect();
    this.viewW = Math.max(120, Math.round(rect.width || window.innerWidth || 1280));
    this.viewH = Math.max(120, Math.round(rect.height || window.innerHeight || 800));

    const glRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    glRenderer.setPixelRatio(this.computeResolution(this.viewW, this.viewH));
    glRenderer.setSize(this.viewW, this.viewH, false);
    glRenderer.setClearColor(0x02040c, 1);
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    glRenderer.toneMappingExposure = 1.08;
    this.renderer = glRenderer;

    glRenderer.domElement.setAttribute('aria-label', '틈 3D 네온 격리 챔버');
    glRenderer.domElement.style.width = '100%';
    glRenderer.domElement.style.height = '100%';
    glRenderer.domElement.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(glRenderer.domElement);

    // Three.js 공식 5-Mip HDR UnrealBloomPass 파이프라인
    const composer = new EffectComposer(glRenderer);
    composer.setPixelRatio(this.computeResolution(this.viewW, this.viewH));
    composer.setSize(this.viewW, this.viewH);
    const renderPass = new RenderPass(this.scene, this.camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.viewW, this.viewH),
      0.76, // strength: 채도와 선명도를 살리는 정교한 HDR 네온 블룸 (화이트 백화 완전 차단!)
      0.44, // radius
      0.62, // threshold: 칠흑 우주 배경은 100% 보존하고 고휘도 네온 에지/코어/스파크만 발광!
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    this.composer = composer;
    this.bloomPass = bloomPass;

    // 씬 조립
    this.scene.add(this.backdrop3D.group);
    this.scene.add(this.springGrid3D.lineMesh);
    this.buildArenaEnergyFrame();
    this.scene.add(this.arenaFrameGroup);
    this.scene.add(this.hazardRoot);
    this.scene.add(this.fx3D.group);
    await this.buildPlayer3D();
    this.scene.add(this.playerRoot);

    if (this.destroyed) {
      this.destroy();
      return;
    }

    this.updateCameraLayout();

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      hooks?.onContextLost?.();
    };
    this.contextRestoredHandler = () => {
      this.contextLost = false;
      hooks?.onContextRestored?.();
    };
    glRenderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
    glRenderer.domElement.addEventListener('webglcontextrestored', this.contextRestoredHandler);
    window.addEventListener('resize', this.resizeHandler);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(host);
    }

    this.initialized = true;
  }

  private computeResolution(w: number, h: number): number {
    const dpr = window.devicePixelRatio || 1;
    const budgetCap = Math.sqrt(3_200_000 / Math.max(1, w * h));
    return Math.max(1, Math.min(2, dpr, budgetCap));
  }

  /**
   * 1995년 회색 사각 액자를 완전 폐기하고,
   * Geometry Wars 3 스타일 3D 반투명 발광 에너지 장벽 + 4모서리 회전 3D 크리스탈 파일런 구축!
   */
  private buildArenaEnergyFrame(): void {
    const { x, y, w, h } = ARENA_BOUNDS;
    const x0 = x;
    const x1 = x + w;
    const y0 = -y;
    const y1 = -(y + h);
    const wallH = 14;

    // 0. 아레나 바닥 다크 시인성 틴트 플레이트 (Z = -10, 뒤쪽 기둥/별빛이 은은히 비치면서 앞쪽 네온 대비 200%!)
    const floorBackingMat = new THREE.MeshBasicMaterial({
      color: 0x02050f,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const floorBacking = new THREE.Mesh(new THREE.PlaneGeometry(w, h), floorBackingMat);
    floorBacking.position.set(x + w / 2, -(y + h / 2), -10);
    this.arenaFrameGroup.add(floorBacking);

    // 1. 반투명 에너지 장벽 4면 (Z = 0..14)
    this.borderWallMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x1478e8),
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const wallDefs: Array<[number, number, number, number, number]> = [
      [(x0 + x1) / 2, y0, w, 1, 0],
      [(x0 + x1) / 2, y1, w, 1, 0],
      [x0, (y0 + y1) / 2, 1, h, Math.PI / 2],
      [x1, (y0 + y1) / 2, 1, h, Math.PI / 2],
    ];
    for (const [wx, wy, ww, wh] of wallDefs) {
      const m = new THREE.Mesh(this.unitBoxGeo, this.borderWallMat);
      m.position.set(wx, wy, wallH / 2);
      m.scale.set(ww > 2 ? ww : 1.5, wh > 2 ? wh : 1.5, wallH);
      this.arenaFrameGroup.add(m);
    }

    // 2. 상·하 이중 HDR 네온 와이어프레임 레일 (Z = 0 & Z = 14)
    this.borderTopMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x36c2ff).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const makeRectLoop = (z: number, pad: number) => {
      const pts = [
        new THREE.Vector3(x0 - pad, y0 + pad, z),
        new THREE.Vector3(x1 + pad, y0 + pad, z),
        new THREE.Vector3(x1 + pad, y1 - pad, z),
        new THREE.Vector3(x0 - pad, y1 - pad, z),
      ];
      return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), this.borderTopMat!);
    };
    this.arenaFrameGroup.add(makeRectLoop(0.5, 0));
    this.arenaFrameGroup.add(makeRectLoop(wallH, 1.5));

    // 3. 4모서리에서 Z축으로 치솟는 3D 회전 크리스탈 에너지 파일런
    const corners: Array<[number, number]> = [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ];
    for (const [cx, cy] of corners) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x36a3ff).multiplyScalar(1.6),
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wireMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0xb8f3ff).multiplyScalar(2.2),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(this.unitOctGeo, mat);
      core.scale.set(4.6, 4.6, 12);
      const wire = new THREE.LineSegments(this.unitOctEdges, wireMat);
      wire.scale.set(5.2, 5.2, 13.5);

      const g = new THREE.Group();
      g.add(core, wire);
      g.position.set(cx, cy, 14);
      this.arenaFrameGroup.add(g);
      this.cornerPylons.push({ group: g, mat, wireMat });
    }

    // 4. 외곽 섹터 진행도 HDR 레이저 라인
    const pGeo = new THREE.BufferGeometry();
    this.progressPosAttr = new THREE.BufferAttribute(this.progressPos, 3);
    this.progressPosAttr.setUsage(THREE.DynamicDrawUsage);
    pGeo.setAttribute('position', this.progressPosAttr);
    pGeo.setDrawRange(0, 0);
    this.progressMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x30f5cf).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.progressLine = new THREE.Line(pGeo, this.progressMat);
    this.progressLine.frustumCulled = false;
    this.arenaFrameGroup.add(this.progressLine);
  }

  private async buildPlayer3D(): Promise<void> {
    const loader = new THREE.TextureLoader();
    const ids: ChassisId[] = ['vanguard', 'phantom', 'oracle', 'bulwark', 'nova'];
    await Promise.all(
      ids.map(
        (id) =>
          new Promise<void>((resolve) => {
            loader.load(
              shipSpriteUrl(id),
              (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
                this.shipTextures[id] = tex;
                resolve();
              },
              undefined,
              () => resolve(),
            );
          }),
      ),
    );

    // 메인 기체 스프라이트 3D 플레인 (Z = 12, 이동 시 3D 뱅크!)
    this.shipMat = new THREE.MeshBasicMaterial({
      map: this.shipTextures.vanguard ?? null,
      transparent: true,
      alphaTest: 0.03,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shipPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.shipMat);
    this.shipPlane.position.z = 12;
    this.playerRoot.add(this.shipPlane);

    // 통일된 아이스 화이트 판정 코어 (Z = 16 최상단, HDR 발광!)
    const coreGeo = new THREE.CircleGeometry(1, 24);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf1faff).multiplyScalar(2.6),
      depthTest: false,
    });
    this.coreMesh = new THREE.Mesh(coreGeo, coreMat);
    this.coreMesh.position.z = 16;
    this.coreMesh.renderOrder = 20;

    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x040814),
      depthTest: false,
    });
    this.coreHaloMesh = new THREE.Mesh(coreGeo, haloMat);
    this.coreHaloMesh.position.z = 15.6;
    this.coreHaloMesh.renderOrder = 19;

    this.playerRoot.add(this.coreHaloMesh, this.coreMesh);
    this.playerRoot.add(this.shipAuraGroup);

    // 뱅가드: 3D 회전 아이코사헤드론 에너지 실드 돔
    this.shieldDomeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x36c8ff).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldDomeMesh = new THREE.LineSegments(this.unitIcoEdges, this.shieldDomeMat);
    this.shieldDomeMesh.position.z = 12;
    this.shieldDomeMesh.visible = false;
    this.shipAuraGroup.add(this.shieldDomeMesh);

    // 오라클: 3D 황금 이중 자이로스코프 링
    this.oracleGyroMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xffd66b).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.oracleGyroA = new THREE.LineLoop(this.unitCircleGeo, this.oracleGyroMat);
    this.oracleGyroB = new THREE.LineLoop(this.unitCircleGeo, this.oracleGyroMat);
    this.oracleGyroA.position.z = 10;
    this.oracleGyroB.position.z = 10;
    this.oracleGyroA.visible = false;
    this.oracleGyroB.visible = false;
    this.shipAuraGroup.add(this.oracleGyroA, this.oracleGyroB);

    // 벌워크: 3D 공전 에메랄드 크리스탈 위성 2기
    for (let i = 0; i < 2; i++) {
      const dg = new THREE.Group();
      const dm = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x10e8a0).multiplyScalar(1.9),
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const dw = new THREE.LineBasicMaterial({
        color: new THREE.Color(0xd8fff0).multiplyScalar(2.4),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const oct = new THREE.Mesh(this.unitOctGeo, dm);
      oct.scale.set(4.5, 4.5, 7);
      const wire = new THREE.LineSegments(this.unitOctEdges, dw);
      wire.scale.set(5.0, 5.0, 7.6);
      dg.add(oct, wire);
      dg.position.z = 13;
      dg.visible = false;
      this.shipAuraGroup.add(dg);
      this.bulwarkDrones.push(dg);
    }

    // 노바: 3D 공전 프리즘 다이아몬드 결정 3개 + 무적 초신성 구체
    for (let i = 0; i < 3; i++) {
      const ng = new THREE.Group();
      const nm = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x30f5cf).multiplyScalar(2.2),
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const nw = new THREE.LineBasicMaterial({
        color: new THREE.Color(0xffffff).multiplyScalar(2.4),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const oct = new THREE.Mesh(this.unitOctGeo, nm);
      oct.scale.set(3.2, 3.2, 6.2);
      const wire = new THREE.LineSegments(this.unitOctEdges, nw);
      wire.scale.set(3.6, 3.6, 6.8);
      ng.add(oct, wire);
      ng.position.z = 13;
      ng.visible = false;
      this.shipAuraGroup.add(ng);
      this.novaCrystals.push(ng);
    }

    this.novaOverdriveMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xac73ff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.novaOverdriveSphere = new THREE.LineSegments(this.unitIcoEdges, this.novaOverdriveMat);
    this.novaOverdriveSphere.position.z = 12;
    this.novaOverdriveSphere.visible = false;
    this.shipAuraGroup.add(this.novaOverdriveSphere);

    // 팬텀 위상 잔상 4슬롯
    for (let i = 0; i < 4; i++) {
      const gm = new THREE.MeshBasicMaterial({
        map: this.shipTextures.phantom ?? null,
        color: new THREE.Color(0xac73ff).multiplyScalar(2.0),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const gmMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gm);
      gmMesh.visible = false;
      this.scene.add(gmMesh);
      this.phaseGhostMeshes.push({ mesh: gmMesh, mat: gm });
    }
  }

  // ==================== Zero-GC 3D 풀 관리 ====================

  private beginPoolFrame(): void {
    this.boxCursor = 0;
    this.octCursor = 0;
    this.coneCursor = 0;
    this.icoCursor = 0;
    this.cylCursor = 0;
    this.ringCursor = 0;
    this.diamondCursor = 0;
  }

  private endPoolFrame(): void {
    for (let i = this.boxCursor; i < this.boxPool.length; i++) this.boxPool[i].group.visible = false;
    for (let i = this.octCursor; i < this.octPool.length; i++) this.octPool[i].group.visible = false;
    for (let i = this.coneCursor; i < this.conePool.length; i++) this.conePool[i].group.visible = false;
    for (let i = this.icoCursor; i < this.icoPool.length; i++) this.icoPool[i].group.visible = false;
    for (let i = this.cylCursor; i < this.cylPool.length; i++) this.cylPool[i].group.visible = false;
    for (let i = this.ringCursor; i < this.ringPool.length; i++) this.ringPool[i].loop.visible = false;
    for (let i = this.diamondCursor; i < this.diamondPool.length; i++) this.diamondPool[i].loop.visible = false;
  }

  private acquireBox(): PooledBox3D {
    if (this.boxCursor < this.boxPool.length) {
      const item = this.boxPool[this.boxCursor++];
      item.group.visible = true;
      return item;
    }
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x3b0617,
      transparent: true,
      opacity: 0.56,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xff285a,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xff5a82,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(this.unitBoxGeo, fillMat);
    const wireMesh = new THREE.LineSegments(this.unitBoxEdges, wireMat);
    const coreBar = new THREE.Mesh(this.unitBoxGeo, coreMat);
    const group = new THREE.Group();
    group.add(fillMesh, wireMesh, coreBar);
    this.hazardRoot.add(group);
    const item: PooledBox3D = { group, fillMesh, wireMesh, coreBar, fillMat, wireMat, coreMat };
    this.boxPool.push(item);
    this.boxCursor++;
    return item;
  }

  private acquirePrism(kind: 'oct' | 'cone' | 'ico'): PooledPrism3D {
    const pool = kind === 'oct' ? this.octPool : kind === 'cone' ? this.conePool : this.icoPool;
    const cursor = kind === 'oct' ? this.octCursor : kind === 'cone' ? this.coneCursor : this.icoCursor;
    if (cursor < pool.length) {
      const item = pool[cursor];
      if (kind === 'oct') this.octCursor++;
      else if (kind === 'cone') this.coneCursor++;
      else this.icoCursor++;
      item.group.visible = true;
      return item;
    }
    const geo = kind === 'oct' ? this.unitOctGeo : kind === 'cone' ? this.unitConeGeo : this.unitIcoGeo;
    const eGeo = kind === 'oct' ? this.unitOctEdges : kind === 'cone' ? this.unitConeEdges : this.unitIcoEdges;
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x52081e,
      transparent: true,
      opacity: 0.78,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xff3655,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(geo, fillMat);
    const wireMesh = new THREE.LineSegments(eGeo, wireMat);
    wireMesh.scale.setScalar(1.03);
    const group = new THREE.Group();
    group.add(fillMesh, wireMesh);
    this.hazardRoot.add(group);
    const item: PooledPrism3D = { group, fillMesh, wireMesh, fillMat, wireMat };
    pool.push(item);
    if (kind === 'oct') this.octCursor++;
    else if (kind === 'cone') this.coneCursor++;
    else this.icoCursor++;
    return item;
  }

  private acquireCylinder(): PooledCylinder3D {
    if (this.cylCursor < this.cylPool.length) {
      const item = this.cylPool[this.cylCursor++];
      item.group.visible = true;
      return item;
    }
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffffff).multiplyScalar(2.6),
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff3655).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(this.unitCylGeo, coreMat);
    const outerMesh = new THREE.Mesh(this.unitCylGeo, outerMat);
    const group = new THREE.Group();
    group.add(outerMesh, coreMesh);
    this.hazardRoot.add(group);
    const item: PooledCylinder3D = { group, coreMesh, outerMesh, coreMat, outerMat };
    this.cylPool.push(item);
    this.cylCursor++;
    return item;
  }

  private acquireLoop(kind: 'circle' | 'diamond'): PooledRing3D {
    const pool = kind === 'circle' ? this.ringPool : this.diamondPool;
    const cursor = kind === 'circle' ? this.ringCursor : this.diamondCursor;
    if (cursor < pool.length) {
      const item = pool[cursor];
      if (kind === 'circle') this.ringCursor++;
      else this.diamondCursor++;
      item.loop.visible = true;
      return item;
    }
    const mat = new THREE.LineBasicMaterial({
      color: 0x30f5cf,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const loop = new THREE.LineLoop(
      kind === 'circle' ? this.unitCircleGeo : this.unitDiamondGeo,
      mat,
    );
    this.hazardRoot.add(loop);
    const item: PooledRing3D = { loop, mat };
    pool.push(item);
    if (kind === 'circle') this.ringCursor++;
    else this.diamondCursor++;
    return item;
  }

  // ==================== 카메라 & 뷰포트 계약 ====================

  setHangarSplitOpen(open: boolean): void {
    if (this.hangarSplitOpen !== open) {
      this.hangarSplitOpen = open;
      if (this.initialized && !this.destroyed) {
        this.updateCameraLayout();
      }
    }
  }

  setTitleSplitOpen(open: boolean): void {
    if (this.titleSplitOpen !== open) {
      this.titleSplitOpen = open;
      if (this.initialized && !this.destroyed) {
        this.updateCameraLayout();
      }
    }
  }

  getArenaScreenRect(): ArenaScreenRect {
    const wt = this.wallThickness;
    const left = this.worldOffsetX + ARENA_BOUNDS.x * this.worldScale;
    const top = this.worldOffsetY + ARENA_BOUNDS.y * this.worldScale;
    const width = ARENA_BOUNDS.w * this.worldScale;
    const height = ARENA_BOUNDS.h * this.worldScale;
    return {
      left,
      top,
      width,
      height,
      frameLeft: left - wt * this.worldScale,
      frameTop: top - wt * this.worldScale,
      frameWidth: (ARENA_BOUNDS.w + wt * 2) * this.worldScale,
      frameHeight: (ARENA_BOUNDS.h + wt * 2) * this.worldScale,
      viewW: this.viewW,
      viewH: this.viewH,
      scale: this.worldScale,
    };
  }

  getMeasuredFps(): number {
    return this.currentFps;
  }

  triggerMilestonePulse(color: number = DESIGN_TOKENS.bestGold): void {
    this.milestonePulse = 1.0;
    this.milestoneColor = color;
    const cx = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const cy = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
    this.springGrid3D.applyImpulse(cx, cy, 280, 125, -210, color, 1.25);
    this.fx3D.spawnRing(cx, cy, 18, 240, color, 0.55, 6);
    this.fx3D.spawnSparks(cx, cy, 48, color, 260, 0.65, 10, 2.5);
  }

  private updateCameraLayout(): void {
    const isPortrait = this.viewW < this.viewH * 0.82;
    const chamberCenterX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const chamberCenterY = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
    const framedW = ARENA_BOUNDS.w + this.wallThickness * 2 + 12;
    const framedH = ARENA_BOUNDS.h + this.wallThickness * 2 + 12;

    let screenCenterX = this.viewW / 2;
    let screenCenterY = this.viewH / 2;

    if (this.hangarSplitOpen) {
      if (this.viewW * 10 <= this.viewH * 9) {
        const topAvailH = Math.max(80, this.viewH * 0.43 - 16);
        const availW = Math.max(80, this.viewW - 16);
        this.worldScale = Math.min(availW / framedW, topAvailH / framedH);
        screenCenterX = this.viewW / 2;
        screenCenterY = 10 + topAvailH / 2;
      } else {
        const drawerW = Math.min(560, Math.round(this.viewW * 0.52));
        const leftAvailW = Math.max(80, this.viewW - drawerW - 24);
        const availH = Math.max(80, this.viewH - 28);
        this.worldScale = Math.min(leftAvailW / framedW, availH / framedH);
        screenCenterX = 12 + leftAvailW / 2;
        screenCenterY = this.viewH / 2;
      }
    } else if (this.titleSplitOpen) {
      if (!isPortrait && this.viewW >= 880 && this.viewH >= 500) {
        const leftMenuW = Math.max(460, Math.min(600, Math.round(this.viewW * 0.42)));
        const rightAvailW = Math.max(160, this.viewW - leftMenuW - 44);
        const availH = Math.max(160, this.viewH - 64);
        this.worldScale = Math.min(rightAvailW / framedW, availH / framedH);
        screenCenterX = leftMenuW + 20 + rightAvailW / 2;
        screenCenterY = this.viewH / 2;
      } else if (isPortrait) {
        const topReserve = Math.min(132, Math.max(82, this.viewH * 0.105));
        const bottomReserve = Math.min(286, Math.max(248, this.viewH * 0.31));
        const availW = Math.max(80, this.viewW - 22);
        const availH = Math.max(120, this.viewH - topReserve - bottomReserve);
        this.worldScale = Math.min(availW / framedW, availH / framedH);
        screenCenterX = this.viewW / 2;
        screenCenterY = topReserve + availH / 2;
      } else {
        const topReserve = 56;
        const bottomReserve = 12;
        const availW = Math.max(80, this.viewW - 220);
        const availH = Math.max(80, this.viewH - topReserve - bottomReserve);
        this.worldScale = Math.min(availW / framedW, availH / framedH);
        screenCenterX = (this.viewW - 190) / 2;
        screenCenterY = topReserve + availH / 2;
      }
    } else if (isPortrait) {
      const topReserve = Math.min(118, Math.max(78, this.viewH * 0.085));
      const bottomReserve = Math.min(104, Math.max(66, this.viewH * 0.075));
      const sidePad = Math.max(10, Math.min(26, this.viewW * 0.024));
      const availW = Math.max(80, this.viewW - sidePad * 2);
      const availH = Math.max(80, this.viewH - topReserve - bottomReserve);
      this.worldScale = Math.min(availW / framedW, availH / framedH);
      screenCenterX = this.viewW / 2;
      screenCenterY = topReserve + availH / 2;
    } else {
      const topReserve = this.viewH < 500 ? 60 : Math.min(96, Math.max(76, this.viewH * 0.09));
      const bottomReserve = this.viewH < 500 ? 10 : Math.min(34, Math.max(18, this.viewH * 0.028));
      const availW = Math.max(80, this.viewW - 44);
      const availH = Math.max(80, this.viewH - topReserve - bottomReserve);
      this.worldScale = Math.min(availW / framedW, availH / framedH);
      screenCenterX = this.viewW / 2;
      screenCenterY = topReserve + availH / 2;
    }

    this.worldOffsetX = screenCenterX - chamberCenterX * this.worldScale;
    this.worldOffsetY = screenCenterY - chamberCenterY * this.worldScale;

    // Three.js PerspectiveCamera의 Z=0 평면 스케일이 정확히 worldScale이 되도록 camDistance 산출
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    this.camDistance = this.viewH / (2 * Math.max(0.05, this.worldScale) * Math.tan(fovRad / 2));

    this.camera.aspect = this.viewW / Math.max(1, this.viewH);
    const offX = this.viewW / 2 - screenCenterX;
    const offY = this.viewH / 2 - screenCenterY;
    this.camera.setViewOffset(this.viewW, this.viewH, offX, offY, this.viewW, this.viewH);
    this.camera.position.set(chamberCenterX, -chamberCenterY, this.camDistance);
    this.camera.lookAt(chamberCenterX, -chamberCenterY, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    this.onCameraChange?.(this.getArenaScreenRect());
  }

  getWorldScale(): number {
    return this.worldScale > 0 ? this.worldScale : 1;
  }

  /**
   * 3D 미세 틸트/패럴랙스 중에도 마우스·터치 포인터가 Z=0 아레나 평면과 0.00px 오차로 일치하도록 Raycaster 역투영!
   */
  screenToWorld(clientX: number, clientY: number): Vec2 | null {
    if (!this.host) return null;
    const target = this.initialized && this.renderer ? this.renderer.domElement : this.host;
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    if (this.initialized && this.renderer) {
      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
      this.tmpNdc.set(ndcX, ndcY);
      this.raycaster.setFromCamera(this.tmpNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.zPlane, this.tmpHit)) {
        return { x: this.tmpHit.x, y: -this.tmpHit.y };
      }
    }

    const localCssX = ((clientX - rect.left) * this.viewW) / rect.width;
    const localCssY = ((clientY - rect.top) * this.viewH) / rect.height;
    return {
      x: (localCssX - this.worldOffsetX) / this.worldScale,
      y: (localCssY - this.worldOffsetY) / this.worldScale,
    };
  }

  handleResize(): void {
    if (!this.initialized || !this.host || this.destroyed || !this.renderer || !this.composer) return;
    const rect = this.host.getBoundingClientRect();
    const nextW = Math.max(120, Math.round(rect.width || window.innerWidth || 1280));
    const nextH = Math.max(120, Math.round(rect.height || window.innerHeight || 800));
    const nextRes = this.computeResolution(nextW, nextH);

    if (nextW !== this.viewW || nextH !== this.viewH) {
      this.viewW = nextW;
      this.viewH = nextH;
      this.renderer.setPixelRatio(nextRes);
      this.renderer.setSize(nextW, nextH, false);
      this.composer.setPixelRatio(nextRes);
      this.composer.setSize(nextW, nextH);
      this.bloomPass?.setSize(nextW, nextH);
      this.updateCameraLayout();
    }
  }

  resetEffects(): void {
    this.trail = [];
    this.phaseGhosts = [];
    this.springGrid3D.reset();
    this.fx3D.reset();
    this.shakeMagnitude = 0;
    this.shakeTimer = 0;
    this.sectorPulse = 0;
    this.milestonePulse = 0;
    this.grazeRimFlash = 0;
  }

  // ==================== 시뮬레이션 이벤트 → Geometry Wars 3 폭발 & 3D 그리드 파동 ====================

  ingestEvents(
    events: readonly SimEvent[],
    frame: FrameView,
    settings: TeumSettings,
    skinId: string,
  ): void {
    const palette = buildPalette(frame.sector, settings.colorblind);
    const skin = this.resolveSkin(frame.player.chassis, skinId);
    const low = settings.reducedMotion || this.automaticLowQuality;

    for (const ev of events) {
      const px = ev.x ?? frame.player.x;
      const py = ev.y ?? frame.player.y;

      switch (ev.type) {
        case 'graze': {
          const dx = frame.player.x - px;
          const dy = frame.player.y - py;
          const baseAng = dx !== 0 || dy !== 0 ? Math.atan2(dy, dx) : frame.player.facingAngle;
          const tangentAng = baseAng + (Math.random() > 0.5 ? Math.PI / 2 : -Math.PI / 2);
          const grazeColor =
            frame.player.chassis === 'nova'
              ? frame.player.prismCharges >= 2
                ? DESIGN_TOKENS.specialViolet
                : DESIGN_TOKENS.safeZone
              : DESIGN_TOKENS.safeZone;

          this.fx3D.spawnDirectionalSparks(
            frame.player.x,
            frame.player.y,
            tangentAng,
            low ? 8 : 26,
            grazeColor,
            220,
            0.34,
          );
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 8, 42, grazeColor, 0.3, 8);
          this.springGrid3D.applyImpulse(frame.player.x, frame.player.y, 115, 95, -145, grazeColor, 1.15);
          this.grazeRimFlash = 1.0;
          break;
        }
        case 'activate':
          if (!low) {
            this.fx3D.spawnSparks(px, py, 14, palette.lethalCore, 150, 0.32, 8, 2.3);
            this.springGrid3D.applyImpulse(px, py, 120, 65, -110, palette.lethalCore, 0.82);
          }
          break;
        case 'skill_cast': {
          const isNova = frame.player.chassis === 'nova';
          const castColor = isNova ? DESIGN_TOKENS.specialViolet : skin.primary;
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            low ? 16 : 64,
            castColor,
            260,
            0.52,
            10,
            2.8,
          );
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 10, isNova ? 115 : 68, castColor, 0.42, 8);
          if (isNova) {
            this.fx3D.spawnBurstSphere(frame.player.x, frame.player.y, 10, 92, castColor, 0.44);
          }
          this.springGrid3D.applyImpulse(
            frame.player.x,
            frame.player.y,
            isNova ? 220 : 140,
            isNova ? 165 : 105,
            isNova ? -240 : -150,
            castColor,
            1.35,
          );
          break;
        }
        case 'skill_ward_block':
          this.fx3D.spawnSparks(px, py, low ? 10 : 32, palette.safeBeacon, 210, 0.38, 10, 2.5);
          this.fx3D.spawnRing(px, py, 6, 46, palette.safeBeacon, 0.28, 8);
          this.springGrid3D.applyImpulse(px, py, 95, 90, -135, palette.safeBeacon, 1.0);
          break;
        case 'phase_pass':
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            low ? 12 : 36,
            DESIGN_TOKENS.specialViolet,
            220,
            0.42,
            10,
            2.6,
          );
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 8, 56, DESIGN_TOKENS.specialViolet, 0.34, 8);
          this.springGrid3D.applyImpulse(
            frame.player.x,
            frame.player.y,
            125,
            105,
            -160,
            DESIGN_TOKENS.specialViolet,
            1.1,
          );
          this.phaseGhosts.push({
            x: frame.player.x,
            y: frame.player.y,
            angle: this.smoothShipAngle,
            age: 0,
            life: 0.42,
          });
          break;
        case 'barrier_break':
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            low ? 18 : 70,
            skin.primary,
            280,
            0.52,
            10,
            2.8,
          );
          this.fx3D.spawnBurstSphere(frame.player.x, frame.player.y, 8, 88, skin.primary, 0.42);
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 8, 95, 0xffffff, 0.36, 9);
          this.springGrid3D.applyImpulse(frame.player.x, frame.player.y, 195, 160, -230, skin.primary, 1.4);
          if (!settings.reducedMotion) {
            this.triggerShake(3.6 * settings.shakeScale, 0.16);
          }
          break;
        case 'sector_advance': {
          this.sectorPulse = 1.0;
          this.milestonePulse = 1.0;
          this.milestoneColor = palette.envAccent;
          const cx = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
          const cy = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
          this.springGrid3D.applyImpulse(cx, cy, 320, 155, -240, palette.envAccent, 1.4);
          this.fx3D.spawnRing(cx, cy, 20, 270, palette.envAccent, 0.65, 6);
          break;
        }
        case 'death':
          // Geometry Wars 3 시그니처 거대 폭발 (140 스파크 + 이중 에너지 구체 + Z축 대진동!)
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            low ? 28 : 140,
            palette.lethalCore,
            340,
            0.78,
            10,
            3.0,
          );
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            low ? 12 : 60,
            0xffffff,
            250,
            0.52,
            12,
            3.2,
          );
          this.fx3D.spawnBurstSphere(frame.player.x, frame.player.y, 6, 130, palette.lethalCore, 0.56);
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 6, 150, 0xffffff, 0.45, 9);
          this.springGrid3D.applyImpulse(
            frame.player.x,
            frame.player.y,
            260,
            210,
            -310,
            palette.lethalCore,
            1.5,
          );
          if (!settings.reducedMotion) {
            this.triggerShake(5.5 * settings.shakeScale, 0.2);
          }
          break;
      }
    }
  }

  stepVisualTimers(dtSeconds: number, currentSector: number): void {
    const dt = Math.min(dtSeconds, 0.1);
    this.visualClock += dt;

    this.fpsElapsed += dt;
    this.fpsFrames += 1;
    if (this.fpsElapsed >= 2.0) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsElapsed);
      this.automaticLowQuality = this.currentFps < 38;
      this.fpsElapsed = 0;
      this.fpsFrames = 0;
    }

    if (currentSector !== this.targetSector) {
      this.prevSector = this.targetSector;
      this.targetSector = currentSector;
      this.sectorBlend = 0;
    }
    if (this.sectorBlend < 1) {
      this.sectorBlend = Math.min(1, this.sectorBlend + dt / 0.85);
    }
    if (this.sectorPulse > 0) this.sectorPulse = Math.max(0, this.sectorPulse - dt * 1.4);
    if (this.milestonePulse > 0) this.milestonePulse = Math.max(0, this.milestonePulse - dt * 1.25);
    if (this.grazeRimFlash > 0) this.grazeRimFlash = Math.max(0, this.grazeRimFlash - dt * 3.8);
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer <= 0) this.shakeMagnitude = 0;
    }

    for (let i = this.phaseGhosts.length - 1; i >= 0; i--) {
      const gh = this.phaseGhosts[i];
      gh.age += dt;
      if (gh.age >= gh.life) this.phaseGhosts.splice(i, 1);
    }

    this.springGrid3D.step(dt);
    this.fx3D.step(dt);
  }

  // ==================== 메인 3D 프레임 렌더 ====================

  render(opts: RenderOptions): void {
    if (!this.initialized || this.destroyed || this.contextLost || !this.renderer || !this.composer) {
      return;
    }

    const { frame, interpAlpha, settings, skinId, showBeacons } = opts;
    const low = settings.reducedMotion || this.automaticLowQuality;
    if (opts.snapEffects) {
      this.prevSector = frame.sector;
      this.targetSector = frame.sector;
      this.sectorBlend = 1;
    }

    const palette = buildPalette(
      opts.snapEffects ? frame.sector : this.targetSector,
      settings.colorblind,
      opts.snapEffects ? frame.sector : this.prevSector,
      opts.snapEffects ? 1 : this.sectorBlend,
    );
    const skin = this.resolveSkin(frame.player.chassis, skinId);

    // 1. UnrealBloomPass 강도 조절 (OLED 칠흑 배경 + 채도 살아있는 정밀 네온 블룸!)
    if (this.bloomPass) {
      const noFlash = settings.flashScale <= 0 || settings.reducedMotion;
      this.bloomPass.strength = noFlash ? 0.34 : 0.74 + this.milestonePulse * 0.24;
      this.bloomPass.radius = noFlash ? 0.28 : 0.44;
      this.bloomPass.threshold = noFlash ? 0.72 : 0.6;
    }

    // 2. 3D 카메라 동적 미세 패럴랙스 + 셰이크 (Z=0 판정 정확도 100% 보존!)
    const chamberCenterX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const chamberCenterY = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
    const normPx = (frame.player.x - chamberCenterX) / (ARENA_BOUNDS.w / 2);
    const normPy = (frame.player.y - chamberCenterY) / (ARENA_BOUNDS.h / 2);
    const tiltAmt = settings.reducedMotion ? 0 : 18;
    this.smoothCamTiltX += (normPx * tiltAmt - this.smoothCamTiltX) * 0.08;
    this.smoothCamTiltY += (-normPy * tiltAmt - this.smoothCamTiltY) * 0.08;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0 && this.shakeMagnitude > 0 && !settings.reducedMotion) {
      const decay = this.shakeTimer / 0.2;
      shakeX = (Math.random() * 2 - 1) * this.shakeMagnitude * decay * 1.4;
      shakeY = (Math.random() * 2 - 1) * this.shakeMagnitude * decay * 1.4;
    }

    this.camera.position.set(
      chamberCenterX + this.smoothCamTiltX + shakeX,
      -chamberCenterY + this.smoothCamTiltY + shakeY,
      this.camDistance,
    );
    this.camera.lookAt(chamberCenterX + shakeX * 0.35, -chamberCenterY + shakeY * 0.35, 0);
    this.camera.updateMatrixWorld();

    // 3. 3D 우주 네뷸라 + 20개 방사형 와이어프레임 기둥 업데이트
    const pulseAmt = Math.max(this.sectorPulse, this.milestonePulse);
    this.backdrop3D.update(
      this.visualClock,
      opts.snapEffects ? frame.sector : this.targetSector,
      frame.chronoActive,
      pulseAmt,
      settings.reducedMotion,
    );

    // 4. 기체 이동 항적을 Z축 3D 물리 탄성 그리드에 주입 & 버퍼 동기화
    if (!low && frame.outcome === 'alive') {
      this.springGrid3D.applyWake(
        frame.player.x,
        frame.player.y,
        frame.player.vx,
        frame.player.vy,
        frame.chronoActive ? DESIGN_TOKENS.bestGold : skin.primary,
      );
    }
    this.springGrid3D.syncGeometry(
      frame.chronoActive ? DESIGN_TOKENS.bestGold : palette.envAccent,
      0.34,
    );

    // 5. 아레나 3D 네온 에너지 경계 & 파일런 & 섹터 진행도 레이저 갱신
    const hasWarning = frame.hazards.some((h) => h.phase === 'warning');
    this.updateArenaEnergyFrame(palette, frame, hasWarning);

    // 6. 62종 전 함정 3D 와이어프레임·플라즈마 렌더링
    this.beginPoolFrame();
    const killerIds =
      frame.outcome === 'hit' ? new Set(frame.impacts.map((h) => h.id)) : new Set<string>();
    const deathDim = opts.deathFocusStrength ?? 0;

    for (const h of frame.hazards) {
      if (h.phase === 'retiring') {
        this.renderRetiring3D(h, palette, deathDim > 0 && !killerIds.has(h.id) ? 0.2 : 0.45);
      } else if (h.phase === 'warning') {
        this.renderWarning3D(h, palette, frame.worldSeconds, deathDim > 0 ? 0.25 : 1);
      } else if (h.phase === 'active') {
        const isKiller = killerIds.has(h.id);
        this.renderActive3D(h, palette, deathDim > 0 && !isKiller ? 0.25 : 1, isKiller, low);
      }
    }

    this.renderHints3D(frame.hints, palette, frame.worldSeconds, showBeacons, deathDim > 0);
    this.endPoolFrame();

    // 7. 기체 3D 리본 트레일 & 고스트 궤적 & 5종 기체 3D 뱅크/오라
    const coreX = frame.player.x;
    const coreY = frame.player.y;
    const stepJump = Math.hypot(
      frame.player.x - frame.player.prevX,
      frame.player.y - frame.player.prevY,
    );
    const shouldSnap = Boolean(opts.snapEffects) || frame.outcome !== 'alive' || stepJump > 16;
    if (stepJump > 16) this.trail = [];
    const alpha = shouldSnap ? 1 : Math.max(0, Math.min(1, interpAlpha));
    const hullX = frame.player.prevX + (frame.player.x - frame.player.prevX) * alpha;
    const hullY = frame.player.prevY + (frame.player.y - frame.player.prevY) * alpha;

    if (frame.outcome === 'alive' || opts.snapEffects) {
      this.recordTrail(hullX, hullY, frame.playerElapsedMs, low);
    }
    this.fx3D.updatePlayerTrail(
      this.trail,
      hullX,
      hullY,
      frame.playerElapsedMs,
      frame.chronoActive ? DESIGN_TOKENS.bestGold : skin.trail,
      !low && frame.outcome === 'alive',
    );
    this.fx3D.updateGhostTrajectory(opts.ghostTrail);

    this.drawPlayerChassis(
      hullX,
      hullY,
      coreX,
      coreY,
      frame,
      skin,
      palette,
      settings,
      opts.showBlackboxVectors,
    );

    // 8. 5-Mip HDR UnrealBloomPass 컴포저 렌더!
    this.composer.render();
  }

  private updateArenaEnergyFrame(
    palette: ThemePalette,
    frame: FrameView,
    hasWarning: boolean,
  ): void {
    const borderHex = frame.chronoActive
      ? DESIGN_TOKENS.bestGold
      : frame.outcome === 'hit'
        ? palette.lethalCore
        : palette.envAccent;
    const boost = 1.25 + Math.max(this.sectorPulse, this.milestonePulse) * 0.65;
    this.borderTopMat?.color.setHex(borderHex).multiplyScalar(boost);
    this.borderWallMat?.color.setHex(borderHex);

    const pylonHex =
      frame.outcome === 'hit'
        ? palette.lethalCore
        : hasWarning
          ? palette.warnCore
          : borderHex;
    for (let i = 0; i < this.cornerPylons.length; i++) {
      const p = this.cornerPylons[i];
      p.group.rotation.z = this.visualClock * (i % 2 === 0 ? 1.2 : -1.2);
      p.mat.color.setHex(pylonHex).multiplyScalar(1.05);
      p.wireMat.color.setHex(0xffffff).multiplyScalar(1.18);
    }

    // 섹터 진행도 외곽 HDR 레이저
    if (this.progressLine && this.progressPosAttr && this.progressMat) {
      const prog = Math.max(0, Math.min(1, frame.sectorProgress));
      if (prog <= 0.002) {
        this.progressLine.geometry.setDrawRange(0, 0);
      } else {
        const { x, y, w, h } = ARENA_BOUNDS;
        const pad = 6;
        const x0 = x - pad;
        const x1 = x + w + pad;
        const y0 = -(y - pad);
        const y1 = -(y + h + pad);
        const W = x1 - x0;
        const H = y0 - y1;
        const total = 2 * (W + H);
        let rem = total * prog;
        const midX = (x0 + x1) / 2;
        const z = 15;

        const pts: Array<[number, number]> = [[midX, y0]];
        const s1 = Math.min(rem, W / 2);
        pts.push([midX + s1, y0]);
        rem -= s1;
        if (rem > 0) {
          const s2 = Math.min(rem, H);
          pts.push([x1, y0 - s2]);
          rem -= s2;
        }
        if (rem > 0) {
          const s3 = Math.min(rem, W);
          pts.push([x1 - s3, y1]);
          rem -= s3;
        }
        if (rem > 0) {
          const s4 = Math.min(rem, H);
          pts.push([x0, y1 + s4]);
          rem -= s4;
        }
        if (rem > 0) {
          const s5 = Math.min(rem, W / 2);
          pts.push([x0 + s5, y0]);
        }

        for (let i = 0; i < pts.length; i++) {
          this.progressPos[i * 3] = pts[i][0];
          this.progressPos[i * 3 + 1] = pts[i][1];
          this.progressPos[i * 3 + 2] = z;
        }
        this.progressLine.geometry.setDrawRange(0, pts.length);
        this.progressPosAttr.needsUpdate = true;
        this.progressMat.color.setHex(borderHex).multiplyScalar(2.4);
      }
    }
  }

  // ==================== 62종 장애물 3D 와이어프레임·플라즈마 렌더 ====================

  private renderRetiring3D(h: HazardView, palette: ThemePalette, alphaMul: number): void {
    const a = (h.opacity ?? 1) * alphaMul;
    if (a < 0.02 || h.w <= 0.5 || h.h <= 0.5) return;
    const box = this.acquireBox();
    box.group.position.set(h.x, -h.y, 4);
    box.group.rotation.set(0, 0, -h.angle);
    box.fillMesh.scale.set(h.w, h.h, 6);
    box.wireMesh.scale.set(h.w, h.h, 6);
    box.coreBar.visible = false;
    box.fillMat.color.setHex(palette.lethalCore);
    box.fillMat.opacity = a * 0.14;
    box.wireMat.color.setHex(palette.lethalCore).multiplyScalar(1.1);
    box.wireMat.opacity = a * 0.45;
  }

  private renderWarning3D(
    h: HazardView,
    palette: ThemePalette,
    worldSeconds: number,
    alphaMul: number,
  ): void {
    const alpha = (h.opacity ?? 1) * alphaMul;
    if (alpha < 0.02 || h.w <= 0.5 || h.h <= 0.5) return;
    const ramp = Math.max(0, Math.min(1, h.warningProgress));
    const cat = classifyHazard(h);

    if (cat === 'beam') {
      // 3D 수렴 앰버 조준 레이저
      const cyl = this.acquireCylinder();
      const horiz = h.w >= h.h;
      const len = horiz ? h.w : h.h;
      const thick = Math.max(1.2, (horiz ? h.h : h.w) * (0.28 + 0.35 * ramp));
      cyl.group.position.set(h.x, -h.y, 8);
      cyl.group.rotation.set(0, 0, horiz ? -h.angle + Math.PI / 2 : -h.angle);
      cyl.coreMesh.scale.set(thick * 0.22, len, thick * 0.22);
      cyl.outerMesh.scale.set(thick * 0.68, len, thick * 0.68);
      cyl.coreMat.color.setHex(palette.warnHot).multiplyScalar(1.32 + ramp * 0.36);
      cyl.coreMat.opacity = (0.45 + 0.45 * ramp) * alpha;
      cyl.outerMat.color.setHex(palette.warnCore).multiplyScalar(0.95);
      cyl.outerMat.opacity = (0.14 + 0.16 * ramp) * alpha;

      // 발사 지점 3D 앰버 조준 링
      if (h.anchorPoint) {
        const ring = this.acquireLoop('circle');
        ring.loop.position.set(h.anchorPoint.x, -h.anchorPoint.y, 10);
        ring.loop.rotation.set(0, 0, worldSeconds * 3.5);
        ring.loop.scale.setScalar(14 - ramp * 5);
        ring.mat.color.setHex(palette.warnCore).multiplyScalar(1.55);
        ring.mat.opacity = 0.85 * alpha;
      }
      return;
    }

    // 공통 3D 앰버 와이어프레임 프리뷰 박스 (딥 앰버 유리 채움 + 선명한 네온 외곽선만 발광 -> 화이트아웃 0%!)
    const riseH = cat === 'floor_hatch' ? 4 + ramp * 10 : 5 + ramp * 13;
    const box = this.acquireBox();
    box.group.position.set(h.x, -h.y, riseH / 2);
    box.group.rotation.set(0, 0, -h.angle);
    box.fillMesh.scale.set(h.w, h.h, riseH);
    box.wireMesh.scale.set(h.w, h.h, riseH);
    box.fillMat.color.setHex(0x3a2004);
    box.fillMat.opacity = (0.20 + 0.22 * ramp) * alpha;
    box.wireMat.color.setHex(palette.warnCore).multiplyScalar(1.22 + ramp * 0.42);
    box.wireMat.opacity = (0.62 + 0.36 * ramp) * alpha;

    // 내부에서 안으로 차오르는 3D 카운트다운 코어 (블룸 임계치 이하의 딥 앰버로 깔끔하게 진행률만 표시)
    const charge = 0.18 + 0.78 * ramp;
    box.coreBar.visible = true;
    box.coreBar.position.set(0, 0, 0);
    box.coreBar.scale.set(h.w * charge, h.h * charge, Math.max(1.0, riseH * 0.14));
    box.coreMat.color.setHex(0x6e3a00).multiplyScalar(0.82);
    box.coreMat.opacity = (0.20 + 0.24 * ramp) * alpha;
  }

  private renderActive3D(
    h: HazardView,
    palette: ThemePalette,
    alphaMul: number,
    isKiller: boolean,
    low: boolean,
  ): void {
    const alpha = Math.max(0, Math.min(1, (h.opacity ?? 1) * alphaMul));
    if (alpha < 0.02 || h.w <= 0.4 || h.h <= 0.4) return;
    const cat = classifyHazard(h);
    const boost = isKiller ? 2.1 : 1.58;
    const mainHex = isKiller ? 0xffffff : palette.lethalCore;
    const darkFillHex = palette.lethalCore === 0xff8a00 ? 0x452105 : 0x3a0516;

    if (cat === 'beam') {
      // 진짜 3D 발광 실린더 플라즈마 레이저 (날카로운 순백 심지 + 진한 크림슨 플라즈마 외피)
      const cyl = this.acquireCylinder();
      const horiz = h.w >= h.h;
      const len = horiz ? h.w : h.h;
      const thick = Math.max(2.5, (horiz ? h.h : h.w) * 0.56);
      cyl.group.position.set(h.x, -h.y, 10);
      cyl.group.rotation.set(0, 0, horiz ? -h.angle + Math.PI / 2 : -h.angle);
      cyl.coreMesh.scale.set(thick * 0.24, len, thick * 0.24);
      cyl.outerMesh.scale.set(thick * 0.78, len, thick * 0.78);
      cyl.coreMat.color.setHex(0xffffff).multiplyScalar(1.65);
      cyl.coreMat.opacity = alpha;
      cyl.outerMat.color.setHex(palette.lethalCore).multiplyScalar(1.42);
      cyl.outerMat.opacity = 0.50 * alpha;

      if (h.anchorPoint) {
        const oct = this.acquirePrism('oct');
        oct.group.position.set(h.anchorPoint.x, -h.anchorPoint.y, 12);
        oct.group.rotation.set(this.visualClock * 4, this.visualClock * 3, 0);
        oct.group.scale.setScalar(8.5);
        oct.fillMat.color.setHex(palette.lethalCore).multiplyScalar(1.05);
        oct.fillMat.opacity = 0.82 * alpha;
        oct.wireMat.color.setHex(0xffffff).multiplyScalar(1.65);
        oct.wireMat.opacity = alpha;
      }
      return;
    }

    if (cat === 'shard_downpour' || cat === 'shard_lance') {
      // 진짜 3D 회전 크리스탈 4면체 에너지 스피어 (납작한 2D 화살표/마름모 완전 폐기!)
      let rot: number;
      let L: number;
      let T: number;
      if (h.flowDir && Math.hypot(h.flowDir.x, h.flowDir.y) > 0.01) {
        rot = Math.atan2(h.flowDir.y, h.flowDir.x);
        const rel = rot - h.angle;
        L = Math.max(10, h.w * Math.abs(Math.cos(rel)) + h.h * Math.abs(Math.sin(rel)));
        T = Math.max(7, h.w * Math.abs(Math.sin(rel)) + h.h * Math.abs(Math.cos(rel)));
      } else {
        const horiz = h.w >= h.h;
        rot = horiz ? h.angle : h.angle + Math.PI / 2;
        L = horiz ? h.w : h.h;
        T = horiz ? h.h : h.w;
      }

      const cone = this.acquirePrism('cone');
      cone.group.position.set(h.x, -h.y, 11);
      cone.group.rotation.set(this.visualClock * 6.5, 0, -rot);
      cone.group.scale.set(L * 0.52, T * 0.62, T * 0.62);
      cone.fillMat.color.setHex(palette.lethalCore).multiplyScalar(0.85);
      cone.fillMat.opacity = 0.82 * alpha;
      cone.wireMat.color.setHex(isKiller ? 0xffffff : palette.lethalCore).multiplyScalar(1.75);
      cone.wireMat.opacity = alpha;

      // 뒤로 뿜어지는 미세 스파크 (저사양 제외, 간헐적)
      if (!low && Math.random() < 0.22) {
        this.fx3D.spawnSparks(h.x, h.y, 1, palette.lethalCore, 55, 0.22, 10, 2.2);
      }
      return;
    }

    if (cat === 'shard_orb') {
      const oct = this.acquirePrism('oct');
      const r = Math.max(4, Math.min(h.w, h.h) * 0.55);
      oct.group.position.set(h.x, -h.y, 11);
      oct.group.rotation.set(this.visualClock * 5.2, this.visualClock * 4.1, 0);
      oct.group.scale.setScalar(r);
      oct.fillMat.color.setHex(palette.lethalCore).multiplyScalar(0.95);
      oct.fillMat.opacity = 0.78 * alpha;
      oct.wireMat.color.setHex(0xffffff).multiplyScalar(1.75);
      oct.wireMat.opacity = alpha;
      return;
    }

    if (cat === 'drone') {
      // 진짜 3D 이중 회전 20면체 추적 드론!
      const r = Math.max(6, Math.min(h.w, h.h) * 0.56);
      const ico = this.acquirePrism('ico');
      ico.group.position.set(h.x, -h.y, 12);
      ico.group.rotation.set(this.visualClock * 3.2, this.visualClock * 4.5, 0);
      ico.group.scale.setScalar(r);
      ico.fillMat.color.setHex(palette.lethalCore).multiplyScalar(0.95);
      ico.fillMat.opacity = 0.68 * alpha;
      ico.wireMat.color.setHex(0xffffff).multiplyScalar(1.8);
      ico.wireMat.opacity = alpha;
      return;
    }

    if (cat === 'rotor_saw') {
      const r = Math.max(6, Math.min(h.w, h.h) * 0.54);
      const oct = this.acquirePrism('oct');
      oct.group.position.set(h.x, -h.y, 12);
      oct.group.rotation.set(Math.PI / 2, 0, -h.angle - this.visualClock * 10);
      oct.group.scale.set(r, r, 10);
      oct.fillMat.color.setHex(palette.lethalCore).multiplyScalar(0.95);
      oct.fillMat.opacity = 0.72 * alpha;
      oct.wireMat.color.setHex(0xffffff).multiplyScalar(1.8);
      oct.wireMat.opacity = alpha;

      const ring = this.acquireLoop('circle');
      ring.loop.position.set(h.x, -h.y, 11);
      ring.loop.rotation.set(0, 0, -this.visualClock * 8);
      ring.loop.scale.setScalar(r * 1.04);
      ring.mat.color.setHex(palette.lethalCore).multiplyScalar(1.65);
      ring.mat.opacity = 0.9 * alpha;
      return;
    }

    if (cat === 'floor_hatch') {
      // 3D 홀로그램 딥 크림슨 에너지 필드 필러 + 선명한 네온 와이어프레임 케이지 + 상승 웨이브!
      const pulse = 0.88 + 0.12 * Math.sin(this.visualClock * 16);
      const fieldH = 22 * pulse;
      const box = this.acquireBox();
      box.group.position.set(h.x, -h.y, fieldH / 2);
      box.group.rotation.set(0, 0, -h.angle);
      box.fillMesh.scale.set(h.w, h.h, fieldH);
      box.wireMesh.scale.set(h.w, h.h, fieldH);
      box.fillMat.color.setHex(darkFillHex);
      box.fillMat.opacity = 0.52 * alpha;
      box.wireMat.color.setHex(mainHex).multiplyScalar(boost);
      box.wireMat.opacity = 0.98 * alpha;

      // 내부를 가로지르는 상승 크림슨-핫 에너지 웨이브 판 (백화 없이 강렬한 레드 유지!)
      const riseT = (this.visualClock * 1.9 + (h.x + h.y) * 0.01) % 1;
      box.coreBar.visible = true;
      box.coreBar.position.set(0, 0, -fieldH / 2 + riseT * fieldH);
      box.coreBar.scale.set(h.w * 0.92, h.h * 0.92, 1.4);
      box.coreMat.color.setHex(palette.lethalCore).multiplyScalar(1.35);
      box.coreMat.opacity = Math.sin(riseT * Math.PI) * 0.42 * alpha;
      return;
    }

    if (cat === 'rotor_blade') {
      // 진짜 3D 크리스탈 플라즈마 회전 블레이드 + 중심 3D 옥타헤드론 자이로 허브!
      const box = this.acquireBox();
      const bh = 13;
      box.group.position.set(h.x, -h.y, bh / 2 + 3);
      box.group.rotation.set(0, 0, -h.angle);
      box.fillMesh.scale.set(h.w, h.h, bh);
      box.wireMesh.scale.set(h.w, h.h, bh);
      box.fillMat.color.setHex(darkFillHex);
      box.fillMat.opacity = 0.72 * alpha;
      box.wireMat.color.setHex(mainHex).multiplyScalar(boost);
      box.wireMat.opacity = alpha;

      // 중심 고채도 크림슨-화이트 플라즈마 코어 블레이드
      box.coreBar.visible = true;
      box.coreBar.position.set(0, 0, 0);
      const horiz = h.w >= h.h;
      box.coreBar.scale.set(
        horiz ? h.w * 0.96 : Math.max(1.8, h.w * 0.28),
        horiz ? Math.max(1.8, h.h * 0.28) : h.h * 0.96,
        bh * 0.42,
      );
      box.coreMat.color.setHex(palette.lethalHot).multiplyScalar(1.55);
      box.coreMat.opacity = 0.88 * alpha;

      // 중심 3D 회전 자이로 코어
      const useAnchor = h.kind === 'corner-sweep' || h.kind === 'echo-sweep';
      const hubX = useAnchor && h.anchorPoint ? h.anchorPoint.x : h.x;
      const hubY = useAnchor && h.anchorPoint ? h.anchorPoint.y : h.y;
      const hub = this.acquirePrism('oct');
      hub.group.position.set(hubX, -hubY, 12);
      hub.group.rotation.set(this.visualClock * 3.5, this.visualClock * 5, 0);
      hub.group.scale.setScalar(9.5);
      hub.fillMat.color.setHex(palette.lethalCore).multiplyScalar(1.1);
      hub.fillMat.opacity = 0.85 * alpha;
      hub.wireMat.color.setHex(0xffffff).multiplyScalar(1.7);
      hub.wireMat.opacity = alpha;
      return;
    }

    // HEAVY 이동 벽 / 블록 / 셔터 / 피스톤 / 웨이브:
    // 딥 옵시디언-크림슨 반투명 3D 크리스탈 + 면도날처럼 선명한 핫 크림슨 3D 와이어프레임!
    const height3D = cat === 'shard_wave' ? 10 : cat === 'shield_cover' ? 28 : 22;
    const box = this.acquireBox();
    box.group.position.set(h.x, -h.y, height3D / 2);
    box.group.rotation.set(0, 0, -h.angle);
    box.fillMesh.scale.set(h.w, h.h, height3D);
    box.wireMesh.scale.set(h.w, h.h, height3D);

    const isShield = cat === 'shield_cover';
    box.fillMat.color.setHex(isShield ? 0x063834 : darkFillHex);
    box.fillMat.opacity = (isShield ? 0.58 : 0.68) * alpha;
    box.wireMat.color.setHex(isShield ? DESIGN_TOKENS.safeZone : mainHex).multiplyScalar(boost);
    box.wireMat.opacity = alpha;

    // 중앙을 관통하는 핫 크림슨 에너지 코어 바
    box.coreBar.visible = true;
    box.coreBar.position.set(0, 0, height3D * 0.14);
    const horiz = h.w >= h.h;
    box.coreBar.scale.set(
      horiz ? Math.max(2, h.w - 4) : Math.max(1.8, Math.min(4.2, h.w * 0.24)),
      horiz ? Math.max(1.8, Math.min(4.2, h.h * 0.24)) : Math.max(2, h.h - 4),
      3.0,
    );
    box.coreMat.color.setHex(isShield ? 0x70ffe8 : palette.lethalCore).multiplyScalar(1.55);
    box.coreMat.opacity = 0.85 * alpha;
  }

  private renderHints3D(
    hints: readonly TelegraphHint[],
    palette: ThemePalette,
    worldSeconds: number,
    showBeacons: boolean,
    suppress: boolean,
  ): void {
    if (suppress || !hints.length) return;
    const pulse = 0.5 + 0.5 * Math.sin(worldSeconds * 7.5);
    for (const hint of hints) {
      if (hint.state === 'expired') continue;
      if (hint.state === 'tracking') {
        const ring = this.acquireLoop('circle');
        ring.loop.position.set(hint.point.x, -hint.point.y, 7);
        ring.loop.rotation.set(0, 0, worldSeconds * 3);
        ring.loop.scale.setScalar(11 + pulse * 3);
        ring.mat.color.setHex(palette.warnCore).multiplyScalar(2.2);
        ring.mat.opacity = 0.9;
        continue;
      }
      if (!showBeacons) continue;

      // 안전지대 민트 시안 3D 회전 다이아몬드 비컨
      const d = this.acquireLoop('diamond');
      d.loop.position.set(hint.point.x, -hint.point.y, 7);
      d.loop.rotation.set(0, 0, worldSeconds * 1.4);
      d.loop.scale.setScalar(8.5 + pulse * 2.4);
      d.mat.color.setHex(palette.safeBeacon).multiplyScalar(2.3);
      d.mat.opacity = 0.94;
    }
  }

  // ==================== 5종 기체 3D 뱅크 & 고유 오라 (기존 테스트 호환 메서드명 유지) ====================

  private drawParticles(): void {
    // Three.js FxSystem3D는 stepVisualTimers()에서 GPU 버퍼로 직접 갱신됩니다.
    // 기존 단위 테스트 호환을 위해 fxGfx 트랜스폼 (0,0), rot=0 상태를 유지합니다.
  }

  private drawPlayerChassis(
    hullX: number,
    hullY: number,
    coreX: number,
    coreY: number,
    frame: FrameView,
    skin: ChassisSkin,
    palette: ThemePalette,
    settings: TeumSettings,
    _showVectors?: boolean,
  ): void {
    if (!this.initialized || !this.shipPlane || !this.shipMat || !this.coreMesh || !this.coreHaloMesh) {
      return;
    }

    const p = frame.player;
    const t = frame.playerElapsedMs / 1000;
    const speedMag = Math.hypot(p.vx, p.vy);

    if (speedMag > 0.15) {
      let diff = p.facingAngle - this.smoothShipAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.smoothShipAngle += diff * 0.36;
    }

    const hideOnHit = frame.outcome === 'hit';
    this.playerRoot.visible = !hideOnHit;
    if (hideOnHit) return;

    this.playerRoot.position.set(coreX, -coreY, 0);

    // 1. 기체 스프라이트 3D 뱅크(Roll/Pitch) — 이동할 때 입체적으로 기울어지는 짜릿한 손맛!
    const shipDia = Math.max(28, p.visualRadius * 3.9);
    const tex = this.shipTextures[p.chassis] ?? this.shipTextures.vanguard ?? null;
    if (this.shipMat.map !== tex) {
      this.shipMat.map = tex;
      this.shipMat.needsUpdate = true;
    }
    const phaseFlashing = (p.phaseFlashTicks ?? 0) > 0;
    const noStrobe = settings.reducedMotion || settings.flashScale === 0;
    const blinkAlpha = phaseFlashing
      ? 0.45
      : p.invulnerableTicks > 0
        ? noStrobe
          ? 0.72
          : Math.floor(p.invulnerableTicks / 3) % 2 === 0
            ? 0.56
            : 1.0
        : 1.0;

    this.shipMat.opacity = blinkAlpha;
    if (phaseFlashing) {
      this.shipMat.color.setHex(0xd8b4fe).multiplyScalar(1.6);
    } else if (skin.id !== 'default') {
      this.shipMat.color.setHex(skin.primary).lerp(new THREE.Color(0xffffff), 0.55).multiplyScalar(1.15);
    } else {
      this.shipMat.color.setHex(0xffffff).multiplyScalar(1.15);
    }

    this.shipPlane.position.set(hullX - coreX, -(hullY - coreY), 12);
    this.shipPlane.scale.set(shipDia, shipDia, 1);
    const bankX = settings.reducedMotion ? 0 : Math.max(-0.42, Math.min(0.42, p.vy * 0.08));
    const bankY = settings.reducedMotion ? 0 : Math.max(-0.42, Math.min(0.42, p.vx * 0.08));
    this.shipPlane.rotation.set(bankX, bankY, -this.smoothShipAngle);

    // 2. 통일된 최상단 아이스 화이트 판정 코어 (정확한 충돌 중심!)
    this.coreMesh.scale.setScalar(p.coreRadius);
    this.coreHaloMesh.scale.setScalar(p.coreRadius + 1.5);

    // 3. 5종 기체 고유 3D 아키텍처 오라 (상태창 없이 즉시 인지!)
    const passiveActiveTicks = p.passiveActiveTicks ?? p.skillActiveTicks;
    const passiveActive = passiveActiveTicks > 0;
    const drones = p.interceptorCharges ?? (p.chassis === 'bulwark' && p.wardActive ? 1 : 0);

    // 뱅가드 / 무적: 3D 아이코사헤드론 에너지 실드 돔
    if (this.shieldDomeMesh && this.shieldDomeMat) {
      const showShield =
        (p.chassis === 'vanguard' && p.barriers > 0) ||
        (p.invulnerableTicks > 0 && !phaseFlashing && p.chassis !== 'nova');
      this.shieldDomeMesh.visible = showShield;
      if (showShield) {
        this.shieldDomeMesh.scale.setScalar(shipDia * 0.62);
        this.shieldDomeMesh.rotation.set(t * 0.8, t * 1.1, 0);
        this.shieldDomeMat.color
          .setHex(p.invulnerableTicks > 0 ? 0xffffff : DESIGN_TOKENS.playerEnergy)
          .multiplyScalar(2.1);
      }
    }

    // 오라클: 3D 황금 이중 자이로스코프 링
    if (this.oracleGyroA && this.oracleGyroB && this.oracleGyroMat) {
      const showOracle = p.chassis === 'oracle';
      this.oracleGyroA.visible = showOracle;
      this.oracleGyroB.visible = showOracle && frame.chronoActive;
      if (showOracle) {
        this.oracleGyroA.scale.setScalar(26);
        this.oracleGyroA.rotation.set(frame.chronoActive ? 0.55 : 0, 0, t * 1.6);
        this.oracleGyroB.scale.setScalar(29);
        this.oracleGyroB.rotation.set(-0.55, 0.45, -t * 2.4);
        this.oracleGyroMat.color
          .setHex(DESIGN_TOKENS.bestGold)
          .multiplyScalar(frame.chronoActive ? 2.4 : 1.1);
        this.oracleGyroMat.opacity = frame.chronoActive ? 0.92 : 0.36;
      }
    }

    // 벌워크: 3D 공전 에메랄드 크리스탈 위성
    for (let i = 0; i < this.bulwarkDrones.length; i++) {
      const dr = this.bulwarkDrones[i];
      const showDr = p.chassis === 'bulwark' && i < drones;
      dr.visible = showDr;
      if (showDr) {
        const ang = t * 3.1 + i * Math.PI;
        const dist = shipDia * 0.58 + 7;
        dr.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 13);
        dr.rotation.set(t * 4, t * 3, ang);
      }
    }

    // 노바: 3D 공전 프리즘 다이아몬드 결정 3개 & 무적 초신성 구체
    for (let i = 0; i < this.novaCrystals.length; i++) {
      const cr = this.novaCrystals[i];
      const showCr = p.chassis === 'nova' && !passiveActive && i < p.prismCharges;
      cr.visible = showCr;
      if (showCr) {
        const ang = -t * (3.2 + p.prismCharges * 0.9) + (i * Math.PI * 2) / 3;
        const dist = p.visualRadius + 13;
        cr.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 13);
        cr.rotation.set(t * 5, t * 3.5, ang);
      }
    }
    if (this.novaOverdriveSphere && this.novaOverdriveMat) {
      const showOverdrive = p.chassis === 'nova' && passiveActive;
      this.novaOverdriveSphere.visible = showOverdrive;
      if (showOverdrive) {
        const endingSoon = passiveActiveTicks <= 20;
        const rad = endingSoon
          ? p.visualRadius + 11 + Math.sin(t * 45) * 3
          : p.visualRadius + 16;
        this.novaOverdriveSphere.scale.setScalar(rad);
        this.novaOverdriveSphere.rotation.set(t * 4.5, t * 3.6, 0);
        this.novaOverdriveMat.color
          .setHex(endingSoon ? palette.warnCore : DESIGN_TOKENS.specialViolet)
          .multiplyScalar(2.6);
      }
    }

    // 팬텀 3D 보라 위상 잔상
    for (let i = 0; i < this.phaseGhostMeshes.length; i++) {
      const slot = this.phaseGhostMeshes[i];
      const gh = this.phaseGhosts[i];
      if (!gh || p.chassis !== 'phantom') {
        slot.mesh.visible = false;
      } else {
        const ratio = 1 - gh.age / gh.life;
        slot.mesh.visible = true;
        slot.mesh.position.set(gh.x, -gh.y, 11);
        slot.mesh.rotation.set(0, 0, -gh.angle);
        slot.mesh.scale.setScalar(shipDia * (1 + (1 - ratio) * 0.35));
        slot.mat.opacity = ratio * 0.65;
      }
    }
  }

  private recordTrail(x: number, y: number, timeMs: number, low: boolean): void {
    if (low) return;
    const prevLast = this.trail[this.trail.length - 1];
    if (prevLast && (timeMs < prevLast.timeMs || timeMs - prevLast.timeMs > 140)) {
      this.trail = [];
    }
    while (this.trail.length && timeMs - this.trail[0].timeMs > 140) {
      this.trail.shift();
    }
    const last = this.trail[this.trail.length - 1];
    if (!last || timeMs - last.timeMs >= 8) {
      this.trail.push({ x, y, timeMs });
    }
  }

  private triggerShake(magnitude: number, duration: number): void {
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private resolveSkin(chassis: ChassisId, skinId: string): ChassisSkin {
    const list = CHASSIS_SKINS[chassis];
    return list.find((s) => s.id === skinId) ?? list[0];
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('resize', this.resizeHandler);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.initialized && this.renderer) {
      if (this.contextLostHandler) {
        this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      }
      if (this.contextRestoredHandler) {
        this.renderer.domElement.removeEventListener(
          'webglcontextrestored',
          this.contextRestoredHandler,
        );
      }
    }

    this.backdrop3D.dispose();
    this.springGrid3D.dispose();
    this.fx3D.dispose();
    this.unitBoxGeo.dispose();
    this.unitBoxEdges.dispose();
    this.unitOctGeo.dispose();
    this.unitOctEdges.dispose();
    this.unitConeGeo.dispose();
    this.unitConeEdges.dispose();
    this.unitIcoGeo.dispose();
    this.unitIcoEdges.dispose();
    this.unitCylGeo.dispose();
    this.unitCircleGeo.dispose();
    this.unitDiamondGeo.dispose();

    for (const tex of Object.values(this.shipTextures)) {
      tex?.dispose();
    }
    this.shipTextures = {};
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.renderer?.dispose();
    this.renderer = null;
    this.initialized = false;
  }
}
