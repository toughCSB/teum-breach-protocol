import type { ChassisId, MaterialKind } from '../contracts/sim';

/**
 * 「틈 : BREACH PROTOCOL」 V11 AAA 3단 루미넌스 공식 컬러 시스템
 *
 * - Abyss (심연 75%): #02030B ~ #030916
 * - Neon Rim (네온 림 20%): 섹터/위험 고채도 HDR 1.6~2.8
 * - White Core (순백 코어 5%): #F1FFFF / #FFF3ED HDR 3.0~4.8
 * - 상대 휘도 원칙: 외부 1 : 그리드 2 : 프레임 5 : 위험물 8 : 기체 12
 */
export const DESIGN_TOKENS = {
  bgVoid: 0x02040c,
  facilityMetal: 0x102a40,
  facilityDark: 0x091426,
  metalHighlight: 0x526b87,
  playerCore: 0xf1ffff,
  playerEnergy: 0x00dfff,
  safeZone: 0x30f5cf,
  warnAmber: 0xffb020,
  activeDanger: 0xff3655,
  activeDangerCoreSector: 0xff7438,
  activeHot: 0xfff3ed,
  retiringSlate: 0x60748a,
  specialViolet: 0xa66bff,
  bestGold: 0xffd66b,
} as const;

export interface ThemePalette {
  sector: number;
  envVoid: number;
  envChamber: number;
  envChamberEdge: number;
  envGrid: number;
  envGridMajor: number;
  envAccent: number;
  envCoreHot: number;
  envAccentCss: string;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  metalDark: number;
  metalMid: number;
  metalHighlight: number;
  /** 활성 위험 핵심 색 (기본: #FF3655, 색각 보조: #FF8A00 — 섹터 불변) */
  lethalCore: number;
  /** 활성 위험 3D 외곽 림 색 (코어 섹터에서는 #FF7438로 섹터 림과 분리) */
  lethalRim: number;
  lethalHot: number;
  lethalGlow: number;
  lethalCss: string;
  /** 위험 예고 핵심 색 (기본: #FFAE38, 색각 보조: #FFE066) */
  warnCore: number;
  warnHot: number;
  warnCss: string;
  retiringSlate: number;
  teleFill: number;
  teleHatch: number;
  teleGlyph: number;
  safeBeacon: number;
  safeBeaconCss: string;
  playerCore: number;
  playerCoreOutline: number;
  playerEnergy: number;
  specialViolet: number;
  bestGold: number;
  uiWarn: number;
}

export interface SectorTheme {
  id: number;
  envType: 'cryo' | 'forge' | 'voltaic' | 'core';
  nameEn: string;
  nameKo: string;
  shortNameKo: string;
  abyss: number;
  chamber: number;
  chamberTile: number;
  chamberEdge: number;
  grid: number;
  gridMajor: number;
  accent: number;
  coreHot: number;
  accentCss: string;
  ambientGlow: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}

export const SECTOR_THEMES: readonly SectorTheme[] = [
  {
    id: 1,
    envType: 'cryo',
    nameEn: 'CRYO FOUNDRY',
    nameKo: '섹터 01 · 크라이오 주조소',
    shortNameKo: '크라이오 주조소',
    abyss: 0x020711,
    chamber: 0x030916,
    chamberTile: 0x071629,
    chamberEdge: 0x102a40,
    grid: 0x145071,
    gridMajor: 0x268ab0,
    accent: 0x00deff,
    coreHot: 0xedffff,
    accentCss: '#00DEFF',
    ambientGlow: 0x0e3b5c,
    bloomStrength: 0.85,
    bloomRadius: 0.32,
    bloomThreshold: 1.05,
  },
  {
    id: 2,
    envType: 'forge',
    nameEn: 'AMBER FORGE',
    nameKo: '섹터 02 · 앰버 용광로',
    shortNameKo: '앰버 용광로',
    abyss: 0x100804,
    chamber: 0x120a06,
    chamberTile: 0x1b110b,
    chamberEdge: 0x3b2414,
    grid: 0x75411b,
    gridMajor: 0xb06528,
    accent: 0xff981f,
    coreHot: 0xfff3d7,
    accentCss: '#FF981F',
    ambientGlow: 0x5c2e0e,
    bloomStrength: 0.78,
    bloomRadius: 0.29,
    bloomThreshold: 1.1,
  },
  {
    id: 3,
    envType: 'voltaic',
    nameEn: 'HIGH-VOLTAGE PLANT',
    nameKo: '섹터 03 · 고전압 발전소',
    shortNameKo: '고전압 발전소',
    abyss: 0x070416,
    chamber: 0x080619,
    chamberTile: 0x100d2a,
    chamberEdge: 0x291c4a,
    grid: 0x442879,
    gridMajor: 0x7046bf,
    accent: 0xa66bff,
    coreHot: 0xf8efff,
    accentCss: '#A66BFF',
    ambientGlow: 0x3a206b,
    bloomStrength: 0.92,
    bloomRadius: 0.36,
    bloomThreshold: 1.08,
  },
  {
    id: 4,
    envType: 'core',
    nameEn: 'DEEP REACTOR CORE',
    nameKo: '섹터 04 · 코어 심층부',
    shortNameKo: '코어 심층부',
    abyss: 0x10030c,
    chamber: 0x11050d,
    chamberTile: 0x1c0a16,
    chamberEdge: 0x3e152c,
    grid: 0x75203f,
    gridMajor: 0xb23663,
    accent: 0xff286b,
    coreHot: 0xfff0f6,
    accentCss: '#FF286B',
    ambientGlow: 0x5c1430,
    bloomStrength: 0.86,
    bloomRadius: 0.34,
    bloomThreshold: 1.12,
  },
];

