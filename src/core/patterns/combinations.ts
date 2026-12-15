// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Pattern, Segment } from './types';
import { center, clamp, lerp, orientation, smooth, speedAt, waypoint } from './geometry';
import { scoop, twinLifts, windowEdges } from './chamber';
import { skipRope } from './pursuit';

export function pendulumGate(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    speed = speedAt(segment.start),
    trip = 0.5 + 0.78 * speed,
    turn = 0.53 + 0.69 * speed,
    duration = 2 * trip + turn,
    halfGap = 56 - 6 * segment.difficulty,
    sign = segment.seed % 2 ? 1 : -1,
    limit = (localDepth - 4) / 2,
    entry = localPoint(-sign * 80, 0),
    exit = localPoint(sign * 80, 0),
    position = (e: number) => limit * (2 * smooth((Math.min(e, 1 - e) * duration) / trip) - 1),
    angle = (e: number) => -Math.PI * smooth((e * duration - trip) / turn),
    rail = localRail(0, 1, true);
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(trip, entry), waypoint(trip + turn, exit)],
    draw(emit) {
      const n = 80 - halfGap,
        i = 80 + halfGap,
        a = localWidth / 2 - i;
      for (let t of [-1, 1])
        emit('fork-' + t, (phaseT) => localBox(t * (i + a / 2), position(phaseT), a, 20), 0, duration, 0.8, rail);
      (emit('post', (phaseT) => localBox(0, position(phaseT), 2 * n, 20), 0, duration, 0.8, rail),
        emit(
          'cord',
          (phaseT) => {
            let t = angle(phaseT);
            return localBox(
              (sign * Math.cos(t) * 80) / 2,
              position(phaseT) + (Math.sin(t) * 80) / 2,
              80,
              4,
              sign > 0 ? t : -t,
            );
          },
          0,
          duration,
          0.8,
          rail,
        ),
        emit(
          'weight',
          (phaseT) => {
            const t = angle(phaseT);
            return localBox(
              sign * Math.cos(t) * 80,
              position(phaseT) + Math.sin(t) * 80,
              2 * halfGap,
              2 * halfGap,
            );
          },
          0,
          duration,
          0.8,
          rail,
        ));
    },
  };
}

export function orbitPress(segment: Segment): Pattern {
  let { box: localBox, point: localPoint } = orientation(segment.variant),
    duration = 1.14 + 2.82 * speedAt(segment.start),
    rotation = (segment.seed % 2 ? 1 : -1) * Math.PI * 1.16,
    angle = (t: number) => (segment.variant < 2 ? 0 : Math.PI / 4) + rotation * t,
    radius = (e: number) => lerp(158, 68, e);
  return {
    length: duration,
    route: Array.from({ length: 17 }, (_unused, t) => {
      let i = t / 16,
        a = angle(i),
        c = radius(i) - 34;
      return waypoint(i * duration, localPoint(-c * Math.sin(a), c * Math.cos(a)));
    }),
    draw(emit) {
      (emit('arm', (phaseT) => localBox(0, 0, 3 * radius(phaseT), 14, angle(phaseT)), 0, duration, 0.8, { socket: center }),
        emit(
          'hub',
          (phaseT) => {
            const n = lerp(178, 16, phaseT);
            return localBox(0, 0, n, n, angle(phaseT));
          },
          0,
          duration,
          0.8,
          { socket: center },
        ),
        windowEdges(segment, emit, (e) => ({ x: 0, y: 0, halfX: radius(e), halfY: radius(e) })));
    },
  };
}

export function tidalCrossing(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    speed = speedAt(segment.start),
    beat = 0.37 + 0.83 * speed,
    duration = 3.68 * beat,
    height = localDepth / 4,
    trip = 0.86,
    position = (e: number) => (e - 1.5) * height,
    pocket = (e: number, t: number) => waypoint(t * beat, localPoint(0, position(e))),
    sign = segment.seed % 2 ? 1 : -1;
  return {
    length: duration,
    route: [
      pocket(0, 0),
      pocket(0, 0.59),
      pocket(1, 1.1),
      pocket(1, 1.59),
      pocket(2, 2.1),
      pocket(2, 2.59),
      pocket(3, 3.1),
    ],
    draw(emit) {
      for (let n = 0; n < 3; n++) {
        const i = n % 2 ? -sign : sign;
        (emit(
          'car-' + n,
          (phaseT) => {
            const a = phaseT * (n + trip),
              o = -0.6 + 0.08 * (n ? clamp(a / n) : phaseT) + 0.94 * clamp((a - n) / trip);
            return localBox(i * localWidth * (o + 0.38), position(n + 1), localWidth * 0.76, height - 4);
          },
          0,
          (n + trip) * beat,
          0.8,
          localRail(i, 0),
        ),
          emit(
            'flood-' + n,
            localBox(0, position(n), localWidth, height, 0, 'tile'),
            (n + 1.4) * beat,
            duration,
            0.78 * speed,
          ));
      }
    },
  };
}

export function latticeLift(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, vector: localVector } = orientation(segment.variant),
    duration = 0.86 + 2.9 * speedAt(segment.start),
    base = twinLifts(segment, duration),
    width = localWidth / 2 - 16,
    lead = 0.3 * duration,
    hold = 0.09 * duration,
    first = 0.37 * duration,
    second = 0.85 * duration,
    [p, m] = base.route.map((e) => e.point),
    waypointAt = (e: number, t: number) => {
      const n = localVector((t * width) / 4, 0);
      return waypoint(e * duration, { x: lerp(p.x, m.x, e) + n.x, y: lerp(p.y, m.y, e) + n.y });
    };
  return {
    length: duration,
    route: [waypointAt(0, 0), waypointAt(0.07, 0), waypointAt(0.33, 1), waypointAt(0.55, 1), waypointAt(0.81, -1), waypointAt(1, -1)],
    draw(emit) {
      base.draw(emit);
      for (let i of [-1, 1])
        for (let a of [-1, 1]) {
          const o = a < 0 ? first : second,
            s = (i * (localWidth - width)) / 2 + (a * width) / 4;
          emit(
            'curtain-' + i + '-' + a,
            localBox(s, 0, localDepth, width / 2, Math.PI / 2, 'beam'),
            o,
            o + hold,
            lead,
          );
        }
    },
  };
}

export function scissorRope(segment: Segment): Pattern {
  let { point: localPoint } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    trip = 1.25,
    lead = 0.62 + 1.08 * speedAt(segment.start),
    turn = lead + 0.24 * speedAt(segment.start),
    rope = skipRope(segment, { trip, turn, lane: 110, gap: 40, centerGap: 68 }),
    press = scoop(segment, { hold: trip, lead, reach: 0.5 }),
    entry = localPoint(sign * 110, -66),
    exit = localPoint(-sign * 34, -66);
  return {
    length: rope.length,
    route: [waypoint(0, entry), waypoint(trip, entry), waypoint(trip + turn - 0.12, exit)],
    draw(emit) {
      (press.draw(emit), rope.draw(emit));
    },
  };
}
