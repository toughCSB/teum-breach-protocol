import type {
  ChassisId,
  DodgeVerb,
  GameMode,
  ReplayRecord,
  RunSummary,
} from '../contracts/sim';

export type BeaconPolicy = 'first3' | 'always' | 'off';

export interface TeumSettings {
  music: number;
  effects: number;
  ui: number;
  muted: boolean;
  touchSensitivity: number;
  mouseSensitivity: number;
  keyboardSpeed: number;
  shakeScale: number; // 0 | 0.5 | 1
  flashScale: number; // 0 | 0.5 | 1
  reducedMotion: boolean;
  colorblind: boolean;
  emphasizeHitbox: boolean;
  beaconPolicy: BeaconPolicy;
  pauseOnBlurCasual: boolean;
  photosensitivityAck: boolean;
}

export interface TrapTelemetry {
  encounters: number;
  survivals: number;
  deaths: number;
  drillStreak: number;
  drillMastered: boolean;
}

export interface LeaderboardEntry {
  id: string;
  rank: number;
  nickname: string;
  scoreMs: number;
  mode: GameMode;
  chassis: ChassisId;
  dailyKey?: string;
  grazeCount: number;
  createdAt: number;
  me?: boolean;
  verified?: boolean;
}

export interface PlayerProfile {
  nickname: string;
  selectedChassis: ChassisId;
  selectedMode: Exclude<GameMode, 'drill'>;
  selectedSkins: Record<ChassisId, string>;
  bestPureMs: number;
  bestDailyMs: Record<string, number>;
  bestByChassis: Record<ChassisId, number>;
  /** Highest survival time on each chassis across Tactical + Daily (used for mastery skin unlock) */
  masteryByChassis?: Record<ChassisId, number>;
  runsByChassis: Record<ChassisId, number>;
  totalRuns: number;
  totalGraze: number;
  recentOpeningVerbs: DodgeVerb[];
  codex: Record<string, TrapTelemetry>;
  unlockedAchievements: string[];
}

export interface AchievementDef {
  id: string;
  titleKo: string;
  descKo: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_blood', titleKo: '첫 균열 진입', descKo: '첫 출격 기록을 남기세요.' },
  { id: 'sector_2', titleKo: '앰버 용광로 돌파', descKo: '생존 시간 30.00초(섹터 02)에 도달하세요.' },
  { id: 'sector_3', titleKo: '싱귤래리티 목격자', descKo: '생존 시간 60.00초(복합 함정 구간)에 도달하세요.' },
  { id: 'sector_4', titleKo: '모노크롬 오버드라이브', descKo: '생존 시간 90.00초(섹터 04)에 도달하세요.' },
  { id: 'graze_hunter', titleKo: '칼날 위의 춤', descKo: '한 판에서 근접 회피(그레이즈) 15회 이상 달성하세요.' },
  { id: 'all_chassis', titleKo: '전 기체 파일럿', descKo: '5종의 기체로 각각 1회 이상 출격하세요.' },
  { id: 'codex_20', titleKo: '패턴 분석관', descKo: '택티컬 코덱스에 함정 20종 이상을 등록하세요.' },
  { id: 'codex_62', titleKo: '아카이브 마스터', descKo: '62종 모든 함정을 코덱스에 등록하세요.' },
  { id: 'drill_master', titleKo: '시뮬레이션 교관', descKo: '훈련장 5연속 생존 드릴을 1종 이상 마스터하세요.' },
  { id: 'rewind_redeem', titleKo: '인과율 수정', descKo: '사망 1초 전 분기 재조종(Rewind)으로 해당 함정을 돌파하세요.' },
];

const KEY_SETTINGS = 'teum.breach.settings.v2';
const KEY_SETTINGS_LEGACY_V1 = 'teum.breach.settings.v1';
const KEY_PROFILE = 'teum.breach.profile.v1';
const KEY_LOCAL_BOARDS = 'teum.breach.leaderboards.v1';
const KEY_BEST_REPLAY = 'teum.breach.bestReplay.v1';
const KEY_BEST_REPLAY_MAP = 'teum.breach.bestReplays.v2';

