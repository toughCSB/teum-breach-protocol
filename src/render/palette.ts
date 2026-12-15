import type { ChassisId, MaterialKind } from '../contracts/sim';

/**
 * 「틈 : BREACH PROTOCOL」 Industrial Sci-Fi Survival Arcade 공식 기능 색상 팔레트
 *
 * - 배경: 딥 네이비 (#080D16)
 * - 시설 구조물: 건메탈 (#263343) / 금속 하이라이트: 스틸 그레이 (#526477)
 * - 플레이어 코어: 아이스 화이트 (#F1FAFF) / 플레이어 에너지: 일렉트릭 블루 (#36A3FF)
 * - 안전지대: 민트 시안 (#30F5CF)
 * - 위험 예고: 앰버 (#FFB020)
 * - 활성 위험: 레드 (#FF3655)
 * - 특수 능력: 바이올렛 (#AC73FF)
 * - 최고 기록: 골드 (#FFD66B)
 */
export const DESIGN_TOKENS = {
  bgVoid: 0x080d16,
  facilityMetal: 0x263343,
  facilityDark: 0x131c28,
  metalHighlight: 0x526477,
  playerCore: 0xf1faff,
  playerEnergy: 0x36a3ff,
  safeZone: 0x30f5cf,
  warnAmber: 0xffb020,
  activeDanger: 0xff3655,
  activeHot: 0xffe6eb,
  specialViolet: 0xac73ff,
  bestGold: 0xffd66b,
} as const;

export interface ThemePalette {
  sector: number;
  envVoid: number;
  envChamber: number;
  envChamberEdge: number;
  envGrid: number;
  envAccent: number;
  envAccentCss: string;
  metalDark: number;
  metalMid: number;
  metalHighlight: number;
  /** 활성 위험 핵심 색 (기본: #FF3655, 색각 보조: #FF8A00) */
  lethalCore: number;
  lethalHot: number;
  lethalGlow: number;
  lethalCss: string;
  /** 위험 예고 핵심 색 (기본: #FFB020, 색각 보조: #FFE066) */
  warnCore: number;
  warnHot: number;
  warnCss: string;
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
  chamber: number;
  chamberTile: number;
  chamberEdge: number;
  grid: number;
  accent: number;
  accentCss: string;
  ambientGlow: number;
}

