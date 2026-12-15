import { PLAYER_START, type Vec2 } from '../contracts/sim';
import { TRAP_CATALOG, getTrapCatalogEntry } from './catalog';
import { buildPattern } from './patterns';
import { clamp, smooth, lerp, isSideways, speedAt, difficultyStage, retireTime, routePoint } from './patterns/geometry';
import type { Segment } from './patterns/types';

const opening = new Set('wall.floor.block.shutter.offset-walls.rush.aimed-beam.domino-floor.outward-wave.fork-wall.clock-floor.fan-volley.bank-shot.split-comet.cross-burst.moving-dock.zipper.piston-rack.stack-yard.echo-tiles.orbit-train.counterflow.switchback-press.ribbon-tunnel.ripple-steps.cross-sight.drifting-window.expanding-frame.scoop.chase-tail.skip-rope.cross-traffic'.split('.'));
const warmup = new Set(['wall', 'shutter', 'domino-floor', 'fork-wall', 'moving-dock', 'piston-rack', 'zipper', 'outward-wave', 'expanding-frame', 'split-comet', 'corner-sweep', 'pendulum-pair']);
const all = TRAP_CATALOG.map(entry => entry.kind);
const advanced = new Set(all.slice(16));
const chamber = new Set(all.slice(36, 48));
const late = new Set(all.slice(48, 54));
const composites = all.slice(54);
const paired = new Set(composites);
const echoes = new Set(composites.slice(0, 3));
const pairedParts: Record<string, string[]> = {
  'pendulum-gate': ['pendulum-pair', 'fork-wall'],
  'orbit-press': ['turntable', 'expanding-frame'],
  'tidal-crossing': ['cross-traffic', 'domino-floor'],
  'lattice-lift': ['weave-lattice', 'twin-lifts'],
  'scissor-rope': ['skip-rope', 'scoop'],
  'echo-lane': ['echo-tiles', 'moving-dock'],
  'echo-clock': ['echo-tiles', 'clock-floor'],
  'echo-sweep': ['echo-tiles', 'corner-sweep'],
};
const follow = new Set([
  'moving-dock',
  'ripple-steps',
  'drifting-window',
  'expanding-frame',
  'twin-lifts',
  'slant-flash',
  'fork-landing',
  'sliding-shade',
  'round-the-post',
  'scoop',
]);
const bursts = new Set(['outward-wave', 'split-comet', 'corner-sweep']);
const rotations = [
  new Set([
    'rush',
    'echo-tiles',
    'aimed-beam',
    'switchback-press',
    'corner-booms',
    'cross-sight',
    'chase-tail',
    'starburst',
  ]),
  new Set([
    'airlock',
    'blast-shelter',
    'orbit-train',
    'spillway',
    'ripple-steps',
    'round-the-post',
    'fork-landing',
  ]),
  new Set([
    'floor',
    'counterflow',
    'turntable',
    'weave-lattice',
    'ribbon-tunnel',
    'drifting-window',
    'twin-lifts',
    'downpour',
    'skip-rope',
    'spiral',
    'cross-traffic',
  ]),
];
const rotationPool = new Set(rotations.flatMap(group => [...group]));

const corners = [{ x: 20, y: 64 }, { x: 340, y: 64 }, { x: 20, y: 460 }, { x: 340, y: 460 }];
const verb = (kind: string) => getTrapCatalogEntry(kind)!.verb;

export function gatePosition(segment: Segment, progress: number): Vec2 {
  const { kind, variant, anchor, seed } = segment;
  const wall = kind === 'wall';
  const axis = (wall ? isSideways(variant) : variant >= 2) ? 'y' : 'x';
  const middle = axis === 'x' ? 180 : 262;
  if (!wall) {
    const t = clamp((progress - 0.35) / 0.61);
    const coord = middle + (variant % 2 ? 1 : -1) * lerp(-72, 72, lerp(t, smooth(t), 0.4));
    return axis === 'x' ? { x: coord, y: clamp(anchor.y, 170, 354) } : { x: clamp(anchor.x, 108, 252), y: coord };
  }
  const sign = Math.sign(middle - anchor[axis]) || (seed % 2 ? 1 : -1);
  return { ...anchor, [axis]: anchor[axis] + sign * 104 * smooth((progress - 0.4) / 0.2) };
}

export function gateRoute(segment: Segment, progress: number): Vec2 {
  const pos = gatePosition(segment, progress);
  return segment.kind !== 'wall' ? pos : isSideways(segment.variant) ? { x: 180, y: pos.y } : { x: pos.x, y: 262 };
}