const VALID_CHASSIS_IDS: readonly ChassisId[] = [
  'vanguard',
  'phantom',
  'oracle',
  'bulwark',
  'nova',
];
const VALID_MODES: ReadonlyArray<Exclude<GameMode, 'drill'>> = ['tactical', 'pure', 'daily'];

function isValidChassis(v: unknown): v is ChassisId {
  return typeof v === 'string' && (VALID_CHASSIS_IDS as readonly string[]).includes(v);
}

function isValidMode(v: unknown): v is Exclude<GameMode, 'drill'> {
  return typeof v === 'string' && (VALID_MODES as readonly string[]).includes(v);
}

function safeNonNegNumber(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const DEFAULT_SETTINGS: TeumSettings = {
  music: 0.5,
  effects: 0.75,
  ui: 0.7,
  muted: false,
  touchSensitivity: 1.35,
  mouseSensitivity: 2.2,
  keyboardSpeed: 0.88,
  shakeScale: 1,
  flashScale: 1,
  reducedMotion: false,
  colorblind: false,
  emphasizeHitbox: false,
  beaconPolicy: 'first3',
  pauseOnBlurCasual: true,
  photosensitivityAck: false,
};

export const DEFAULT_PROFILE: PlayerProfile = {
  nickname: '파일럿',
  selectedChassis: 'vanguard',
  selectedMode: 'tactical',
  selectedSkins: {
    vanguard: 'default',
    phantom: 'default',
    oracle: 'default',
    bulwark: 'default',
    nova: 'default',
  },
  bestPureMs: 0,
  bestDailyMs: {},
  bestByChassis: {
    vanguard: 0,
    phantom: 0,
    oracle: 0,
    bulwark: 0,
    nova: 0,
  },
  masteryByChassis: {
    vanguard: 0,
    phantom: 0,
    oracle: 0,
    bulwark: 0,
    nova: 0,
  },
  runsByChassis: {
    vanguard: 0,
    phantom: 0,
    oracle: 0,
    bulwark: 0,
    nova: 0,
  },
  totalRuns: 0,
  totalGraze: 0,
  recentOpeningVerbs: [],
  codex: {},
  unlockedAchievements: [],
};

function readJson<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    return { ...fallback, ...(parsed as Partial<T>) };
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadSettings(): TeumSettings {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const baseFallback: TeumSettings = {
    ...DEFAULT_SETTINGS,
    reducedMotion: Boolean(prefersReduced),
  };
  let hasV2 = false;
  let legacyRawSpeed: number | undefined;
  try {
    if (typeof localStorage !== 'undefined') {
      hasV2 = localStorage.getItem(KEY_SETTINGS) !== null;
      if (!hasV2) {
        const rawV1 = localStorage.getItem(KEY_SETTINGS_LEGACY_V1);
        if (rawV1) {
          const parsedV1 = JSON.parse(rawV1) as Partial<TeumSettings>;
          if (
            parsedV1 &&
            typeof parsedV1 === 'object' &&
            typeof parsedV1.keyboardSpeed === 'number' &&
            Number.isFinite(parsedV1.keyboardSpeed)
          ) {
            legacyRawSpeed = parsedV1.keyboardSpeed;
          }
        }
      }
    }
  } catch {
    hasV2 = false;
  }

  let loaded: TeumSettings;
  if (hasV2) {
    loaded = readJson<TeumSettings>(KEY_SETTINGS, baseFallback);
  } else {
    const fromV1 = readJson<TeumSettings>(KEY_SETTINGS_LEGACY_V1, baseFallback);
    // Preserve custom user-configured v1 speeds (e.g. 0.65, 0.80, 0.95); only migrate untouched legacy 1.0 default -> 0.88
    const migratedSpeed =
      legacyRawSpeed !== undefined && Math.abs(legacyRawSpeed - 1.0) > 1e-6
        ? legacyRawSpeed
        : DEFAULT_SETTINGS.keyboardSpeed;
    loaded = {
      ...fromV1,
      keyboardSpeed: migratedSpeed,
    };
  }

  return {
    ...loaded,
    touchSensitivity: Math.max(0.6, Math.min(2.5, Number(loaded.touchSensitivity) || 1.35)),
    mouseSensitivity: Math.max(0.6, Math.min(4.0, Number(loaded.mouseSensitivity) || 2.2)),
    keyboardSpeed: Math.max(0.5, Math.min(1.0, Number(loaded.keyboardSpeed) || 0.88)),
  };
}

export function saveSettings(settings: TeumSettings): void {
  writeJson(KEY_SETTINGS, settings);
}

function sanitizeCodexMap(raw: unknown): Record<string, TrapTelemetry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, TrapTelemetry> = {};
  for (const [kind, item] of Object.entries(raw as Record<string, unknown>)) {
    if (!kind || !item || typeof item !== 'object' || Array.isArray(item)) continue;
    const t = item as Partial<TrapTelemetry>;
    clean[kind] = {
      encounters: safeNonNegNumber(t.encounters, 0),
      survivals: safeNonNegNumber(t.survivals, 0),
      deaths: safeNonNegNumber(t.deaths, 0),
      drillStreak: safeNonNegNumber(t.drillStreak, 0),
      drillMastered: Boolean(t.drillMastered),
    };
  }
  return clean;
}

