import { describe, expect, it } from 'vitest';
import type { InputFrame, RunConfig, SimSession } from '../../src/contracts/sim';
import { createSimSession, getTrapCatalogEntry, sampleAttractInput } from '../../src/core';
import { createReplayPlayer, verifyReplay } from '../../src/replay';

const idle: InputFrame = { qx: 0, qy: 0 };
const tactical: RunConfig = { mode: 'tactical', chassis: 'vanguard', seed: 1 };
const drill: RunConfig = { mode: 'drill', chassis: 'oracle', seed: 1, drillKind: 'wall', startSeconds: 60 };

function die(config: RunConfig) {
  const session = createSimSession(config);
  for (let n = 0; n < 2000 && session.getFrame().outcome === 'alive'; n++) session.step(idle);
  expect(session.getFrame().outcome).toBe('hit');
  return session;
}

function flyUntil(session: SimSession, tick: number) {
  while (session.getFrame().tick < tick && session.getFrame().outcome === 'alive') {
    session.step(sampleAttractInput(session));
  }
  expect(session.getFrame().tick).toBe(tick);
}

describe('fatal part metadata', () => {
  it('reports the actual curtain beam of #61 in live, verified and replay summaries', () => {
    const session = createSimSession({ mode: 'drill', chassis: 'nova', drillKind: 'lattice-lift', seed: 0 });
    const diagonal = { ...idle, qx: -127, qy: -127 };
    for (let t = 0; t < 268; t++) session.step(t < 22 ? diagonal : idle);
    expect(getTrapCatalogEntry('lattice-lift')?.primaryMaterial).toBe('HEAVY');
    const record = session.getReplayRecord();
    const result = session.interrupt();
    expect(result).toMatchObject({
      outcome: 'hit', killerKind: 'lattice-lift', killerPartRole: 'curtain-1--1',
      killerMaterial: 'ENERGY', killerArchetype: 'beam',
    });
    expect(verifyReplay(record).summary).toEqual(result);
    expect(createReplayPlayer(record).summary).toEqual(result);
  });

  it('lets Phantom pass the same #61 beam but die on the following physical lift', () => {
    const session = createSimSession({ mode: 'drill', chassis: 'phantom', drillKind: 'lattice-lift', seed: 0 });
    const events = [];
    for (let t = 0; t < 272; t++) {
      const { events: current } = session.step(t < 22 ? { qx: -127, qy: -127 } : idle);
      events.push(...current.filter(e => e.type === 'phase_pass'));
    }
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ hazardId: '0-curtain-1--1', tick: 268 });
    expect(session.getFrame().player.phaseFlashTicks).toBe(24);
    const summary = session.interrupt();
    expect(summary).toMatchObject({ ticks: 272, outcome: 'hit', killerPartRole: 'lift-1--1', killerMaterial: 'HEAVY' });
    expect(verifyReplay(session.getReplayRecord()).summary).toEqual(summary);
  });

  it('does not label an absorbed hit as the cause of an interruption', () => {
    const run = createSimSession(tactical);
    for (let n = 0; n < 424 && run.getFrame().impacts.length === 0; n++) run.step(idle);
    expect(run.getFrame().impacts.length).toBeGreaterThan(0);
    expect(run.interrupt()).toMatchObject({ outcome: 'interrupted', killerMaterial: null, killerArchetype: null });
  });
});

describe('Rewind & Takeover objective', () => {
  it('requires the original fatal segment to finish even after passing the old death tick', () => {
    const original = die(tactical);
    expect(original.getFrame().tick).toBe(424);
    const player = createReplayPlayer(original.getReplayRecord());
    const early = player.forkForTakeover();
    expect(early.startTick).toBe(324);
    expect(early.session.interrupt().redeemedTargetSegment).toBe(false);

    // zipper retires at 5.126923... seconds. It is still active after tick 424 + 35.
    for (const tick of [512, 513]) {
      const { session } = player.forkForTakeover();
      flyUntil(session, tick);
      expect(session.getFrame().activeTrapKind).toBe(tick === 512 ? 'zipper' : 'split-comet');
      expect(session.interrupt()).toMatchObject({ practiceOnly: true, redeemedTargetSegment: tick === 513 });
    }
    expect(player.summary.redeemedTargetSegment).not.toBe(true);
    expect(original.interrupt().redeemedTargetSegment).not.toBe(true);
  });

  it('targets the fatal segment even when the fork starts in a previous segment', () => {
    const origin = die({ ...tactical, seed: 2 });
    expect(origin.getFrame().impacts[0]).toMatchObject({ kind: 'domino-floor', segmentIndex: 1 });
    const first = origin.forkAtTick(0).session;
    flyUntil(first, 407);
    expect(first.getFrame().activeTrapKind).toBe('domino-floor');
    expect(first.interrupt().redeemedTargetSegment).toBe(false);

    const later = origin.forkAtTick(0).session;
    flyUntil(later, 931);
    expect(later.getFrame().activeTrapKind).toBe('expanding-frame');
    for (let t = 0; t < 2000; t++) {
      const { summary } = later.step(idle);
      if (summary) {
        expect(summary).toMatchObject({ outcome: 'hit', practiceOnly: true, redeemedTargetSegment: true });
        const again = later.forkAtTick(summary.ticks - 1).session;
        expect(again.interrupt().redeemedTargetSegment).toBe(false);
        return;
      }
    }
    throw new Error('Expected a subsequent death after clearing the target');
  });

  it('uses the world clock including the drill offset, with slow motion on the branch only', () => {
    const origin = die({ ...drill, drillKind: 'moving-dock' });
    expect(origin.getFrame().grazeCount).toBe(0);
    const player = createReplayPlayer(origin.getReplayRecord());
    // Approach the quay without touching the graze band. 160 slow ticks cost 80 extra pilot ticks.
    for (const tick of [386, 387]) {
      const { session } = player.forkForTakeover();
      flyUntil(session, 150);
      for (let t = 150; t < 156; t++) session.step({ qx: 127, qy: 0 });
      expect(session.getFrame().chronoActive).toBe(true);
      flyUntil(session, tick);
      const frame = session.getFrame();
      expect(frame.grazeCount).toBe(0);
      expect(frame.worldSeconds).toBeCloseTo(tick === 386 ? 63.06 : 63.07, 10);
      expect(session.interrupt()).toMatchObject({
        outcome: tick === 386 ? 'interrupted' : 'cleared', redeemedTargetSegment: tick === 387,
        killerMaterial: null, killerArchetype: null,
      });
    }
  });

  it('does not award a repeat death or create a target from a nonfatal source', () => {
    const original = die(tactical);
    const repeat = original.forkAtTick(324).session;
    for (let t = 324; t < 424; t++) repeat.step(idle);
    expect(repeat.interrupt()).toMatchObject({ outcome: 'hit', redeemedTargetSegment: false });

    const completed = createSimSession(drill);
    flyUntil(completed, 341);
    expect(completed.getFrame().outcome).toBe('cleared');
    const interrupted = createSimSession(drill);
    interrupted.step(idle);
    interrupted.interrupt();
    for (const source of [completed, interrupted]) {
      const { session } = createReplayPlayer(source.getReplayRecord()).forkForTakeover(0);
      flyUntil(session, 341);
      expect(session.interrupt()).toMatchObject({ outcome: 'cleared', redeemedTargetSegment: false });
    }
  });
});