function schedule(segment: Segment, modern: boolean) {
  const { kind, start, index, from, variant, difficulty } = segment;
  const pattern = buildPattern(segment);
  const target = pattern ? routePoint(pattern, 0) : gateRoute(segment, 0);
  const initial = index === 0 && start === 0;
  const early = start < 30;
  const distanceTime = Math.max(...(initial ? [from] : corners).map(point => {
    const dx = Math.abs(point.x - target.x), dy = Math.abs(point.y - target.y);
    const turns = Number(dy > 104 || dx > 232) + Number(dy > 308);
    return Math.hypot(dx, dy) / (520 * (early ? 0.6 : 0.72)) + turns * (early ? 0.16 : 0.12);
  }));
  let warning = Math.max(early ? 1.3 : 1.08, (early ? 0.42 : 0.32) + distanceTime);
  if (!initial && ['floor', 'switch-shutter', 'clock-floor', 'airlock', 'weave-lattice', 'turntable'].includes(kind)) warning += 0.16;
  if (kind === 'cross-sight') warning = initial ? 1.12 : 1.3;
  if (kind === 'aimed-beam') warning = early ? 1.3 : 1.08;
  if (kind === 'rush' || kind === 'echo-tiles') warning = early ? 1.12 : 0.96;
  if (!early && kind === 'stack-yard' && isSideways(variant)) warning += 0.12;
  if (!initial) {
    if (kind === 'spiral') warning += 0.32;
    if (kind === 'chase-tail') warning += 0.28;
    if (kind === 'pendulum-pair') warning = Math.max(1.3, warning);
    if (kind === 'skip-rope') warning = Math.max(isSideways(variant) ? 1.84 : 1.65, warning);
    if (kind === 'cross-traffic') warning = Math.max(1.4, warning);
    if (kind === 'starburst') warning = Math.max(1.26, warning);
    if (paired.has(kind)) warning += 0.32;
    if (chamber.has(kind) && kind !== 'cross-sight') {
      warning += 0.24;
      if (kind === 'fork-landing' || kind === 'tail-crossing') warning += 0.16;
    }
  } else if (kind === 'skip-rope') warning = 1.12;

  if (modern && segment.first) warning += 0.25;
  const length = pattern?.length ?? ((kind === 'wall' ? 3.5 : 2.88) - 0.18 * difficulty);
  segment.warning = warning;
  segment.stride = warning + length / speedAt(start);
  segment.duration = segment.stride + retireTime;
  return segment;
}

// Both streams are values rather than closures so a checkpoint captures the exact shuffle state.
export interface Director {
  rng: number;
  insertion: number;
  modern: boolean;
  drillKind?: string;
  startSeconds: number;
  count: number;
  nextPair: number;
  bag: string[];
  seen: string[];
  segments: Segment[];
}

