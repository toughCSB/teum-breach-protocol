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
      h.kind === 'fan-volley' ||
      h.kind === 'bank-shot' ||
      h.kind === 'split-comet' ||
      h.kind === 'cross-burst' ||
      h.kind === 'starburst' ||
      h.kind === 'fan-shot' ||
      h.kind === 'bounce-orb' ||
      h.kind === 'split-orb' ||
      h.kind === 'cross-shot'
    ) {
      return 'shard_orb';
    }
    if (h.kind === 'outward-wave' || h.kind === 'arc-wave') return 'shard_wave';
    return 'shard_lance';
  }
  if (h.archetype === 'hatch' || h.material === 'FLOOR') return 'floor_hatch';
  if (h.archetype === 'drone') return 'drone';
  if (h.archetype === 'rotor') {
    if (
      h.kind === 'skip-rope' ||
      h.kind === 'scissor-rope' ||
      h.partRole.includes('cord') ||
      h.partRole.includes('rope')
    ) {
      return 'rotor_cord';
    }
    const aspect = Math.max(h.w, h.h) / Math.max(1, Math.min(h.w, h.h));
    if (
      aspect < 1.38 ||
      h.partRole.includes('saw') ||
      h.partRole.includes('orb') ||
      h.partRole.includes('bob') ||
      h.partRole.includes('weight')
    ) {
      return 'rotor_saw';
    }
    return 'rotor_blade';
  }
  if (h.kind === 'blast-shelter' && h.partRole.startsWith('shield')) return 'shield_cover';
  if (h.kind === 'piston-rack' || h.kind === 'piston') {
    const aspect = Math.max(h.w, h.h) / Math.max(1, Math.min(h.w, h.h));
    return h.partRole.includes('rod') || h.partRole.includes('shaft') || aspect > 3.2
      ? 'piston_rod'
      : 'piston_head';
  }
  if (
    h.kind === 'shutter' ||
    h.kind === 'switch-shutter' ||
    h.kind === 'airlock' ||
    h.kind === 'zipper' ||
    h.kind === 'spillway' ||
    h.kind === 'scoop'
  ) {
    return 'shutter';
  }
  if (
    h.kind === 'wall' ||
    h.kind === 'offset-walls' ||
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
  endCapA: THREE.Mesh;
  endCapB: THREE.Mesh;
  fillMat: THREE.MeshStandardMaterial;
  wireMat: THREE.LineBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  capMat: THREE.MeshStandardMaterial;
}

interface PooledPrism3D {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  wireMesh: THREE.LineSegments;
  fillMat: THREE.MeshStandardMaterial;
  wireMat: THREE.LineBasicMaterial;
}

interface PooledArc3D {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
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

  // V11 3D 시네마틱 타이틀 틸트 & 출격 줌-인 전환용 아레나 피벗/월드 그룹
  private arenaPivotGroup = new THREE.Group();
  private arenaWorldGroup = new THREE.Group();
  private bulkheadMeshes: THREE.Mesh[] = [];
  private floorBackingMesh: THREE.Mesh | null = null;
  private titlePointerX = 0;
  private titlePointerY = 0;
  private titleTiltBlend = 1;
  private launchTransElapsed = 1;
  private readonly launchTransDuration = 0.68;

  // 3D PBR 라이팅 리그 (암색 금속 음영 + 동적 플레이어/충격 반사광)
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private playerLight: THREE.PointLight | null = null;
  private impactLight: THREE.PointLight | null = null;
  private impactLightIntensity = 0;

  // 아레나 3D PBR 기계식 격벽 + 바닥 금속 패널 + 경고등 + 4모서리 파일런 + 진행도 레이저
  private arenaFrameGroup = new THREE.Group();
  private floorPanelTex: THREE.CanvasTexture | null = null;
  private floorPanelMat: THREE.MeshStandardMaterial | null = null;
  private bulkheadMetalMat: THREE.MeshStandardMaterial | null = null;
  private wallBeaconMats: THREE.MeshBasicMaterial[] = [];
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
  private readonly unitSawGeo: THREE.ExtrudeGeometry;
  private readonly unitSawEdges: THREE.EdgesGeometry;
  private readonly unitArcGeo = new THREE.RingGeometry(0.22, 0.96, 20, 1, 0, Math.PI * 0.22);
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
  private sawPool: PooledPrism3D[] = [];
  private sawCursor = 0;
  private arcPool: PooledArc3D[] = [];
  private arcCursor = 0;
  private cylPool: PooledCylinder3D[] = [];
  private cylCursor = 0;
  private ringPool: PooledRing3D[] = [];
  private ringCursor = 0;
  private diamondPool: PooledRing3D[] = [];
  private diamondCursor = 0;

  // 5종 플레이어 기체 3D 그룹 & 다이아제틱 링 / 히트박스 강조 / 사망·재조종·블랙박스 마커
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

  // 다이아제틱 쿨다운 호 / 스침 림 플래시 / 히트박스 강조 / 블랙박스 속도 벡터 / 사망·돌파 마커
  private diegeticArcLine: THREE.Line | null = null;
  private diegeticArcPos = new Float32Array(49 * 3);
  private diegeticArcAttr: THREE.BufferAttribute | null = null;
  private diegeticArcMat: THREE.LineBasicMaterial | null = null;
  private grazeFlashRing: THREE.LineLoop | null = null;
  private grazeFlashMat: THREE.LineBasicMaterial | null = null;
  private hitboxGrazeRing: THREE.LineLoop | null = null;
  private hitboxCrossLines: THREE.LineSegments | null = null;
  private velocityVectorLine: THREE.LineSegments | null = null;
  private velocityVectorPos = new Float32Array(6 * 3);
  private velocityVectorAttr: THREE.BufferAttribute | null = null;
  private deathMarkerGroup = new THREE.Group();
  private ghostGoalMarker: THREE.LineLoop | null = null;
  private touchAnchorRing: THREE.LineLoop | null = null;
  private touchCurrentRing: THREE.LineLoop | null = null;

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
  private readonly wallThickness = 12;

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