export function loadProfile(): PlayerProfile {
  const p = readJson<PlayerProfile>(KEY_PROFILE, DEFAULT_PROFILE);
  const bestByChassis = { ...DEFAULT_PROFILE.bestByChassis };
  const masteryByChassis = { ...DEFAULT_PROFILE.masteryByChassis! };
  const runsByChassis = { ...DEFAULT_PROFILE.runsByChassis };
  const selectedSkins = { ...DEFAULT_PROFILE.selectedSkins };

  for (const ch of VALID_CHASSIS_IDS) {
    bestByChassis[ch] = safeNonNegNumber(p.bestByChassis?.[ch], 0);
    masteryByChassis[ch] = Math.max(
      bestByChassis[ch],
      safeNonNegNumber(p.masteryByChassis?.[ch], 0),
    );
    runsByChassis[ch] = safeNonNegNumber(p.runsByChassis?.[ch], 0);
    if (typeof p.selectedSkins?.[ch] === 'string') {
      selectedSkins[ch] = p.selectedSkins[ch];
    }
  }

  const bestDailyMs: Record<string, number> = {};
  if (p.bestDailyMs && typeof p.bestDailyMs === 'object' && !Array.isArray(p.bestDailyMs)) {
    for (const [k, v] of Object.entries(p.bestDailyMs)) {
      bestDailyMs[k] = safeNonNegNumber(v, 0);
    }
  }

  return {
    ...DEFAULT_PROFILE,
    ...p,
    nickname: typeof p.nickname === 'string' && p.nickname.trim() ? p.nickname.trim() : '파일럿',
    selectedChassis: isValidChassis(p.selectedChassis) ? p.selectedChassis : 'vanguard',
    selectedMode: isValidMode(p.selectedMode) ? p.selectedMode : 'tactical',
    bestPureMs: safeNonNegNumber(p.bestPureMs, 0),
    totalRuns: safeNonNegNumber(p.totalRuns, 0),
    totalGraze: safeNonNegNumber(p.totalGraze, 0),
    selectedSkins,
    bestByChassis,
    masteryByChassis,
    runsByChassis,
    bestDailyMs,
    codex: sanitizeCodexMap(p.codex),
    unlockedAchievements: Array.isArray(p.unlockedAchievements)
      ? p.unlockedAchievements.filter((a): a is string => typeof a === 'string')
      : [],
    recentOpeningVerbs: Array.isArray(p.recentOpeningVerbs)
      ? p.recentOpeningVerbs.filter((v): v is DodgeVerb => typeof v === 'string').slice(-2)
      : [],
  };
}

