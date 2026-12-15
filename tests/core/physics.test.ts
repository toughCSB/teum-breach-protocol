import { describe, expect, it } from 'vitest';
import type { ChassisId, HazardView, InputFrame, SimEvent } from '../../src/contracts/sim';
import { CHASSIS_LIST, createShowcaseSession, createSimSession, sampleAttractInput } from '../../src/core';
import { inside, sweep, touches } from '../../src/core/collision';
import { getChassisSpec, initialPlayer } from '../../src/core/chassis';
import { advancePilot, mirrorPassives, repairArmor, resolveContacts, type PilotState } from '../../src/core/physics';
import { initSimulation, simulate } from '../../src/core/simulation';

const idle: InputFrame = { qx: 0, qy: 0 };
const right = { ...idle, qx: 127 };
const left = { ...idle, qx: -127 };
function shape(changes: Partial<HazardView> = {}): HazardView {
  return {
    id: '0-plate', segmentIndex: 0, kind: 'wall', number: '01', partRole: 'plate', attackGroup: 'plate',
    material: 'HEAVY', archetype: 'crusher', x: 180, y: 322, w: 4, h: 30, angle: 0, active: true, phase: 'active',
    warningProgress: 1, countdownRatio: 0, progress: 0, opacity: 1, ...changes
  };
}
const shard = shape({ material: 'ENERGY', archetype: 'shard', id: '0-petal' });
const beam = shape({ material: 'ENERGY', archetype: 'beam', id: '0-scan' });
const floor = shape({ material: 'FLOOR', archetype: 'hatch', id: '0-tile' });

function fixture(chassis: ChassisId) {
  const state: PilotState = {
    player: initialPlayer(getChassisSpec(chassis), false),
    novaRecoveryTicks: 0, floorUntil: new Map(), lastGraze: 0, grazeCount: 0, grazeChain: 0, grazed: new Set(), intercepted: new Map(), damaged: false
  };
  let tick = 0;
  let previous = new Map<string, HazardView>();
  return {
    state, step(hazards: HazardView[], input = idle) {
      const payloads: Omit<SimEvent, 'tick' | 'seq'>[] = [];
      const emit = (event: Omit<SimEvent, 'tick' | 'seq'>) => { payloads.push(event); };
      const slow = advancePilot(state, input, false);
      const impacts = resolveContacts(state, ++tick, false, previous, hazards, emit);
      previous = new Map(hazards.map(h => [h.id, h]));
      mirrorPassives(state.player);
      return { p: state.player, slow, events: payloads.map(event => event.type), payloads, impacts };
    }
  };
}

describe('swept circle against moving OBBs', () => {
  it('uses the real radius at onset, for constant rotation, and between moving endpoints', () => {
    const box = shape({ x: 0, y: 0, w: 4, h: 10 });
    const a = { x: -15, y: 0 }, b = { x: 15, y: 0 };
    expect(touches(a, b, { ...box, phase: 'warning', active: false }, box, 4)).toBe(false);
    expect(touches(a, b, box, box, 2.3)).toBe(true);
    expect(touches(a, b, undefined, { ...box, active: false, phase: 'retiring' }, 4)).toBe(false);
    const edge = { x: 4.5, y: 0 };
    expect(inside(edge, box, 2.5)).toBe(true);
    expect(touches(edge, edge, box, box, 2.3)).toBe(false);
    expect(touches(edge, edge, box, box, 2.6)).toBe(true);
    expect(inside({ x: 4, y: 7 }, box, 2.6)).toBe(false);
    const rotated = { ...box, angle: Math.PI / 2 };
    expect(sweep({ x: 0, y: 4.5 }, { x: 0, y: 4.5 }, rotated, rotated, 2.3)).toBe(false);
    expect(sweep({ x: 0, y: 4.5 }, { x: 0, y: 4.5 }, rotated, rotated, 2.6)).toBe(true);
    expect(sweep(edge, edge, { ...box, x: -10 }, { ...box, x: 10, w: 6 }, 2.3)).toBe(true);
  });
  it('finds the swept tip at the angle wrap and distinguishes graze from contact', () => {
    const start = shape({ x: 0, y: 0, w: 40, h: 1, angle: Math.PI - 0.65 });
    const end = { ...start, angle: -Math.PI + 0.65 };
    const point = { x: 22.5, y: 0 };
    expect(inside(point, start, 4)).toBe(false);
    expect(inside(point, end, 4)).toBe(false);
    expect(sweep(point, point, start, end, 2.3)).toBe(false);
    expect(sweep(point, point, start, end, 2.6)).toBe(true);
    expect(sweep({ x: 26, y: 0 }, { x: 26, y: 0 }, start, end, 8.6)).toBe(true);
    expect(sweep({ x: 0, y: 15 }, { x: 0, y: 15 }, start, end, 4)).toBe(false);
  });
});

