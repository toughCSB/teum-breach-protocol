// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Pattern, Segment } from './types';
import { clamp, lerp, orientation, speedAt, waypoint } from './geometry';

export function block(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? -1 : 1,
    first = localPoint(side * localWidth * 0.23, 0),
    second = localPoint(-side * localWidth * 0.23, 0),
    delay = 1.22 + 0.62 * speedAt(segment.start);
  return {
    length: delay + 1.48,
    route: [waypoint(0, first), waypoint(1, first), waypoint(delay + 0.22, second)],
    draw(emit) {
      for (let [i, c] of [
        [-1, 0],
        [1, delay],
      ]) {
        let l = localWidth * (segment.start < 30 ? 0.55 : 0.57),
          u = localDepth * 0.14,
          d = (i * (localDepth - u * 0.55)) / 2;
        emit(
          'barge-' + i,
          (phaseT) => localBox((side * i * (localWidth - l)) / 2, lerp(d, -d, phaseT), l, u),
          c,
          c + 1.48,
          1.12,
          localRail(0, -i),
        );
      }
    },
  };
}

export function rotor(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, point: localPoint, box: localBox, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? -1 : 1,
    first = localPoint(side * localWidth * 0.27, 0),
    second = localPoint(-side * localWidth * 0.27, 0),
    early = segment.start < 30;
  return {
    length: 3.12,
    route: [waypoint(0, first), waypoint(early ? 1.04 : 0.91, first), waypoint(2.04, second)],
    draw(emit) {
      for (let [r, s] of [
        [-1, 0],
        [1, 1.56],
      ])
        for (let c of [0, 1]) {
          let u = (r * localDepth) / 2;
          emit(
            'wheel-' + r + '-' + c,
            (phaseT) => {
              const n = early ? phaseT : phaseT - r * 0.32 * phaseT * (1 - phaseT),
                a = n - (0.58 * Math.sin(2 * Math.PI * n)) / (2 * Math.PI),
                s = r * 0.74 * Math.sin(Math.PI * clamp((n - 0.08) / 0.84)) ** 2;
              return localBox(
                side * r * localWidth * 0.255,
                lerp(u, -u, a),
                localWidth * 0.77,
                12,
                s + (c * Math.PI) / 2,
              );
            },
            s,
            s + 1.56,
            0.85,
            localRail(0, -r),
          );
        }
    },
  };
}

export function floor(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    columns = segment.variant === 0 || segment.variant === 3 ? 3 : 4,
    rows = segment.variant >= 2 ? 4 : 3,
    cellWidth = localWidth / columns,
    cellDepth = localDepth / rows,
    column = Math.floor(columns / 2) - 1,
    row = Math.floor(rows / 2),
    gapX = (column + 1) * cellWidth - localWidth / 2,
    gapY = (row + 0.5) * cellDepth - localDepth / 2,
    right = localPoint(gapX + 34, gapY),
    left = localPoint(gapX - 34, gapY),
    early = segment.start < 30,
    firstEnd = early ? 0.84 : 0.76,
    secondEnd = early ? 2.33 : 2.23;
  return {
    length: 3.55,
    route: [
      waypoint(0, right),
      waypoint(early ? 0.91 : 0.8, right),
      waypoint(1.48, left),
      waypoint(early ? 2.4 : 2.25, left),
      waypoint(2.98, right),
    ],
    draw(emit) {
      for (let [i, d, f] of [
        [0, 0, firstEnd],
        [1, 1.64, secondEnd],
        [2, 3.13, 3.55],
      ])
        for (let p = 0; p < rows; p++)
          for (let o = 0; o < columns; o++)
            (o + p + i) % 2 == (column + row) % 2 &&
              emit(
                'check-' + i + '-' + o + '-' + p,
                localBox(
                  (o + 0.5) * cellWidth - localWidth / 2,
                  (p + 0.5) * cellDepth - localDepth / 2,
                  cellWidth - 2,
                  cellDepth - 2,
                  0,
                  'tile',
                ),
                d,
                f,
                0.8,
              );
    },
  };
}