export function saveProfile(profile: PlayerProfile): void {
  writeJson(KEY_PROFILE, profile);
}

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function bestReplaySlotKey(opts: {
  mode: Exclude<GameMode, 'drill'>;
  chassis?: ChassisId;
  dailyKey?: string;
}): string {
  if (opts.mode === 'pure') return 'pure';
  if (opts.mode === 'daily') return `daily:${opts.dailyKey ?? getTodayKey()}`;
  return `tactical:${opts.chassis ?? 'vanguard'}`;
}

function saveScopedBestReplay(summary: RunSummary, replay: ReplayRecord): void {
  try {
    if (summary.mode === 'drill') return;
    const map = readJson<Record<string, ReplayRecord>>(KEY_BEST_REPLAY_MAP, {});
    const slot = bestReplaySlotKey({
      mode: summary.mode,
      chassis: summary.chassis,
      dailyKey: summary.dailyKey,
    });
    map[slot] = replay;
    writeJson(KEY_BEST_REPLAY_MAP, map);
    writeJson(KEY_BEST_REPLAY, replay);
  } catch {
    // Isolate storage failures from run completion
  }
}

export function recordRunIntoProfile(
  profile: PlayerProfile,
  summary: RunSummary,
  replay?: ReplayRecord,
  openingVerb?: DodgeVerb,
): {
  profile: PlayerProfile;
  newlyUnlocked: AchievementDef[];
  isNewPersonalBest: boolean;
  localEntryId?: string;
} {
  const next: PlayerProfile = {
    ...profile,
    bestByChassis: { ...profile.bestByChassis },
    masteryByChassis: { ...(profile.masteryByChassis ?? profile.bestByChassis) },
    runsByChassis: { ...profile.runsByChassis },
    bestDailyMs: { ...profile.bestDailyMs },
    codex: sanitizeCodexMap(profile.codex),
    unlockedAchievements: Array.isArray(profile.unlockedAchievements)
      ? profile.unlockedAchievements.filter((a): a is string => typeof a === 'string')
      : [],
    recentOpeningVerbs: Array.isArray(profile.recentOpeningVerbs)
      ? [...profile.recentOpeningVerbs]
      : [],
  };

  let isNewPersonalBest = false;
  let localEntryId: string | undefined;

  if (summary.practiceOnly) {
    // Rewind & Takeover practice runs never pollute ranked PBs or leaderboards.
    // Grant 'rewind_redeem' ONLY when the player survived past the original killer trap segment end!
    const newlyUnlocked: AchievementDef[] = [];
    if (
      summary.redeemedTargetSegment === true &&
      !next.unlockedAchievements.includes('rewind_redeem')
    ) {
      const def = ACHIEVEMENTS.find((a) => a.id === 'rewind_redeem');
      if (def) {
        next.unlockedAchievements.push('rewind_redeem');
        newlyUnlocked.push(def);
        saveProfile(next);
      }
    }
    return { profile: next, newlyUnlocked, isNewPersonalBest: false };
  }

  if (summary.outcome === 'interrupted') {
    return { profile: next, newlyUnlocked: [], isNewPersonalBest: false };
  }

  if (summary.mode === 'drill' && summary.drillKind) {
    const prev = next.codex[summary.drillKind] ?? {
      encounters: 0,
      survivals: 0,
      deaths: 0,
      drillStreak: 0,
      drillMastered: false,
    };
    const cleared = summary.outcome === 'cleared';
    const streak = cleared ? prev.drillStreak + 1 : 0;
    next.codex[summary.drillKind] = {
      encounters: prev.encounters + 1,
      survivals: prev.survivals + (cleared ? 1 : 0),
      deaths: prev.deaths + (summary.outcome === 'hit' ? 1 : 0),
      drillStreak: streak,
      drillMastered: prev.drillMastered || streak >= 5,
    };
  } else {
    next.totalRuns += 1;
    next.totalGraze += summary.grazeCount;
    next.runsByChassis[summary.chassis] = (next.runsByChassis[summary.chassis] ?? 0) + 1;

    if (openingVerb && summary.mode !== 'daily') {
      next.recentOpeningVerbs = [...next.recentOpeningVerbs.slice(-1), openingVerb];
    }

    if (summary.mode === 'pure') {
      if (summary.scoreMs > next.bestPureMs) {
        next.bestPureMs = summary.scoreMs;
        isNewPersonalBest = true;
      }
    } else if (summary.mode === 'daily') {
      const key = summary.dailyKey ?? getTodayKey();
      const prevBest = next.bestDailyMs[key] ?? 0;
      if (summary.scoreMs > prevBest) {
        next.bestDailyMs[key] = summary.scoreMs;
        isNewPersonalBest = true;
      }
      if (summary.scoreMs > (next.masteryByChassis?.[summary.chassis] ?? 0)) {
        next.masteryByChassis![summary.chassis] = summary.scoreMs;
      }
    } else {
      if (summary.scoreMs > next.bestByChassis[summary.chassis]) {
        next.bestByChassis[summary.chassis] = summary.scoreMs;
        isNewPersonalBest = true;
      }
      if (summary.scoreMs > (next.masteryByChassis?.[summary.chassis] ?? 0)) {
        next.masteryByChassis![summary.chassis] = summary.scoreMs;
      }
    }

    for (const kind of summary.encounteredKinds) {
      const prev = next.codex[kind] ?? {
        encounters: 0,
        survivals: 0,
        deaths: 0,
        drillStreak: 0,
        drillMastered: false,
      };
      const killedByThis = summary.outcome === 'hit' && summary.killerKind === kind;
      next.codex[kind] = {
        ...prev,
        encounters: prev.encounters + 1,
        survivals: prev.survivals + (killedByThis ? 0 : 1),
        deaths: prev.deaths + (killedByThis ? 1 : 0),
      };
    }

    if (isNewPersonalBest && replay) {
      saveScopedBestReplay(summary, replay);
    }
    localEntryId = appendLocalLeaderboardEntry(next.nickname, summary);
  }

  const newlyUnlocked = evaluateAchievements(next, summary);
  saveProfile(next);
  return { profile: next, newlyUnlocked, isNewPersonalBest, localEntryId };
}

