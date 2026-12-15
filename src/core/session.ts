import {
  ENGINE_VERSION, type FrameView, type InputFrame, type ReplayRecord, type ReplaySegment,
  type RunConfig, type SimSession, type Vec2
} from '../contracts/sim';
import { dailyKeyToSeed, validateConfig, validateInput } from './config';
import { getTrapCatalogEntry } from './catalog';
import { initSimulation, simulate, summarize, type Simulation } from './simulation';

import { inputChecksum, unpack } from './record';
import { steer } from './steer';

export const CHECKPOINT_INTERVAL = 200;

function normalizeTick(request: number, end: number) {
  return Number.isFinite(request) ? Math.max(0, Math.min(end, Math.floor(request))) : 0;
}

function openingSeed(config: RunConfig): number {
  if (config.mode === 'daily' && config.dailyKey) return dailyKeyToSeed(config.dailyKey);
  if (config.mode === 'drill' || config.mode === 'daily' || !config.recentOpeningVerbs?.length) return config.seed;
  const previous = config.recentOpeningVerbs.slice(-2);
  for (let offset = 0; offset < 256; offset++) {
    const seed = (config.seed + offset) >>> 0;
    const first = initSimulation(config, seed).director.segments[0];
    if (!previous.includes(getTrapCatalogEntry(first.kind)!.verb)) return seed;
  }
  return config.seed;
}

export class Session implements SimSession {
  readonly config: RunConfig;
  readonly effectiveSeed: number;
  private state: Simulation;
  private checkpoints: Simulation[] = [];
  private runs: ReplaySegment[] = [];
  private ends: number[] = [];
  private trail: Vec2[] = [];
  // The objective belongs to this fork, not to the parent's shared checkpoints.
  private takeover?: { targetEnd?: number; redeemed: boolean };

  constructor(config: RunConfig, seed?: number) {
    validateConfig(config);
    this.effectiveSeed = seed ?? openingSeed(config);
    this.config = Object.freeze({
      version: ENGINE_VERSION, mode: config.mode, chassis: config.chassis, seed: this.effectiveSeed,
      dailyKey: config.dailyKey, drillKind: config.drillKind, startSeconds: config.startSeconds ?? 0
    });
    this.state = initSimulation(this.config, this.effectiveSeed);
    this.recordPoint();
  }

  private recordPoint() {
    const { player, tick } = this.state.frame;
    this.trail.push({ x: player.x, y: player.y });
    if (tick % CHECKPOINT_INTERVAL === 0) this.checkpoints.push(structuredClone(this.state));
  }

  getFrame() { return this.state.frame; }

  private summary() {
    const summary = summarize(this.getFrame(), this.config, this.effectiveSeed, !!this.takeover);
    if (this.takeover) summary.redeemedTargetSegment = this.takeover.redeemed;
    return summary;
  }

  step(input: InputFrame) {
    const frame = this.getFrame();
    if (frame.outcome !== 'alive') return { frame, events: [], summary: this.summary() };
    validateInput(input);
    const events = simulate(this.state, this.config, input);
    const next = this.getFrame();
    const target = this.takeover;
    // Evaluate after damage. A drill clear is a surviving transition too.
    if (target?.targetEnd !== undefined && frame.worldSeconds < target.targetEnd &&
        next.worldSeconds >= target.targetEnd && next.outcome !== 'hit') {
      target.redeemed = true;
    }
    const { qx, qy } = input;
    const last = this.runs.at(-1);
    if (last && last.qx === qx && last.qy === qy) {
      last.n++;
      this.ends[this.ends.length - 1] = next.tick;
    } else {
      this.runs.push({ n: 1, qx, qy, flags: 0 });
      this.ends.push(next.tick);
    }
    this.recordPoint();
    return { frame: next, events, summary: next.outcome === 'alive' ? undefined : this.summary() };
  }

  interrupt() {
    if (this.state.frame.outcome === 'alive') this.state.frame = { ...this.state.frame, outcome: 'interrupted' };
    return this.summary();
  }

  getReplayRecord(): ReplayRecord {
    const s = this.summary();
    const record: ReplayRecord = {
      ...(this.takeover ? { practiceOnly: true } : {}),
      format: 'teum-replay-v1', engineVersion: ENGINE_VERSION, mode: s.mode, chassis: s.chassis,
      effectiveSeed: s.effectiveSeed, dailyKey: s.dailyKey, drillKind: s.drillKind, startSeconds: s.startSeconds,
      totalTicks: s.ticks, expectedScoreMs: s.scoreMs, expectedOutcome: s.outcome,
      segments: this.runs.map(run => ({ ...run })),
    };
    record.inputChecksum = inputChecksum(record);
    return record;
  }

  // Index of the half-open run containing the input after this completed tick.
  private runIndex(tick: number) {
    let lo = 0, hi = this.ends.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.ends[mid] <= tick) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private restore(tick: number, cursor?: Simulation) {
    const index = Math.floor(tick / CHECKPOINT_INTERVAL);
    const state = cursor && cursor.frame.tick <= tick && cursor.frame.tick >= index * CHECKPOINT_INTERVAL
      ? cursor : structuredClone(this.checkpoints[index]);
    let run = this.runIndex(state.frame.tick);
    while (state.frame.tick < tick) {
      const input = unpack(this.runs[run]);
      const stop = Math.min(this.ends[run++], tick);
      while (state.frame.tick < stop) simulate(state, this.config, input);
    }
    return state;
  }

  createReader() {
    let cursor: Simulation | undefined;
    return (target: number): FrameView => {
      const tick = normalizeTick(target, this.getFrame().tick);
      if (tick === this.getFrame().tick) return structuredClone(this.getFrame());
      cursor = this.restore(tick, cursor);
      return structuredClone(cursor.frame);
    };
  }

  forkAtTick(targetTick: number) {
    const tick = normalizeTick(targetTick, this.getFrame().tick);
    const branch = new Session(this.config, this.effectiveSeed);
    branch.state = this.restore(tick);
    const origin = this.state.frame;
    const fatal = origin.outcome === 'hit' ? origin.impacts[0] : undefined;
    const killedBy = fatal && this.state.director.segments.find(s => s.index === fatal.segmentIndex);
    branch.takeover = {
      targetEnd: killedBy ? killedBy.start + killedBy.stride : undefined,
      redeemed: false,
    };
    // Stored checkpoints and past trail points are never mutated. All writable
    // state, including a split RLE run at the branch point, belongs to the fork.
    branch.checkpoints = this.checkpoints.slice(0, Math.floor(tick / CHECKPOINT_INTERVAL) + 1);
    branch.trail = this.trail.slice(0, tick + 1);
    const count = tick === 0 ? 0 : this.runIndex(tick - 1) + 1;
    branch.runs = this.runs.slice(0, count).map(run => ({ ...run }));
    branch.ends = this.ends.slice(0, count);
    if (count) {
      branch.runs[count - 1].n = tick - (branch.ends[count - 2] ?? 0);
      branch.ends[count - 1] = tick;
    }
    return { session: branch, ghostTrail: this.trail.slice(tick).map(point => ({ ...point })) };
  }

  attractInput(): InputFrame {
    const { frame, director } = this.state;
    const segment = director.segments.at(-1)!;
    return steer(frame, segment, this.state.pilot.novaRecoveryTicks);
  }
}

export function createSimSession(config: RunConfig): SimSession {
  return new Session(config);
}

export function sampleAttractInput(session: SimSession): InputFrame {
  if (session instanceof Session) return session.attractInput();
  return steer(session.getFrame());
}
