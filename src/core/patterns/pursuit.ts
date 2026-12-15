// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Vec2 } from '../../contracts/sim';
import type { Pattern, Segment } from './types';
import { arena, box, center, clamp, lerp, orientation, smooth, speedAt, waypoint } from './geometry';

export const signOfSeed = (segment: Segment) => (segment.seed % 2 ? 1 : -1),
  pursuitSpeed = 136,
  pursuitLength = 3.12;

export function pursuitOrigin(segment: Segment) {
  let { point: localPoint, depth: localDepth } = orientation(segment.variant);
  return localPoint(-signOfSeed(segment) * 126, 74 - localDepth / 2);
}

export function updatePursuit(segment: Segment, time: number, player: Vec2) {
  const elapsed = clamp((time - segment.start - segment.warning) * speedAt(segment.start), 0, pursuitLength),
    path = (segment.pursuit ??= [waypoint(0, pursuitOrigin(segment))]),
    last = path[path.length - 1];
  if (elapsed <= last.at) return;
  let { x, y } = last.point,
    target = player;
  if (segment.start >= 30) {
    const t = segment.pursuitAim ?? player,
      i = 1 - Math.exp(-(elapsed - last.at) / 0.18);
    ((target = { x: lerp(t.x, player.x, i), y: lerp(t.y, player.y, i) }), (segment.pursuitAim = target));
  }
  const step = Math.min(1, (pursuitSpeed * (elapsed - last.at)) / (Math.hypot(target.x - x, target.y - y) || 1));
  path.push(waypoint(elapsed, { x: lerp(x, target.x, step), y: lerp(y, target.y, step) }));
}

export function chaseTail(segment: Segment): Pattern {
  let { point: localPoint, depth: localDepth } = orientation(segment.variant),
    sign = signOfSeed(segment),
    origin = localPoint(-sign * 126, -localDepth / 2),
    history = segment.pursuit ?? [waypoint(0, pursuitOrigin(segment))],
    head = history[history.length - 1];
  function sample(e: number) {
    if (e < 0) return localPoint(-sign * 126, 74 - localDepth / 2 + e * pursuitSpeed);
    let i = history.length - 1;
    for (; i > 0 && history[i - 1].at > e;) i--;
    if (!i || history[i].at <= e) return history[i].point;
    const o = history[i - 1],
      s = history[i],
      c = (e - o.at) / (s.at - o.at);
    return { x: lerp(o.point.x, s.point.x, c), y: lerp(o.point.y, s.point.y, c) };
  }
  return {
    length: pursuitLength,
    route: Array.from({ length: 21 }, (_unused, n) => {
      const i = (n * pursuitLength) / 20;
      return waypoint(i, localPoint(-sign * 108 * Math.cos(i * 2), 108 * Math.sin(i * 2)));
    }),
    draw(emit) {
      for (let t = 5; t >= 0; t--) {
        const n = t === 0 ? 30 : 23 - 2 * t,
          r = sample(head.at - t * 0.1);
        emit('link-' + t, box(r.x, r.y, n, n), 0, pursuitLength, 0.85, {
          socket: head.at ? head.point : origin,
        });
      }
    },
  };
}

