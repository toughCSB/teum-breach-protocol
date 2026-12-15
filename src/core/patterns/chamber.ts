// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Vec2 } from '../../contracts/sim';
import type { Pattern, Emit, Segment, WindowBounds } from './types';
import { arena, box, center, lerp, orientation, smooth, speedAt, waypoint } from './geometry';

export const orientationSign = (segment: Segment) => (segment.seed % 2 ? 1 : -1);

export function crossTiming(segment: Segment) {
  const speed = speedAt(segment.start),
    lead = 0.18 + 0.9 * speed;
  return { starts: [0, 0.38 + 0.26 * speed + lead], lead };
}

export function crossSight(segment: Segment): Pattern {
  let { starts, lead } = crossTiming(segment),
    hold = 0.38,
    duration = starts[1] + hold;
  function beamBounds(e: number, t: number, n: number, r: number) {
    const i = t - n / 2,
      a = t + n / 2,
      o = e - r - i < 66 ? i : e - r,
      s = a - e - r < 66 ? a : e + r;
    return { mid: (o + s) / 2, size: s - o };
  }
  const escape = (e: Vec2) => ({
    x: e.x + (e.x < center.x ? 64 : -64),
    y: e.y + (e.y < center.y ? 64 : -64),
  }),
    first = segment.shotTargets?.[0] ?? segment.anchor,
    second = segment.shotTargets?.[1] ?? escape(first),
    retargetAt = starts[1] - lead;
  return {
    length: duration,
    route: [waypoint(0, escape(first)), waypoint(retargetAt, escape(first)), waypoint(retargetAt, escape(second))],
    draw(emit) {
      [first, second].forEach((s, c) => {
        const l = starts[c],
          u = (segment.variant + c) % 3,
          d = beamBounds(s.x, center.x, arena.w, u === 1 || segment.variant === 3 ? 30 : 20),
          f = beamBounds(s.y, center.y, arena.h, u === 2 || segment.variant === 3 ? 30 : 20);
        (emit(
          'column-' + c,
          box(d.mid, center.y, arena.h, d.size, Math.PI / 2, 'beam'),
          l,
          l + hold,
          lead,
        ),
          emit('row-' + c, box(center.x, f.mid, arena.w, f.size, 0, 'beam'), l, l + hold, lead));
      });
    },
  };
}

export function windowEdges(segment: Segment, emit: Emit, at: (progress: number) => WindowBounds) {
  let { width: localWidth, depth: localDepth, box: localBox } = orientation(segment.variant);
  for (let e of [-1, 1])
    (emit('end-' + e, (phaseT) => {
      let { y: o, halfY: s } = at(phaseT),
        c = (e * localDepth) / 2,
        l = o + e * s;
      return localBox(0, (c + l) / 2, localWidth, Math.abs(c - l), 0, 'tile');
    }),
      emit('side-' + e, (phaseT) => {
        let { x: i, y: o, halfX: s, halfY: c } = at(phaseT),
          l = (e * localWidth) / 2,
          u = i + e * s;
        return localBox((l + u) / 2, o, Math.abs(l - u), 2 * c, 0, 'tile');
      }));
}

export function driftingWindow(segment: Segment): Pattern {
  let { point: localPoint } = orientation(segment.variant),
    duration = 0.84 + 2.46 * speedAt(segment.start),
    sign = orientationSign(segment),
    bounds = (e: number) => ({
      x: sign * (lerp(-81, 81, e) + 24 * e * (1 - e)),
      y: lerp(-81, 81, e) - 24 * e * (1 - e),
      halfX: 79,
      halfY: 79,
    });
  return {
    length: duration,
    route: [0, 0.5, 1].map((e) => waypoint(e * duration, localPoint(bounds(e).x, bounds(e).y))),
    draw(emit) {
      windowEdges(segment, emit, bounds);
    },
  };
}

export function expandingFrame(segment: Segment): Pattern {
  let { point: localPoint, box: localBox, width: localWidth, depth: localDepth } = orientation(segment.variant),
    sign = orientationSign(segment),
    duration = 0.86 + 1.74 * speedAt(segment.start),
    offsetX = localWidth > localDepth ? sign * 16 : 0,
    offsetY = localDepth > localWidth ? 8 : 0;
  return {
    length: duration,
    route: [waypoint(0, localPoint(offsetX, offsetY + sign * 51)), waypoint(duration, localPoint(offsetX, offsetY + sign * 121))],
    draw(emit) {
      (windowEdges(segment, emit, (e) => ({ x: offsetX, y: offsetY, halfX: 88 + 72 * e, halfY: 88 + 72 * e })),
        emit('core', (phaseT) => localBox(offsetX, offsetY, 28 + 136 * phaseT, 28 + 136 * phaseT)));
    },
  };
}

