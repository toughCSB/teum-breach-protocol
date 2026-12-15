import type { DodgeVerb, MaterialKind, TrapCatalogEntry, VisualArchetype } from '../contracts/sim';

export function materialOf(archetype: VisualArchetype): MaterialKind {
  switch (archetype) {
    case 'beam':
    case 'shard': return 'ENERGY';
    case 'hatch': return 'FLOOR';
    default: return 'HEAVY';
  }
}

const definitions: [string, string, DodgeVerb, VisualArchetype, string][] = [
  ['wall', '이동 벽', 'gate', 'crusher', '움직이는 벽의 빈틈을 따라 이동하세요.'],
  ['rotor', '회전날', 'cross', 'rotor', '엇갈려 지나가는 두 회전날을 차례로 피하세요.'],
  ['floor', '체커판 바닥', 'beat', 'hatch', '바닥이 바뀔 때마다 이웃 칸으로 옮기세요.'],
  ['block', '왕복 블록', 'cross', 'crusher', '첫 블록이 지나가면 반대편으로 이동하세요.'],
  ['shutter', '셔터', 'transfer', 'crusher', '네 방향에서 좁혀 오는 셔터의 빈칸을 따라가세요.'],
  ['rush', '돌진', 'bait', 'drone', '조준이 고정된 뒤 돌진축에서 벗어나세요.'],
  ['offset-walls', '엇갈린 연속 벽', 'gate', 'crusher', '두 번째 벽의 틈은 반대편에 있습니다.'],
  ['switch-shutter', '교대 셔터', 'transfer', 'crusher', '첫 셔터가 열릴 때 반대편으로 건너세요.'],
  ['break-ring', '열리는 고리', 'shelter', 'rotor', '고리 일부가 열리면 중앙 바닥에서 탈출하세요.'],
  ['aimed-beam', '조준 광선', 'bait', 'beam', '표적이 찍힌 뒤 광선과 직각으로 움직이세요.'],
  ['domino-floor', '도미노 바닥', 'beat', 'hatch', '첫 줄이 꺼지면 그 자리로 돌아가세요.'],
  ['cross-block', '교차 블록', 'cross', 'crusher', '가로와 세로로 교차하는 블록을 순서대로 피하세요.'],
  ['outward-wave', '반원 파동', 'gate', 'shard', '부채꼴 파동에서 비어 있는 각도를 찾으세요.'],
  ['corner-pressure', '모서리 바닥', 'transfer', 'hatch', '대각선 양쪽 모서리가 번갈아 켜집니다.'],
  ['fork-wall', '갈림벽', 'gate', 'crusher', '두 갈래 중 다음 벽으로 이어지는 틈을 고르세요.'],
  ['clock-floor', '시계 바닥', 'beat', 'hatch', '시계 방향을 확인하고 다음 사분면으로 옮기세요.'],
  ['fan-volley', '부채탄', 'thread', 'shard', '두 차례 날아오는 탄막 사이로 빠져나가세요.'],
  ['bank-shot', '반사탄', 'thread', 'shard', '벽에서 튕기는 탄의 다음 경로를 읽으세요.'],
  ['split-comet', '분열탄', 'thread', 'shard', '탄이 갈라진 뒤 중앙과 양 날개 사이로 이동하세요.'],
  ['cross-burst', '십자 탄막', 'thread', 'shard', '중앙 발사대가 돌아가면 다음 네 방향을 확인하세요.'],
  ['moving-dock', '이동 통로', 'follow', 'crusher', '통로의 두 벽 사이를 따라가세요.'],
  ['airlock', '이중문', 'transfer', 'crusher', '문이 열리는 순서에 맞춰 세 구역을 건너세요.'],
  ['blast-shelter', '왕복 광선', 'shelter', 'beam', '차폐판 뒤에 숨되 차폐판 자체에 닿지 마세요.'],
  ['zipper', '지퍼 벽', 'beat', 'crusher', '이빨이 물려 들어오는 순서에 맞춰 반대편으로 피하세요.'],
  ['piston-rack', '피스톤', 'transfer', 'crusher', '양옆과 중앙의 피스톤이 번갈아 뻗습니다.'],
  ['stack-yard', '쌓이는 블록', 'transfer', 'crusher', '쌓인 블록이 옆으로 밀려올 때 자리를 옮기세요.'],
  ['echo-tiles', '발자국 잔상', 'bait', 'hatch', '발밑에 잔상이 찍히면 다음 칸으로 이동하세요.'],
  ['orbit-train', '궤도 열차', 'shelter', 'crusher', '열차를 보낸 뒤 중앙의 정거장으로 이동하세요.'],
  ['weave-lattice', '격자 광선', 'beat', 'beam', '수직선과 수평선 사이의 빈 사각형을 찾으세요.'],
  ['counterflow', '역류벽', 'gate', 'crusher', '서로 반대로 움직이는 두 벽의 틈을 지나세요.'],
  ['turntable', '회전문', 'follow', 'rotor', '중심축과 거리를 두고 날개를 따라 회전하세요.'],
  ['spillway', '배수문', 'transfer', 'crusher', '수문이 열리면 반대쪽으로 넘어가세요.'],
  ['switchback-press', '꺾이는 압착벽', 'cross', 'crusher', '옆과 위에서 연이어 닫히는 벽을 피하세요.'],
  ['ribbon-tunnel', '굽이 통로', 'follow', 'crusher', '물결처럼 휘어지는 빈 통로를 따라가세요.'],
  ['corner-booms', '중앙 돌파', 'cross', 'crusher', '중앙 블록이 지나간 뒤 다시 중앙으로 모이세요.'],
  ['ripple-steps', '징검칸', 'beat', 'hatch', '바닥에 남은 빈칸을 따라 건너세요.'],
  ['cross-sight', '십자 조준', 'bait', 'beam', '십자 조준이 끝나면 두 축에서 모두 벗어나세요.'],
  ['drifting-window', '떠가는 창', 'follow', 'hatch', '떠가는 창의 안쪽을 따라가세요.'],
  ['expanding-frame', '팽창하는 틀', 'expand', 'hatch', '팽창하는 코어와 외곽 사이 거리를 유지하세요.'],
  ['twin-lifts', '쌍둥이 승강기', 'follow', 'crusher', '중앙 축을 피해 한쪽 승강기를 따라가세요.'],
  ['slant-flash', '빗금 광선', 'beat', 'beam', '빗금의 홀짝이 바뀌면 옆 띠로 옮기세요.'],
  ['tail-crossing', '꼬리 건너기', 'cross', 'crusher', '운반대가 지나간 뒤 건너편 바닥으로 이동하세요.'],
  ['fork-landing', '삼거리', 'transfer', 'hatch', '갈라지는 바닥에서 좌우 빈칸을 찾으세요.'],
  ['sliding-shade', '움직이는 그늘', 'shelter', 'crusher', '방향이 바뀌는 그늘을 따라가세요.'],
  ['round-the-post', '기둥 돌기', 'transfer', 'crusher', '중앙 기둥 옆을 지나 반대편으로 돌아가세요.'],
  ['downpour', '소나기', 'thread', 'shard', '소나기가 비껴 가는 두 열을 찾으세요.'],
  ['corner-sweep', '모서리 빗자루', 'gate', 'rotor', '축과 끝날 사이의 빈틈으로 통과하세요.'],
  ['scoop', '가위문', 'cross', 'crusher', '가위가 벌어지면 다음 빈 구역으로 옮기세요.'],
  ['chase-tail', '꼬리 추격', 'pursuit', 'drone', '추격하는 머리와 지나온 꼬리를 함께 피하세요.'],
  ['pendulum-pair', '엇박자 추', 'cross', 'rotor', '줄과 추 사이 거리를 보고 두 번 건너세요.'],
  ['skip-rope', '줄넘기', 'skip', 'crusher', '나갈 때와 돌아올 때 통과 지점이 다릅니다.'],
  ['spiral', '나선팔', 'unwind', 'rotor', '두 나선팔 사이에서 바깥쪽으로 풀려 나가세요.'],
  ['cross-traffic', '건널목', 'thread', 'crusher', '이동 방향이 교차하는 열을 차례로 통과하세요.'],
  ['starburst', '별꽃', 'bait', 'shard', '표적이 찍히면 펼쳐질 꽃잎 사이로 피하세요.'],
  ['echo-lane', '잔상 통로', 'follow', 'crusher', '이동 통로 안에서 발밑 잔상을 피해 움직이세요.'],
  ['echo-clock', '잔상 시계', 'beat', 'hatch', '사분면이 바뀔 때 이전 발자국을 주의하세요.'],
  ['echo-sweep', '잔상 빗자루', 'gate', 'rotor', '날개의 빈틈을 지나며 잔상 위치에서 벗어나세요.'],
  ['pendulum-gate', '진자문', 'gate', 'rotor', '추가 반대편으로 넘어가기 전에 틈을 옮기세요.'],
  ['orbit-press', '궤도 압착', 'unwind', 'rotor', '좁아지는 회전 궤도 안에서 빈칸을 유지하세요.'],
  ['tidal-crossing', '물결 건널목', 'thread', 'crusher', '건널목이 잠기기 전에 다음 차선으로 건너세요.'],
  ['lattice-lift', '광선 승강기', 'follow', 'crusher', '승강기 안에서 좌우 광선의 점등 순서를 확인하세요.'],
  ['scissor-rope', '가위 줄넘기', 'skip', 'crusher', '가위가 열린 순간 가로대의 귀환 틈으로 이동하세요.'],
];