export const SECTOR_THEMES: readonly SectorTheme[] = [
  {
    id: 1,
    envType: 'cryo',
    nameEn: 'CRYO FOUNDRY',
    nameKo: '섹터 01 · 크라이오 주조소',
    shortNameKo: '크라이오 주조소',
    chamber: 0x0b121e,
    chamberTile: 0x0f1827,
    chamberEdge: 0x263343,
    grid: 0x1a2738,
    accent: 0x36a3ff,
    accentCss: '#36A3FF',
    ambientGlow: 0x1d4e78,
  },
  {
    id: 2,
    envType: 'forge',
    nameEn: 'AMBER FORGE',
    nameKo: '섹터 02 · 앰버 용광로',
    shortNameKo: '앰버 용광로',
    chamber: 0x130f0c,
    chamberTile: 0x1a1410,
    chamberEdge: 0x3b2c20,
    grid: 0x2a1f17,
    accent: 0xd98a3c,
    accentCss: '#D98A3C',
    ambientGlow: 0x6b3a12,
  },
  {
    id: 3,
    envType: 'voltaic',
    nameEn: 'HIGH-VOLTAGE PLANT',
    nameKo: '섹터 03 · 고전압 발전소',
    shortNameKo: '고전압 발전소',
    chamber: 0x0d0e1d,
    chamberTile: 0x121428,
    chamberEdge: 0x2b2d4c,
    grid: 0x1d203d,
    accent: 0xac73ff,
    accentCss: '#AC73FF',
    ambientGlow: 0x452b7a,
  },
  {
    id: 4,
    envType: 'core',
    nameEn: 'DEEP REACTOR CORE',
    nameKo: '섹터 04 · 코어 심층부',
    shortNameKo: '코어 심층부',
    chamber: 0x0a0d14,
    chamberTile: 0x10151f,
    chamberEdge: 0x343f52,
    grid: 0x1e2633,
    accent: 0xcbd8ea,
    accentCss: '#CBD8EA',
    ambientGlow: 0x3e516b,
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
 * 기체별 도장 스킨 — 활성 위험 레드(#FF3655) 및 예고 앰버(#FFB020) 대역과 충돌하지 않도록 유지.
 */
export const CHASSIS_SKINS: Record<ChassisId, readonly ChassisSkin[]> = {
  vanguard: [
    { id: 'default', nameKo: '표준 블루', unlockMs: 0, primary: 0x36a3ff, secondary: 0x165c9e, trail: 0x36a3ff, css: '#36A3FF' },
    { id: 'cobalt', nameKo: '30초 · 코발트 가드', unlockMs: 30_000, primary: 0x60a5fa, secondary: 0x2563eb, trail: 0x60a5fa, css: '#60A5FA' },
    { id: 'arctic', nameKo: '60초 · 아크틱 실버', unlockMs: 60_000, primary: 0xe2f1ff, secondary: 0x7dd3fc, trail: 0xbae6fd, css: '#E2F1FF' },
    { id: 'auric', nameKo: '90초 · 골드 이지스', unlockMs: 90_000, primary: 0xffd66b, secondary: 0x36a3ff, trail: 0xffe494, css: '#FFD66B' },
  ],
  phantom: [
    { id: 'default', nameKo: '표준 바이올렛', unlockMs: 0, primary: 0xac73ff, secondary: 0x5c2d9e, trail: 0xac73ff, css: '#AC73FF' },
    { id: 'nebula', nameKo: '30초 · 네뷸라 다트', unlockMs: 30_000, primary: 0x818cf8, secondary: 0x4338ca, trail: 0x818cf8, css: '#818CF8' },
    { id: 'teal', nameKo: '60초 · 고스트 시안', unlockMs: 60_000, primary: 0x30f5cf, secondary: 0x6366f1, trail: 0x5eead4, css: '#30F5CF' },
    { id: 'eclipse', nameKo: '90초 · 이클립스 화이트', unlockMs: 90_000, primary: 0xf1faff, secondary: 0xac73ff, trail: 0xd8b4fe, css: '#F1FAFF' },
  ],
  oracle: [
    { id: 'default', nameKo: '표준 크로노 골드', unlockMs: 0, primary: 0xffd66b, secondary: 0x9c7b2f, trail: 0xffe6a3, css: '#FFD66B' },
    { id: 'celestial', nameKo: '30초 · 청자 링', unlockMs: 30_000, primary: 0x30f5cf, secondary: 0xb89643, trail: 0x7df9e0, css: '#30F5CF' },
    { id: 'solstice', nameKo: '60초 · 아스트랄 블루', unlockMs: 60_000, primary: 0x7dd3fc, secondary: 0x6d5a2b, trail: 0xbae6fd, css: '#7DD3FC' },
    { id: 'chronos', nameKo: '90초 · 플래티넘 코어', unlockMs: 90_000, primary: 0xf1faff, secondary: 0xffd66b, trail: 0xfef3c7, css: '#F1FAFF' },
  ],
  bulwark: [
    { id: 'default', nameKo: '표준 에메랄드', unlockMs: 0, primary: 0x30d998, secondary: 0x0f7651, trail: 0x34d399, css: '#30D998' },
    { id: 'olive', nameKo: '30초 · 택티컬 라임', unlockMs: 30_000, primary: 0xa3e635, secondary: 0x3f6212, trail: 0xbef264, css: '#A3E635' },
    { id: 'glacier', nameKo: '60초 · 글래시어 장갑', unlockMs: 60_000, primary: 0x67e8f9, secondary: 0x0f766e, trail: 0x67e8f9, css: '#67E8F9' },
    { id: 'titan', nameKo: '90초 · 티타늄 중장갑', unlockMs: 90_000, primary: 0xe2e8f0, secondary: 0x10b981, trail: 0x6ee7b7, css: '#E2E8F0' },
  ],
  nova: [
    { id: 'default', nameKo: '표준 프리즘 아이스', unlockMs: 0, primary: 0x6ee7ff, secondary: 0x36a3ff, trail: 0x93d5ff, css: '#6EE7FF' },
    { id: 'aurora', nameKo: '30초 · 오로라 시안', unlockMs: 30_000, primary: 0x30f5cf, secondary: 0xac73ff, trail: 0x5eead4, css: '#30F5CF' },
    { id: 'quasar', nameKo: '60초 · 퀘이사 블루', unlockMs: 60_000, primary: 0x36a3ff, secondary: 0xac73ff, trail: 0x7dd3fc, css: '#36A3FF' },
    { id: 'zenith', nameKo: '90초 · 제니스 골드', unlockMs: 90_000, primary: 0xffd66b, secondary: 0x6ee7ff, trail: 0xfef08a, css: '#FFD66B' },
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

  // 활성 위험: 섹터가 변해도 불변 (#FF3655 / 색각 보조 #FF8A00)
  const lethalCore = colorblind ? 0xff8a00 : DESIGN_TOKENS.activeDanger;
  const lethalHot = colorblind ? 0xfff3d6 : DESIGN_TOKENS.activeHot;
  const lethalCss = colorblind ? '#FF8A00' : '#FF3655';

  // 위험 예고: 활성 위험과 확연히 구분되는 앰버 (#FFB020 / 색각 보조 #FFE066)
  const warnCore = colorblind ? 0xffe066 : DESIGN_TOKENS.warnAmber;
  const warnHot = colorblind ? 0xfff9db : 0xffe8b3;
  const warnCss = colorblind ? '#FFE066' : '#FFB020';

  // 안전지대: 플레이어 에너지 블루(#36A3FF)와 구분되는 민트 시안 (#30F5CF / 색각 보조 #4DA3FF)
  const safeBeacon = colorblind ? 0x4da3ff : DESIGN_TOKENS.safeZone;
  const safeBeaconCss = colorblind ? '#4DA3FF' : '#30F5CF';

  return {
    sector: currIdx + 1,
    envVoid: DESIGN_TOKENS.bgVoid,
    envChamber: lerpColor(sPrev.chamber, sCurr.chamber, blend),
    envChamberEdge: lerpColor(sPrev.chamberEdge, sCurr.chamberEdge, blend),
    envGrid: lerpColor(sPrev.grid, sCurr.grid, blend),
    envAccent: lerpColor(sPrev.accent, sCurr.accent, blend),
    envAccentCss: sCurr.accentCss,
    metalDark: DESIGN_TOKENS.facilityDark,
    metalMid: DESIGN_TOKENS.facilityMetal,
    metalHighlight: DESIGN_TOKENS.metalHighlight,
    lethalCore,
    lethalHot,
    lethalGlow: lethalCore,
    lethalCss,
    warnCore,
    warnHot,
    warnCss,
    teleFill: warnCore,
    teleHatch: warnCore,
    teleGlyph: 0xf1faff,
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
 * 자연스러운 게임 용어로 정비한 위험 유형 라벨 (요청서 4.8절 반영)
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