export function offsetWalls(segment: Segment, forked: boolean): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    offset = (segment.seed % 2 ? 1 : -1) * localWidth * 0.23,
    side = Math.sign(offset),
    nearGap = side * localWidth * 0.35,
    farGap = -side * localWidth * 0.385,
    firstGaps = forked ? [nearGap, farGap].sort((e, t) => e - t) : [-offset],
    duration = 2.85,
    halfGap = segment.start < 30 ? 56 : 48 - segment.difficulty * 5,
    nextOffset = forked ? side * localWidth * 0.055 : offset,
    entry = localPoint(forked ? nearGap : -offset, 0),
    exit = localPoint(nextOffset, 0),
    fast = !forked && segment.start >= 30,
    secondStart = fast ? 1.36 : 1.25,
    secondEnd = fast ? duration : 2.74,
    position = (e: number) =>
      lerp(
        -localDepth / 2 - 3,
        localDepth / 2 - 11,
        e - (0.5 * Math.sin(2 * Math.PI * e)) / (2 * Math.PI),
      );
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(fast ? 0.86 : 0.96, entry), waypoint(1.62, exit)],
    draw(emit) {
      function a(a: string, s: number[], l: number, u: number) {
        const d = [
          -localWidth / 2,
          ...s.flatMap((n) => {
            const r = forked
              ? (Math.sign(n) === side ? 44 : 26) -
              segment.difficulty * 3 +
              (segment.start < 30 ? 4 : 0)
              : halfGap;
            return [n - r, n + r];
          }),
          localWidth / 2,
        ];
        for (let e = 0; e < d.length; e += 2) {
          const t = d[e],
            n = d[e + 1];
          emit(a + e, (phaseT) => localBox((t + n) / 2, position(phaseT), n - t, 16), l, u, 0.85, localRail(0, 1));
        }
      }
      (a('first', firstGaps, 0, 1.37),
        a(
          'second',
          forked ? firstGaps.map((e) => (Math.sign(e) === side ? nextOffset : -side * localWidth * 0.19)) : [offset],
          secondStart,
          secondEnd,
        ));
    },
  };
}

export function switchShutter(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    entry = localPoint(-side * 76, 0),
    exit = localPoint(side * 76, 0),
    speed = speedAt(segment.start),
    duration = Math.max(3.02, 1.08 + 1.1600000000000001 * speed),
    width = localWidth / 2 + 24,
    offset = (localWidth / 2 - 24) / 2;
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(1.16, entry), waypoint(1.87, exit)],
    draw(emit) {
      emit('first-panel', localBox(side * offset, 0, width, localDepth), 0, 1.08, 0.8, localRail(-side, 0, true));
      const t = Math.min(1.08 + 1.14 * speed, duration - 0.28 * speed);
      emit('closing-panel', localBox(-side * offset, 0, width, localDepth), t, duration, t - 1.08, localRail(side, 0, true));
    },
  };
}

export function breakRing(segment: Segment): Pattern {
  let { width: localWidth, box: localBox, point: localPoint, outerFloor: localOuterFloor, vector: localVector } = orientation(segment.variant),
    duration = 2.72,
    angle = [0, Math.PI / 4, 0, -Math.PI / 4][segment.seed % 4],
    distance = angle ? 162 : localWidth / 2 - 25,
    outside = localPoint(Math.cos(angle) * distance, Math.sin(angle) * distance),
    insidePoint = localPoint(0, 0);
  return {
    length: duration,
    route: [waypoint(0, insidePoint), waypoint(1.12, insidePoint), waypoint(1.88, outside)],
    draw(emit) {
      for (let e = 0; e < 12; e++) {
        const r = e === 0 || e === 1 || e === 11,
          i = angle + (e * Math.PI * 2) / 12,
          a = localVector(Math.cos(i), Math.sin(i));
        emit(
          'arc' + e,
          localBox(
            Math.cos(i) * 91,
            Math.sin(i) * 91,
            ((91 * Math.PI) / 6) * 1.07,
            12,
            i + Math.PI / 2,
          ),
          0,
          r ? 0.95 : duration,
          0.8,
          { inlet: a, outlet: a },
        );
      }
      localOuterFloor(emit, 79, 0, 0.9);
      const r = Math.max(2.04, 0.95 + 0.76 * speedAt(segment.start));
      emit('inner-floor', localBox(0, 0, 158, 158, 0, 'tile'), r, duration, 1.12);
    },
  };
}

export function outwardWave(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, vector: localVector } = orientation(segment.variant),
    source = localPoint(-localWidth / 2, 0),
    count = segment.seed & 2 ? 16 : 12,
    step = Math.PI / count,
    gapAngle = (segment.seed % 2 ? 1 : -1) * (count === 16 ? 5.5 : 3.5) * step,
    gapDistance = Math.min(localWidth * 0.45, (localDepth * 0.35) / Math.abs(Math.sin(gapAngle))),
    safe = localPoint(-localWidth / 2 + gapDistance * Math.cos(gapAngle), gapDistance * Math.sin(gapAngle)),
    distance = Math.hypot(localWidth, localDepth / 2) + 8,
    duration = 2.45;
  return {
    length: duration,
    route: [waypoint(0, safe)],
    draw(emit) {
      for (let i = 0; i < count; i++) {
        const u = (i - (count - 1) / 2) * step;
        if (Math.abs(u - gapAngle) < 1.5 * step) continue;
        const d = Math.cos(u),
          h = Math.sin(u),
          _ = localDepth / 2 - 5 * Math.abs(h),
          v = localWidth - 5 * d,
          y = clamp(Math.atan2(_, v), Math.abs(u) - step / 2, Math.abs(u) + step / 2),
          b =
            Math.min(v / Math.cos(y), _ / Math.sin(y)) *
            Math.cos(y - Math.abs(u)) -
            3,
          x = (duration * (b - 58)) / (distance - 58);
        emit(
          'arc' + i,
          (phaseT) => {
            const n = lerp(58, b, phaseT);
            return localBox(
              -localWidth / 2 + d * n,
              h * n,
              2 * n * Math.tan(step / 2) + 1,
              10,
              u + Math.PI / 2,
            );
          },
          0,
          x,
          0.8,
          { source, outlet: localVector(d, h) },
        );
      }
    },
  };
}

