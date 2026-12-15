import { BASE_PLAYER_SPEED, PLAYER_START, TICK_SECONDS, type ChassisId, type ChassisSpec, type PlayerView } from '../contracts/sim';

export const SHIELD_RECHARGE_UNITS = 3600;
export const NOVA_DURATION = 65;
export const NOVA_RAMP = 6;

export const CHASSIS_LIST: readonly ChassisSpec[] = [
  {
    id: 'vanguard', code: 'AEGIS-01', nameKo: '뱅가드', verbKo: '버틴다', roleKo: '균형형',
    accentHex: '#33D6FF',
    visualRadius: 8, coreRadius: 2.6, grazeBand: 6,
    speedMultiplier: 1, maxBarriers: 1,
    passiveNameKo: '리차지 배리어', passiveDescKo: '배리어 한 칸으로 시작합니다. 피격을 한 번 흡수하면 0.8초간 무적이 됩니다.',
    activeNameKo: '자동 재충전', activeDescKo: '배리어가 깨지면 그때부터 월드 시간 18초 후 한 칸을 자동으로 회복합니다.',
    cooldownTicks: SHIELD_RECHARGE_UNITS / 2,
  },
  {
    id: 'phantom', code: 'SPECTER-V', nameKo: '팬텀', verbKo: '빠져나간다', roleKo: '기동형',
    accentHex: '#9B7BFF',
    visualRadius: 7, coreRadius: 1.8, grazeBand: 6,
    speedMultiplier: 1.12, maxBarriers: 0,
    passiveNameKo: '초경량 코어', passiveDescKo: '반경 1.8px의 작은 코어로 기본 속도의 112%로 이동합니다. 장갑은 없습니다.',
    activeNameKo: '위상 클로킹', activeDescKo: '에너지 광선이나 탄체를 한 번 통과합니다. 6.5초 뒤 재충전되며, 중량물과 바닥은 직접 피해야 합니다.',
    cooldownTicks: 650,
  },
  {
    id: 'oracle', code: 'CHRONOS-IX', nameKo: '오라클', verbKo: '내다본다', roleKo: '예지형',
    accentHex: '#E8D9A8',
    visualRadius: 8, coreRadius: 2.6, grazeBand: 6,
    speedMultiplier: 0.96, maxBarriers: 0,
    passiveNameKo: '선행 예지', passiveDescKo: '조준이 끝나면 확정된 안전 비컨과 다음 이동 지점을 계속 표시합니다.',
    activeNameKo: '자동 크로노 필드', activeDescKo: '활성 함정이 코어 중심에서 26px 안으로 들어오면 1.6초간 월드 시간이 절반 속도로 흐릅니다. 재충전은 7.5초입니다.',
    cooldownTicks: 750,
  },
  {
    id: 'bulwark', code: 'TITAN-G', nameKo: '벌워크', verbKo: '막아선다', roleKo: '방어형',
    accentHex: '#3DDC97',
    visualRadius: 9, coreRadius: 3.1, grazeBand: 6,
    speedMultiplier: 0.84, maxBarriers: 3,
    passiveNameKo: '중장갑 플레이트', passiveDescKo: '장갑 세 칸으로 시작해 월드 시간 45초마다 한 칸씩 수리합니다. 위성은 한 기로 시작해 최대 두 기까지 보유합니다.',
    activeNameKo: '자동 요격 위성', activeDescKo: '위성 한 기가 탄체나 드론을 요격하거나 바닥 공격에서 벗어날 시간 0.35초를 줍니다. 6.5초마다 한 기씩 복구됩니다.',
    cooldownTicks: 650,
  },
  {
    id: 'nova', code: 'PRISM-X', nameKo: '노바', verbKo: '스친다', roleKo: '그레이즈형',
    accentHex: '#DDF3FF',
    visualRadius: 7.5, coreRadius: 2.6, grazeBand: 10,
    speedMultiplier: 1, maxBarriers: 0,
    passiveNameKo: '프리즘 차저', passiveDescKo: '코어 바깥 10px 안으로 위험물이 스칠 때마다 프리즘이 한 칸씩 충전됩니다.',
    activeNameKo: '프리즘 오버드라이브', activeDescKo: '세 칸을 모으면 0.65초간 무적이 되며 기본 속도의 128%까지 부드럽게 가속합니다. 무적 중에는 충전되지 않습니다.',
    cooldownTicks: 0,
  },
];
for (const spec of CHASSIS_LIST) Object.freeze(spec);
Object.freeze(CHASSIS_LIST);

export function getChassisSpec(id: ChassisId): ChassisSpec {
  const spec = CHASSIS_LIST.find(s => s.id === id);
  if (!spec) throw new RangeError('Unknown chassis');
  return spec;
}

// The public fields are optional for older UI consumers. The v3 core always publishes them.
export type PilotView = PlayerView & Required<Pick<PlayerView,
  'passiveCooldownRemaining' | 'passiveCooldownTotal' | 'passiveActiveTicks' |
  'interceptorCharges' | 'interceptorMaxCharges' | 'phaseCloakReady' | 'phaseFlashTicks' | 'floorGraceTicks'>>;

export function initialPlayer(spec: ChassisSpec, pure: boolean): PilotView {
  const barriers = pure ? 0 : spec.maxBarriers;
  const cooldown = pure ? 0 : spec.cooldownTicks;
  const bulwark = !pure && spec.id === 'bulwark';
  const remaining = bulwark ? cooldown : 0;
  return {
    ...PLAYER_START, prevX: PLAYER_START.x, prevY: PLAYER_START.y, vx: 0, vy: 0, facingAngle: -Math.PI / 2,
    chassis: spec.id, visualRadius: spec.visualRadius, coreRadius: pure ? 4 : spec.coreRadius,
    grazeRadius: pure ? 4 : spec.coreRadius + spec.grazeBand,
    barriers, maxBarriers: barriers, invulnerableTicks: 0, focusing: false,
    passiveCooldownRemaining: remaining, passiveCooldownTotal: cooldown, passiveActiveTicks: 0,
    skillCooldownRemaining: remaining, skillCooldownTotal: cooldown, skillActiveTicks: 0,
    interceptorCharges: bulwark ? 1 : 0, interceptorMaxCharges: bulwark ? 2 : 0, wardActive: bulwark,
    phaseCloakReady: !pure && spec.id === 'phantom', phaseFlashTicks: 0, floorGraceTicks: 0,
    prismCharges: 0, prismMaxCharges: !pure && spec.id === 'nova' ? 3 : 0,
  };
}

export function movementStep(player: PlayerView, pure: boolean, novaRecoveryTicks: number): number {
  const base = BASE_PLAYER_SPEED * TICK_SECONDS;
  if (pure) return base;
  if (player.chassis !== 'nova') return base * getChassisSpec(player.chassis).speedMultiplier;

  // This changes only the speed ceiling. A zero input still gives zero displacement.
  const active = player.passiveActiveTicks ?? 0;
  const ramp = active > 0
    ? Math.min(NOVA_RAMP, NOVA_DURATION - active + 1)
    : Math.max(0, novaRecoveryTicks - 1);
  const t = ramp / NOVA_RAMP;
  return base * (1 + 0.28 * t * t * (3 - 2 * t));
}
