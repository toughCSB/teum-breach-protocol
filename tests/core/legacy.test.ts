import { describe, expect, it } from 'vitest';
import { createSimSession, sampleAttractInput, TRAP_CATALOG } from '../../src/core';
import { createDirector, nextSegment } from '../../src/core/director';
import { sampleHazards } from '../../src/core/hazards';
import { updateTargets } from '../../src/core/patterns/targeting';
import type { HazardView, Vec2 } from '../../src/contracts/sim';
import type { Segment } from '../../src/core/patterns/types';

type OriginalHazard = Pick<HazardView, 'id' | 'x' | 'y' | 'w' | 'h' | 'angle' | 'phase' | 'active' | 'opacity' | 'progress' | 'style'> & { warning: number };
interface Original {
  step(move?: Vec2): void;
  tick: number;
  worldSeconds: number;
  player: Vec2;
  hazards: OriginalHazard[];
  alive: boolean;
  cleared: boolean;
  impacts?: OriginalHazard[];
  director: { next(): Segment; segments: Segment[] };
}
// Only this comparison test imports the untouched reference. Production has no JS fallback.
const path = '../../.reference/legacy-game.js';
const { r: Legacy } = await import(path) as { r: new (seed: number, kind?: string, start?: number) => Original };

describe('gap-29 parity', () => {
  it('preserves both RNG streams, selections, geometry seeds and schedule', () => {
    for (const seed of [0, 1, 19, 293493, 0xFFFFFFFF]) {
      const legacy = new Legacy(seed);
      const d = createDirector(seed, false);
      for (let i = 0; i < 140; i++) {
        const old = legacy.director.next();
        const { first, ...current } = i ? nextSegment(d) : d.segments[0];
        expect(current, `seed ${seed}, segment ${i}`).toEqual(old);
      }
    }
  });

  it('matches every part of all 62 drills at each 100Hz sample through retirement', () => {
    expect(TRAP_CATALOG.map(t => t.number)).toEqual(Array.from({ length: 62 }, (_, i) => String(i + 1).padStart(2, '0')));
    const materials = new Set<string>();
    const variantSeeds = new Map<number, number>();
    for (let seed = 0; seed < 128 && variantSeeds.size < 4; seed++) {
      const original = new Legacy(seed, 'wall');
      variantSeeds.set(original.director.next().variant, seed);
    }
    expect(variantSeeds.size).toBe(4);
    for (const { kind, number } of TRAP_CATALOG) {
      let active = 0;
      for (const [variant, seed] of variantSeeds) for (const offset of [0, 30, 60, 90]) {
        const legacy = new Legacy(seed, kind, offset);
        const seg = createDirector(seed, false, kind, offset).segments[0];
        expect(seg.variant).toBe(variant);
        const limit = Math.ceil(seg.duration * 100);
        for (let tick = 1; tick <= limit; tick++) {
          // Continue observing the pattern after contact so later waves are covered too.
          legacy.alive = true;
          legacy.cleared = false;
          legacy.impacts = undefined;
          const player = { ...legacy.player };
          legacy.step({ x: Math.sin(tick / 45) * 3, y: Math.cos(tick / 51) * 2 });
          updateTargets(seg, legacy.worldSeconds, player);
          const parts = sampleHazards(seg, legacy.worldSeconds);
          const check = (why: string) => { throw new Error(`${kind} variant ${seg.variant} at ${tick}: ${why}`); };
          if (legacy.hazards.length !== parts.length) check('different part count');
          for (let i = 0; i < parts.length; i++) {
            const h = parts[i], old = legacy.hazards[i];
            if (h.id !== old.id || h.number !== number || h.phase !== old.phase || h.style !== old.style ||
              h.warningProgress !== old.warning) check(h.id + ' identity, style or warning');
            for (const key of ['x', 'y', 'w', 'h', 'angle', 'opacity', 'progress'] as const) {
              if (!Number.isFinite(h[key]) || h[key] !== old[key]) check(h.id + ' ' + key + ' ' + h[key] + ' vs ' + old[key]);
            }
            if (!h.partRole || !h.attackGroup || !h.stageOrder || !h.anchorPoint || !h.flowDir ||
              !(h.countdownRatio >= 0 && h.countdownRatio <= 1) ||
              Math.abs(Math.hypot(h.flowDir.x, h.flowDir.y) - 1) > 1e-8) check(h.id + ' metadata');
            materials.add(h.material + ':' + h.archetype);
            if (h.active) active++;
          }
        }
      }
      expect(active, kind).toBeGreaterThan(0);
    }
    expect(materials).toEqual(new Set(['HEAVY:crusher', 'HEAVY:rotor', 'HEAVY:drone', 'ENERGY:beam', 'ENERGY:shard', 'FLOOR:hatch']));
  }, 60000);

  it('matches live Pure movement, hit tick and collider IDs with normalized inputs', () => {
    for (const seed of [1, 5, 253, 854, 123456, 43210, 40001, 677]) {
      const legacy = new Legacy(seed);
      const session = createSimSession({ mode: 'pure', chassis: 'bulwark', seed });
      for (let k = 0; k < 3000 && legacy.alive; k++) {
        const qx = k % 200 < 120 ? 127 : -44, qy = k % 77 < 32 ? -64 : 61;
        const norm = Math.max(127, Math.hypot(qx, qy));
        legacy.step({ x: qx / norm * 5.2, y: qy / norm * 5.2 });
        const { frame } = session.step({ qx, qy });
        if (Math.hypot(frame.player.x - legacy.player.x, frame.player.y - legacy.player.y) > 1e-9 ||
          (frame.outcome === 'alive') !== legacy.alive) throw new Error(`Pure divergence: seed ${seed}, tick ${k + 1}`);
        if (!legacy.alive) expect(frame.impacts.map(h => h.id)).toEqual(legacy.impacts!.map(h => h.id));
      }
    }
  });

  it('produces legal controllable attract inputs and metadata for every trap', () => {
    for (const { kind } of TRAP_CATALOG) {
      const session = createSimSession({ mode: 'drill', drillKind: kind, chassis: 'bulwark', seed: 95 });
      let active = false;
      for (let t = 0; t < 1000 && session.getFrame().outcome === 'alive'; t++) {
        const { frame } = session.step(sampleAttractInput(session));
        if (frame.hazards.some(h => h.justActivated)) active = true;
        if (frame.hazards.some(h => h.justActivated && !h.active)) throw new Error('Invalid ignition');
      }
      expect(active, kind).toBe(true);
      expect(session.getFrame().outcome, kind).toBe('cleared');
    }
  }, 30000);
});
