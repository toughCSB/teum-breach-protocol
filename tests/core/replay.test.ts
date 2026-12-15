import { describe, expect, it } from 'vitest';
import type { FrameView, InputFrame, ReplayRecord } from '../../src/contracts/sim';
import { createShowcaseSession, createSimSession, dailyKeyToSeed, formatTimeMs, sampleAttractInput } from '../../src/core';
import { createReplayPlayer, verifyReplay } from '../../src/replay';

const idle: InputFrame = { qx: 0, qy: 0 };
function recordDeath() {
  const session = createSimSession({ mode: 'tactical', seed: 1, chassis: 'vanguard', recentOpeningVerbs: ['gate', 'beat'] });
  const frames = [session.getFrame()];
  for (let tick = 0; tick < 9000 && session.getFrame().outcome === 'alive'; tick++) {
    frames.push(session.step({ ...idle, qx: tick < 50 ? -90 : 0 }).frame);
  }
  return { frames, session, record: session.getReplayRecord() };
}

describe('replay', () => {
  it('replays RLE and reads arbitrary indices without exposing writable checkpoint state', () => {
    const { frames, session, record } = recordDeath();
    expect(record.expectedOutcome).toBe('hit');
    expect(record.totalTicks).toBeGreaterThan(400);
    expect(record.segments).toEqual([
      { n: 50, qx: -90, qy: 0, flags: 0 },
      { n: record.totalTicks - 50, qx: 0, qy: 0, flags: 0 },
    ]);
    expect(record.segments.reduce((n, s) => n + s.n, 0)).toBe(record.totalTicks);
    expect(record.effectiveSeed).toBe(session.effectiveSeed);
    const verified = verifyReplay(JSON.parse(JSON.stringify(record)));
    expect(verified.valid).toBe(true);
    const player = createReplayPlayer(record);
    expect(player.summary).toEqual(verified.summary);
    for (const tick of [0, 1, 8, 10, 199, 200, 201, 399, 401, 51, record.totalTicks, record.totalTicks - 1, 20, 21, 0]) {
      expect(player.frameAtTick(tick)).toEqual(frames[tick]);
    }
    player.frameAtTick(200).player.x = -1;
    expect(player.frameAtTick(200)).toEqual(frames[200]);
    expect(player.frameAtTick(-1).tick).toBe(0);
    expect(player.frameAtTick(Infinity).tick).toBe(0);
    expect(player.frameAtTick(record.totalTicks + 10).outcome).toBe('hit');
    expect(session.step(idle).events).toEqual([]);
    expect(session.getReplayRecord()).toEqual(record);
  });

  it('forks a live input prefix, preserves the full ghost, and re-aims independently', () => {
    const { frames, record, session } = recordDeath();
    const player = createReplayPlayer(record);
    expect(player.forkForTakeover(player.totalTicks).session.getFrame().outcome).toBe('alive');
    const fork = player.forkForTakeover();
    expect(fork.startTick).toBe(record.totalTicks - 100);
    expect(fork.ghostTrail).toEqual(frames.slice(-101).map(f => ({ x: f.player.x, y: f.player.y })));
    expect(fork.session.getFrame()).toEqual(frames[fork.startTick]);
    for (let tick = fork.startTick + 1; tick <= record.totalTicks; tick++) {
      expect(fork.session.step(idle).frame).toEqual(frames[tick]);
    }
    expect(fork.session.getReplayRecord().practiceOnly).toBe(true);
    expect(verifyReplay(fork.session.getReplayRecord()).valid).toBe(true);
    const alternative = session.forkAtTick(205);
    const changed = alternative.session.step({ ...idle, qx: 127, qy: -127 });
    expect(changed.frame.player.x).not.toBe(frames[206].player.x);
    alternative.ghostTrail[0].x = -1;
    expect(session.forkAtTick(205).ghostTrail[0].x).toBe(frames[205].player.x);
    expect(session.getReplayRecord()).toEqual(record);
    expect(player.frameAtTick(206)).toEqual(frames[206]);
  });

  it('recovers pursuit, staged shots, cooldown and slow clock at checkpoint boundaries', () => {
    for (const kind of ['chase-tail', 'echo-clock', 'aimed-beam', 'rush', 'starburst', 'moving-dock']) {
      const session = createSimSession({ mode: 'drill', chassis: 'oracle', drillKind: kind, startSeconds: 60, seed: 36 });
      const frames: FrameView[] = [session.getFrame()];
      const inputs: InputFrame[] = [];
      while (session.getFrame().outcome === 'alive' && inputs.length < 900) {
        const input = sampleAttractInput(session);
        inputs.push(input);
        frames.push(session.step(input).frame);
      }
      const replay = session.getReplayRecord();
      const player = createReplayPlayer(replay);
      expect(verifyReplay(replay).valid).toBe(true);
      expect(frames.length).toBeGreaterThan(201);
      for (const tick of [201, 200, 199, Math.min(frames.length - 1, 326), frames.length - 1]) {
        expect(player.frameAtTick(tick)).toEqual(frames[tick]);
      }
      const fork = player.forkForTakeover(200);
      for (let i = 200; i < inputs.length; i++) fork.session.step(inputs[i]);
      expect(fork.session.getFrame()).toEqual(frames.at(-1));
    }
  });

  it('recreates the intercepted shard ledger on seek and takeover without consuming another drone', () => {
    const session = createSimSession({ mode: 'drill', chassis: 'bulwark', drillKind: 'downpour', seed: 1, startSeconds: 60 });
    const frames = [session.getFrame()];
    const blocked = new Set<string>();
    while (session.getFrame().outcome === 'alive' && frames.length < 600) {
      const { frame, events } = session.step(idle);
      for (const e of events) {
        if (e.type === 'skill_ward_block') {
          expect(blocked.has(e.hazardId!)).toBe(false);
          blocked.add(e.hazardId!);
        }
      }
      if (frame.hazards.some(h => blocked.has(h.id))) throw new Error('Intercepted shard reappeared');
      frames.push(frame);
    }
    expect(blocked.size).toBe(1);
    expect(frames[200].player).toMatchObject({ interceptorCharges: 0, wardActive: false, barriers: 2 });
    const record = session.getReplayRecord();
    expect(verifyReplay(record).valid).toBe(true);
    const player = createReplayPlayer(record);
    for (const tick of [200, 166, 197, 201, 356]) expect(player.frameAtTick(tick)).toEqual(frames[tick]);
    const branch = player.forkForTakeover(200).session;
    for (let t = 201; t < frames.length; t++) branch.step(idle);
    expect(branch.getFrame()).toEqual(frames.at(-1));
  });

  it('restores Vanguard recharge at the correct tick after a checkpoint fork', () => {
    const run = createSimSession({ mode: 'tactical', chassis: 'vanguard', seed: 1 });
    const inputs: InputFrame[] = [];
    let loss = 0;
    for (let i = 0; i < 2012; i++) {
      const input = loss ? sampleAttractInput(run) : idle;
      inputs.push(input);
      const { events, frame } = run.step(input);
      if (events.some(e => e.type === 'barrier_break')) loss = frame.tick;
    }
    expect(loss).toBe(211);
    const player = createReplayPlayer(run.getReplayRecord());
    const before = player.frameAtTick(loss + 1799);
    const after = player.frameAtTick(loss + 1800);
    expect(before.player).toMatchObject({ barriers: 0, passiveCooldownRemaining: 1 });
    expect(after.worldUnits - player.frameAtTick(loss).worldUnits).toBe(3600);
    expect(after.player).toMatchObject({ barriers: 1, passiveCooldownRemaining: 0 });
    const fork = player.forkForTakeover(2000).session;
    for (const input of inputs.slice(2000)) fork.step(input);
    expect(fork.getFrame()).toEqual(run.getFrame());
  });

  it('keeps floor hatches visible through expiration and replays the damage on tick 35', () => {
    const run = createSimSession({ mode: 'drill', chassis: 'bulwark', seed: 12, drillKind: 'floor' });
    for (let t = 0; t < 350; t++) run.step(idle);
    const player = createReplayPlayer(run.getReplayRecord());
    const first = player.frameAtTick(288);
    expect(first.player).toMatchObject({ barriers: 3, floorGraceTicks: 35, interceptorCharges: 0 });
    expect(first.hazards.some(h => h.id === '0-check-1-1-1' && h.active)).toBe(true);
    expect(player.frameAtTick(322).player).toMatchObject({ barriers: 3, floorGraceTicks: 1 });
    const fork = player.forkForTakeover(322).session;
    const { events, frame } = fork.step(idle);
    expect(events.map(e => e.type)).toContain('barrier_break');
    expect(frame.player).toMatchObject({ barriers: 2, floorGraceTicks: 0 });
    expect(frame).toEqual(player.frameAtTick(323));
  });

  it('reproduces Nova overdrive from movement-only attract inputs across a checkpoint', () => {
    const run = createSimSession({ mode: 'tactical', chassis: 'nova', seed: 11 });
    let castTick = 0;
    const inputs: InputFrame[] = [];
    while (inputs.length < 6200 && run.getFrame().outcome === 'alive') {
      const input = sampleAttractInput(run);
      inputs.push(input);
      const { events, frame } = run.step(input);
      if (events.some(e => e.type === 'skill_cast' && e.chassis === 'nova')) {
        castTick = frame.tick;
        expect(frame.player).toMatchObject({ prismCharges: 0, passiveActiveTicks: 65, invulnerableTicks: 65 });
        expect(frame.grazeCount).toBe(3);
      }
      if (castTick && frame.tick >= castTick + 72) break;
    }
    expect(castTick).toBeGreaterThan(0);
    const record = run.getReplayRecord();
    expect(record.segments.every(s => s.flags === 0)).toBe(true);
    const player = createReplayPlayer(record);
    expect(verifyReplay(record).valid).toBe(true);
    expect(player.frameAtTick(castTick - 1).player.prismCharges).toBe(2);
    expect(player.frameAtTick(castTick).player.invulnerableTicks).toBe(65);
    const checkpoint = Math.floor(castTick / 200) * 200;
    const fork = player.forkForTakeover(checkpoint).session;
    for (let t = checkpoint; t < inputs.length; t++) fork.step(inputs[t]);
    expect(fork.getFrame()).toEqual(run.getFrame());
  });

  it('rejects nonzero control bits even on records without a checksum', () => {
    const { record } = recordDeath();
    for (const flags of [1, 2, 3]) {
      const noncanonical = { ...record, inputChecksum: undefined, segments: record.segments.map(s => ({ ...s, flags })) };
      expect(verifyReplay(noncanonical).valid).toBe(false);
      expect(() => createReplayPlayer(noncanonical)).toThrow('Invalid replay input');
    }
  });

  it('marks interruption without inventing a death, including before tick 1', () => {
    const run = createSimSession({ mode: 'daily', dailyKey: '2026-12-15', chassis: 'nova', seed: 0 });
    expect(run.effectiveSeed).toBe(dailyKeyToSeed('2026-12-15'));
    expect(run.interrupt().outcome).toBe('interrupted');
    const record = run.getReplayRecord();
    expect(verifyReplay(record).summary?.outcome).toBe('interrupted');
    const fork = createReplayPlayer(record).forkForTakeover();
    expect(fork.startTick).toBe(0);
    expect(fork.session.step(idle).frame.outcome).toBe('alive');
    expect(formatTimeMs(61059)).toBe('01:01.05');
    expect(() => dailyKeyToSeed('2026-02-29')).toThrow();
  });

  it('detects legal input corruption even before a score changes, and supports a missing optional checksum', () => {
    const run = createSimSession({ mode: 'pure', seed: 123, chassis: 'phantom' });
    run.step(idle);
    run.interrupt();
    const record = run.getReplayRecord();
    expect(verifyReplay({ ...record, inputChecksum: undefined }).valid).toBe(true);
    record.segments[0].qx = 1;
    expect(verifyReplay(record)).toMatchObject({ valid: false, reason: 'Replay input checksum mismatch' });
  });

  it('rejects malformed, truncated, extended, incompatible or falsely scored records', () => {
    const { record } = recordDeath();
    const bad: ReplayRecord[] = [
      { ...record, expectedScoreMs: record.expectedScoreMs + 5 },
      { ...record, expectedOutcome: 'interrupted' },
      { ...record, engineVersion: 'gap-29' },
      { ...record, engineVersion: 'breach-01' },
      { ...record, engineVersion: 'breach-02' },
      { ...record, effectiveSeed: -1 },
      { ...record, totalTicks: record.totalTicks + 1 },
      { ...record, startSeconds: 30 },
      { ...record, inputChecksum: undefined, totalTicks: record.totalTicks + 1,
        segments: [...record.segments, { n: 1, qx: 0, qy: 0, flags: 0 }] },
    ];
    for (const patch of [{ n: 0 }, { n: 0.5 }, { n: 1e12 }, { flags: -1 }, { flags: 4 }, { qx: 128 }, { qy: -128 }, { qx: NaN }, { qy: 0.5 }]) {
      bad.push({ ...record, segments: [{ ...record.segments[0], ...patch }, ...record.segments.slice(1)] });
    }
    for (const invalid of bad) expect(verifyReplay(invalid).valid).toBe(false);
    expect(() => createReplayPlayer(bad[0])).toThrow();
  });
});