export function twinLifts(segment: Segment, length = 0.9 + 1.94 * speedAt(segment.start)): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    side = orientationSign(segment),
    width = localWidth / 2 - 16,
    position = (e: number) => (e * (localWidth - width)) / 2,
    laneOffset = (e: number, t: number) => side * e * lerp(-76, 76, t);
  return {
    length,
    route: [waypoint(0, localPoint(position(1), laneOffset(1, 0))), waypoint(length, localPoint(position(1), laneOffset(1, 1)))],
    draw(emit) {
      emit('shaft', localBox(0, 0, 32, localDepth));
      for (let t of [-1, 1])
        for (let n of [-1, 1])
          emit('lift-' + t + '-' + n, (phaseT) => {
            const i = (n * localDepth) / 2,
              o = laneOffset(t, phaseT) + n * 74;
            return localBox(position(t), (i + o) / 2, width, Math.abs(i - o));
          });
    },
  };
}

export function slantFlash(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = orientationSign(segment),
    duration = 2.82,
    angle = (sign * Math.PI) / 4,
    normal = (e: number): [number, number] => [-Math.sin(angle) * e, Math.cos(angle) * e],
    pocket = localPoint(...normal(74));
  return {
    length: duration,
    route: [waypoint(0, pocket), waypoint(0.66, pocket), waypoint(1.86, center)],
    draw(emit) {
      for (let i of [-1, 1])
        (emit('side-' + i, localBox(i * (localWidth / 2 - 27), 0, 54, localDepth, 0, 'tile')),
          emit('end-' + i, localBox(0, i * (localDepth / 2 - 27), localWidth - 108, 54, 0, 'tile')));
      for (let t = -2; t <= 2; t++) {
        let [n, i] = normal(74 * t),
          a = t % 2 == 0;
        emit(
          'stripe-' + t,
          localBox(n, i, 560, 74, angle, 'beam'),
          a ? 0 : 2.4,
          a ? 0.36 : duration,
          1.6,
        );
      }
    },
  };
}

export function tailCrossing(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    sign = orientationSign(segment),
    lead = 0.6 + 0.96 * speedAt(segment.start),
    start = 0.92 + lead,
    duration = start + 0.4,
    entry = localPoint(-sign * localWidth * 0.18, 76),
    exit = localPoint(-sign * localWidth * 0.18, -76);
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(1.1, entry), waypoint(2.3, exit)],
    draw(emit) {
      (emit('far', localBox(0, -localDepth / 4, localWidth, localDepth / 2, 0, 'tile'), 0, 0.48),
        emit(
          'carriage',
          (phaseT) => localBox(sign * (localWidth - 5) * phaseT, 0, localWidth, 40),
          0,
          1.6,
          0.9,
          localRail(sign, 0),
        ),
        emit('near', localBox(0, localDepth / 4 - 5, localWidth, localDepth / 2 + 10, 0, 'tile'), start, duration, lead));
    },
  };
}

export function forkLanding(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    lead = 0.65 + 0.86 * speedAt(segment.start),
    start = 0.8 + lead,
    duration = start + 0.42,
    entry = localPoint(0, 66),
    exit = localPoint(orientationSign(segment) * 96, -61);
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(0.68, entry), waypoint(2.34, exit)],
    draw(emit) {
      emit('head', localBox(0, -localDepth / 4, localWidth, localDepth / 2, 0, 'tile'), 0, 0.36);
      for (let i of [-1, 1]) {
        const a = localWidth / 2 - 66;
        emit(
          'stem-' + i,
          localBox((i * (localWidth - a)) / 2, localDepth / 4, a, localDepth / 2, 0, 'tile'),
          0,
          0.36,
        );
      }
      (emit('foot', localBox(0, localDepth / 4 + 66, 132, localDepth / 2 - 132, 0, 'tile'), 0, 0.36),
        emit('base', localBox(0, localDepth / 4 - 4, localWidth, localDepth / 2 + 8, 0, 'tile'), start, duration, lead),
        emit('prong', localBox(0, -localDepth / 4 - 4, 84, localDepth / 2 - 8, 0, 'tile'), start, duration, lead));
    },
  };
}

export function slidingShade(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = orientationSign(segment),
    duration = 0.94 + 4.05 * speedAt(segment.start),
    position = (e: number) => sign * 74 * (1 - 4 * Math.abs(e - 0.5));
  return {
    length: duration,
    route: [0, 0.5, 1].map((e) => waypoint(e * duration, localPoint(position(e), 0))),
    draw(emit) {
      for (let i of [-1, 1])
        emit('shade-' + i, (phaseT) => {
          const a = (i * localWidth) / 2,
            o = position(phaseT) + i * 69;
          return localBox((a + o) / 2, 0, Math.abs(a - o), localDepth);
        });
    },
  };
}