export interface ChassisSkin {
  id: string;
  nameKo: string;
  unlockMs: number;
  primary: number;
  secondary: number;
  trail: number;
  css: string;
}

/**
 * 기체별 도장 스킨 — 활성 위험 레드(#FF315E) 및 예고 앰버(#FFAE38) 대역과 충돌하지 않도록 유지.
 */
export const CHASSIS_SKINS: Record<ChassisId, readonly ChassisSkin[]> = {
  vanguard: [
    { id: 'default', nameKo: '표준 시안 블루', unlockMs: 0, primary: 0x00dfff, secondary: 0x165c9e, trail: 0x00dfff, css: '#00DFFF' },
    { id: 'cobalt', nameKo: '30초 · 코발트 가드', unlockMs: 30_000, primary: 0x60a5fa, secondary: 0x2563eb, trail: 0x60a5fa, css: '#60A5FA' },
    { id: 'arctic', nameKo: '60초 · 아크틱 실버', unlockMs: 60_000, primary: 0xe2f1ff, secondary: 0x7dd3fc, trail: 0xbae6fd, css: '#E2F1FF' },
    { id: 'auric', nameKo: '90초 · 골드 이지스', unlockMs: 90_000, primary: 0xffd66b, secondary: 0x00dfff, trail: 0xffe494, css: '#FFD66B' },
  ],
  phantom: [
    { id: 'default', nameKo: '표준 바이올렛', unlockMs: 0, primary: 0xa66bff, secondary: 0x5c2d9e, trail: 0xa66bff, css: '#A66BFF' },
    { id: 'nebula', nameKo: '30초 · 네뷸라 다트', unlockMs: 30_000, primary: 0x818cf8, secondary: 0x4338ca, trail: 0x818cf8, css: '#818CF8' },
    { id: 'teal', nameKo: '60초 · 고스트 시안', unlockMs: 60_000, primary: 0x30f5cf, secondary: 0x6366f1, trail: 0x5eead4, css: '#30F5CF' },
    { id: 'eclipse', nameKo: '90초 · 이클립스 화이트', unlockMs: 90_000, primary: 0xf1ffff, secondary: 0xa66bff, trail: 0xd8b4fe, css: '#F1FFFF' },
  ],
  oracle: [
    { id: 'default', nameKo: '표준 크로노 골드', unlockMs: 0, primary: 0xffd66b, secondary: 0x9c7b2f, trail: 0xffe6a3, css: '#FFD66B' },
    { id: 'celestial', nameKo: '30초 · 청자 링', unlockMs: 30_000, primary: 0x30f5cf, secondary: 0xb89643, trail: 0x7df9e0, css: '#30F5CF' },
    { id: 'solstice', nameKo: '60초 · 아스트랄 블루', unlockMs: 60_000, primary: 0x7dd3fc, secondary: 0x6d5a2b, trail: 0xbae6fd, css: '#7DD3FC' },
    { id: 'chronos', nameKo: '90초 · 플래티넘 코어', unlockMs: 90_000, primary: 0xf1ffff, secondary: 0xffd66b, trail: 0xfef3c7, css: '#F1FFFF' },
  ],
  bulwark: [
    { id: 'default', nameKo: '표준 에메랄드', unlockMs: 0, primary: 0x30f5b4, secondary: 0x0f7651, trail: 0x34d399, css: '#30F5B4' },
    { id: 'olive', nameKo: '30초 · 택티컬 라임', unlockMs: 30_000, primary: 0xa3e635, secondary: 0x3f6212, trail: 0xbef264, css: '#A3E635' },
    { id: 'glacier', nameKo: '60초 · 글래시어 장갑', unlockMs: 60_000, primary: 0x67e8f9, secondary: 0x0f766e, trail: 0x67e8f9, css: '#67E8F9' },
    { id: 'titan', nameKo: '90초 · 티타늄 중장갑', unlockMs: 90_000, primary: 0xe2e8f0, secondary: 0x10b981, trail: 0x6ee7b7, css: '#E2E8F0' },
  ],
  nova: [
    { id: 'default', nameKo: '표준 프리즘 아이스', unlockMs: 0, primary: 0x63efff, secondary: 0x00b4ff, trail: 0x85f6ff, css: '#63EFFF' },
    { id: 'aurora', nameKo: '30초 · 오로라 시안', unlockMs: 30_000, primary: 0x30f5cf, secondary: 0xa66bff, trail: 0x5eead4, css: '#30F5CF' },
    { id: 'quasar', nameKo: '60초 · 퀘이사 블루', unlockMs: 60_000, primary: 0x00dfff, secondary: 0xa66bff, trail: 0x7dd3fc, css: '#00DFFF' },
    { id: 'zenith', nameKo: '90초 · 제니스 골드', unlockMs: 90_000, primary: 0xffd66b, secondary: 0x63efff, trail: 0xfef08a, css: '#FFD66B' },
  ],
};