describe('movement-only chassis showcases', () => {
  const cases = [
    ['vanguard', 'barrier_break'],
    ['phantom', 'phase_pass'],
    ['oracle', 'skill_cast'],
    ['bulwark', 'skill_ward_block'],
    ['nova', 'skill_cast'],
  ] as const;

  it.each(cases)('shows %s via %s within 3–5 seconds and clears without any special replay logic', (chassis, event) => {
    const session = createShowcaseSession(chassis);
    expect(session.config.mode).toBe('drill');
    const frames = [session.getFrame()];
    const inputs: InputFrame[] = [];
    const activations: number[] = [];
    while (inputs.length < 500 && session.getFrame().outcome === 'alive') {
      const input = sampleAttractInput(session);
      inputs.push(input);
      const { frame, events } = session.step(input);
      frames.push(frame);
      if (events.some(e => e.type === event)) activations.push(frame.tick);
    }
    expect(inputs.every(i => Object.keys(i).length === 2 && 'qx' in i && 'qy' in i)).toBe(true);
    expect(activations).toHaveLength(1);
    expect(activations[0]).toBeGreaterThanOrEqual(300);
    expect(activations[0]).toBeLessThanOrEqual(500);
    expect(session.getFrame().outcome).toBe('cleared');
    const record = JSON.parse(JSON.stringify(session.getReplayRecord()));
    expect(record.engineVersion).toBe('breach-03');
    expect(verifyReplay(record).summary).toEqual(session.interrupt());
    const playback = createReplayPlayer(record);
    for (const tick of [0, 199, 200, activations[0], 400, activations[0] - 1, record.totalTicks]) {
      expect(playback.frameAtTick(tick)).toEqual(frames[tick]);
    }
    const branch = playback.forkForTakeover(activations[0]).session;
    for (const input of inputs.slice(activations[0])) branch.step(input);
    expect(branch.getFrame()).toEqual(session.getFrame());
  });
});