export function pendulumPair(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox, rail: localRail } = orientation(segment.variant),
    direction = signOfSeed(segment),
    trip = 2.08,
    delay = Math.max(1.64, 1.2 * speedAt(segment.start)),
    reach = localDepth / 2 - 6,
    width = localWidth - 12;
  function position(e: number, t: number) {
    const n = 0.12,
      r =
        (e < n
          ? (e * e) / (2 * n)
          : e > 1 - n
            ? 1 - n - (1 - e) ** 2 / (2 * n)
            : e - n / 2) /
        (1 - n),
      i = direction * width * (r - 0.5),
      a = -direction * width * 0.098 * Math.sin(Math.PI * 2 * r),
      o = -t * Math.sqrt(reach ** 2 - a ** 2);
    return { x: i, y: t * reach, dx: a, dy: o };
  }
  return {
    length: trip + delay,
    route: [waypoint(0, localPoint(0, 74)), waypoint(1.3, localPoint(0, 74)), waypoint(2.18, localPoint(0, -74))],
    draw(emit) {
      for (let t of [-1, 1]) {
        const n = t < 0 ? 0 : delay;
        (emit(
          'cord-' + t,
          (phaseT) => {
            let { x: n, y: r, dx: i, dy: o } = position(phaseT, t);
            return localBox(n + i / 2, r + o / 2, reach + 12, 12, Math.atan2(o, i));
          },
          n,
          n + trip,
          1.3,
          localRail(direction, 0),
        ),
          emit(
            'weight-' + t,
            (phaseT) => {
              let { x: n, y: r, dx: i, dy: o } = position(phaseT, t);
              return localBox(n + i, r + o, 48, 48);
            },
            n,
            n + trip,
            1.3,
            localRail(direction, 0),
          ));
      }
    },
  };
}

export function skipRope(segment: Segment, options?: { trip: number; turn: number; lane: number; gap: number; centerGap: number }): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox, rail: localRail } = orientation(segment.variant),
    trip = options?.trip ?? 1.1,
    turn = options?.turn ?? speedAt(segment.start),
    change = trip + turn,
    lane = options?.lane ?? Math.min(109, localWidth * 0.31),
    offset = options ? 0 : signOfSeed(segment) * 4,
    gap = options?.gap ?? 52 - 4 * segment.difficulty,
    centerGap = options?.centerGap ?? gap + 4,
    entry = localPoint(offset + signOfSeed(segment) * lane, 0),
    position = (e: number) => (localDepth - 12) * (smooth(e) - 0.5);
  return {
    length: change + trip,
    route: [waypoint(0, entry), waypoint(trip, entry), waypoint(change, localPoint(offset, 0))],
    draw(emit) {
      emit('rope-0', (phaseT) => localBox(offset, position(phaseT), 2 * (lane - gap), 16), 0, trip, 1, localRail(0, 1));
      for (let t of [-1, 1]) {
        const r = (e: number, r: number) => {
          const i = e + t * offset;
          return localBox((t * (localWidth / 2 + i)) / 2, r, localWidth / 2 - i, 16);
        };
        (emit('rope-' + t, (phaseT) => r(lane + gap, position(phaseT)), 0, trip, 1, localRail(0, 1)),
          emit('return-' + t, (phaseT) => r(centerGap, -position(phaseT)), change, change + trip, turn, localRail(0, -1)));
      }
    },
  };
}

export function spiral(segment: Segment): Pattern {
  let { point: localPoint, box: localBox } = orientation(segment.variant),
    direction = signOfSeed(segment),
    duration = 4.5,
    rotation = Math.PI + 0.5,
    socket = { socket: center };
  return {
    length: duration,
    route: [waypoint(0, localPoint(0, 54)), waypoint(duration, localPoint(0, 148))],
    draw(emit) {
      emit('core', localBox(0, 0, 32, 32), 0, duration, 0.9, socket);
      for (let t of [-1, 1]) {
        const s = (e: number) => {
          const n = clamp(e / 18),
            i = e < 0 ? 10 : e > 18 ? 270 : lerp(54, 148, n);
          return {
            x: t * i * Math.cos(rotation * n),
            y: -t * direction * i * Math.sin(rotation * n),
          };
        }
        let c = s(-1);
        for (let l = 0; l <= 19; l++) {
          const u = s(l),
            d = (c.x + u.x) / 2,
            f = (c.y + u.y) / 2,
            p = Math.hypot(u.x - c.x, u.y - c.y) + 5,
            m = Math.atan2(u.y - c.y, u.x - c.x);
          (emit(
            'arm-' + t + '-' + l,
            (phaseT) => {
              const t = direction * rotation * phaseT,
                i = Math.cos(t),
                o = Math.sin(t);
              return localBox(d * i - f * o, d * o + f * i, p, 10, m + t);
            },
            0,
            duration,
            0.9,
            socket,
          ),
            (c = u));
        }
      }
    },
  };
}