function random(d: Director, key: 'rng' | 'insertion' = 'rng') {
  const next = (d[key] + 1831565813) >>> 0;
  d[key] = next;
  let value = Math.imul(next ^ (next >>> 15), next | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function refill(d: Director) {
  d.bag = all.slice(0, 48);
  for (let i = d.bag.length - 1; i > 0; i--) {
    const j = Math.floor(random(d) * (i + 1));
    [d.bag[i], d.bag[j]] = [d.bag[j], d.bag[i]];
  }
  for (const kind of all.slice(48)) d.bag.splice(Math.floor(random(d, 'insertion') * (d.bag.length + 1)), 0, kind);
}

function choices(d: Director, start: number): string[] {
  if (!d.bag.length) refill(d);
  const { bag, segments, count, modern } = d;
  const last = segments.at(-1)?.kind;
  const preferAdvanced = !modern && count < 4 &&
    segments.filter(s => advanced.has(s.kind)).length < Math.floor((count + 1) / 2);
  const normal = bag.filter(kind => {
    if (paired.has(kind) || kind === last) return false;
    if (modern) return (count >= 6 || warmup.has(kind)) && (start >= 30 || !late.has(kind));
    return (count > 0 || opening.has(kind)) && (!preferAdvanced || advanced.has(kind));
  });
  let options = normal;
  if (start >= 60 && count + 1 >= d.nextPair) {
    const remaining = bag.filter(kind => paired.has(kind));
    if (remaining.length) {
      const wantEcho = (composites.length - remaining.length) % 3 === 1;
      const group = remaining.filter(kind => echoes.has(kind) === wantEcho);
      const allowed = group.filter(kind => !last || !pairedParts[kind].includes(last));
      if (count >= d.nextPair && last !== 'echo-tiles' && allowed.length) {
        return [allowed.find(kind => !last || verb(kind) !== verb(last)) ?? allowed[0]];
      }
      if (group.length === 1) {
        const filtered = options.filter(kind => kind !== 'echo-tiles' && !pairedParts[group[0]].includes(kind));
        if (filtered.length) options = filtered;
      }
    }
  }
  const stage = difficultyStage(start);
  const slot = count < 4 ? 1 : (count - 4) % (stage >= 3 ? 4 : 3);
  if (last && paired.has(last)) {
    const filtered = normal.filter(kind => kind !== 'echo-tiles' && !pairedParts[last].includes(kind));
    if (filtered.length) options = filtered;
    else if (normal.length > 1) options = normal.filter(kind => kind !== 'echo-tiles');
  }
  if (stage >= 3) {
    for (const offset of [1, 2, 3]) {
      if (offset === 3 && bag.length < 22) break;
      const group = rotations[(stage - 4 + offset) % rotations.length];
      const trimmed = options.filter(kind => !group.has(kind));
      if (trimmed.length >= 2 && options.length - trimmed.length <= (offset === 3 ? 2 : 3)) options = trimmed;
    }
  }
  for (const recent of segments.slice(count < 4 ? -3 : -2).reverse()) {
    const distinct = options.filter(kind => verb(kind) !== verb(recent.kind));
    if (distinct.length) options = distinct;
  }
  const similar = last && (follow.has(last) ? follow : bursts.has(last) ? bursts : null);
  if (similar) {
    const filtered = options.filter(kind => !similar.has(kind));
    if (filtered.length) options = filtered;
  }
  if (!modern && (count === 2 || count === 3)) {
    const groups = [chamber, late].filter(set => !segments.some(s => set.has(s.kind)));
    if (groups.length === 4 - count) options = options.filter(kind => groups.some(set => set.has(kind)));
  }
  if (slot !== 1) {
    const group = slot === 0 ? warmup : rotationPool;
    const filtered = options.filter(kind => group.has(kind));
    if (filtered.length) options = filtered;
    if (stage >= 4 && slot >= 2) {
      const rotation = rotations[(stage - 4) % rotations.length];
      const rotated = options.filter(kind => rotation.has(kind));
      if (rotated.length) options = rotated;
    }
  }
  // An exhausted bag may contain only composites still on their spacing cooldown.
  if (!options.length) {
    const fallback = bag.find(kind => (!paired.has(kind) || start >= 60) && (!modern || start >= 30 || !late.has(kind)));
    if (fallback) return [fallback];
    throw new Error('No eligible trap in director bag');
  }
  return options;
}

export function nextSegment(d: Director): Segment {
  const prev = d.segments.at(-1);
  if (prev && d.drillKind) return prev;
  const start = prev ? prev.start + prev.stride : d.startSeconds;
  const options = choices(d, start);
  const from = prev?.anchor ?? { ...PLAYER_START };
  const anchors: Vec2[] = [];
  for (const x of [64, 122, 180, 238, 296]) for (const y of [128, 195, 262, 329, 396]) {
    const distance = Math.hypot(x - from.x, y - from.y);
    if (distance >= 100 && distance <= 200) anchors.push({ x, y });
  }
  const anchor = !d.count ? { x: random(d) < 0.5 ? 64 : 296, y: 262 } : anchors[Math.floor(random(d) * anchors.length)];
  const index = d.count++;
  const variant = Math.floor(random(d) * 4);
  const seed = Math.floor(random(d) * 4294967295);
  const difficulty = start < 30 ? 0.12 : start < 60 ? 0.65 : 1;
  const make = (kind: string) => schedule({
    index, kind, start, variant, seed, anchor, from, difficulty,
    first: !d.seen.includes(kind), duration: 0, warning: 0, stride: 0,
  }, d.modern);
  let chosen = make(d.drillKind ?? options[0]);
  if (prev && prev.stride > (start < 30 ? 4.85 : 4.1)) {
    for (let i = 1; chosen.stride > (start < 30 ? 4.2 : 3.7) && i < options.length; i++) {
      const candidate = make(options[i]);
      if (candidate.stride < chosen.stride) chosen = candidate;
    }
  }
  if (paired.has(chosen.kind)) {
    const lastPair = !d.bag.some(kind => kind !== chosen.kind && paired.has(kind));
    d.nextPair = chosen.index + (lastPair ? 8 : 5 + (chosen.seed % 2));
  }
  d.bag.splice(d.bag.indexOf(chosen.kind), 1);
  if (chosen.first) d.seen = [...d.seen, chosen.kind];
  d.segments.push(chosen);
  if (d.segments.length > 4) d.segments.shift();
  return chosen;
}

export function createDirector(seed: number, modern: boolean, drillKind?: string, startSeconds = 0): Director {
  const director: Director = {
    rng: seed >>> 0, insertion: (seed ^ 2575139761) >>> 0, modern, drillKind, startSeconds,
    count: 0, nextPair: 0, bag: [], segments: [], seen: [],
  };
  nextSegment(director);
  return director;
}

export function advanceDirector(d: Director, time: number): Segment {
  let segment = d.segments.at(-1)!;
  while (!d.drillKind && time >= segment.start + segment.stride) segment = nextSegment(d);
  return segment;
}
