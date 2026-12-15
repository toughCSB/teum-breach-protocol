/**
 * Shared simulation, rendering, and replay contracts for TEUM : BREACH PROTOCOL.
 * Co-designed by Gemini (Main) & Codex Astra 6.3 (Sub) under ADR-01.
 *
 * Ownership rule:
 * - Existing exported type/field names must remain backwards-compatible for render/ui/audio consumers.
 * - Astra 6.3 owns `src/core/**` and `src/replay/**` implementations and may add optional/additional fields here if needed.
 */

export const ENGINE_VERSION = 'breach-03' as const;
export const LEGACY_VERSION = 'gap-29' as const;

export const LOGICAL_WIDTH = 360;
export const LOGICAL_HEIGHT = 640;

export const ARENA_BOUNDS = {
  x: 16,
  y: 60,
  w: 328,
  h: 404,
} as const;

export const PLAYER_START = {
  x: 180,
  y: 322,
} as const;

/** Fixed simulation tick duration: 10ms (100Hz) */
export const TICK_MS = 10;
export const TICK_SECONDS = 0.01;
/** Base player max speed in logical px/s */
export const BASE_PLAYER_SPEED = 520;

export type GameMode = 'tactical' | 'pure' | 'daily' | 'drill';

export type ChassisId = 'vanguard' | 'phantom' | 'oracle' | 'bulwark' | 'nova';

export type MaterialKind = 'HEAVY' | 'ENERGY' | 'FLOOR';

export type VisualArchetype =
  | 'crusher'
  | 'rotor'
  | 'beam'
  | 'drone'
  | 'shard'
  | 'hatch';

export type DodgeVerb =
  | 'gate'
  | 'bait'
  | 'thread'
  | 'cross'
  | 'beat'
  | 'follow'
  | 'shelter'
  | 'transfer'
  | 'expand'
  | 'pursuit'
  | 'skip'
  | 'unwind';

export type HazardPhase = 'warning' | 'active' | 'retiring';

export interface Vec2 {
  x: number;
  y: number;
}

export interface ChassisSpec {
  id: ChassisId;
  code: string;
  nameKo: string;
  verbKo: string;
  roleKo: string;
  accentHex: string;
  visualRadius: number;
  coreRadius: number;
  grazeBand: number;
  speedMultiplier: number;
  maxBarriers: number;
  passiveNameKo: string;
  passiveDescKo: string;
  activeNameKo: string;
  activeDescKo: string;
  cooldownTicks: number;
}

export interface TrapCatalogEntry {
  kind: string;
  number: string; // '01' .. '62'
  nameKo: string;
  verb: DodgeVerb;
  primaryMaterial: MaterialKind;
  primaryArchetype: VisualArchetype;
  isComposite: boolean;
  unlockStage: number; // 1 (0s), 2 (30s), 3 (60s)
  summaryKo: string;
}

/**
 * Quantized 100Hz pure-movement input frame (v2: no special keys or active buttons).
 * qx, qy in integer range [-127, 127]. Core normalizes with max(127, hypot(qx, qy)).
 */
export interface InputFrame {
  qx: number;
  qy: number;
  /** @deprecated Removed from v2 controls; ignored by simulation */
  focus?: boolean;
  /** @deprecated Removed from v2 controls; ignored by simulation */
  skillPressed?: boolean;
}

export interface RunConfig {
  version?: string;
  mode: GameMode;
  chassis: ChassisId;
  seed: number; // uint32
  /** For 'daily', YYYY-MM-DD key if applicable */
  dailyKey?: string;
  /** For 'drill', target trap kind and simulated start offset in seconds (0, 30, 60, etc.) */
  drillKind?: string;
  startSeconds?: number;
  /** Recent opening dodge verbs for casual non-daily opening variety */
  recentOpeningVerbs?: DodgeVerb[];
}

export interface HazardView {
  id: string;
  segmentIndex: number;
  kind: string;
  number: string;
  partRole: string;
  attackGroup: string;
  material: MaterialKind;
  archetype: VisualArchetype;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number; // radians
  style?: string;
  phase: HazardPhase;
  active: boolean;
  /** 0..1 warning ramp intensity */
  warningProgress: number;
  /** Remaining warning ratio 1..0 when in warning phase (for G2 countdown border) */
  countdownRatio: number;
  /** Phase-local progress 0..1 */
  progress: number;
  opacity: number;
  /** Sequence order index (1, 2, 3...) within multi-stage traps for G4 pips */
  stageOrder?: number;
  /** Optional physical anchor/emitter/hinge point in logical coords for G6 hardware rendering */
  anchorPoint?: Vec2;
  /** Optional unit motion/flow direction vector in logical coords for G1 hatch / G3 chevron */
  flowDir?: Vec2;
  /** True on the first active tick of this part (1-frame white-hot ignition flash) */
  justActivated?: boolean;
  /** Absolute world time (including the drill offset) for per-part telegraphs. */
  activeAtSeconds?: number;
  retireAtSeconds?: number;
}

export interface TelegraphHint {
  segmentIndex: number;
  kind: string;
  state: 'tracking' | 'locked' | 'expired';
  /** Safe pocket target when state === 'locked', or tracked player aim point when 'tracking' */
  point: Vec2;
  /** Optional next route waypoint when locked */
  nextPoint?: Vec2;
  /** Optional shelter shadow caster info (e.g. #23 blast-shelter emitter edge y and shields) */
  shelterSourceY?: number;
}