describe('event payloads for audio and rendering', () => {
  it('places sparks at the closest edge of a long horizontal or rotated part', () => {
    const wide = shape({ x: 100, y: 314, w: 220, h: 4 });
    const rotated = shape({ x: 172, y: 242, w: 220, h: 4, angle: Math.PI / 2 });
    for (const [hazard, x, y] of [[wide, 180, 316], [rotated, 174, 322]] as const) {
      const { payloads } = fixture('vanguard').step([hazard]);
      expect(payloads).toHaveLength(1);
      expect(payloads[0]).toMatchObject({ type: 'graze', hazardId: hazard.id, material: 'HEAVY', level: 1 });
      expect(payloads[0].x).toBeCloseTo(x, 10);
      expect(payloads[0].y).toBeCloseTo(y, 10);
    }
  });

  it('keeps a swept-only graze local when the part has already left the player', () => {
    const { state } = fixture('vanguard');
    const part = shape({ x: 230, y: 316, w: 2, h: 2 });
    const emitted: Omit<SimEvent, 'tick' | 'seq'>[] = [];
    resolveContacts(state, 1, false, new Map([[part.id, { ...part, x: 130 }]]),
      [part], event => emitted.push(event));
    expect(emitted[0]).toMatchObject({ type: 'graze', x: 180, y: 322 });
  });
});

describe('movement-only input', () => {
  it.each(CHASSIS_LIST.map(spec => spec.id))('ignores the removed buttons on %s, even for the RLE ledger', chassis => {
    const config = { mode: 'tactical' as const, chassis, seed: 14 };
    const plain = createSimSession(config);
    const noisy = createSimSession(config);
    for (let t = 0; t < 32; t++) {
      const a = plain.step(right);
      const b = noisy.step({ ...right, focus: t % 2 === 0, skillPressed: t % 3 === 0 });
      expect(b).toEqual(a);
      expect(b.frame.player.focusing).toBe(false);
      expect(b.frame.player.blinkPreview).toBeUndefined();
      expect(b.events.some(e => e.type === 'skill_cast')).toBe(false);
    }
    expect(noisy.getReplayRecord()).toEqual(plain.getReplayRecord());
    expect(noisy.getReplayRecord().segments).toEqual([{ n: 32, qx: 127, qy: 0, flags: 0 }]);
  });

  it('keeps Pure movement, collision and all five skins free of passive effects', () => {
    for (const { id } of CHASSIS_LIST) {
      const run = createSimSession({ mode: 'pure', seed: 14, chassis: id });
      const { frame, events } = run.step({ qx: 127, qy: 127, focus: true, skillPressed: true });
      expect(Math.hypot(frame.player.vx, frame.player.vy)).toBeCloseTo(5.2, 10);
      expect(frame.player).toMatchObject({
        coreRadius: 4, grazeRadius: 4, barriers: 0, passiveActiveTicks: 0,
        passiveCooldownTotal: 0, prismMaxCharges: 0, interceptorCharges: 0, wardActive: false, phaseCloakReady: false, phaseFlashTicks: 0, floorGraceTicks: 0,
      });
      expect(frame.worldUnits).toBe(2);
      expect(events.some(e => e.type === 'skill_cast')).toBe(false);
    }
  });

  it('emits only quantized axes from attract and mirrors passive timers for every chassis', () => {
    for (const { id } of CHASSIS_LIST) {
      const run = createSimSession({ mode: 'drill', seed: 1, chassis: id,
        drillKind: id === 'bulwark' ? 'downpour' : 'moving-dock', startSeconds: 60 });
      for (let i = 0; i < 220 && run.getFrame().outcome === 'alive'; i++) {
        const input = id === 'bulwark' ? idle : sampleAttractInput(run);
        expect(Object.keys(input).sort()).toEqual(['qx', 'qy']);
        const p = run.step(input).frame.player;
        expect(p.skillActiveTicks).toBe(p.passiveActiveTicks);
        expect(p.skillCooldownRemaining).toBe(p.passiveCooldownRemaining);
        expect(p.skillCooldownTotal).toBe(p.passiveCooldownTotal);
        expect(p.wardActive).toBe((p.interceptorCharges ?? 0) > 0);
      }
    }
  });
});