export function unlockAchievementById(
  profile: PlayerProfile,
  id: string,
): { profile: PlayerProfile; unlocked?: AchievementDef } {
  if (profile.unlockedAchievements.includes(id)) return { profile };
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return { profile };
  const next: PlayerProfile = {
    ...profile,
    unlockedAchievements: [...profile.unlockedAchievements, id],
  };
  saveProfile(next);
  return { profile: next, unlocked: def };
}

function evaluateAchievements(profile: PlayerProfile, summary: RunSummary): AchievementDef[] {
  const earned: AchievementDef[] = [];
  const grant = (id: string) => {
    if (!profile.unlockedAchievements.includes(id)) {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) {
        profile.unlockedAchievements.push(id);
        earned.push(def);
      }
    }
  };

  if (profile.totalRuns >= 1) grant('first_blood');
  if (summary.mode !== 'drill' && summary.scoreMs >= 30_000) grant('sector_2');
  if (summary.mode !== 'drill' && summary.scoreMs >= 60_000) grant('sector_3');
  if (summary.mode !== 'drill' && summary.scoreMs >= 90_000) grant('sector_4');
  if (summary.grazeCount >= 15) grant('graze_hunter');

  const allChassisPlayed = VALID_CHASSIS_IDS.every((c) => (profile.runsByChassis[c] ?? 0) > 0);
  if (allChassisPlayed) grant('all_chassis');

  const seenCount = Object.keys(profile.codex).length;
  if (seenCount >= 20) grant('codex_20');
  if (seenCount >= 62) grant('codex_62');

  const anyDrillMastered = Object.values(profile.codex).some((c) => c.drillMastered);
  if (anyDrillMastered) grant('drill_master');

  return earned;
}

