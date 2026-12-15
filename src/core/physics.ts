import type { HazardView, InputFrame, SimEvent, Vec2 } from '../contracts/sim';
import { movementStep, NOVA_DURATION, NOVA_RAMP, SHIELD_RECHARGE_UNITS, type PilotView } from './chassis';
import { boundedPoint, closestPointOnBox, inside, touches } from './collision';

export interface PilotState {
  player: PilotView;
  novaRecoveryTicks: number;
  shieldReadyAt?: number;
  phaseGroup?: string;
  floorUntil: Map<string, number>;
  lastGraze: number;
  grazeCount: number;
  grazeChain: number;
  grazed: Set<string>;
  intercepted: Map<string, number>;
  damaged: boolean;
}
export type EmitEvent = (event: Omit<SimEvent, 'tick' | 'seq'>) => void;

export function mirrorPassives(p: PilotView) {
  p.skillCooldownRemaining = p.passiveCooldownRemaining;
  p.skillCooldownTotal = p.passiveCooldownTotal;
  p.skillActiveTicks = p.passiveActiveTicks;
  p.wardActive = p.interceptorCharges > 0;
}

// Consume the interval first. Triggers at its end affect the next movement.
export function advancePilot(state: PilotState, input: InputFrame, pure: boolean): boolean {
  const p = state.player = { ...state.player };
  const step = movementStep(p, pure, state.novaRecoveryTicks);
  const slow = !pure && p.chassis === 'oracle' && p.passiveActiveTicks > 0;
  p.prevX = p.x;
  p.prevY = p.y;
  const length = Math.hypot(input.qx, input.qy);
  if (length) p.facingAngle = Math.atan2(input.qy, input.qx);
  const divisor = Math.max(127, length);
  const next = boundedPoint(p.x + (input.qx / divisor) * step, p.y + (input.qy / divisor) * step);
  p.x = next.x;
  p.y = next.y;
  p.vx = p.x - p.prevX;
  p.vy = p.y - p.prevY;
  if (pure) return false;

  if (p.passiveActiveTicks > 0) p.passiveActiveTicks--;
  else if (state.novaRecoveryTicks > 0) state.novaRecoveryTicks--;
  if (p.phaseFlashTicks > 0) p.phaseFlashTicks--;
  if (p.floorGraceTicks > 0) p.floorGraceTicks--;
  // Armor protection includes the impact tick. Nova protects the 65 following movements.
  if (p.chassis !== 'nova' && p.invulnerableTicks > 0) p.invulnerableTicks--;
  if (p.chassis !== 'vanguard' && p.passiveCooldownRemaining > 0) {
    p.passiveCooldownRemaining--;
    if (p.passiveCooldownRemaining === 0) {
      if (p.chassis === 'phantom') p.phaseCloakReady = true;
      if (p.chassis === 'bulwark' && p.interceptorCharges < p.interceptorMaxCharges) {
        p.interceptorCharges++;
        if (p.interceptorCharges < p.interceptorMaxCharges) p.passiveCooldownRemaining = p.passiveCooldownTotal;
      }
    }
  }
  return slow;
}

export function repairArmor(state: PilotState, worldUnits: number, previousSeconds: number, seconds: number) {
  const p = state.player;
  if (!p.maxBarriers || p.barriers === p.maxBarriers) return;
  if (p.chassis === 'vanguard') {
    // The origin is the impact in elapsed 5ms units, independent of the drill offset.
    const unitsLeft = (state.shieldReadyAt ??= worldUnits + SHIELD_RECHARGE_UNITS) - worldUnits;
    p.passiveCooldownRemaining = Math.max(0, Math.ceil(unitsLeft / 2));
    if (unitsLeft <= 0) {
      p.barriers = 1;
      state.shieldReadyAt = undefined;
    }
  } else if (p.chassis === 'bulwark' && Math.floor(previousSeconds / 45) < Math.floor(seconds / 45)) {
    p.barriers++;
  }
}

export function describe(h: HazardView) {
  return { kind: h.kind, hazardId: h.id, material: h.material, archetype: h.archetype, x: h.x, y: h.y };
}

function triggerOnGraze(state: PilotState, emit: EmitEvent) {
  const p = state.player;
  if (p.chassis !== 'nova' || p.passiveActiveTicks > 0) return;
  if (++p.prismCharges < p.prismMaxCharges) return;
  p.prismCharges = 0;
  p.invulnerableTicks = p.passiveActiveTicks = NOVA_DURATION;
  state.novaRecoveryTicks = NOVA_RAMP;
  emit({ type: 'skill_cast', chassis: p.chassis, x: p.x, y: p.y });
}

function inDanger(point: Vec2, h: HazardView) {
  const edge = closestPointOnBox(point, h);
  return Math.hypot(point.x - edge.x, point.y - edge.y) <= 26;
}