describe('breach-03 automatic passives', () => {
  const near = shape({ x: 188 });
  const hunter = shape({ id: '0-hunter', archetype: 'drone' });

  it('counts 3600 elapsed world units from Vanguard shield loss, including an odd half step', () => {
    const a = fixture('vanguard');
    expect(a.state.player).toMatchObject({ barriers: 1, maxBarriers: 1, passiveCooldownTotal: 1800 });
    const hit = a.step([beam]);
    expect(hit.events).toEqual(['barrier_break']);
    expect(hit.p).toMatchObject({ barriers: 0, passiveCooldownRemaining: 1800, invulnerableTicks: 80 });
    repairArmor(a.state, 3601, 62.995, 63);
    expect(a.state.player).toMatchObject({ barriers: 0, passiveCooldownRemaining: 1 });
    repairArmor(a.state, 3602, 63, 63.005);
    expect(a.state.player).toMatchObject({ barriers: 1, passiveCooldownRemaining: 0 });
  });

  it('starts Phantom ready and protects one uninterrupted energy attack, not re-entry', () => {
    const a = fixture('phantom');
    expect(a.state.player).toMatchObject({ coreRadius: 1.8, barriers: 0, phaseCloakReady: true });
    expect(a.step([], right).p.vx).toBeCloseTo(5.824, 10);
    a.step([], left);
    expect(a.step([near]).events).toEqual(['graze']);
    const pass = a.step([beam, { ...beam, id: '0-same-wave' }]);
    expect(pass.events).toEqual(['phase_pass']);
    expect(pass.payloads[0]).toMatchObject({ chassis: 'phantom', hazardId: beam.id, material: 'ENERGY' });
    expect(pass.p).toMatchObject({
      phaseCloakReady: false, passiveCooldownRemaining: 650, phaseFlashTicks: 28, invulnerableTicks: 0,
    });
    for (let i = 1; i <= 35; i++) expect(a.step([beam]).impacts).toEqual([]);
    expect(a.state.player.phaseFlashTicks).toBe(0);
    a.step([]);
    expect(a.step([beam]).events).toEqual(['death']);
  });

  it('recharges after 650 ticks and never extends the pass to HEAVY, FLOOR or another beam', () => {
    const a = fixture('phantom');
    expect(a.step([shard]).events).toEqual(['phase_pass']);
    for (let i = 1; i < 650; i++) a.step([]);
    expect(a.state.player).toMatchObject({ phaseCloakReady: false, passiveCooldownRemaining: 1 });
    expect(a.step([]).p).toMatchObject({ phaseCloakReady: true, passiveCooldownRemaining: 0 });
    expect(a.step([beam]).events).toEqual(['phase_pass']);
    for (const h of [shape(), floor, { ...beam, id: 'other', attackGroup: 'other' }]) {
      const b = fixture('phantom');
      b.step([beam]);
      expect(b.step([beam, h]).events).toEqual(['death']);
    }
    expect(fixture('phantom').step([hunter]).events).toEqual(['death']);
    expect(fixture('phantom').step([floor]).events).toEqual(['death']);
  });

  it('detects Oracle danger at 26px from a rotated edge without requiring a graze', () => {
    const a = fixture('oracle');
    const danger = shape({ x: 208, y: 252, w: 200, h: 4, angle: Math.PI / 2 });
    expect(a.step([{ ...danger, x: 208.01 }]).events).toEqual([]);
    expect(a.step([{ ...danger, phase: 'warning', active: false }]).events).toEqual([]);
    const trigger = a.step([danger]);
    expect(trigger.events).toEqual(['skill_cast']);
    expect(trigger.p).toMatchObject({ passiveActiveTicks: 160, passiveCooldownRemaining: 750 });
    expect(a.state.grazeCount).toBe(0);
    let slowTicks = 0;
    for (let i = 1; i <= 750; i++) {
      const step = a.step([danger]);
      if (step.slow) slowTicks++;
      if (step.events.length) throw new Error('Stationary threat triggered again');
    }
    expect(slowTicks).toBe(160);
    expect(a.state.player.passiveCooldownRemaining).toBe(0);
    a.step([]);
    expect(a.step([danger]).events).toEqual(['skill_cast']);
  });

  it('integrates exactly 160 half-speed intervals and allows a fresh threat on cooldown expiry', () => {
    const a = fixture('oracle');
    expect(a.step([near]).events).toContain('skill_cast');
    for (let i = 1; i < 750; i++) {
      const step = a.step(i === 748 ? [near] : [], i % 2 ? left : right);
      expect(step.slow).toBe(i <= 160);
      expect(Math.abs(step.p.vx)).toBeCloseTo(4.992, 9);
      expect(step.events).not.toContain('skill_cast');
    }
    expect(a.step([near]).events).toContain('skill_cast');
    const run = createShowcaseSession('oracle');
    for (let t = 0; t < 308; t++) run.step(sampleAttractInput(run));
    expect(run.getFrame()).toMatchObject({ chronoActive: true, worldUnits: 616, grazeCount: 0 });
    for (let i = 1; i <= 160; i++) {
      const { frame } = run.step(sampleAttractInput(run));
      expect(frame.worldUnits).toBe(616 + i);
      expect(frame.chronoActive).toBe(i < 160);
    }
    expect(run.step(sampleAttractInput(run)).frame.worldUnits).toBe(778);
  });

  it('starts Bulwark with one of two drones, rebuilds serially and removes intercepted objects by ID', () => {
    const a = fixture('bulwark');
    expect(a.state.player).toMatchObject({
      barriers: 3, maxBarriers: 3, interceptorCharges: 1, interceptorMaxCharges: 2,
      passiveCooldownRemaining: 650, wardActive: true,
    });
    expect(a.step([], right).p.vx).toBeCloseTo(4.368, 10);
    a.step([], left);
    const first = a.step([shard]);
    expect(first.events).toEqual(['skill_ward_block']);
    expect(first.p).toMatchObject({ interceptorCharges: 0, passiveCooldownRemaining: 647, wardActive: false });
    for (let tick = 4; tick < 650; tick++) a.step([]);
    expect(a.state.player.passiveCooldownRemaining).toBe(1);
    expect(a.step([shard]).p).toMatchObject({ interceptorCharges: 1, passiveCooldownRemaining: 650 });
    for (let i = 1; i <= 650; i++) a.step([]);
    expect(a.state.player).toMatchObject({ interceptorCharges: 2, passiveCooldownRemaining: 0, wardActive: true });
    expect(a.step([hunter]).events).toEqual(['skill_ward_block']);
    expect(a.step([hunter, shard]).events).toEqual([]);
    expect(a.step([{ ...shard, id: '0-another' }]).p).toMatchObject({
      interceptorCharges: 0, passiveCooldownRemaining: 648, barriers: 3,
    });
    expect(a.step([{ ...hunter, id: '1-other' }]).events).toEqual(['barrier_break']);
  });

  it('keeps the floor live and grants its group just 35 ticks even with a spare drone', () => {
    const a = fixture('bulwark');
    for (let i = 0; i < 650; i++) a.step([]);
    const first = a.step([floor, { ...floor, id: 'adjacent-tile' }]);
    expect(first.events).toEqual(['skill_ward_block']);
    expect(first.p).toMatchObject({ floorGraceTicks: 35, interceptorCharges: 1, barriers: 3 });
    expect(a.state.intercepted.has(floor.id)).toBe(false);
    for (let i = 1; i < 35; i++) expect(a.step([floor]).events).toEqual([]);
    expect(a.state.player.floorGraceTicks).toBe(1);
    const late = a.step([floor]);
    expect(late.events).toEqual(['barrier_break']);
    expect(late.p).toMatchObject({ floorGraceTicks: 0, interceptorCharges: 1, barriers: 2 });
  });

  it('limits floor grace to the covered attack and never shields a laser or press with a drone', () => {
    for (const other of [shape(), beam, { ...floor, id: 'other-floor', attackGroup: 'different' }]) {
      const a = fixture('bulwark');
      a.step([floor]);
      expect(a.step([floor, other]).impacts).toEqual([other]);
    }
    const b = fixture('bulwark');
    const hit = b.step([beam, shape()]);
    expect(hit.impacts).toHaveLength(2);
    expect(hit.p).toMatchObject({ barriers: 2, interceptorCharges: 1, invulnerableTicks: 80 });
    for (let t = 1; t < 80; t++) expect(b.step([beam]).impacts).toHaveLength(0);
    expect(b.step([beam]).events).toEqual(['barrier_break']);
  });

  it('repairs only one missing plate on each 45-second absolute world boundary', () => {
    for (const seconds of [30, 45, 60, 90, 135]) {
      const config = { mode: 'drill' as const, chassis: 'bulwark' as const, seed: 8, drillKind: 'wall', startSeconds: seconds - 0.01 };
      const state = initSimulation(config, 8);
      state.pilot.player.barriers = 1;
      simulate(state, config, idle);
      expect(state.frame.player.barriers).toBe(seconds % 45 === 0 ? 2 : 1);
      expect(state.frame.sector).toBe(Math.min(4, 1 + Math.floor(seconds / 30)));
    }
  });

  function chargedNova() {
    const a = fixture('nova');
    const edge = shape({ x: 194 }); // 12px from the surface, outside the old band.
    expect(a.state.player).toMatchObject({ prismMaxCharges: 3, grazeRadius: 12.6 });
    expect(a.step([edge, { ...edge, id: 'same' }]).p.prismCharges).toBe(1);
    expect(a.step([edge]).events).toEqual([]);
    expect(a.step([{ ...edge, attackGroup: 'second' }]).p.prismCharges).toBe(2);
    const cast = a.step([{ ...edge, attackGroup: 'third' }, { ...edge, attackGroup: 'fourth' }]);
    expect(cast.payloads.filter(e => e.type === 'skill_cast')).toEqual([
      { type: 'skill_cast', chassis: 'nova', x: 180, y: 322 },
    ]);
    expect(cast.p).toMatchObject({ prismCharges: 0, invulnerableTicks: 65, passiveActiveTicks: 65 });
    return a;
  }

  it('ramps Nova to 128% over six movements, then returns over six and never coasts', () => {
    const a = chargedNova();
    let speed = 5.2;
    for (let t = 1; t <= 65; t++) {
      const out = a.step([shape({ w: 100 })], t % 2 ? right : left);
      const current = Math.abs(out.p.vx);
      if (t <= 6) expect(current).toBeGreaterThan(speed);
      if (t >= 6) expect(current).toBeCloseTo(6.656, 10);
      if (t < 6) expect(current).toBeLessThan(6.656);
      speed = current;
      expect(out.impacts).toEqual([]);
      expect(out.p.invulnerableTicks).toBe(65 - t);
    }
    for (let i = 1; i <= 6; i++) {
      const current = Math.abs(a.step([], i % 2 ? left : right).p.vx);
      expect(current).toBeLessThan(speed);
      if (i < 6) expect(current).toBeGreaterThan(5.2);
      speed = current;
    }
    expect(speed).toBeCloseTo(5.2, 10);
    const b = chargedNova();
    b.step([], right);
    expect(b.step([], idle).p).toMatchObject({ vx: 0, vy: 0 });
    expect(b.step([], left).p.vx).toBeLessThan(0);
  });

  it('does not charge during immunity or protect movement 66', () => {
    const a = chargedNova();
    for (let t = 0; t < 65; t++) {
      const out = a.step([beam, { ...near, attackGroup: 'fresh-' + t }]);
      expect(out.events).toEqual([]);
      expect(out.p.prismCharges).toBe(0);
    }
    expect(a.step([beam]).events).toEqual(['death']);
  });

  it('does not turn a fatal contact and third graze in the same tick into an escape', () => {
    const a = fixture('nova');
    for (let t = 0; t < 2; t++) a.step([{ ...near, attackGroup: String(t) }]);
    expect(a.step([near, beam]).events).toEqual(['death']);
    expect(a.state.player.prismCharges).toBe(2);
  });
});