export const TRAP_CATALOG: readonly TrapCatalogEntry[] = Object.freeze(
  definitions.map(([kind, nameKo, verb, primaryArchetype, summaryKo], index) => Object.freeze({
    kind, nameKo, verb, primaryArchetype, summaryKo,
    number: String(index + 1).padStart(2, '0'),
    isComposite: index >= 54,
    unlockStage: index >= 54 ? 3 : index >= 48 ? 2 : 1,
    primaryMaterial: materialOf(primaryArchetype),
  })),
);
const byKind = new Map(TRAP_CATALOG.map(entry => [entry.kind, entry]));
export function getTrapCatalogEntry(kind: string): TrapCatalogEntry | undefined {
  return byKind.get(kind);
}

export function partArchetype(entry: TrapCatalogEntry, part: string, style?: string): VisualArchetype {
  if (style === 'tile') return 'hatch';
  if (style === 'beam') return 'beam';
  if (style === 'shard') return 'shard';
  switch (entry.kind) {
    case 'blast-shelter': // The shield, unlike its scan beam, has mass.
    case 'expanding-frame':
    case 'round-the-post':
      return 'crusher';
    case 'cross-burst': return 'rotor'; // rotating emitter
    case 'pendulum-gate': return part === 'cord' || part === 'weight' ? 'rotor' : 'crusher';
    default: return entry.primaryArchetype;
  }
}