// One cloak covers one uninterrupted crossing of the same energy attack.
// Neither the shimmer nor the cooldown confers global immunity.
function phasePass(state: PilotState, h: HazardView, group: string, emit: EmitEvent) {
  const p = state.player;
  if (h.material !== 'ENERGY' || (h.archetype !== 'beam' && h.archetype !== 'shard')) return false;
  if (state.phaseGroup === group) return true;
  if (!p.phaseCloakReady) return false;
  state.phaseGroup = group;
  p.phaseCloakReady = false;
  p.phaseFlashTicks = p.passiveActiveTicks = 28;
  p.passiveCooldownRemaining = p.passiveCooldownTotal;
  emit({ type: 'phase_pass', ...describe(h), chassis: p.chassis, x: p.x, y: p.y });
  return true;
}

function intercept(state: PilotState, h: HazardView, group: string, tick: number, emit: EmitEvent) {
  const p = state.player;
  const floor = h.material === 'FLOOR' && h.archetype === 'hatch';
  if (floor) {
    // Keep an expired entry until the wave ends. Standing on the same floor
    // must cause a hit, even if a second drone is ready at the deadline.
    const until = state.floorUntil.get(group);
    if (until !== undefined) return tick < until;
  } else if (!(h.material === 'ENERGY' && h.archetype === 'shard') &&
             !(h.material === 'HEAVY' && h.archetype === 'drone')) return false;
  if (!p.interceptorCharges) return false;

  p.interceptorCharges--;
  if (!p.passiveCooldownRemaining) p.passiveCooldownRemaining = p.passiveCooldownTotal;
  if (floor) {
    p.floorGraceTicks = 35;
    state.floorUntil.set(group, tick + 35);
  } else {
    state.intercepted.set(h.id, h.segmentIndex);
  }
  emit({ type: 'skill_ward_block', ...describe(h), chassis: p.chassis, x: p.x, y: p.y });
  return true;
}

export function resolveContacts(state: PilotState, tick: number, pure: boolean,
  previous: Map<string, HazardView>, hazards: HazardView[], emit: EmitEvent, worldUnits = tick * 2): HazardView[] {
  const p = state.player;
  if (tick - state.lastGraze > 150) state.grazeChain = 0;
  if (p.invulnerableTicks > 0) {
    if (p.chassis === 'nova') p.invulnerableTicks--;
    return [];
  }

  const start = { x: p.prevX, y: p.prevY };
  const hits: HazardView[] = [];
  const grazes = new Map<string, HazardView>();
  let intercepted = false;
  let phaseOverlap = false;
  let approaching = false;
  for (const h of hazards) {
    if (!h.active || state.intercepted.has(h.id)) continue;
    const prev = previous.get(h.id);
    const group = h.segmentIndex + ':' + h.attackGroup;
    if (touches(start, p, prev, h, p.coreRadius)) {
      if (!pure && p.chassis === 'phantom' && phasePass(state, h, group, emit)) {
        phaseOverlap ||= inside(p, h, p.coreRadius);
        intercepted = true;
      } else if (!pure && p.chassis === 'bulwark' && intercept(state, h, group, tick, emit)) {
        intercepted = true;
      } else hits.push(h);
      continue;
    }
    if (pure) continue;
    if (p.chassis === 'oracle' && !p.passiveCooldownRemaining && inDanger(p, h) &&
        (!prev?.active || !inDanger(start, prev))) approaching = true;
    if (!state.grazed.has(group) && !grazes.has(group) && touches(start, p, prev, h, p.grazeRadius)) grazes.set(group, h);
  }
  if (!phaseOverlap) state.phaseGroup = undefined;
  if (hits.length) {
    state.damaged = true;
    state.grazeChain = 0;
    if (p.barriers > 0) {
      p.barriers--;
      p.invulnerableTicks = 80;
      if (p.chassis === 'vanguard') {
        state.shieldReadyAt = worldUnits + SHIELD_RECHARGE_UNITS;
        p.passiveCooldownRemaining = p.passiveCooldownTotal;
      }
      emit({ type: 'barrier_break', ...describe(hits[0]) });
    } else emit({ type: 'death', ...describe(hits[0]) });
    return hits;
  }
  if (intercepted) return [];
  if (approaching) {
    p.passiveActiveTicks = 160;
    p.passiveCooldownRemaining = p.passiveCooldownTotal;
    emit({ type: 'skill_cast', chassis: p.chassis, x: p.x, y: p.y });
  }
  for (const [key, h] of grazes) {
    state.grazed.add(key);
    state.grazeCount++;
    state.grazeChain++;
    state.lastGraze = tick;
    const point = closestPointOnBox(p, h);
    const nearby = Math.hypot(point.x - p.x, point.y - p.y) <= p.grazeRadius ? point : p;
    emit({ type: 'graze', ...describe(h), x: nearby.x, y: nearby.y, level: Math.min(7, state.grazeChain) });
    triggerOnGraze(state, emit);
  }
  return [];
}
