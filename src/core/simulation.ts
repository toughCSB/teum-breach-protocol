import {
  ENGINE_VERSION, TICK_MS, TICK_SECONDS, type FrameView, type HazardView, type InputFrame,
  type RunConfig, type RunSummary, type SimEvent
} from '../contracts/sim';
import { getTrapCatalogEntry } from './catalog';
import { getChassisSpec, initialPlayer } from './chassis';
import { createDirector, advanceDirector, type Director } from './director';
import { sampleHazards, telegraph } from './hazards';
import { buildPattern } from './patterns';
import { updateTargets } from './patterns/targeting';
import type { Segment } from './patterns/types';
import { advancePilot, describe, mirrorPassives, repairArmor, resolveContacts, type PilotState, type EmitEvent } from './physics';

export interface Simulation {
  director: Director;
  pilot: PilotState;
  frame: FrameView;
  pulses: Set<string>;
}

function trapView(segment: Segment) {
  const entry = getTrapCatalogEntry(segment.kind)!;
  return {
    activeTrapKind: entry.kind, activeTrapNameKo: entry.nameKo, activeTrapNumber: entry.number,
    isFirstEncounterInRun: segment.first,
  };
}

function sectorView(seconds: number) {
  return { sector: Math.min(4, 1 + Math.floor(seconds / 30)), sectorProgress: (seconds % 30) / 30 };
}

export function initSimulation(config: RunConfig, seed: number): Simulation {
  const pure = config.mode === 'pure';
  const director = createDirector(seed, !pure && config.mode !== 'drill', config.drillKind, config.startSeconds);
  const player = initialPlayer(getChassisSpec(config.chassis), pure);
  return {
    director, pulses: new Set(),
    pilot: {
      player, novaRecoveryTicks: 0, floorUntil: new Map(), lastGraze: 0, grazeCount: 0, grazeChain: 0,
      grazed: new Set(), intercepted: new Map(), damaged: false
    },
    frame: {
      tick: 0, worldUnits: 0, playerElapsedMs: 0, worldElapsedMs: 0, worldSeconds: director.startSeconds,
      ...sectorView(director.startSeconds), ...trapView(director.segments[0]), chronoActive: false, player,
      hazards: [], impacts: [], hints: [], outcome: 'alive', grazeCount: 0, grazeChain: 0, encounteredKinds: director.seen,
    },
  };
}

function transitions(state: Simulation, hazards: HazardView[], previous: Map<string, HazardView>, time: number, emit: EmitEvent) {
  const sent = new Set<string>();
  for (const h of hazards) {
    const prev = previous.get(h.id);
    h.justActivated = h.active && !prev?.active;
    const kind = h.justActivated ? 'activate' : h.phase === 'retiring' && prev?.active ? 'retire' :
      h.phase === 'warning' && prev?.phase !== 'warning' ? 'warning' : undefined;
    if (kind) {
      const key = kind + ':' + h.segmentIndex + ':' + h.stageOrder;
      if (!sent.has(key)) {
        sent.add(key);
        emit({ type: kind, ...describe(h) });
      }
    }
    if (h.phase === 'retiring') continue;
    // Three pulses per firing time, not per polygon in the firing group.
    const remaining = h.activeAtSeconds! - time;
    const level = h.justActivated ? 3 : !h.active && remaining <= 0.3 + 1e-9 ? 2 :
      !h.active && remaining <= 0.6 + 1e-9 ? 1 : 0;
    if (!level) continue;
    const pulse = h.segmentIndex + ':' + h.activeAtSeconds + ':' + level;
    if (!state.pulses.has(pulse)) {
      state.pulses.add(pulse);
      emit({ type: 'countdown_tick', ...describe(h), level });
    }
  }
}

function finishWave(state: Simulation, segment: Segment, emit: EmitEvent) {
  const { pilot } = state;
  if (pilot.grazed.size && !pilot.damaged) emit({ type: 'wave_clear', kind: segment.kind, level: Math.min(7, pilot.grazeChain) });
  // Retiring parts overlap the next segment. Suppress intercepted shards until
  // their entire segment (including the fade) is out of view.
  for (const [id, index] of pilot.intercepted) {
    if (index !== segment.index) pilot.intercepted.delete(id);
  }
  pilot.floorUntil.clear();
  pilot.player.floorGraceTicks = 0;
  pilot.grazed.clear();
  pilot.damaged = false;
  state.pulses.clear();
}