export interface PlayerView {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  facingAngle: number;
  chassis: ChassisId;
  visualRadius: number;
  coreRadius: number;
  grazeRadius: number;
  focusing: boolean;
  barriers: number;
  maxBarriers: number;
  invulnerableTicks: number;
  skillCooldownRemaining: number;
  skillCooldownTotal: number;
  skillActiveTicks: number;
  /** v2 automatic passive recharge remaining ticks */
  passiveCooldownRemaining?: number;
  /** v2 automatic passive recharge total ticks */
  passiveCooldownTotal?: number;
  /** v2 automatic passive active duration remaining ticks */
  passiveActiveTicks?: number;
  /** v2 Bulwark orbiting interceptor drone charges (0..2) */
  interceptorCharges?: number;
  interceptorMaxCharges?: number;
  /** v3 Phantom automatic ENERGY phase-cloak ready state & post-pass shimmer ticks */
  phaseCloakReady?: boolean;
  phaseFlashTicks?: number;
  /** v3 Bulwark 35-tick emergency escape grace after drone blocks FLOOR hazard */
  floorGraceTicks?: number;
  /** For Nova: 0..3 (or prismMaxCharges) graze charges */
  prismCharges: number;
  prismMaxCharges: number;
  /** For Phantom: preview landing point & whether blocked by HEAVY */
  blinkPreview?: { x: number; y: number; clampedByHeavy: boolean };
  /** For Bulwark: whether satellite ward is currently active */
  wardActive: boolean;
}

export type SimEventType =
  | 'warning'
  | 'countdown_tick'
  | 'activate'
  | 'retire'
  | 'graze'
  | 'wave_clear'
  | 'skill_cast'
  | 'skill_ward_block'
  | 'phase_pass'
  | 'barrier_break'
  | 'sector_advance'
  | 'drill_clear'
  | 'death';

export interface SimEvent {
  tick: number;
  seq: number;
  type: SimEventType;
  chassis?: ChassisId;
  kind?: string;
  hazardId?: string;
  material?: MaterialKind;
  archetype?: VisualArchetype;
  x?: number;
  y?: number;
  /** Graze pitch step 1..7 or sector number 1..4 */
  level?: number;
}

export type RunOutcome = 'alive' | 'hit' | 'cleared' | 'interrupted';

export interface FrameView {
  tick: number;
  /** Integer 5ms world units (2 per normal tick, 1 per chrono-slowed tick) */
  worldUnits: number;
  playerElapsedMs: number;
  /** Canonical survival score time in ms (5 * worldUnits) */
  worldElapsedMs: number;
  worldSeconds: number;
  /** Sector 1 (0-30s), 2 (30-60s), 3 (60-90s), 4 (90s+) */
  sector: number;
  /** 0..1 progress within current 30s sector for arena perimeter ring */
  sectorProgress: number;
  chronoActive: boolean;
  activeTrapKind: string | null;
  activeTrapNumber: string | null;
  activeTrapNameKo: string | null;
  isFirstEncounterInRun: boolean;
  player: PlayerView;
  hazards: HazardView[];
  hints: TelegraphHint[];
  impacts: HazardView[];
  outcome: RunOutcome;
  grazeCount: number;
  grazeChain: number;
  encounteredKinds: string[];
}

export interface RunSummary {
  /** A takeover is a practice run, never a ranked submission. */
  practiceOnly?: boolean;
  version: string;
  mode: GameMode;
  chassis: ChassisId;
  effectiveSeed: number;
  dailyKey?: string;
  drillKind?: string;
  startSeconds: number;
  ticks: number;
  worldUnits: number;
  /** Primary leaderboard metric: world survival time in ms */
  scoreMs: number;
  playerElapsedMs: number;
  maxSector: number;
  grazeCount: number;
  outcome: Exclude<RunOutcome, 'alive'>;
  killerKind: string | null;
  killerNumber: string | null;
  killerNameKo: string | null;
  killerPartRole: string | null;
  killerMaterial?: MaterialKind | null;
  killerArchetype?: VisualArchetype | null;
  /** True when a fork/takeover run survived past the segment that originally killed the player. */
  redeemedTargetSegment?: boolean;
  encounteredKinds: string[];
}

/** RLE-compressed input run for replay and server verification */
export interface ReplaySegment {
  /** Number of consecutive ticks with identical input (>= 1) */
  n: number;
  qx: number;
  qy: number;
  /** Bitmask: bit 0 = focus, bit 1 = skillPressed */
  flags: number;
}

export interface ReplayRecord {
  practiceOnly?: boolean;
  /** Detects damaged header/input data. Not proof of origin. */
  inputChecksum?: number;
  format: 'teum-replay-v1';
  engineVersion: string;
  mode: GameMode;
  chassis: ChassisId;
  effectiveSeed: number;
  dailyKey?: string;
  drillKind?: string;
  startSeconds: number;
  totalTicks: number;
  expectedScoreMs: number;
  expectedOutcome: Exclude<RunOutcome, 'alive'>;
  segments: ReplaySegment[];
}

export interface VerifyResult {
  valid: boolean;
  reason?: string;
  mismatchTick?: number;
  summary?: RunSummary;
}

export interface SimSession {
  readonly effectiveSeed: number;
  readonly config: RunConfig;
  step(input: InputFrame): { frame: FrameView; events: SimEvent[]; summary?: RunSummary };
  getFrame(): FrameView;
  interrupt(): RunSummary;
  getReplayRecord(): ReplayRecord;
  /** Clone deterministic state at current or checkpointed tick for scrubbing / Rewind & Takeover */
  forkAtTick(targetTick: number): {
    session: SimSession;
    /** Player positions from targetTick..end of original run for drawing failed ghost trajectory */
    ghostTrail: Vec2[];
  };
}