export function loadBestReplay(filter?: {
  mode: Exclude<GameMode, 'drill'>;
  chassis?: ChassisId;
  dailyKey?: string;
}): ReplayRecord | null {
  try {
    const rawMap = localStorage.getItem(KEY_BEST_REPLAY_MAP);
    if (rawMap) {
      const parsedMap = JSON.parse(rawMap) as Record<string, ReplayRecord>;
      if (parsedMap && typeof parsedMap === 'object' && !Array.isArray(parsedMap)) {
        if (filter) {
          const slot = bestReplaySlotKey(filter);
          if (parsedMap[slot]) return parsedMap[slot];
        } else {
          const values = Object.values(parsedMap);
          if (values.length > 0) return values[values.length - 1];
        }
      }
    }
    const rawLegacy = localStorage.getItem(KEY_BEST_REPLAY);
    if (!rawLegacy) return null;
    const legacy = JSON.parse(rawLegacy) as ReplayRecord;
    if (!filter) return legacy;
    if (legacy.mode !== filter.mode) return null;
    if (filter.mode === 'tactical' && filter.chassis && legacy.chassis !== filter.chassis) {
      return null;
    }
    if (filter.mode === 'daily' && filter.dailyKey && legacy.dailyKey !== filter.dailyKey) {
      return null;
    }
    return legacy;
  } catch {
    return null;
  }
}

function localPoolKey(
  row: Pick<LeaderboardEntry, 'mode' | 'nickname' | 'chassis' | 'dailyKey'>,
): string {
  if (row.mode === 'tactical') return `tactical::${row.chassis}::${row.nickname}`;
  if (row.mode === 'daily') return `daily::${row.dailyKey ?? ''}::${row.nickname}`;
  return `pure::${row.nickname}`;
}

export function rankLeaderboardEntries(
  entries: readonly LeaderboardEntry[],
  opts: {
    mode: Exclude<GameMode, 'drill'>;
    chassis?: ChassisId;
    dailyKey?: string;
    myNickname?: string;
  },
): LeaderboardEntry[] {
  const filtered = entries.filter((item) => {
    if (item.mode !== opts.mode) return false;
    if (opts.mode === 'tactical' && opts.chassis && item.chassis !== opts.chassis) return false;
    if (opts.mode === 'daily' && opts.dailyKey && item.dailyKey !== opts.dailyKey) return false;
    return true;
  });

  const bestMap = new Map<string, LeaderboardEntry>();
  for (const row of filtered) {
    const k = localPoolKey(row);
    const prev = bestMap.get(k);
    if (
      !prev ||
      row.scoreMs > prev.scoreMs ||
      (row.scoreMs === prev.scoreMs && row.createdAt < prev.createdAt)
    ) {
      bestMap.set(k, row);
    }
  }

  const sorted = [...bestMap.values()].sort(
    (a, b) => b.scoreMs - a.scoreMs || a.createdAt - b.createdAt,
  );

  let lastScore = -1;
  let lastRank = 0;
  return sorted.slice(0, 30).map((entry, idx) => {
    const rank = idx > 0 && entry.scoreMs === lastScore ? lastRank : idx + 1;
    lastScore = entry.scoreMs;
    lastRank = rank;
    return {
      ...entry,
      rank,
      me: opts.myNickname ? entry.nickname === opts.myNickname : entry.me,
    };
  });
}

function appendLocalLeaderboardEntry(nickname: string, summary: RunSummary): string | undefined {
  try {
    const list = loadLocalLeaderboardRaw();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    list.push({
      id,
      rank: 0,
      nickname: nickname || '파일럿',
      scoreMs: summary.scoreMs,
      mode: summary.mode,
      chassis: summary.chassis,
      dailyKey: summary.dailyKey,
      grazeCount: summary.grazeCount,
      createdAt: Date.now(),
      me: true,
      // Strictly false until server deterministically verifies the replay!
      verified: false,
    });

    const bestIds = new Set<string>();
    const bestMap = new Map<string, LeaderboardEntry>();
    for (const r of list) {
      const k = localPoolKey(r);
      const prev = bestMap.get(k);
      if (!prev || r.scoreMs > prev.scoreMs) bestMap.set(k, r);
    }
    for (const b of bestMap.values()) bestIds.add(b.id);
    const recent = list.slice(-200);
    const recentIds = new Set(recent.map((r) => r.id));
    const preserved = list.filter((r) => bestIds.has(r.id) && !recentIds.has(r.id));
    writeJson(KEY_LOCAL_BOARDS, [...preserved, ...recent]);
    return id;
  } catch {
    return undefined;
  }
}