export function crossTraffic(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox, rail: localRail } = orientation(segment.variant),
    direction = signOfSeed(segment),
    height = localDepth / 5,
    trip = 1.46,
    delay = (segment.start < 30 ? 1.16 : 1.04) * speedAt(segment.start),
    centerGap = localPoint(0, 0),
    sideGap = localPoint(0, direction * height),
    mid = trip / 2;
  return {
    length: 2 * delay + trip,
    route: [
      waypoint(0, sideGap),
      waypoint(mid + 0.21, sideGap),
      waypoint(mid + 0.72, centerGap),
      waypoint(delay + mid + 0.21, centerGap),
      waypoint(delay + mid + 0.72, sideGap),
    ],
    draw(emit) {
      for (let n of [0, 1, 2]) {
        const r = n === 1 ? -direction : direction,
          i = n * delay;
        for (let s = -2 + (n % 2); s <= 2; s += 2)
          emit(
            'car-' + n + '-' + s,
            (phaseT) => localBox(r * (phaseT - 0.5) * (localWidth - 2), s * height, 32, height),
            i,
            i + trip,
            1.1,
            localRail(r, 0),
          );
      }
    },
  };
}

export const starStarts = [0, 3.1],
  starLead = 1.65;

export function starburst(segment: Segment): Pattern {
  let { vector: localVector } = orientation(segment.variant),
    step = Math.PI / 3,
    phase = (e: number) => signOfSeed(segment) * (e ? -1 : 1) * 0.24,
    direction = (e: number) => localVector(Math.cos(e), Math.sin(e));
  function constrain(t: Vec2) {
    return {
      x: clamp(t.x, arena.x + 20, arena.x + arena.w - 20),
      y: clamp(t.y, arena.y + 20, arena.y + arena.h - 20),
    };
  }
  function escape(t: Vec2, n: number) {
    let i = Infinity,
      o = center;
    for (let s = 0; s < 6; s++) {
      const c = direction(n + (s + 0.5) * step),
        l = { x: t.x + 98 * c.x, y: t.y + 98 * c.y };
      if (
        Math.abs(l.x - center.x) > arena.w / 2 - 8 ||
        Math.abs(l.y - center.y) > arena.h / 2 - 8
      )
        continue;
      const u = Math.hypot(l.x - center.x, l.y - center.y);
      u < i && ((i = u), (o = l));
    }
    return o;
  }
  const first = constrain(segment.shotTargets?.[0] ?? segment.from),
    firstSafe = escape(first, phase(0)),
    second = constrain(segment.shotTargets?.[1] ?? firstSafe),
    secondSafe = escape(second, phase(1));
  return {
    length: starStarts[1] + 1.48,
    route: [waypoint(0, firstSafe), waypoint(1.45, firstSafe), waypoint(2.24, secondSafe)],
    draw(emit) {
      starStarts.forEach((n, o) => {
        const s = o === 0 ? first : second;
        emit('bud-' + o, box(s.x, s.y, 36, 36), n, n + 0.22, starLead, { socket: s });
        for (let c = 0; c < 6; c++) {
          const l = direction(phase(o) + c * step),
            u = Math.min(
              (arena.w / 2 - Math.sign(l.x) * (s.x - center.x)) / Math.abs(l.x),
              (arena.h / 2 - Math.sign(l.y) * (s.y - center.y)) / Math.abs(l.y),
            );
          if (u < 60) continue;
          const d = u - 26;
          emit(
            'petal-' + o + '-' + c,
            (phaseT) => {
              const t = 26 + phaseT * d;
              return box(
                s.x + t * l.x,
                s.y + t * l.y,
                26,
                14,
                Math.atan2(l.y, l.x),
                'shard',
              );
            },
            n,
            n + d / 316,
            starLead,
            { source: s, outlet: l, holdUntilActive: true },
          );
        }
      });
    },
  };
}