export function dominoFloor(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    width = localWidth / 5,
    first = localPoint(-localWidth / 2 + width / 2, 0),
    second = localPoint(-localWidth / 2 + width * 1.5, 0),
    delay = 0.62 + 0.18 * speedAt(segment.start),
    duration = 4 * delay + 0.35,
    hold = 0.25;
  return {
    length: duration,
    route: [waypoint(0, second), waypoint(hold + 0.01, second), waypoint(hold + 0.31, first)],
    draw(emit) {
      for (let s = 0; s < 5; s++) {
        const c = s * delay,
          u = localBox(-localWidth / 2 + width * (s + 0.5), 0, width, localDepth, 0, 'tile');
        emit('stripe' + s, u, c, c + hold, 0.62 * speedAt(segment.start));
      }
    },
  };
}

export function crossBlock(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    entry = localPoint(0, 58),
    pivot = localPoint(side * 76, 58),
    exit = localPoint(side * 76, -58);
  return {
    length: 3.4,
    route: [waypoint(0, entry), waypoint(0.77, entry), waypoint(1.39, pivot), waypoint(1.44, pivot), waypoint(2.14, exit)],
    draw(emit) {
      let i = localWidth / 2 - 8;
      for (let [t, s] of [
        [-1, 0],
        [1, 2.02],
      ])
        emit(
          'across-' + t,
          (phaseT) => localBox(-side * t * lerp(-i, i, phaseT), (t * localDepth) / 4, 42, localDepth / 2),
          s,
          s + 1.38,
          0.84,
          localRail(-side * t, 0),
        );
      emit(
        'forward',
        (phaseT) => localBox(-side * localWidth * 0.23, lerp(-localDepth / 2 + 8, localDepth / 2 - 8, phaseT), localWidth * 0.54, 42),
        0.96,
        2.62,
        0.82,
        localRail(0, 1),
      );
    },
  };
}

export function cornerPressure(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    first = localPoint(20 - sign * 60, localDepth * 0.25),
    second = localPoint(20 + sign * 60, localDepth * 0.25),
    duration = 2.93;
  return {
    length: duration,
    route: [waypoint(0, first), waypoint(1.13, first), waypoint(1.82, second)],
    draw(emit) {
      for (let i of [-1, 1])
        for (let o of [-1, 1]) {
          const s = i * o === sign,
            l = (localWidth / 2 - o * 20) / 2;
          for (let t = 0; t < 2; t++)
            for (let a = 0; a < 2; a++) {
              const u = (s ? 0 : 1.64) + (t + a) * 0.32,
                d = localBox(
                  20 + o * l * (1.5 - a),
                  i * localDepth * (0.375 - t / 4),
                  l,
                  localDepth / 4,
                  0,
                  'tile',
                );
              emit(
                'corner-' + i + '-' + o + '-' + t + '-' + a,
                d,
                u,
                s ? 1.12 : duration,
                0.88,
              );
            }
        }
    },
  };
}

export function clockFloor(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    direction = segment.seed % 2 ? 1 : -1,
    index = (segment.seed >>> 1) % 4,
    [l, u] = corners[index],
    [d, f] = corners[(index - direction + 4) % 4],
    [p, m] = corners[(index + direction + 4) % 4],
    entry = localPoint(l * 32, u * 32),
    exit = localPoint(d * 32, f * 32),
    beat = 0.5 + 0.2 * speedAt(segment.start),
    hold = 0.32;
  return {
    length: 4 * beat + hold,
    route: [
      waypoint(0, exit),
      waypoint(hold + 0.03, exit),
      waypoint(2 * beat, entry),
      waypoint(2.15 * beat, entry),
      waypoint(3.5 * beat, localPoint(p * 32, m * 32)),
    ],
    draw(emit) {
      for (let i = 0; i < 5; i++) {
        let [a, l] = corners[(index + direction * i + 4) % 4],
          u = i * beat,
          d = localBox((a * localWidth) / 4, (l * localDepth) / 4, localWidth / 2, localDepth / 2, 0, 'tile');
        emit('quarter' + i, d, u, u + hold, beat);
      }
    },
  };
}