    // 12치 3D 원형 톱날 디스크 지오메트리 (Disc Room 스타일 직관적 톱날 실루엣)
    const sawShape = new THREE.Shape();
    const teeth = 12;
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? 1.0 : 0.74;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) sawShape.moveTo(sx, sy);
      else sawShape.lineTo(sx, sy);
    }
    sawShape.closePath();
    this.unitSawGeo = new THREE.ExtrudeGeometry(sawShape, {
      depth: 0.4,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.05,
      bevelSegments: 1,
    });
    this.unitSawGeo.center();
    this.unitSawEdges = new THREE.EdgesGeometry(this.unitSawGeo, 24);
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
    glRenderer.toneMappingExposure = 1.0;
    this.renderer = glRenderer;

    glRenderer.domElement.setAttribute('aria-label', '틈 3D 네온 격리 챔버');
    glRenderer.domElement.style.width = '100%';
    glRenderer.domElement.style.height = '100%';
    glRenderer.domElement.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(glRenderer.domElement);

    // V11 Linear HDR HalfFloatType + 5-Mip UnrealBloomPass 파이프라인
    // (배경/기체 스프라이트는 <=1.0으로 블룸 번짐 0%, 네온 림·순백 코어·스파크·그리드 파동만 HDR >1.05 선택 발광!)
    const dpr = this.computeResolution(this.viewW, this.viewH);
    const hdrTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(this.viewW * dpr)),
      Math.max(1, Math.round(this.viewH * dpr)),
      { type: THREE.HalfFloatType },
    );
    const composer = new EffectComposer(glRenderer, hdrTarget);
    composer.setPixelRatio(dpr);
    composer.setSize(this.viewW, this.viewH);
    const renderPass = new RenderPass(this.scene, this.camera);
    const bloomScale = this.isMobileViewport(this.viewW) ? 0.5 : 1.0;
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(64, Math.round(this.viewW * bloomScale)),
        Math.max(64, Math.round(this.viewH * bloomScale)),
      ),
      0.85, // strength: 섹터별 동적 보간 (0.78~0.92)
      0.32, // radius: 날카롭고 쫀득한 아케이드 네온 광휘
      1.05, // threshold: 진짜 HDR (>1.05) 광원만 선택적 발광!
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    this.composer = composer;
    this.bloomPass = bloomPass;

    // 3D PBR 라이팅 리그 조립 (정반사 백화 0% + 묵직한 암색 티타늄 음영)
    const cx = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const cy = -(ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2);
    this.hemiLight = new THREE.HemisphereLight(0x80d4ff, 0x050b16, 0.85);
    this.keyLight = new THREE.DirectionalLight(0xcbe8ff, 0.92);
    this.keyLight.position.set(cx - 560, cy + 540, 220);
    this.rimLight = new THREE.DirectionalLight(0x00deff, 0.72);
    this.rimLight.position.set(cx + 460, cy - 420, 190);
    this.playerLight = new THREE.PointLight(0x00dfff, 1.35, 210, 1.7);
    this.playerLight.position.set(cx, cy, 42);
    this.impactLight = new THREE.PointLight(0xff3655, 0, 320, 1.5);
    this.impactLight.position.set(cx, cy, 55);
    this.scene.add(this.hemiLight, this.keyLight, this.rimLight, this.playerLight, this.impactLight);

    // 씬 조립 (경기장 전체를 중심 피벗 그룹으로 묶어 타이틀 3D 틸트 & 출격 진입 트랜지션 지원)
    this.scene.add(this.backdrop3D.group);
    this.arenaPivotGroup.position.set(cx, cy, 0);
    this.arenaWorldGroup.position.set(-cx, -cy, 0);
    this.arenaPivotGroup.add(this.arenaWorldGroup);
    this.scene.add(this.arenaPivotGroup);

    this.arenaWorldGroup.add(this.springGrid3D.lineMesh);
    this.buildArenaEnergyFrame();
    this.arenaWorldGroup.add(this.arenaFrameGroup);
    this.arenaWorldGroup.add(this.hazardRoot);
    this.arenaWorldGroup.add(this.fx3D.group);
    await this.buildPlayer3D();
    this.arenaWorldGroup.add(this.playerRoot);
    this.arenaWorldGroup.add(this.deathMarkerGroup);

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

  private isMobileViewport(w: number): boolean {
    if (w <= 640) return true;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        return window.matchMedia('(pointer: coarse)').matches && w <= 900;
      } catch {
        return false;
      }
    }
    return false;
  }

  private computeResolution(w: number, h: number): number {
    const dpr = window.devicePixelRatio || 1;
    const mobile = this.isMobileViewport(w);
    const maxDpr = mobile ? 1.5 : 2;
    const pixelBudget = mobile ? 1_550_000 : 3_200_000;
    const budgetCap = Math.sqrt(pixelBudget / Math.max(1, w * h));
    return Math.max(1, Math.min(maxDpr, dpr, budgetCap));
  }

  /**
   * V11 심연 경기장 바닥 텍스처 (#030916 -> #071629, 극저명도 티타늄 패널)
   * SpringGrid3D와 장애물·기체가 가장 선명하게 떠오르도록 노이즈를 극소화했습니다.
   */
  private createFloorPanelTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 360);
    grad.addColorStop(0, '#071629');
    grad.addColorStop(0.68, '#040d1d');
    grad.addColorStop(1, '#020711');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // 극미세 산업 패널 솔기 (시선 분산 0%)
    const step = 128;
    ctx.strokeStyle = 'rgba(20, 80, 113, 0.14)';
    ctx.lineWidth = 1;
    for (let i = step; i < 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * V11 슬림 티타늄 격리 프레임 + 초선명 내부 HDR 네온 경계 + 4코너 에너지 노드:
   * - 외곽 구조 프레임을 6px로 슬림화해 경기장이 좁은 상자에 갇힌 느낌 해소
   * - 내부 발광 경계 HDR 1.9 + 코너 노드 HDR 2.7로 시선을 경기장 내부로 100% 집중!
   */
  private buildArenaEnergyFrame(): void {
    const { x, y, w, h } = ARENA_BOUNDS;
    const x0 = x;
    const x1 = x + w;
    const y0 = -y;
    const y1 = -(y + h);
    const wallH = 11;
    const frameW = 6.2;

    // 0. V11 심연 경기장 바닥 (#030916 -> #071629)
    this.floorPanelTex = this.createFloorPanelTexture();
    this.floorPanelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.floorPanelTex ?? undefined,
      metalness: 0.18,
      roughness: 0.9,
      emissive: 0x020814,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.94,
    });
    const floorBacking = new THREE.Mesh(new THREE.PlaneGeometry(w + 2, h + 2), this.floorPanelMat);
    floorBacking.position.set(x + w / 2, -(y + h / 2), -8);
    this.floorBackingMesh = floorBacking;
    this.arenaFrameGroup.add(floorBacking);

    // 0-B. 슬림 6px 암색 티타늄 외곽 프레임 (#102A40, 정반사 백화 0%)
    this.bulkheadMetalMat = new THREE.MeshStandardMaterial({
      color: 0x102a40,
      metalness: 0.45,
      roughness: 0.78,
      emissive: 0x040f1d,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.96,
    });
    const bulkheadSides: Array<[number, number, number, number]> = [
      [(x0 + x1) / 2, y0 + frameW / 2 + 1.2, w + frameW * 2 + 2.4, frameW],
      [(x0 + x1) / 2, y1 - frameW / 2 - 1.2, w + frameW * 2 + 2.4, frameW],
      [x0 - frameW / 2 - 1.2, (y0 + y1) / 2, frameW, h + 2.4],
      [x1 + frameW / 2 + 1.2, (y0 + y1) / 2, frameW, h + 2.4],
    ];
    this.bulkheadMeshes = [];
    for (const [bx, by, bw, bh] of bulkheadSides) {
      const m = new THREE.Mesh(this.unitBoxGeo, this.bulkheadMetalMat);
      m.position.set(bx, by, wallH * 0.42);
      m.scale.set(bw, bh, wallH);
      this.arenaFrameGroup.add(m);
      this.bulkheadMeshes.push(m);
    }

    // 슬림 경고등 노드 8기 (평상시 절제, 예고 시 앰버 HDR 1.4 / 충돌 시 크림슨 HDR 2.0)
    const beaconCoords: Array<[number, number, number, number]> = [
      [x0 + w * 0.25, y0 + frameW * 0.55 + 1, 18, 2.2],
      [x0 + w * 0.75, y0 + frameW * 0.55 + 1, 18, 2.2],
      [x0 + w * 0.25, y1 - frameW * 0.55 - 1, 18, 2.2],
      [x0 + w * 0.75, y1 - frameW * 0.55 - 1, 18, 2.2],
      [x0 - frameW * 0.55 - 1, y0 - h * 0.28, 2.2, 18],
      [x0 - frameW * 0.55 - 1, y0 - h * 0.72, 2.2, 18],
      [x1 + frameW * 0.55 + 1, y0 - h * 0.28, 2.2, 18],
      [x1 + frameW * 0.55 + 1, y0 - h * 0.72, 2.2, 18],
    ];
    for (const [bx, by, bw, bh] of beaconCoords) {
      const bMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x00deff).multiplyScalar(0.95),
        transparent: true,
        opacity: 0.72,
      });
      const bMesh = new THREE.Mesh(this.unitBoxGeo, bMat);
      bMesh.position.set(bx, by, wallH + 0.6);
      bMesh.scale.set(bw, bh, 1.6);
      this.arenaFrameGroup.add(bMesh);
      this.wallBeaconMats.push(bMat);
      this.bulkheadMeshes.push(bMesh);
    }

    // 1. 내측 극박 에너지 장벽 4면 (Z = 0..11)
    this.borderWallMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00deff),
      transparent: true,
      opacity: 0.1,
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
      m.scale.set(ww > 2 ? ww : 1.2, wh > 2 ? wh : 1.2, wallH);
      this.arenaFrameGroup.add(m);
    }

    // 2. 상·하 이중 HDR 네온 경계 레일 (Z = 0.5 & Z = 11, HDR 1.9로 면도날처럼 선명!)
    this.borderTopMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x00deff).multiplyScalar(1.95),
      transparent: true,
      opacity: 0.98,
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
    this.arenaFrameGroup.add(makeRectLoop(wallH, 1.0));

    // 3. 4코너 5px HDR 2.7 에너지 노드 파일런
    const corners: Array<[number, number]> = [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ];
    for (const [cx, cy] of corners) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x00deff).multiplyScalar(2.1),
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wireMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0xedffff).multiplyScalar(2.7),
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(this.unitOctGeo, mat);
      core.scale.set(2.4, 2.4, 6.2);
      const wire = new THREE.LineSegments(this.unitOctEdges, wireMat);
      wire.scale.set(2.9, 2.9, 7.2);

      const g = new THREE.Group();
      g.add(core, wire);
      g.position.set(cx, cy, 11.5);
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
      color: new THREE.Color(0x30f5cf).multiplyScalar(2.3),
      transparent: true,
      opacity: 0.96,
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
      this.arenaWorldGroup.add(gmMesh);
      this.phaseGhostMeshes.push({ mesh: gmMesh, mat: gm });
    }

    // 다이아제틱 기체 쿨다운/충전 아크 (상태창 없이 기체 주변에서 능력 게이지 즉시 판독!)
    const arcGeo = new THREE.BufferGeometry();
    this.diegeticArcAttr = new THREE.BufferAttribute(this.diegeticArcPos, 3);
    this.diegeticArcAttr.setUsage(THREE.DynamicDrawUsage);
    arcGeo.setAttribute('position', this.diegeticArcAttr);
    arcGeo.setDrawRange(0, 0);
    this.diegeticArcMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(DESIGN_TOKENS.playerEnergy).multiplyScalar(1.7),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.diegeticArcLine = new THREE.Line(arcGeo, this.diegeticArcMat);
    this.diegeticArcLine.position.z = 10.6;
    this.diegeticArcLine.frustumCulled = false;
    this.diegeticArcLine.visible = false;
    this.playerRoot.add(this.diegeticArcLine);

    // 근접 회피(그레이즈) 순간 기체 외곽 림 플래시 링
    this.grazeFlashMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(DESIGN_TOKENS.safeZone).multiplyScalar(2.1),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.grazeFlashRing = new THREE.LineLoop(this.unitCircleGeo, this.grazeFlashMat);
    this.grazeFlashRing.position.z = 13.5;
    this.grazeFlashRing.visible = false;
    this.playerRoot.add(this.grazeFlashRing);

    // 설정: 판정 코어·그레이즈 반경 강조(emphasizeHitbox)
    const hbRingMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x70ffe8).multiplyScalar(1.55),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.hitboxGrazeRing = new THREE.LineLoop(this.unitCircleGeo, hbRingMat);
    this.hitboxGrazeRing.position.z = 15.2;
    this.hitboxGrazeRing.renderOrder = 21;
    this.hitboxGrazeRing.visible = false;
    this.playerRoot.add(this.hitboxGrazeRing);

    const crossPts = [
      new THREE.Vector3(-11, 0, 0),
      new THREE.Vector3(-4.2, 0, 0),
      new THREE.Vector3(4.2, 0, 0),
      new THREE.Vector3(11, 0, 0),
      new THREE.Vector3(0, -11, 0),
      new THREE.Vector3(0, -4.2, 0),
      new THREE.Vector3(0, 4.2, 0),
      new THREE.Vector3(0, 11, 0),
    ];
    const hbCrossMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xffffff).multiplyScalar(1.85),
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    this.hitboxCrossLines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(crossPts),
      hbCrossMat,
    );
    this.hitboxCrossLines.position.z = 16.2;
    this.hitboxCrossLines.renderOrder = 22;
    this.hitboxCrossLines.visible = false;
    this.playerRoot.add(this.hitboxCrossLines);

    // 블랙박스 속도 벡터 3D 화살표
    const vecGeo = new THREE.BufferGeometry();
    this.velocityVectorAttr = new THREE.BufferAttribute(this.velocityVectorPos, 3);
    this.velocityVectorAttr.setUsage(THREE.DynamicDrawUsage);
    vecGeo.setAttribute('position', this.velocityVectorAttr);
    const vecMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x38e8ff).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
    });
    this.velocityVectorLine = new THREE.LineSegments(vecGeo, vecMat);
    this.velocityVectorLine.position.z = 16.4;
    this.velocityVectorLine.renderOrder = 22;
    this.velocityVectorLine.frustumCulled = false;
    this.velocityVectorLine.visible = false;
    this.playerRoot.add(this.velocityVectorLine);

    // 사망 충돌 지점 3D 크로스헤어 마커 (결과 화면 / 블랙박스 종료 프레임에서 충돌 위치 명확히 표시!)
    const deathRingMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(DESIGN_TOKENS.activeDanger).multiplyScalar(2.1),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const deathInnerMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xffffff).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const dOuter = new THREE.LineLoop(this.unitCircleGeo, deathRingMat);
    dOuter.scale.setScalar(16);
    const dInner = new THREE.LineLoop(this.unitCircleGeo, deathInnerMat);
    dInner.scale.setScalar(6.5);
    const dCrossPts = [
      new THREE.Vector3(-22, 0, 0),
      new THREE.Vector3(-8, 0, 0),
      new THREE.Vector3(8, 0, 0),
      new THREE.Vector3(22, 0, 0),
      new THREE.Vector3(0, -22, 0),
      new THREE.Vector3(0, -8, 0),
      new THREE.Vector3(0, 8, 0),
      new THREE.Vector3(0, 22, 0),
      new THREE.Vector3(-12, -12, 0),
      new THREE.Vector3(12, 12, 0),
      new THREE.Vector3(-12, 12, 0),
      new THREE.Vector3(12, -12, 0),
    ];
    const dCross = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(dCrossPts),
      deathInnerMat,
    );
    dOuter.renderOrder = 24;
    dInner.renderOrder = 25;
    dCross.renderOrder = 25;
    this.deathMarkerGroup.add(dOuter, dInner, dCross);
    this.deathMarkerGroup.visible = false;

    // 사망 1초 전 재조종 목표(기존 피격 지점) 다이아몬드 마커
    const goalMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(DESIGN_TOKENS.bestGold).multiplyScalar(1.95),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.ghostGoalMarker = new THREE.LineLoop(this.unitDiamondGeo, goalMat);
    this.ghostGoalMarker.renderOrder = 21;
    this.ghostGoalMarker.visible = false;
    this.arenaWorldGroup.add(this.ghostGoalMarker);

    // 모바일 1-핑거 터치 드래그 실시간 시각 피드백 링 (경기장 안·밖 어디서나 부드럽게 표시)
    const touchAnchorMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x00deff).multiplyScalar(1.25),
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const touchCurMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xf1ffff).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.touchAnchorRing = new THREE.LineLoop(this.unitCircleGeo, touchAnchorMat);
    this.touchAnchorRing.scale.setScalar(18);
    this.touchAnchorRing.position.z = 17;
    this.touchAnchorRing.renderOrder = 23;
    this.touchAnchorRing.visible = false;
    this.touchCurrentRing = new THREE.LineLoop(this.unitCircleGeo, touchCurMat);
    this.touchCurrentRing.scale.setScalar(10);
    this.touchCurrentRing.position.z = 17.2;
    this.touchCurrentRing.renderOrder = 24;
    this.touchCurrentRing.visible = false;
    this.arenaWorldGroup.add(this.touchAnchorRing, this.touchCurrentRing);
  }

  // ==================== Zero-GC 3D 풀 관리 ====================

  private beginPoolFrame(): void {
    this.boxCursor = 0;
    this.octCursor = 0;
    this.coneCursor = 0;
    this.icoCursor = 0;
    this.sawCursor = 0;
    this.arcCursor = 0;
    this.cylCursor = 0;
    this.ringCursor = 0;
    this.diamondCursor = 0;
  }

  private endPoolFrame(): void {
    for (let i = this.boxCursor; i < this.boxPool.length; i++) this.boxPool[i].group.visible = false;
    for (let i = this.octCursor; i < this.octPool.length; i++) this.octPool[i].group.visible = false;
    for (let i = this.coneCursor; i < this.conePool.length; i++) this.conePool[i].group.visible = false;
    for (let i = this.icoCursor; i < this.icoPool.length; i++) this.icoPool[i].group.visible = false;
    for (let i = this.sawCursor; i < this.sawPool.length; i++) this.sawPool[i].group.visible = false;
    for (let i = this.arcCursor; i < this.arcPool.length; i++) this.arcPool[i].mesh.visible = false;
    for (let i = this.cylCursor; i < this.cylPool.length; i++) this.cylPool[i].group.visible = false;
    for (let i = this.ringCursor; i < this.ringPool.length; i++) this.ringPool[i].loop.visible = false;
    for (let i = this.diamondCursor; i < this.diamondPool.length; i++) this.diamondPool[i].loop.visible = false;
  }

  private acquireBox(): PooledBox3D {
    if (this.boxCursor < this.boxPool.length) {
      const item = this.boxPool[this.boxCursor++];
      item.group.visible = true;
      item.endCapA.visible = false;
      item.endCapB.visible = false;
      return item;
    }
    const fillMat = new THREE.MeshStandardMaterial({
      color: 0x222e3e,
      metalness: 0.42,
      roughness: 0.68,
      emissive: 0x22050d,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x35465b,
      metalness: 0.48,
      roughness: 0.64,
      emissive: 0x2b0812,
      emissiveIntensity: 0.26,
      transparent: true,
      opacity: 0.96,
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
    const endCapA = new THREE.Mesh(this.unitBoxGeo, capMat);
    const endCapB = new THREE.Mesh(this.unitBoxGeo, capMat);
    endCapA.visible = false;
    endCapB.visible = false;
    const group = new THREE.Group();
    group.add(fillMesh, wireMesh, coreBar, endCapA, endCapB);
    this.hazardRoot.add(group);
    const item: PooledBox3D = {
      group,
      fillMesh,
      wireMesh,
      coreBar,
      endCapA,
      endCapB,
      fillMat,
      wireMat,
      coreMat,
      capMat,
    };
    this.boxPool.push(item);
    this.boxCursor++;
    return item;
  }

  private acquirePrism(kind: 'oct' | 'cone' | 'ico' | 'saw'): PooledPrism3D {
    const pool =
      kind === 'oct'
        ? this.octPool
        : kind === 'cone'
          ? this.conePool
          : kind === 'ico'
            ? this.icoPool
            : this.sawPool;
    const cursor =
      kind === 'oct'
        ? this.octCursor
        : kind === 'cone'
          ? this.coneCursor
          : kind === 'ico'
            ? this.icoCursor
            : this.sawCursor;
    if (cursor < pool.length) {
      const item = pool[cursor];
      if (kind === 'oct') this.octCursor++;
      else if (kind === 'cone') this.coneCursor++;
      else if (kind === 'ico') this.icoCursor++;
      else this.sawCursor++;
      item.group.visible = true;
      return item;
    }
    const geo =
      kind === 'oct'
        ? this.unitOctGeo
        : kind === 'cone'
          ? this.unitConeGeo
          : kind === 'ico'
            ? this.unitIcoGeo
            : this.unitSawGeo;
    const eGeo =
      kind === 'oct'
        ? this.unitOctEdges
        : kind === 'cone'
          ? this.unitConeEdges
          : kind === 'ico'
            ? this.unitIcoEdges
            : this.unitSawEdges;
    const fillMat = new THREE.MeshStandardMaterial({
      color: 0x3b1824,
      metalness: 0.44,
      roughness: 0.62,
      emissive: 0x450818,
      emissiveIntensity: 0.38,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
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
    else if (kind === 'ico') this.icoCursor++;
    else this.sawCursor++;
    return item;
  }

  private acquireArc(): PooledArc3D {
    if (this.arcCursor < this.arcPool.length) {
      const item = this.arcPool[this.arcCursor++];
      item.mesh.visible = true;
      return item;
    }
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff3655,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.unitArcGeo, mat);
    this.hazardRoot.add(mesh);
    const item: PooledArc3D = { mesh, mat };
    this.arcPool.push(item);
    this.arcCursor++;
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

  /**
   * 타이틀 화면에서 포인터 이동에 따른 미세 3D 시차(±1.5°)를 반영합니다.
   */
  setTitlePointer(nx: number, ny: number): void {
    this.titlePointerX = Math.max(-1, Math.min(1, nx));
    this.titlePointerY = Math.max(-1, Math.min(1, ny));
    this.backdrop3D.setPointerParallax(this.titlePointerX, this.titlePointerY);
  }

  /**
   * 타이틀 로비에서 선택된 기체의 시그니처 컬러를 3D 중앙 포털 에너지 광원에 동기화합니다.
   */
  setTitleChassisColor(hex: string | number): void {
    this.backdrop3D.setChassisAccent(hex);
  }

  /**
   * 출격 시 타이틀의 3D 틸트 구도에서 인게임 정면 카메라로 680ms 동안 빨려 들어가듯 정렬합니다.
   */
  triggerLaunchTransition(): void {
    this.launchTransElapsed = 0;
    const cx = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const cy = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
    this.springGrid3D.applyImpulse(cx, cy, 240, 110, -180, DESIGN_TOKENS.playerEnergy, 1.25);
    this.fx3D.spawnRing(cx, cy, 14, 210, DESIGN_TOKENS.playerEnergy, 0.48, 8);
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
        // V11 AAA 시네마틱 타이틀: 우측 70vw / 49vh 균열 중심에 3D 홀로그램 시연 스테이지 배치
        const availH = Math.max(180, this.viewH * 0.78);
        const availW = Math.max(180, this.viewW * 0.48);
        this.worldScale = Math.min(availW / framedW, availH / framedH);
        screenCenterX = this.viewW * 0.7;
        screenCenterY = this.viewH * 0.49;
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
      // 모바일 세로 인게임 최적화: 경기장은 상단 HUD 바로 아래 95%+ 폭으로 극대화하고,
      // 상단 여백 낭비 없이 위쪽에 안정적으로 밀착해 하단에 넓은 엄지 컨트롤 패드 존 확보!
      const topReserve = Math.min(86, Math.max(58, this.viewH * 0.072));
      const bottomReserve = Math.min(220, Math.max(150, this.viewH * 0.21));
      const sidePad = Math.max(4, Math.min(14, this.viewW * 0.012));
      const availW = Math.max(80, this.viewW - sidePad * 2);
      const availH = Math.max(80, this.viewH - topReserve - bottomReserve);
      this.worldScale = Math.min(availW / framedW, availH / framedH);
      const actualFrameH = framedH * this.worldScale;
      const slackY = Math.max(0, availH - actualFrameH);
      screenCenterX = this.viewW / 2;
      screenCenterY = topReserve + actualFrameH / 2 + Math.min(18, slackY * 0.14);
    } else {
      // V11 인게임: 초슬림 부유형 HUD(44px) 덕분에 경기장 화면 높이를 84~88vh로 시원하게 확보!
      const topReserve = this.viewH < 500 ? 60 : Math.min(82, Math.max(64, this.viewH * 0.072));
      const bottomReserve = this.viewH < 500 ? 10 : Math.min(28, Math.max(16, this.viewH * 0.024));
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

    // Z=-400 배경 평면을 현재 카메라의 실제 가시 화면에 1:1 정확히 피팅 (외곽 네온 아키텍처 100% 노출!)
    const bgDepth = this.camDistance + 400;
    const bgVisH = 2 * bgDepth * Math.tan(fovRad / 2);
    const bgVisW = bgVisH * this.camera.aspect;
    const bgShiftX = (offX / Math.max(1, this.viewW)) * bgVisW;
    const bgShiftY = -(offY / Math.max(1, this.viewH)) * bgVisH;
    this.backdrop3D.setViewportFit(bgVisW, bgVisH, bgShiftX, bgShiftY);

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
      const bloomScale = this.isMobileViewport(nextW) ? 0.5 : 1.0;
      this.bloomPass?.setSize(
        Math.max(64, Math.round(nextW * bloomScale)),
        Math.max(64, Math.round(nextH * bloomScale)),
      );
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
    this.impactLightIntensity = 0;
    if (this.deathMarkerGroup) this.deathMarkerGroup.visible = false;
    if (this.ghostGoalMarker) this.ghostGoalMarker.visible = false;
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
    const sparkMul = settings.flashScale <= 0.05 ? 0.4 : low ? 0.45 : 1.0;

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
            Math.max(4, Math.round(14 * sparkMul)),
            grazeColor,
            245,
            0.18,
            3.1,
          );
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 8, 44, grazeColor, 0.28, 8);
          this.springGrid3D.applyImpulse(frame.player.x, frame.player.y, 108, 88, -140, grazeColor, 1.25);
          this.grazeRimFlash = 1.0;
          this.triggerImpactLight(frame.player.x, frame.player.y, grazeColor, 4.2);
          break;
        }
        case 'activate':
          if (!low) {
            this.fx3D.spawnSparks(px, py, Math.max(4, Math.round(12 * sparkMul)), palette.lethalRim, 155, 0.28, 8, 2.5);
            this.springGrid3D.applyImpulse(px, py, 118, 65, -115, palette.lethalRim, 0.92);
            this.triggerImpactLight(px, py, palette.lethalRim, 2.6);
          }
          break;
        case 'skill_cast': {
          const isNova = frame.player.chassis === 'nova';
          const castColor = isNova ? DESIGN_TOKENS.specialViolet : skin.primary;
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            Math.max(10, Math.round(48 * sparkMul)),
            castColor,
            265,
            0.46,
            10,
            3.0,
          );
          // V11 오버드라이브 시차 120ms 이중 충격파 링 (Astra 3-2 D)
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 10, isNova ? 124 : 72, castColor, 0.44, 8, 0);
          if (isNova) {
            this.fx3D.spawnRing(frame.player.x, frame.player.y, 12, 138, DESIGN_TOKENS.playerCore, 0.48, 8.5, 0.12);
            this.fx3D.spawnBurstSphere(frame.player.x, frame.player.y, 10, 96, castColor, 0.44);
          }
          this.springGrid3D.applyImpulse(
            frame.player.x,
            frame.player.y,
            isNova ? 220 : 140,
            isNova ? 155 : 105,
            isNova ? -235 : -150,
            castColor,
            1.4,
          );
          this.triggerImpactLight(frame.player.x, frame.player.y, castColor, 5.2);
          break;
        }
        case 'skill_ward_block':
          this.fx3D.spawnSparks(px, py, Math.max(8, Math.round(28 * sparkMul)), palette.safeBeacon, 215, 0.34, 10, 2.8);
          this.fx3D.spawnRing(px, py, 6, 48, palette.safeBeacon, 0.28, 8);
          this.springGrid3D.applyImpulse(px, py, 95, 90, -135, palette.safeBeacon, 1.05);
          break;
        case 'phase_pass':
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            Math.max(8, Math.round(32 * sparkMul)),
            DESIGN_TOKENS.specialViolet,
            225,
            0.38,
            10,
            2.9,
          );
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 8, 58, DESIGN_TOKENS.specialViolet, 0.32, 8);
          this.springGrid3D.applyImpulse(
            frame.player.x,
            frame.player.y,
            125,
            105,
            -160,
            DESIGN_TOKENS.specialViolet,
            1.15,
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
            Math.max(14, Math.round(56 * sparkMul)),
            skin.primary,
            280,
            0.48,
            10,
            3.0,
          );
          this.fx3D.spawnBurstSphere(frame.player.x, frame.player.y, 8, 88, skin.primary, 0.4);
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 8, 98, 0xffffff, 0.34, 9);
          this.springGrid3D.applyImpulse(frame.player.x, frame.player.y, 195, 155, -225, skin.primary, 1.45);
          if (!settings.reducedMotion && settings.flashScale > 0.05) {
            this.triggerShake(3.6 * settings.shakeScale, 0.16);
          }
          this.triggerImpactLight(frame.player.x, frame.player.y, skin.primary, 6.0);
          break;
        case 'sector_advance': {
          this.sectorPulse = 1.0;
          this.milestonePulse = 1.0;
          this.milestoneColor = palette.envAccent;
          const cx = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
          const cy = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
          this.springGrid3D.applyImpulse(cx, cy, 320, 150, -240, palette.envAccent, 1.45);
          this.fx3D.spawnRing(cx, cy, 20, 275, palette.envAccent, 0.62, 6);
          break;
        }
        case 'death':
          // V11 GW3 폭발: 고속 벡터 파편 + 순백 코어 파편 + 충격파 링 + Z축 깊은 중력 함몰
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            Math.max(18, Math.round(52 * sparkMul)),
            palette.lethalRim,
            345,
            0.52,
            10,
            3.2,
          );
          this.fx3D.spawnSparks(
            frame.player.x,
            frame.player.y,
            Math.max(10, Math.round(32 * sparkMul)),
            0xffffff,
            260,
            0.38,
            12,
            3.5,
          );
          this.fx3D.spawnBurstSphere(frame.player.x, frame.player.y, 6, 130, palette.lethalRim, 0.44);
          this.fx3D.spawnRing(frame.player.x, frame.player.y, 6, 156, 0xffffff, 0.38, 9);
          this.springGrid3D.applyImpulse(
            frame.player.x,
            frame.player.y,
            260,
            195,
            -310,
            palette.lethalRim,
            1.55,
          );
          if (!settings.reducedMotion && settings.flashScale > 0.05) {
            this.triggerShake(5.2 * settings.shakeScale, 0.2);
          }
          this.triggerImpactLight(frame.player.x, frame.player.y, palette.lethalRim, 7.6);
          break;
      }
    }
  }

  private triggerImpactLight(x: number, y: number, hex: number, intensity: number): void {
    if (!this.impactLight) return;
    this.impactLight.position.set(x, -y, 56);
    this.impactLight.color.setHex(hex);
    this.impactLightIntensity = Math.max(this.impactLightIntensity, intensity);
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
    if (this.impactLightIntensity > 0) {
      this.impactLightIntensity = Math.max(0, this.impactLightIntensity - dt * 16);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer <= 0) this.shakeMagnitude = 0;
    }
    if (this.launchTransElapsed < this.launchTransDuration) {
      this.launchTransElapsed = Math.min(this.launchTransDuration, this.launchTransElapsed + dt);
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

    // 1. V11 섹터별 Linear HDR UnrealBloomPass 3단계 정밀 튜닝 (배경/기체 번짐 0%!)
    if (this.bloomPass) {
      const pulseBoost = this.milestonePulse * 0.18;
      let strength = palette.bloomStrength + pulseBoost;
      let radius = palette.bloomRadius;
      let threshold = palette.bloomThreshold;
      if (settings.flashScale <= 0.05) {
        strength = palette.bloomStrength * 0.35;
        radius = palette.bloomRadius * 0.72;
        threshold = palette.bloomThreshold + 0.14;
      } else if (settings.flashScale <= 0.65) {
        strength = palette.bloomStrength * 0.65 + pulseBoost * 0.45;
        radius = palette.bloomRadius * 0.86;
        threshold = palette.bloomThreshold + 0.05;
      }
      if (settings.reducedMotion) {
        strength = Math.min(strength, palette.bloomStrength * 0.42);
        radius = Math.min(radius, 0.26);
        threshold = Math.max(threshold, 1.15);
      }
      this.bloomPass.strength = strength;
      this.bloomPass.radius = radius;
      this.bloomPass.threshold = threshold;
    }

    // 1-B. 3D PBR 라이팅 리그 섹터 & 동적 반사광 동기화
    const envColor = frame.chronoActive ? DESIGN_TOKENS.bestGold : palette.envAccent;
    if (this.hemiLight) {
      this.hemiLight.color.setHex(envColor).lerp(new THREE.Color(0xc8e8ff), 0.35);
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(envColor);
    }
    if (this.impactLight) {
      const flashMul = settings.flashScale <= 0.05 ? 0.2 : settings.flashScale <= 0.65 ? 0.6 : 1.0;
      this.impactLight.intensity = this.impactLightIntensity * flashMul;
    }

    // 2. V12 모바일-퍼스트 타이틀 로비 vs 격납고/인게임 3D 무대 전환
    const isTitleLobby = Boolean(opts.isTitleShowcase) && !this.hangarSplitOpen;
    this.arenaPivotGroup.visible = !isTitleLobby;

    const launchT =
      this.launchTransElapsed < this.launchTransDuration
        ? 1 - Math.pow(1 - this.launchTransElapsed / this.launchTransDuration, 3)
        : 1;
    const chamberCenterX = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
    const chamberCenterY = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;

    if (isTitleLobby) {
      // 타이틀 로비에서는 네모 격자판을 끄고 4K 중앙 에너지 포털 백드롭만 초경량 60fps 렌더!
      this.camera.position.set(chamberCenterX, -chamberCenterY, this.camDistance);
      this.camera.lookAt(chamberCenterX, -chamberCenterY, 0);
      this.camera.updateMatrixWorld();
      this.backdrop3D.update(
        this.visualClock,
        opts.snapEffects ? frame.sector : this.targetSector,
        false,
        Math.max(this.sectorPulse, this.milestonePulse),
        settings.reducedMotion,
        true,
      );
      this.composer.render();
      return;
    }

    const introScale = settings.reducedMotion ? 1 : 0.94 + 0.06 * launchT;
    this.arenaPivotGroup.position.set(chamberCenterX, -chamberCenterY, 0);
    this.arenaPivotGroup.rotation.set(0, 0, 0);
    this.arenaPivotGroup.scale.setScalar(introScale);

    for (let i = 0; i < this.bulkheadMeshes.length; i++) {
      this.bulkheadMeshes[i].visible = true;
    }
    if (this.floorPanelMat) {
      this.floorPanelMat.opacity = 0.94;
    }

    const normPx = (frame.player.x - chamberCenterX) / (ARENA_BOUNDS.w / 2);
    const normPy = (frame.player.y - chamberCenterY) / (ARENA_BOUNDS.h / 2);
    const tiltAmt = settings.reducedMotion || this.isMobileViewport(this.viewW) ? 0 : 12;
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

    // 3. V12 인게임 2.5D 백드롭 (외부 심도 감광)
    const pulseAmt = Math.max(this.sectorPulse, this.milestonePulse);
    this.backdrop3D.update(
      this.visualClock,
      opts.snapEffects ? frame.sector : this.targetSector,
      frame.chronoActive,
      pulseAmt,
      settings.reducedMotion,
      false,
    );

    // 4. 기체 이동 항적을 Z축 3D 물리 탄성 그리드(33×41)에 주입 & 버퍼 동기화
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
      frame.chronoActive ? DESIGN_TOKENS.bestGold : palette.envGrid,
      frame.chronoActive ? DESIGN_TOKENS.bestGold : palette.envGridMajor,
      0.32,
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
    if (this.ghostGoalMarker) {
      if (opts.ghostTrail && opts.ghostTrail.length >= 2) {
        const endPt = opts.ghostTrail[opts.ghostTrail.length - 1];
        this.ghostGoalMarker.visible = true;
        this.ghostGoalMarker.position.set(endPt.x, -endPt.y, 12);
        this.ghostGoalMarker.rotation.set(0, 0, this.visualClock * 2.4);
        this.ghostGoalMarker.scale.setScalar(10 + Math.sin(this.visualClock * 7) * 2);
      } else {
        this.ghostGoalMarker.visible = false;
      }
    }

    if (this.playerLight) {
      this.playerLight.position.set(hullX, -hullY, 44);
      this.playerLight.color.setHex(frame.chronoActive ? DESIGN_TOKENS.bestGold : skin.primary);
      this.playerLight.intensity = frame.outcome === 'alive' ? 1.65 : 0.35;
    }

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

    // 7-B. 모바일 터치 드래그 실시간 시각 피드백 링
    if (this.touchAnchorRing && this.touchCurrentRing) {
      const po = opts.pointerOverlay;
      if (po?.active && po.isTouch && frame.outcome === 'alive') {
        this.touchAnchorRing.visible = true;
        this.touchAnchorRing.position.set(po.anchor.x, -po.anchor.y, 17);
        this.touchCurrentRing.visible = true;
        this.touchCurrentRing.position.set(po.current.x, -po.current.y, 17.2);
      } else {
        this.touchAnchorRing.visible = false;
        this.touchCurrentRing.visible = false;
      }
    }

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
    const boost = 1.85 + Math.max(this.sectorPulse, this.milestonePulse) * 0.75;
    this.borderTopMat?.color.setHex(borderHex).multiplyScalar(boost);
    this.borderWallMat?.color.setHex(borderHex);
    if (this.bulkheadMetalMat) {
      this.bulkheadMetalMat.color.setHex(palette.envChamberEdge);
      this.bulkheadMetalMat.emissive.setHex(borderHex).multiplyScalar(0.14);
    }
    if (this.floorPanelMat) {
      this.floorPanelMat.emissive.setHex(palette.envChamber).multiplyScalar(0.45);
    }

    const beaconHex =
      frame.outcome === 'hit'
        ? palette.lethalRim
        : hasWarning
          ? palette.warnCore
          : borderHex;
    const beaconPulse = hasWarning ? 0.72 + 0.28 * Math.sin(this.visualClock * 16) : 0.78;
    for (let i = 0; i < this.wallBeaconMats.length; i++) {
      const bm = this.wallBeaconMats[i];
      bm.color.setHex(beaconHex).multiplyScalar(hasWarning ? 1.65 : 1.12);
      bm.opacity = beaconPulse;
    }

    const pylonHex =
      frame.outcome === 'hit'
        ? palette.lethalRim
        : hasWarning
          ? palette.warnCore
          : borderHex;
    for (let i = 0; i < this.cornerPylons.length; i++) {
      const p = this.cornerPylons[i];
      p.group.rotation.z = this.visualClock * (i % 2 === 0 ? 1.2 : -1.2);
      p.mat.color.setHex(pylonHex).multiplyScalar(1.22);
      p.wireMat.color.setHex(pylonHex).lerp(new THREE.Color(0xffffff), 0.32).multiplyScalar(1.58);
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

  // ==================== 62종 장애물 3D PBR 메탈·와이어프레임·플라즈마 렌더 ====================

  private renderRetiring3D(h: HazardView, palette: ThemePalette, alphaMul: number): void {
    const a = (h.opacity ?? 1) * alphaMul;
    if (a < 0.02 || h.w <= 0.5 || h.h <= 0.5) return;
    const cat = classifyHazard(h);
    if (cat === 'beam') {
      // 광선 해제 잔선 (#60748A 슬레이트 잔광, Bloom 비대상으로 활성 광선과 즉시 구별)
      const cyl = this.acquireCylinder();
      const horiz = h.w >= h.h;
      const len = horiz ? h.w : h.h;
      const thick = Math.max(1.0, (horiz ? h.h : h.w) * 0.24 * a);
      cyl.group.position.set(h.x, -h.y, 9);
      cyl.group.rotation.set(0, 0, horiz ? -h.angle + Math.PI / 2 : -h.angle);
      cyl.coreMesh.scale.set(thick * 0.25, len, thick * 0.25);
      cyl.outerMesh.scale.set(thick * 0.65, len, thick * 0.65);
      cyl.coreMat.color.setHex(palette.retiringSlate).multiplyScalar(0.85);
      cyl.coreMat.opacity = a * 0.52;
      cyl.outerMat.color.setHex(palette.retiringSlate).multiplyScalar(0.55);
      cyl.outerMat.opacity = a * 0.28;
      return;
    }
    const box = this.acquireBox();
    box.group.position.set(h.x, -h.y, 4);
    box.group.rotation.set(0, 0, -h.angle);
    box.fillMesh.scale.set(h.w, h.h, 5);
    box.wireMesh.scale.set(h.w, h.h, 5);
    box.coreBar.visible = false;
    box.fillMat.color.setHex(0x111a29);
    box.fillMat.emissive.setHex(palette.retiringSlate);
    box.fillMat.emissiveIntensity = 0.14;
    box.fillMat.opacity = a * 0.18;
    box.wireMat.color.setHex(palette.retiringSlate).multiplyScalar(0.75);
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

    if (cat === 'rotor_saw') {
      const r = Math.max(6, Math.min(h.w, h.h) * 0.54);
      const ring = this.acquireLoop('circle');
      ring.loop.position.set(h.x, -h.y, 10);
      ring.loop.rotation.set(0, 0, worldSeconds * 5);
      ring.loop.scale.setScalar(r * (0.72 + 0.32 * ramp));
      ring.mat.color.setHex(palette.warnCore).multiplyScalar(1.45 + ramp * 0.3);
      ring.mat.opacity = (0.55 + 0.4 * ramp) * alpha;
      return;
    }

    // 공통 3D 앰버 예고 와이어프레임 (HDR 1.25~1.65 엣지 + 극저명도 채움 -> 활성 위험과 0.1초 구분!)
    const riseH = cat === 'floor_hatch' ? 4 + ramp * 9 : 5 + ramp * 12;
    const box = this.acquireBox();
    box.group.position.set(h.x, -h.y, riseH / 2);
    box.group.rotation.set(0, 0, -h.angle);
    box.fillMesh.scale.set(h.w, h.h, riseH);
    box.wireMesh.scale.set(h.w, h.h, riseH);
    box.fillMat.color.setHex(0x281604);
    box.fillMat.emissive.setHex(0x1f0f00);
    box.fillMat.emissiveIntensity = 0.22;
    box.fillMat.metalness = 0.42;
    box.fillMat.roughness = 0.65;
    box.fillMat.opacity = (0.16 + 0.2 * ramp) * alpha;
    box.wireMat.color.setHex(palette.warnCore).multiplyScalar(1.28 + ramp * 0.48);
    box.wireMat.opacity = (0.66 + 0.34 * ramp) * alpha;

    // 내부 수축/충전 카운트다운 코어
    const charge = 0.18 + 0.78 * ramp;
    box.coreBar.visible = true;
    box.coreBar.position.set(0, 0, 0);
    box.coreBar.scale.set(h.w * charge, h.h * charge, Math.max(1.0, riseH * 0.14));
    box.coreMat.color.setHex(palette.warnCore).multiplyScalar(0.68);
    box.coreMat.opacity = (0.16 + 0.24 * ramp) * alpha;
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
    // V11.1 3단 루미넌스: 선명한 다크 건메탈 몸체 + 고채도 위험 림(HDR 2.65~3.2) + 순백 핫 코어(HDR 3.2~3.8)
    const rimBoost = isKiller ? 3.4 : 2.75;
    const mainHex = isKiller ? 0xffffff : palette.lethalRim;
    const isColorblindAmber = palette.lethalCore === 0xff8a00;
    const bodyWallHex = isColorblindAmber ? 0x342310 : 0x1b2940;
    const bodyPistonHex = isColorblindAmber ? 0x3a2713 : 0x22334c;
    const bodyShutterHex = isColorblindAmber ? 0x301f0f : 0x18253b;
    const bodyRotorHex = isColorblindAmber ? 0x362412 : 0x202f4d;
    const bodySawHex = isColorblindAmber ? 0x3a2815 : 0x25324a;
    const bodyHatchHex = isColorblindAmber ? 0x2a1605 : 0x0b1222;
    const bodyShardHex = isColorblindAmber ? 0x381e09 : 0x222e4f;
    const bodyEmissiveHex = isColorblindAmber ? 0x3d1c03 : 0x380619;

    if (cat === 'beam') {
      // 1. 조준 광선: 순백 플라즈마 코어(HDR 3.6) + 고채도 외광(HDR 2.2) + 양단 터릿 발사기
      const cyl = this.acquireCylinder();
      const horiz = h.w >= h.h;
      const len = horiz ? h.w : h.h;
      const thick = Math.max(2.6, (horiz ? h.h : h.w) * 0.56);
      cyl.group.position.set(h.x, -h.y, 10);
      cyl.group.rotation.set(0, 0, horiz ? -h.angle + Math.PI / 2 : -h.angle);
      cyl.coreMesh.scale.set(thick * 0.26, len, thick * 0.26);
      cyl.outerMesh.scale.set(thick * 0.78, len, thick * 0.78);
      cyl.coreMat.color.setHex(palette.lethalHot).multiplyScalar(3.6);
      cyl.coreMat.opacity = alpha;
      cyl.outerMat.color.setHex(palette.lethalRim).multiplyScalar(2.25);
      cyl.outerMat.opacity = 0.54 * alpha;

      if (h.anchorPoint) {
        const oct = this.acquirePrism('oct');
        oct.group.position.set(h.anchorPoint.x, -h.anchorPoint.y, 12);
        oct.group.rotation.set(this.visualClock * 4, this.visualClock * 3, 0);
        oct.group.scale.setScalar(8.5);
        oct.fillMat.color.setHex(0x271124);
        oct.fillMat.emissive.setHex(palette.lethalRim);
        oct.fillMat.emissiveIntensity = 0.32;
        oct.fillMat.opacity = 0.94 * alpha;
        oct.wireMat.color.setHex(palette.lethalHot).multiplyScalar(2.8);
        oct.wireMat.opacity = alpha;
      }
      return;
    }

    if (cat === 'shard_downpour' || cat === 'shard_lance') {
      // 2. 소나기 / 에너지 창: 암색 코어 + 강렬한 위험 림(HDR 2.6) 4면 스피어 (진행 방향 즉각 판독!)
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
      cone.group.scale.set(L * 0.56, T * 0.64, T * 0.64);
      cone.fillMat.color.setHex(bodyShardHex);
      cone.fillMat.emissive.setHex(palette.lethalRim);
      cone.fillMat.emissiveIntensity = 0.28;
      cone.fillMat.opacity = 0.94 * alpha;
      cone.wireMat.color.setHex(isKiller ? 0xffffff : palette.lethalRim).multiplyScalar(2.7);
      cone.wireMat.opacity = alpha;

      if (!low && Math.random() < 0.22) {
        this.fx3D.spawnSparks(h.x, h.y, 1, palette.lethalRim, 60, 0.18, 10, 2.7);
      }
      return;
    }

    if (cat === 'shard_orb') {
      // 3. 탄막 에너지 코어: 암색 프리즘 + 순백 핫 엣지(HDR 3.1)
      const oct = this.acquirePrism('oct');
      const r = Math.max(4, Math.min(h.w, h.h) * 0.56);
      oct.group.position.set(h.x, -h.y, 11);
      oct.group.rotation.set(this.visualClock * 5.2, this.visualClock * 4.1, 0);
      oct.group.scale.setScalar(r);
      oct.fillMat.color.setHex(bodyShardHex);
      oct.fillMat.emissive.setHex(palette.lethalRim);
      oct.fillMat.emissiveIntensity = 0.34;
      oct.fillMat.opacity = 0.92 * alpha;
      oct.wireMat.color.setHex(palette.lethalHot).multiplyScalar(2.9);
      oct.wireMat.opacity = alpha;
      return;
    }

    if (cat === 'drone') {
      // 4. 추적 드론: 암색 헌터 다면체 + 순백 렌즈 엣지(HDR 3.0)
      const r = Math.max(6, Math.min(h.w, h.h) * 0.56);
      const ico = this.acquirePrism('ico');
      ico.group.position.set(h.x, -h.y, 12);
      ico.group.rotation.set(this.visualClock * 3.2, this.visualClock * 4.5, 0);
      ico.group.scale.setScalar(r);
      ico.fillMat.color.setHex(bodyShardHex);
      ico.fillMat.emissive.setHex(palette.lethalRim);
      ico.fillMat.emissiveIntensity = 0.32;
      ico.fillMat.opacity = 0.94 * alpha;
      ico.wireMat.color.setHex(palette.lethalHot).multiplyScalar(2.95);
      ico.wireMat.opacity = alpha;
      return;
    }

    if (cat === 'rotor_saw') {
      // 5. 원형 톱날: 암색 금속 12치 톱날(#1A2232) + 고휘도 적색 림(HDR 2.6) + 순백 중심 링(HDR 3.2)
      const r = Math.max(6, Math.min(h.w, h.h) * 0.54);
      const saw = this.acquirePrism('saw');
      saw.group.position.set(h.x, -h.y, 11);
      saw.group.rotation.set(0, 0, -h.angle - this.visualClock * 11);
      saw.group.scale.set(r, r, 11);
      saw.fillMat.color.setHex(bodySawHex);
      saw.fillMat.emissive.setHex(palette.lethalRim);
      saw.fillMat.emissiveIntensity = 0.22;
      saw.fillMat.metalness = 0.5;
      saw.fillMat.roughness = 0.66;
      saw.fillMat.opacity = 0.96 * alpha;
      saw.wireMat.color.setHex(mainHex).multiplyScalar(2.65);
      saw.wireMat.opacity = alpha;

      const ring = this.acquireLoop('circle');
      ring.loop.position.set(h.x, -h.y, 13.5);
      ring.loop.rotation.set(0, 0, -this.visualClock * 8);
      ring.loop.scale.setScalar(r * 0.4);
      ring.mat.color.setHex(palette.lethalHot).multiplyScalar(3.2);
      ring.mat.opacity = 0.94 * alpha;
      return;
    }

    if (cat === 'floor_hatch') {
      // 6. 체커판 바닥 해치: 깊은 심연 패널(#080E19) + 강렬한 개방부 위험 림(HDR 2.4) + 상승 방전 웨이브
      const pulse = 0.88 + 0.12 * Math.sin(this.visualClock * 16);
      const fieldH = 20 * pulse;
      const box = this.acquireBox();
      box.group.position.set(h.x, -h.y, fieldH / 2);
      box.group.rotation.set(0, 0, -h.angle);
      box.fillMesh.scale.set(h.w, h.h, fieldH);
      box.wireMesh.scale.set(h.w, h.h, fieldH);
      box.fillMat.color.setHex(bodyHatchHex);
      box.fillMat.emissive.setHex(palette.lethalRim);
      box.fillMat.emissiveIntensity = 0.18;
      box.fillMat.metalness = 0.38;
      box.fillMat.roughness = 0.6;
      box.fillMat.opacity = 0.56 * alpha;
      box.wireMat.color.setHex(mainHex).multiplyScalar(rimBoost);
      box.wireMat.opacity = 0.98 * alpha;

      const riseT = (this.visualClock * 1.9 + (h.x + h.y) * 0.01) % 1;
      box.coreBar.visible = true;
      box.coreBar.position.set(0, 0, -fieldH / 2 + riseT * fieldH);
      box.coreBar.scale.set(h.w * 0.9, h.h * 0.9, 1.3);
      box.coreMat.color.setHex(palette.lethalRim).multiplyScalar(1.95);
      box.coreMat.opacity = Math.sin(riseT * Math.PI) * 0.48 * alpha;
      return;
    }

    if (cat === 'rotor_blade' || cat === 'rotor_cord') {
      // 7. 회전날: 암색 블레이드(#162039) + 고채도 위험 림 + 순백 날끝·코어(HDR 3.2) + 짧은 원호 트레일
      const box = this.acquireBox();
      const bh = cat === 'rotor_cord' ? 9 : 14;
      box.group.position.set(h.x, -h.y, bh / 2 + 3);
      box.group.rotation.set(0, 0, -h.angle);
      box.fillMesh.scale.set(h.w, h.h, bh);
      box.wireMesh.scale.set(h.w, h.h, bh);
      box.fillMat.color.setHex(bodyRotorHex);
      box.fillMat.emissive.setHex(bodyEmissiveHex);
      box.fillMat.emissiveIntensity = 0.2;
      box.fillMat.metalness = 0.48;
      box.fillMat.roughness = 0.68;
      box.fillMat.opacity = 0.94 * alpha;
      box.wireMat.color.setHex(mainHex).multiplyScalar(rimBoost);
      box.wireMat.opacity = alpha;

      const horiz = h.w >= h.h;
      const longLen = horiz ? h.w : h.h;
      const shortLen = horiz ? h.h : h.w;

      // 블레이드 중심 순백-로즈 플라즈마 코어
      box.coreBar.visible = true;
      box.coreBar.position.set(0, 0, bh * 0.25);
      box.coreBar.scale.set(
        horiz ? h.w * 0.96 : Math.max(2.2, h.w * 0.34),
        horiz ? Math.max(2.2, h.h * 0.34) : h.h * 0.96,
        bh * 0.44,
      );
      box.coreMat.color.setHex(palette.lethalRim).lerp(new THREE.Color(palette.lethalHot), 0.55).multiplyScalar(2.65);
      box.coreMat.opacity = 0.95 * alpha;

      // 날끝 강화 팁
      const tipLen = Math.min(10, longLen * 0.14);
      box.endCapA.visible = true;
      box.endCapB.visible = true;
      box.capMat.color.setHex(0x2b3b54);
      box.capMat.emissive.setHex(palette.lethalRim);
      box.capMat.emissiveIntensity = 0.35;
      box.capMat.opacity = 0.96 * alpha;
      if (horiz) {
        box.endCapA.position.set(-h.w / 2 + tipLen / 2, 0, 0);
        box.endCapB.position.set(h.w / 2 - tipLen / 2, 0, 0);
        box.endCapA.scale.set(tipLen, shortLen + 1.4, bh + 1.4);
        box.endCapB.scale.set(tipLen, shortLen + 1.4, bh + 1.4);
      } else {
        box.endCapA.position.set(0, -h.h / 2 + tipLen / 2, 0);
        box.endCapB.position.set(0, h.h / 2 - tipLen / 2, 0);
        box.endCapA.scale.set(shortLen + 1.4, tipLen, bh + 1.4);
        box.endCapB.scale.set(shortLen + 1.4, tipLen, bh + 1.4);
      }

      const useAnchor = h.kind === 'corner-sweep' || h.kind === 'echo-sweep';
      const hubX = useAnchor && h.anchorPoint ? h.anchorPoint.x : h.x;
      const hubY = useAnchor && h.anchorPoint ? h.anchorPoint.y : h.y;
      const hub = this.acquirePrism('oct');
      hub.group.position.set(hubX, -hubY, 13);
      hub.group.rotation.set(this.visualClock * 3.5, this.visualClock * 5, 0);
      hub.group.scale.setScalar(9.0);
      hub.fillMat.color.setHex(0x1f2d42);
      hub.fillMat.emissive.setHex(palette.lethalRim);
      hub.fillMat.emissiveIntensity = 0.3;
      hub.fillMat.opacity = 0.95 * alpha;
      hub.wireMat.color.setHex(palette.lethalHot).multiplyScalar(3.0);
      hub.wireMat.opacity = alpha;

      if (!low && longLen > 30) {
        const arc = this.acquireArc();
        const radius = Math.min(useAnchor ? longLen * 0.92 : longLen * 0.48, 92);
        arc.mesh.position.set(hubX, -hubY, 8.5);
        arc.mesh.rotation.set(0, 0, -h.angle - (horiz ? 0 : Math.PI / 2));
        arc.mesh.scale.set(radius, radius, 1);
        arc.mat.color.setHex(palette.lethalRim).multiplyScalar(1.35);
        arc.mat.opacity = 0.14 * alpha;
      }
      return;
    }

    // 8. 피스톤 / 셔터 / 이동 벽 / 강철 블록 (3단 루미넌스: 암색 금속 바디 + 고휘도 위험 림 + 순백 절단/충격 코어!)
    const isShield = cat === 'shield_cover';
    const isPistonRod = cat === 'piston_rod';
    const isPistonHead = cat === 'piston_head';
    const isShutter = cat === 'shutter';
    const isMovingWall = cat === 'moving_wall';
    const height3D =
      cat === 'shard_wave'
        ? 10
        : isShield
          ? 26
          : isPistonHead
            ? 24
            : isPistonRod
              ? 12
              : isMovingWall
                ? 20
                : 18;

    const box = this.acquireBox();
    box.group.position.set(h.x, -h.y, height3D / 2);
    box.group.rotation.set(0, 0, -h.angle);
    box.fillMesh.scale.set(h.w, h.h, height3D);
    box.wireMesh.scale.set(h.w, h.h, height3D);

    box.fillMat.color.setHex(
      isShield
        ? 0x093632
        : isPistonRod || isPistonHead
          ? bodyPistonHex
          : isShutter
            ? bodyShutterHex
            : bodyWallHex,
    );
    box.fillMat.emissive.setHex(isShield ? 0x062e28 : bodyEmissiveHex);
    box.fillMat.emissiveIntensity = isPistonRod ? 0.22 : isPistonHead ? 0.36 : 0.28;
    box.fillMat.metalness = 0.44;
    box.fillMat.roughness = 0.68;
    box.fillMat.opacity = (isShield ? 0.72 : 0.94) * alpha;

    box.wireMat.color
      .setHex(isShield ? DESIGN_TOKENS.safeZone : mainHex)
      .multiplyScalar(isPistonRod ? 2.1 : rimBoost);
    box.wireMat.opacity = alpha;

    // 활성 핵심부 순백-적색 코어 스트립 (임시 박스 느낌 0%!)
    const horiz = h.w >= h.h;
    box.coreBar.visible = true;
    box.coreBar.position.set(0, 0, height3D * 0.34);
    box.coreBar.scale.set(
      horiz ? Math.max(3, h.w - 6) : Math.max(2.2, Math.min(4.6, h.w * 0.28)),
      horiz ? Math.max(2.2, Math.min(4.6, h.h * 0.28)) : Math.max(3, h.h - 6),
      isPistonHead ? 4.4 : 2.8,
    );
    box.coreMat.color
      .setHex(isShield ? 0x70ffe8 : isPistonHead || isShutter ? palette.lethalHot : palette.lethalRim)
      .multiplyScalar(isPistonRod ? 1.85 : isPistonHead || isShutter ? 3.2 : 2.65);
    box.coreMat.opacity = (isPistonRod ? 0.72 : 0.94) * alpha;

    if (!isPistonRod && Math.max(h.w, h.h) >= 18) {
      const capThick = isShutter
        ? Math.min(8.5, Math.max(h.w, h.h) * 0.15)
        : Math.min(10, Math.max(h.w, h.h) * 0.13);
      box.endCapA.visible = true;
      box.endCapB.visible = true;
      box.capMat.color.setHex(isShutter ? 0x2f1524 : isPistonHead ? 0x35222c : 0x213248);
      box.capMat.emissive.setHex(isShield ? DESIGN_TOKENS.safeZone : palette.lethalRim);
      box.capMat.emissiveIntensity = isShutter || isPistonHead ? 0.34 : 0.2;
      box.capMat.opacity = 0.96 * alpha;

      if (horiz) {
        box.endCapA.position.set(-h.w / 2 + capThick / 2, 0, 0.7);
        box.endCapB.position.set(h.w / 2 - capThick / 2, 0, 0.7);
        box.endCapA.scale.set(capThick, h.h + 1.4, height3D + 1.8);
        box.endCapB.scale.set(capThick, h.h + 1.4, height3D + 1.8);
      } else {
        box.endCapA.position.set(0, -h.h / 2 + capThick / 2, 0.7);
        box.endCapB.position.set(0, h.h / 2 - capThick / 2, 0.7);
        box.endCapA.scale.set(h.w + 1.4, capThick, height3D + 1.8);
        box.endCapB.scale.set(h.w + 1.4, capThick, height3D + 1.8);
      }
    }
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
    showVectors?: boolean,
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
    if (hideOnHit) {
      this.deathMarkerGroup.visible = true;
      this.deathMarkerGroup.position.set(coreX, -coreY, 15.5);
      this.deathMarkerGroup.rotation.z = this.visualClock * 1.4;
      const pulse = 1 + 0.14 * Math.sin(this.visualClock * 10);
      this.deathMarkerGroup.scale.setScalar(pulse);
      return;
    }
    this.deathMarkerGroup.visible = false;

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
    // V11 기체 실루엣 보존: 스프라이트 자체는 <= 0.96으로 Bloom 번짐 0%, 순백 코어 & 별도 3D 오라만 HDR 발광!
    if (phaseFlashing) {
      this.shipMat.color.setHex(0xd8b4fe).multiplyScalar(1.35);
    } else if (skin.id !== 'default') {
      this.shipMat.color.setHex(skin.primary).lerp(new THREE.Color(0xffffff), 0.55).multiplyScalar(0.96);
    } else {
      this.shipMat.color.setHex(0xffffff).multiplyScalar(0.96);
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

    // 4. 근접 회피(그레이즈) 기체 외곽 림 플래시 링
    if (this.grazeFlashRing && this.grazeFlashMat) {
      if (this.grazeRimFlash > 0.02) {
        const inv = 1 - this.grazeRimFlash;
        this.grazeFlashRing.visible = true;
        this.grazeFlashRing.scale.setScalar(shipDia * (0.48 + inv * 0.42));
        this.grazeFlashMat.color
          .setHex(
            p.chassis === 'nova' && p.prismCharges >= 2
              ? DESIGN_TOKENS.specialViolet
              : DESIGN_TOKENS.safeZone,
          )
          .multiplyScalar(2.0);
        this.grazeFlashMat.opacity = this.grazeRimFlash * 0.92;
      } else {
        this.grazeFlashRing.visible = false;
      }
    }

    // 5. 설정: 판정 코어 & 그레이즈 반경 강조(emphasizeHitbox)
    if (this.hitboxGrazeRing && this.hitboxCrossLines) {
      const showHb = Boolean(settings.emphasizeHitbox);
      this.hitboxGrazeRing.visible = showHb;
      this.hitboxCrossLines.visible = showHb;
      if (showHb) {
        const grazeRad = p.coreRadius + (p.chassis === 'nova' ? 16 : 8);
        this.hitboxGrazeRing.scale.setScalar(grazeRad);
        this.hitboxCrossLines.rotation.z = this.visualClock * 0.8;
      }
    }

    // 6. 다이아제틱 기체 쿨다운 / 충전 원호 (상태창 없이 즉시 능력 상태 확인!)
    if (this.diegeticArcLine && this.diegeticArcAttr && this.diegeticArcMat) {
      const cdRem = p.passiveCooldownRemaining ?? p.skillCooldownRemaining;
      let ratio = 0;
      let arcColor: number = DESIGN_TOKENS.playerEnergy;
      let arcOpacity = 0.84;

      if (p.chassis === 'vanguard') {
        if (p.barriers === 0 && cdRem > 0) {
          ratio = Math.max(0.05, Math.min(1, 1 - cdRem / 1800));
          arcColor = DESIGN_TOKENS.playerEnergy;
        }
      } else if (p.chassis === 'phantom') {
        if (p.phaseCloakReady) {
          ratio = 1;
          arcColor = DESIGN_TOKENS.specialViolet;
          arcOpacity = 0.56;
        } else if (cdRem > 0) {
          ratio = Math.max(0.05, Math.min(1, 1 - cdRem / 650));
          arcColor = DESIGN_TOKENS.specialViolet;
        }
      } else if (p.chassis === 'oracle') {
        if (frame.chronoActive && passiveActiveTicks > 0) {
          ratio = Math.max(0.05, Math.min(1, passiveActiveTicks / 160));
          arcColor = DESIGN_TOKENS.bestGold;
          arcOpacity = 0.94;
        } else if (cdRem > 0) {
          ratio = Math.max(0.05, Math.min(1, 1 - cdRem / 750));
          arcColor = DESIGN_TOKENS.warnAmber;
          arcOpacity = 0.72;
        }
      } else if (p.chassis === 'bulwark') {
        if (p.maxBarriers > 0) {
          ratio = Math.max(0.05, Math.min(1, p.barriers / p.maxBarriers));
          arcColor = DESIGN_TOKENS.safeZone;
          arcOpacity = 0.58;
        }
      } else if (p.chassis === 'nova') {
        if (passiveActive && passiveActiveTicks > 0) {
          ratio = Math.max(0.05, Math.min(1, passiveActiveTicks / 65));
          arcColor = passiveActiveTicks <= 20 ? palette.warnCore : DESIGN_TOKENS.specialViolet;
          arcOpacity = 0.96;
        }
      }

      if (ratio > 0.01) {
        const segs = Math.max(2, Math.round(48 * ratio));
        const rad = shipDia * 0.58;
        for (let i = 0; i <= segs; i++) {
          const ang = Math.PI / 2 - (i / 48) * Math.PI * 2;
          this.diegeticArcPos[i * 3] = Math.cos(ang) * rad;
          this.diegeticArcPos[i * 3 + 1] = Math.sin(ang) * rad;
          this.diegeticArcPos[i * 3 + 2] = 0;
        }
        this.diegeticArcLine.geometry.setDrawRange(0, segs + 1);
        this.diegeticArcAttr.needsUpdate = true;
        this.diegeticArcMat.color.setHex(arcColor).multiplyScalar(1.65);
        this.diegeticArcMat.opacity = arcOpacity;
        this.diegeticArcLine.visible = true;
      } else {
        this.diegeticArcLine.visible = false;
      }
    }

    // 7. 블랙박스 속도 벡터 3D 화살표 (showVectors 토글 실제 반영!)
    if (this.velocityVectorLine && this.velocityVectorAttr) {
      if (showVectors && speedMag > 0.04) {
        const ux = p.vx / speedMag;
        const uy = -p.vy / speedMag;
        const len = Math.max(18, Math.min(48, 16 + speedMag * 7.5));
        const tx = ux * len;
        const ty = uy * len;
        const head = 6.5;
        const ang = Math.atan2(ty, tx);
        const h1x = tx - Math.cos(ang - 0.52) * head;
        const h1y = ty - Math.sin(ang - 0.52) * head;
        const h2x = tx - Math.cos(ang + 0.52) * head;
        const h2y = ty - Math.sin(ang + 0.52) * head;

        const arr = this.velocityVectorPos;
        arr[0] = 0; arr[1] = 0; arr[2] = 0;
        arr[3] = tx; arr[4] = ty; arr[5] = 0;
        arr[6] = tx; arr[7] = ty; arr[8] = 0;
        arr[9] = h1x; arr[10] = h1y; arr[11] = 0;
        arr[12] = tx; arr[13] = ty; arr[14] = 0;
        arr[15] = h2x; arr[16] = h2y; arr[17] = 0;
        this.velocityVectorAttr.needsUpdate = true;
        this.velocityVectorLine.visible = true;
      } else {
        this.velocityVectorLine.visible = false;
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
    this.unitSawGeo.dispose();
    this.unitSawEdges.dispose();
    this.unitArcGeo.dispose();
    this.unitCircleGeo.dispose();
    this.unitDiamondGeo.dispose();

    this.floorPanelTex?.dispose();
    this.floorPanelTex = null;
    this.floorPanelMat?.dispose();
    this.floorPanelMat = null;
    this.bulkheadMetalMat?.dispose();
    this.bulkheadMetalMat = null;
    for (const bm of this.wallBeaconMats) bm.dispose();
    this.wallBeaconMats = [];
    this.diegeticArcLine?.geometry.dispose();
    this.diegeticArcMat?.dispose();
    this.grazeFlashMat?.dispose();
    this.hitboxCrossLines?.geometry.dispose();
    this.velocityVectorLine?.geometry.dispose();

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
