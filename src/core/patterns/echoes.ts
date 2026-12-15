// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Vec2 } from '../../contracts/sim';
import type { Pattern, Segment, EchoTiming } from './types';
import { arena, box, center, lerp, orientation, routePoint, speedAt, waypoint } from './geometry';
import { cornerSweep } from './chamber';

export function echoTiming(segment: Segment): EchoTiming | undefined {
  if (
    segment.kind !== 'echo-tiles' &&
    segment.kind !== 'echo-lane' &&
    segment.kind !== 'echo-clock' &&
    segment.kind !== 'echo-sweep'
  )
    return;
  const speed = speedAt(segment.start);
  if (segment.kind === 'echo-tiles') {
    const e = 0.62 + 0.29 * speed;
    return { starts: [0, e, 2 * e], lead: 0.29 + 0.44 * speed, beat: e };
  }
  if (segment.kind === 'echo-lane') {
    const e = 0.44 + 1.08 * speed;
    return { starts: [0.76 * e, 1.76 * e], lead: 0.6 * e, beat: e };
  }
  const lead = 0.18 + 0.76 * speed,
    first = 0.22 * speed + lead,
    beat = 0.44 + 1.08 * speed;
  return {
    starts: segment.kind === 'echo-clock' ? [first, first + beat, first + 2 * beat] : [first],
    lead,
    beat,
  };
}

export function echoTiles(segment: Segment, { starts: n, lead: r, beat: i }: EchoTiming): Pattern {
  const horizontal = segment.variant % 2 == 0,
    first = segment.shotTargets?.[0] ?? segment.anchor,
    signX = first.x < center.x ? 1 : -1,
    signY = first.y < center.y ? 1 : -1,
    stepA = horizontal ? { x: 86 * signX, y: 0 } : { x: 0, y: 86 * signY },
    stepB = horizontal ? { x: 0, y: 86 * signY } : { x: 86 * signX, y: 0 },
    offset = (t: Vec2, n: Vec2) => ({
      x: t.x + (Math.abs(t.x + n.x - center.x) > arena.w / 2 - 16 ? -n.x : n.x),
      y: t.y + (Math.abs(t.y + n.y - center.y) > arena.h / 2 - 16 ? -n.y : n.y),
    }),
    firstSafe = offset(first, stepA),
    second = segment.shotTargets?.[1] ?? firstSafe,
    secondSafe = offset(second, stepB),
    third = segment.shotTargets?.[2] ?? secondSafe,
    thirdSafe = offset(third, { x: -stepA.x, y: -stepA.y }),
    duration = n[2] + 0.61;
  return {
    length: duration,
    route: [
      waypoint(0, firstSafe),
      waypoint(i - r, firstSafe),
      waypoint(i - 0.06, secondSafe),
      waypoint(2 * i - r, secondSafe),
      waypoint(2 * i - 0.06, thirdSafe),
    ],
    draw(emit) {
      [first, second, third].forEach((a, o) => {
        const s = (segment.variant + o) % 2 == 0,
          c = segment.variant < 2 ? 72 : 80;
        emit(
          'echo-' + o,
          box(a.x, a.y, s ? c : 54, s ? 54 : c, 0, 'tile'),
          n[o],
          Math.min(n[o] + i + 0.21, duration),
          r,
        );
      });
    },
  };
}

export function echoLane(segment: Segment, timing: EchoTiming): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    duration = timing.beat * 2.22,
    position = (e: number) => sign * lerp(-78, 78, e),
    lane = (e: number, n: number) => waypoint(e * timing.beat, localPoint(position(e / 2.22), n));
  return {
    length: duration,
    route: [
      lane(0, -68),
      lane(0.16, -68),
      lane(0.7, 68),
      lane(1.16, 68),
      lane(1.7, -68),
      lane(2.22, -68),
    ],
    draw(emit) {
      for (let t of [-1, 1])
        emit('lane-' + t, (phaseT) => {
          const i = (t * localWidth) / 2,
            o = position(phaseT) + t * 72;
          return localBox((i + o) / 2, 0, Math.abs(i - o), localDepth);
        });
    },
  };
}

export function echoClock(segment: Segment, { starts: t, lead: n, beat: r }: EchoTiming): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox } = orientation(segment.variant),
    direction = segment.seed % 2 ? 1 : -1,
    quarters = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    quarter = (t: number) => quarters[(4 + ((segment.seed >>> 1) % 4) + direction * t + 4) % 4],
    pocket = (e: number) => {
      let [t, n] = quarter(e + 2);
      return localPoint(t * 66, n * 66);
    },
    duration = 3 * r + 0.52,
    warning = r - 0.18 * speedAt(segment.start);
  return {
    length: duration,
    route: [
      waypoint(0, pocket(0)),
      ...t.flatMap((e, t) => [waypoint(e - n, pocket(t)), waypoint(e - 0.08, pocket(t + 1))]),
    ],
    draw(emit) {
      for (let t = 0; t < 4; t++) {
        let [n, i] = quarter(t);
        emit(
          'quarter-' + t,
          localBox((n * localWidth) / 4, (i * localDepth) / 4, localWidth / 2, localDepth / 2, 0, 'tile'),
          t * r,
          t === 3 ? duration : (t + 1) * r - 0.3,
          warning,
        );
      }
    },
  };
}

export function echoPattern(segment: Segment): Pattern {
  const timing = echoTiming(segment)!;
  if (segment.kind === 'echo-tiles') return echoTiles(segment, timing);
  let base =
    segment.kind === 'echo-lane'
      ? echoLane(segment, timing)
      : segment.kind === 'echo-clock'
        ? echoClock(segment, timing)
        : cornerSweep(segment, timing.starts[0], timing.lead),
    { starts, lead } = timing;
  return {
    ...base,
    draw(emit) {
      (base.draw(emit),
        starts.forEach((r, o) => {
          const s = segment.shotTargets?.[o] ?? routePoint(base, r - lead);
          emit(
            'echo-' + o,
            box(s.x, s.y, 56, 56, 0, 'tile'),
            r,
            r + 0.5 * speedAt(segment.start),
            lead,
          );
        }));
    },
  };
}