function markLocalEntryVerified(localEntryId: string): void {
  const list = loadLocalLeaderboardRaw();
  let changed = false;
  for (const item of list) {
    if (item.id === localEntryId && !item.verified) {
      item.verified = true;
      changed = true;
    }
  }
  if (changed) {
    writeJson(KEY_LOCAL_BOARDS, list);
  }
}

function sanitizeLeaderboardRow(raw: unknown): LeaderboardEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<LeaderboardEntry>;
  if (!isValidMode(r.mode) || !isValidChassis(r.chassis)) return null;
  const scoreMs = safeNonNegNumber(r.scoreMs, -1);
  if (scoreMs < 0) return null;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `legacy-${Math.random().toString(36).slice(2, 8)}`,
    rank: safeNonNegNumber(r.rank, 0),
    nickname: typeof r.nickname === 'string' && r.nickname.trim() ? r.nickname.trim() : '파일럿',
    scoreMs,
    mode: r.mode,
    chassis: r.chassis,
    dailyKey: typeof r.dailyKey === 'string' ? r.dailyKey : undefined,
    grazeCount: safeNonNegNumber(r.grazeCount, 0),
    createdAt: safeNonNegNumber(r.createdAt, 0),
    me: Boolean(r.me),
    verified: Boolean(r.verified),
  };
}

function loadLocalLeaderboardRaw(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(KEY_LOCAL_BOARDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: LeaderboardEntry[] = [];
    for (const item of parsed) {
      const clean = sanitizeLeaderboardRow(item);
      if (clean) valid.push(clean);
    }
    return valid;
  } catch {
    return [];
  }
}

export async function submitVerifiedRun(
  nickname: string,
  replay: ReplayRecord,
  localEntryId?: string,
): Promise<{ verified: boolean; rank?: number; online: boolean; error?: string }> {
  try {
    const payload = JSON.stringify({ nickname, replay });
    if (payload.length > 500_000) {
      return { verified: false, online: false, error: '리플레이 크기 한도를 초과했습니다.' };
    }
    const res = await fetch('/api/runs/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      let errMsg: string | undefined;
      try {
        const errBody = (await res.json()) as { error?: string };
        errMsg = errBody.error;
      } catch {
        // Ignore parse error
      }
      return { verified: false, online: true, error: errMsg };
    }
    const data = (await res.json()) as { verified: boolean; rank?: number };
    if (data.verified && localEntryId) {
      markLocalEntryVerified(localEntryId);
    }
    return { verified: Boolean(data.verified), rank: data.rank, online: true };
  } catch {
    return { verified: false, online: false };
  }
}

export async function fetchLeaderboard(opts: {
  mode: Exclude<GameMode, 'drill'>;
  chassis?: ChassisId;
  dailyKey?: string;
  myNickname?: string;
}): Promise<{ rows: LeaderboardEntry[]; source: 'server' | 'local' }> {
  const params = new URLSearchParams({ mode: opts.mode });
  if (opts.chassis) params.set('chassis', opts.chassis);
  if (opts.dailyKey) params.set('dailyKey', opts.dailyKey);
  if (opts.myNickname) params.set('me', opts.myNickname);

  try {
    const res = await fetch(`/api/leaderboard?${params.toString()}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const data = (await res.json()) as { rows: LeaderboardEntry[] };
      if (Array.isArray(data.rows)) {
        return { rows: data.rows, source: 'server' };
      }
    }
  } catch {
    // Fallback to local board
  }

  const rows = rankLeaderboardEntries(loadLocalLeaderboardRaw(), opts);
  return { rows, source: 'local' };
}