export function roundThePost(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = orientationSign(segment),
    change = 1.32 + 0.94 * speedAt(segment.start),
    duration = change + 0.4,
    halfHeight = segment.variant >= 2 ? 48 : 58,
    entry = localPoint(sign * 94, 0),
    pivot = localPoint(sign * 94, 92),
    exit = localPoint(0, 92);
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(0.58, entry), waypoint(1.42, pivot), waypoint(change - 0.2, exit)],
    draw(emit) {
      emit('post', localBox(0, 0, 116, 2 * halfHeight));
      for (let i of [-1, 1]) {
        const a = localDepth / 2 - halfHeight,
          o = localWidth / 2 - 54;
        (emit('bank-' + i, localBox(0, (i * (localDepth - a)) / 2, localWidth, a, 0, 'tile'), 0, 0.38),
          emit(
            'wing-' + i,
            localBox((i * (localWidth - o)) / 2, 0, o, localDepth, 0, 'tile'),
            change,
            duration,
            change - 0.68,
          ));
      }
    },
  };
}

export function downpour(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    sign = orientationSign(segment),
    width = localWidth / 7,
    trip = 1.3,
    pause = 0.4 + 0.84 * speedAt(segment.start),
    delay = trip + pause,
    pocket = (e: number) => localPoint(e * 1.5 * width, 0);
  return {
    length: delay + trip,
    route: [waypoint(0, pocket(sign)), waypoint(trip + 0.2, pocket(sign)), waypoint(delay, pocket(-sign))],
    draw(emit) {
      for (let t of [0, delay]) {
        const i = (t ? -sign : sign) < 0 ? 1 : 4;
        for (let a = 0; a < 7; a++) {
          if (a === i || a === i + 1) continue;
          let s = (localDepth - 8) / 2;
          for (let n of [-1, 1]) {
            const i = (a + n + 1) % 3,
              d = 46 + 16 * i;
            emit(
              'drop-' + +!!t + '-' + a + '-' + n,
              (phaseT) => localBox(width * (a - 3), n * lerp(-s, s, phaseT), width, d, 0, 'shard'),
              t,
              t + trip - i * 0.09,
              pause,
              localRail(0, n),
            );
          }
        }
      }
    },
  };
}

export function cornerSweep(segment: Segment, echoStart = 0, lead = 0): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    side = orientationSign(segment),
    duration = echoStart ? 0.95 + 1.6 * speedAt(segment.start) : 2.54,
    reverse = !!(segment.seed & 2),
    reach = segment.seed & 4 ? 160 : 134,
    gap = segment.start < 30 ? 60 : 54,
    pivotX = side * (localWidth / 2 - 6),
    pivotY = 6 - localDepth / 2,
    pivot = localPoint(pivotX, pivotY),
    arc = (e: number) => localPoint(pivotX - side * reach * Math.cos(e), pivotY + reach * Math.sin(e)),
    entry = arc(reverse ? Math.PI / 2 - 0.4 : 0.4),
    exit = arc(reverse ? 0.4 : Math.PI / 2 - 0.4);
  return {
    length: duration,
    route: echoStart ? [waypoint(0, entry), waypoint(echoStart - lead, entry), waypoint(echoStart - 0.1, exit)] : [waypoint(0, arc(Math.PI / 4))],
    draw(emit) {
      emit('hub', localBox(pivotX - side * 13, pivotY + 13, 38, 38), 0, duration, 0.9, { socket: pivot });
      for (let [t, n, r] of [
        ['handle', -8, reach - gap],
        ['tip', reach + gap, 540],
      ] as const)
        emit(
          t,
          (phaseT) => {
            const t = reverse ? 1 - phaseT : phaseT,
              i = (Math.PI / 2) * lerp(t, smooth(t), 0.8),
              a = side > 0 ? Math.PI - i : i,
              s = (n + r) / 2;
            return localBox(pivotX + s * Math.cos(a), pivotY + s * Math.sin(a), r - n, 12, a);
          },
          0,
          duration,
          0.9,
          { socket: pivot },
        );
    },
  };
}

export function scoop(segment: Segment, options?: { hold: number; lead: number; reach: number }): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = orientationSign(segment),
    speed = speedAt(segment.start),
    hold = options?.hold ?? 0.7,
    lead = options?.lead ?? 0.48 + 1.08 * speed,
    delay = hold + 0.24 * speed + lead,
    duration = delay + hold,
    reach = localWidth * (options?.reach ?? (segment.start < 30 ? 0.54 : 0.58)),
    entry = localPoint(side * localWidth * 0.28, -localDepth * 0.2),
    exit = localPoint(-side * localWidth * 0.28, -localDepth * 0.2);
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(hold, entry), waypoint(delay - 0.14, exit)],
    draw(emit) {
      for (let t of [0, 1])
        for (let i of [-1, 1]) {
          let o = side * i * (t ? -1 : 1),
            l = t ? delay : 0;
          emit(
            'press-' + t + '-' + i,
            localBox((o * (localWidth - reach)) / 2, (i * localDepth) / 4, reach, localDepth / 2),
            l,
            l + hold,
            lead,
            localRail(-o, 0, true),
          );
        }
    },
  };
}