export function lerpColor(a: number, b: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return (r << 16) | (g << 8) | bl;
}

export function buildPalette(
  sector: number,
  colorblind: boolean,
  prevSector = sector,
  blend = 1,
): ThemePalette {
  const currIdx = Math.max(0, Math.min(SECTOR_THEMES.length - 1, sector - 1));
  const prevIdx = Math.max(0, Math.min(SECTOR_THEMES.length - 1, prevSector - 1));
  const sCurr = SECTOR_THEMES[currIdx];
  const sPrev = SECTOR_THEMES[prevIdx];
  const t = Math.max(0, Math.min(1, blend));

  // 활성 위험 핵심: 섹터 불변 (#FF3655 / 색각 보조 #FF8A00)
  const lethalCore = colorblind ? 0xff8a00 : DESIGN_TOKENS.activeDanger;
  // 활성 위험 3D 외곽 림: 섹터 4(코어 심층부, 마젠타 림)에서는 #FF7438로 분리해 경계 혼동 방지!
  const rimCurr = currIdx === 3 ? DESIGN_TOKENS.activeDangerCoreSector : DESIGN_TOKENS.activeDanger;
  const rimPrev = prevIdx === 3 ? DESIGN_TOKENS.activeDangerCoreSector : DESIGN_TOKENS.activeDanger;
  const lethalRim = colorblind ? 0xff8a00 : lerpColor(rimPrev, rimCurr, t);
  const lethalHot = colorblind ? 0xfff3d6 : DESIGN_TOKENS.activeHot;
  const lethalCss = colorblind ? '#FF8A00' : currIdx === 3 ? '#FF7438' : '#FF3655';

  // 위험 예고: 활성 위험과 확연히 구분되는 앰버 (#FFB020 / 색각 보조 #FFE066)
  const warnCore = colorblind ? 0xffe066 : DESIGN_TOKENS.warnAmber;
  const warnHot = colorblind ? 0xfff9db : 0xffe9bd;
  const warnCss = colorblind ? '#FFE066' : '#FFB020';

  // 안전지대: 플레이어 시안(#00DFFF)과 구분되는 민트 (#30F5CF / 색각 보조 #4DA3FF)
  const safeBeacon = colorblind ? 0x4da3ff : DESIGN_TOKENS.safeZone;
  const safeBeaconCss = colorblind ? '#4DA3FF' : '#30F5CF';

  return {
    sector: currIdx + 1,
    envVoid: lerpColor(sPrev.abyss, sCurr.abyss, t),
    envChamber: lerpColor(sPrev.chamber, sCurr.chamber, t),
    envChamberEdge: lerpColor(sPrev.chamberEdge, sCurr.chamberEdge, t),
    envGrid: lerpColor(sPrev.grid, sCurr.grid, t),
    envGridMajor: lerpColor(sPrev.gridMajor, sCurr.gridMajor, t),
    envAccent: lerpColor(sPrev.accent, sCurr.accent, t),
    envCoreHot: lerpColor(sPrev.coreHot, sCurr.coreHot, t),
    envAccentCss: sCurr.accentCss,
    bloomStrength: sPrev.bloomStrength + (sCurr.bloomStrength - sPrev.bloomStrength) * t,
    bloomRadius: sPrev.bloomRadius + (sCurr.bloomRadius - sPrev.bloomRadius) * t,
    bloomThreshold: sPrev.bloomThreshold + (sCurr.bloomThreshold - sPrev.bloomThreshold) * t,
    metalDark: DESIGN_TOKENS.facilityDark,
    metalMid: DESIGN_TOKENS.facilityMetal,
    metalHighlight: DESIGN_TOKENS.metalHighlight,
    lethalCore,
    lethalRim,
    lethalHot,
    lethalGlow: lethalCore,
    lethalCss,
    warnCore,
    warnHot,
    warnCss,
    retiringSlate: DESIGN_TOKENS.retiringSlate,
    teleFill: warnCore,
    teleHatch: warnCore,
    teleGlyph: 0xf1ffff,
    safeBeacon,
    safeBeaconCss,
    playerCore: DESIGN_TOKENS.playerCore,
    playerCoreOutline: DESIGN_TOKENS.bgVoid,
    playerEnergy: DESIGN_TOKENS.playerEnergy,
    specialViolet: DESIGN_TOKENS.specialViolet,
    bestGold: DESIGN_TOKENS.bestGold,
    uiWarn: warnCore,
  };
}

/**
 * 자연스러운 게임 용어로 정비한 위험 유형 라벨
 */
export function materialLabelKo(material: MaterialKind): string {
  switch (material) {
    case 'HEAVY':
      return '강철 장애물';
    case 'ENERGY':
      return '에너지 공격';
    case 'FLOOR':
      return '바닥 방전';
  }
}
