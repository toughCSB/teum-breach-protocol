import { describe, expect, it } from 'vitest';
import { createSimSession, getTrapCatalogEntry, sampleAttractInput } from '../../src/core';
import { createDirector, nextSegment } from '../../src/core/director';
import { orientation } from '../../src/core/patterns/geometry';
import type { SimEvent } from '../../src/contracts/sim';

const idle = { qx: 0, qy: 0 };
describe('director and telegraphs', () => {
  it('enforces six warmups, tier gates, first encounters and deterministic bag refill', () => {
    const allowed = new Set(['wall', 'shutter', 'domino-floor', 'fork-wall', 'moving-dock', 'piston-rack',
      'zipper', 'outward-wave', 'expanding-frame', 'split-comet', 'corner-sweep', 'pendulum-pair']);
    const firstSix = new Set<string>();
    for (let seed = 0; seed < 64; seed++) {
      const d = createDirector(seed, true);
      const seen = new Set<string>();
      for (let i = 0; i < 126; i++) {
        const seg = i ? nextSegment(d) : d.segments[0];
        const stage = getTrapCatalogEntry(seg.kind)!.unlockStage;
        if (i < 6) {
          firstSix.add(seg.kind);
          expect(allowed.has(seg.kind)).toBe(true);
        }
        if (seg.start < 30) expect(stage).toBe(1);
        if (seg.start < 60) expect(stage).not.toBe(3);
        expect(seg.first).toBe(!seen.has(seg.kind));
        seen.add(seg.kind);
        if (i === 61) expect(seen.size).toBe(62);
      }
    }
    expect(firstSix.size).toBeGreaterThanOrEqual(6);
  });
  it('adds 250ms to the first encounter and ignores recent verbs on daily runs', () => {
    const seed = 67;
    const seg = createDirector(seed, true).segments[0];
    const old = createDirector(seed, false, seg.kind).segments[0];
    expect(seg.warning).toBeCloseTo(old.warning + 0.25, 12);
    const a = createSimSession({ mode: 'daily', chassis: 'nova', seed, recentOpeningVerbs: ['gate', 'follow'] });
    const b = createSimSession({ mode: 'tactical', chassis: 'nova', seed });
    expect(a.effectiveSeed).toBe(seed);
    expect(a.getFrame().activeTrapKind).toBe(b.getFrame().activeTrapKind);
    expect(a.step(idle).frame.hazards).toEqual(b.step(idle).frame.hazards);
  });
  it('does not present a moving rush aim as a safe pocket', () => {
    const run = createSimSession({ mode: 'drill', seed: 73, chassis: 'oracle', drillKind: 'rush' });
    const first = run.step({ ...idle, qx: 127 }).frame;
    expect(first.hints[0]).toMatchObject({ state: 'tracking', point: { x: 180, y: 322 } });
    const second = run.step(idle).frame;
    expect(second.hints[0].point.x).toBe(first.player.x);
    for (let i = 0; i < 80; i++) run.step(idle);
    const locked = run.getFrame().hints[0];
    expect(locked.state).toBe('locked');
    expect(locked.point).not.toEqual(second.hints[0].point);
  });
  it('emits three timed pulses, one graze chord on clean exit, and none after shield loss', () => {
    const run = createSimSession({ mode: 'drill', seed: 17, chassis: 'vanguard', drillKind: 'moving-dock' });
    const seg = createDirector(17, false, 'moving-dock').segments[0];
    const { point, width } = orientation(seg.variant);
    // The quay has already moved ~4px when its opening animation becomes lethal.
    const target = point((seg.seed % 2 ? 1 : -1) * width * 0.29 + 56, 0);
    const events: SimEvent[] = [];
    let ignitions = 0;
    while (run.getFrame().outcome === 'alive' && run.getFrame().tick < 1000) {
      const { player, grazeCount } = run.getFrame();
      const dx = target.x - player.x, dy = target.y - player.y;
      const scale = 127 / Math.max(5.2, Math.hypot(dx, dy));
      const input = grazeCount ? sampleAttractInput(run) : { ...idle, qx: Math.round(dx * scale), qy: Math.round(dy * scale) };
      const result = run.step(input);
      events.push(...result.events);
      if (result.frame.hazards.some(h => h.justActivated)) ignitions++;
    }
    const pulses = events.filter(e => e.type === 'countdown_tick');
    expect(pulses.map(e => e.level)).toEqual([1, 2, 3]);
    expect(pulses[2].tick - pulses[0].tick).toBe(60);
    expect(ignitions).toBe(1);
    expect(events.filter(e => e.type === 'wave_clear'), events.map(e => e.type + '@' + e.tick).join(', ')).toHaveLength(1);
    expect(run.getFrame().outcome).toBe('cleared');
    const damaged = createSimSession({ mode: 'drill', seed: 17, chassis: 'vanguard', drillKind: 'wall' });
    const sounds: string[] = [];
    while (damaged.getFrame().outcome === 'alive' && damaged.getFrame().tick < 1200) {
      sounds.push(...damaged.step(idle).events.map(e => e.type));
    }
    expect(sounds).toContain('graze');
    expect(sounds).toContain('barrier_break');
    expect(sounds).not.toContain('wave_clear');
    expect(damaged.getFrame().outcome).toBe('cleared');
  });
});