export function simulate(state: Simulation, config: RunConfig, input: InputFrame) {
  const { frame: old, pilot, director } = state;
  const tick = old.tick + 1;
  const events: SimEvent[] = [];
  const emit: EmitEvent = event => events.push({ ...event, tick, seq: events.length });
  const pure = config.mode === 'pure';
  const slowedInterval = advancePilot(pilot, input, pure);
  const player = pilot.player;
  const worldUnits = old.worldUnits + (slowedInterval ? 1 : 2);
  const worldSeconds = (director.startSeconds / TICK_SECONDS + worldUnits / 2) * TICK_SECONDS;
  const sector = sectorView(worldSeconds);
  if (sector.sector !== old.sector) emit({ type: 'sector_advance', level: sector.sector });
  repairArmor(pilot, worldUnits, old.worldSeconds, worldSeconds);

  const last = director.segments.at(-1)!;
  const current = advanceDirector(director, worldSeconds);
  if (last !== current) finishWave(state, last, emit);
  // gap-29 samples the player's pre-move location when the aim is locked.
  updateTargets(current, worldSeconds, { x: player.prevX, y: player.prevY });
  const pattern = buildPattern(current);
  let hazards: HazardView[] = [];
  for (const seg of director.segments) {
    if (worldSeconds < seg.start + seg.duration) {
      hazards.push(...sampleHazards(seg, worldSeconds, seg === current ? pattern : undefined));
    }
  }
  const destroyed = pilot.intercepted;
  if (destroyed.size) hazards = hazards.filter(h => !destroyed.has(h.id));
  const previous = new Map(old.hazards.map(h => [h.id, h]));
  transitions(state, hazards, previous, worldSeconds, emit);
  const before = destroyed.size;
  const impacts = resolveContacts(pilot, tick, pure, previous, hazards, emit, worldUnits);
  if (destroyed.size !== before) hazards = hazards.filter(h => !destroyed.has(h.id));
  mirrorPassives(player);
  const chronoActive = player.chassis === 'oracle' && player.passiveActiveTicks > 0;
  const dead = impacts.length > 0 && !player.invulnerableTicks;
  const cleared = !dead && config.mode === 'drill' && worldSeconds >= current.start + current.stride;
  if (cleared) {
    finishWave(state, current, emit);
    emit({ type: 'drill_clear', kind: current.kind });
  }
  const hints = dead || cleared ? [] : [telegraph(current, worldSeconds, player, player.coreRadius, hazards, pattern)];
  state.frame = {
    tick, worldUnits, playerElapsedMs: tick * TICK_MS, worldElapsedMs: worldUnits * 5, worldSeconds,
    ...sector, ...trapView(current), chronoActive, player, hazards, hints, impacts,
    outcome: dead ? 'hit' : cleared ? 'cleared' : 'alive',
    grazeCount: pilot.grazeCount, grazeChain: pilot.grazeChain, encounteredKinds: director.seen,
  };
  return events;
}

export function summarize(frame: FrameView, config: RunConfig, effectiveSeed: number, practiceOnly: boolean): RunSummary {
  const killer = frame.outcome === 'hit' ? frame.impacts[0] : undefined;
  return {
    ...(practiceOnly ? { practiceOnly: true } : {}),
    version: ENGINE_VERSION, mode: config.mode, chassis: config.chassis, effectiveSeed,
    dailyKey: config.dailyKey, drillKind: config.drillKind, startSeconds: config.startSeconds ?? 0,
    ticks: frame.tick, worldUnits: frame.worldUnits, scoreMs: frame.worldElapsedMs,
    playerElapsedMs: frame.playerElapsedMs, maxSector: frame.sector, grazeCount: frame.grazeCount,
    outcome: frame.outcome === 'alive' ? 'interrupted' : frame.outcome,
    killerKind: killer?.kind ?? null, killerNumber: killer?.number ?? null,
    killerNameKo: killer ? getTrapCatalogEntry(killer.kind)!.nameKo : null,
    killerPartRole: killer?.partRole ?? null,
    killerMaterial: killer?.material ?? null, killerArchetype: killer?.archetype ?? null,
    encounteredKinds: [...frame.encounteredKinds],
  };
}
