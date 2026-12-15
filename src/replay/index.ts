import {
  ENGINE_VERSION, type FrameView, type ReplayRecord, type RunConfig, type RunSummary,
  type SimSession, type Vec2, type VerifyResult
} from '../contracts/sim';
import { dailyKeyToSeed, validAxis, validateConfig } from '../core/config';
import { Session } from '../core/session';
import { inputChecksum, unpack } from '../core/record';
import { initSimulation, simulate, summarize } from '../core/simulation';

export interface ReplayPlayer {
  readonly record: ReplayRecord;
  readonly totalTicks: number;
  readonly summary: RunSummary;
  frameAtTick(tick: number): FrameView;
  forkForTakeover(fromTick?: number): { session: SimSession; startTick: number; ghostTrail: Vec2[] };
}

// Bound decompression before allocating a timeline or advancing any tick.
const MAX_TICKS = 360_000;
function parse(record: ReplayRecord): RunConfig {
  if (!record || record.format !== 'teum-replay-v1' || record.engineVersion !== ENGINE_VERSION) {
    throw new Error('Unsupported replay version');
  }
  const { mode, chassis, effectiveSeed: seed, dailyKey, drillKind, startSeconds, totalTicks } = record;
  const config: RunConfig = { mode, chassis, seed, dailyKey, drillKind, startSeconds };
  validateConfig(config);
  if (typeof startSeconds !== 'number' || (dailyKey !== undefined && dailyKeyToSeed(dailyKey) !== seed)) {
    throw new Error('Invalid replay settings');
  }
  if (!['hit', 'cleared', 'interrupted'].includes(record.expectedOutcome) ||
    (record.expectedOutcome === 'cleared' && mode !== 'drill') ||
    (record.practiceOnly !== undefined && typeof record.practiceOnly !== 'boolean')) {
    throw new Error('Invalid replay outcome');
  }
  if (!Number.isSafeInteger(totalTicks) || totalTicks < 0 || totalTicks > MAX_TICKS ||
    !Number.isSafeInteger(record.expectedScoreMs) || record.expectedScoreMs < 0 ||
    !Array.isArray(record.segments) || record.segments.length > totalTicks) throw new Error('Invalid replay length');
  // Keep the existing RLE envelope. Movement-only replays have no button bits on the wire.
  let count = 0;
  for (const s of record.segments) {
    if (!s || !validAxis(s.qx) || !validAxis(s.qy) || s.flags !== 0 ||
      !Number.isSafeInteger(s.n) || s.n < 1 || s.n > totalTicks - count) throw new Error('Invalid replay input');
    count += s.n;
  }
  if (count !== totalTicks) throw new Error('Incomplete replay inputs');
  if (record.inputChecksum !== undefined && record.inputChecksum !== inputChecksum(record)) {
    throw new Error('Replay input checksum mismatch');
  }
  return config;
}

function check(summary: RunSummary, record: ReplayRecord): VerifyResult {
  if (summary.outcome !== record.expectedOutcome) return { valid: false, reason: 'Outcome mismatch', mismatchTick: summary.ticks };
  if (summary.scoreMs !== record.expectedScoreMs) return { valid: false, reason: 'Score mismatch', mismatchTick: summary.ticks };
  return { valid: true, summary };
}

// A valid interrupted run is viewable locally. Only a completed eligible run
// with a matching server-issued seed can be considered for a leaderboard.
export function verifyReplay(record: ReplayRecord): VerifyResult {
  try {
    const config = parse(record);
    const state = initSimulation(config, record.effectiveSeed);
    for (const run of record.segments) {
      const input = unpack(run);
      for (let i = 0; i < run.n; i++) {
        if (state.frame.outcome !== 'alive') return { valid: false, reason: 'Input after terminal tick', mismatchTick: state.frame.tick + 1 };
        simulate(state, config, input);
      }
    }
    return check(summarize(state.frame, config, record.effectiveSeed, !!record.practiceOnly), record);
  } catch (e) {
    return { valid: false, reason: e instanceof Error ? e.message : 'Invalid replay' };
  }
}

export function createReplayPlayer(record: ReplayRecord): ReplayPlayer {
  const config = parse(record);
  const timeline = new Session(config);
  for (const run of record.segments) {
    const input = unpack(run);
    for (let i = 0; i < run.n; i++) {
      if (timeline.getFrame().outcome !== 'alive') throw new Error('Input after terminal tick');
      timeline.step(input);
    }
  }
  const summary = timeline.interrupt();
  if (record.practiceOnly) summary.practiceOnly = true;
  const checked = check(summary, record);
  if (!checked.valid) throw new Error(checked.reason);
  const totalTicks = summary.ticks;
  return {
    record: structuredClone(record), totalTicks, summary, frameAtTick: timeline.createReader(),
    forkForTakeover(fromTick = Math.max(0, totalTicks - 100)) {
      // An already fatal frame has no next input. Use its last playable predecessor.
      const lastPlayable = summary.outcome === 'interrupted' ? totalTicks : Math.max(0, totalTicks - 1);
      const fork = timeline.forkAtTick(Math.min(fromTick, lastPlayable));
      return { ...fork, startTick: fork.session.getFrame().tick };
    },
  };
}
