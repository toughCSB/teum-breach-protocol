// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Pattern, Segment } from './types';
import { center, clamp, lerp, orientation, smooth, speedAt, waypoint } from './geometry';

export function ribbonTunnel(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    offsets = [0.24, 0.12, 0, -0.12, -0.24, -0.12, 0, 0.12, 0.24].map(
      (e) => e * side * localWidth,
    ),
    early = segment.start < 30,
    trip = early ? 1.72 : 1.4,
    delay = early ? 0.26 : 0.3,
    duration = trip + (offsets.length - 1) * delay,
    limit = localDepth / 2 - (early ? 8 : 0),
    thickness = (((localDepth - 16) * 0.26) / 1.72) * 0.64,
    halfGap = localWidth * (early ? 0.232 : 0.222) - 2 * segment.difficulty,
    midpoint = trip / 2 - (early ? 0 : 0.06);
  return {
    length: duration,
    route: [waypoint(0, localPoint(offsets[0], 0)), ...offsets.map((e, t) => waypoint(midpoint + t * delay, localPoint(e, 0)))],
    draw(emit) {
      offsets.forEach((i, o) => {
        const s = halfGap + (!early && localWidth > localDepth && o === 6 ? 14 : 0);
        for (let n of [-1, 1]) {
          const c = (n * localWidth) / 2,
            d = i + n * s;
          emit(
            'row-' + o + '-' + n,
            (phaseT) => localBox((c + d) / 2, lerp(-limit, limit, phaseT), Math.abs(c - d), thickness),
            o * delay,
            o * delay + trip,
            0.65,
            localRail(0, 1),
          );
        }
      });
    },
  };
}

export function cornerBooms(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    entry = localPoint(0, 0),
    shelter = localPoint((segment.seed % 2 ? 1 : -1) * localWidth * 0.27, 0),
    trip = 2.12,
    delay = 2.22,
    limit = localDepth / 2 - 4,
    middleWidth = localWidth * 0.34,
    gap = localWidth * (segment.start < 30 ? 0.31 : 0.26),
    flankWidth = (localWidth - gap) / 2;
  return {
    length: delay + trip,
    route: [waypoint(0, entry), waypoint(0.88, shelter), waypoint(1.6, shelter), waypoint(2.34, entry)],
    draw(emit) {
      const t = (t: string, n: number, i: number, o: number) =>
        emit(
          t,
          (phaseT) => localBox(n, lerp(-limit, limit, phaseT * (0.55 + 0.45 * phaseT)), i, 42),
          o,
          o + trip,
          0.9,
          localRail(0, 1),
        );
      t('center', 0, middleWidth, 0);
      for (let e of [-1, 1]) t('flank-' + e, (e * (gap + flankWidth)) / 2, flankWidth, delay);
    },
  };
}

export function rippleSteps(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    pockets = [
      [(segment.seed % 2 ? 1 : -1) * localWidth * 0.31, 0],
      [0, 0],
      [0, localDepth * (segment.seed & 2 ? -0.31 : 0.31)],
    ],
    halfSize = segment.start < 30 ? 59 : 52,
    hold = 0.38,
    pause = 1.4,
    stride = hold + pause;
  return {
    length: 2 * stride + hold,
    route: pockets.flatMap(([e, t], n) => [waypoint(n * stride, localPoint(e, t)), waypoint(n * stride + hold, localPoint(e, t))]),
    draw(emit) {
      pockets.forEach(([i, a], u) => {
        const d = u * stride,
          f = (t: string, n: number, i: number, a: number, o: number) =>
            emit(
              'floor-' + u + '-' + t,
              localBox((n + a) / 2, (i + o) / 2, a - n, o - i, 0, 'tile'),
              d,
              d + hold,
              pause,
            );
        (f('top', -localWidth / 2, -localDepth / 2, localWidth / 2, a - halfSize),
          f('bottom', -localWidth / 2, a + halfSize, localWidth / 2, localDepth / 2),
          f('left', -localWidth / 2, a - halfSize, i - halfSize, a + halfSize),
          f('right', i + halfSize, a - halfSize, localWidth / 2, a + halfSize));
      });
    },
  };
}

export function fanVolley(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, flight: localFlight } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    trip = 1.84,
    delay = 2.32;
  return {
    length: delay + trip,
    route: [
      waypoint(0, localPoint(sign * localWidth * 0.1, localDepth * 0.34)),
      waypoint(segment.start < 30 ? 1.78 : 1.68, localPoint(sign * localWidth * 0.1, localDepth * 0.34)),
      waypoint(2.96, localPoint(sign * localWidth * 0.073, -localDepth * 0.34)),
    ],
    draw(emit) {
      for (let l of [0, 1]) {
        let u = l === 0 ? 0 : -sign * localWidth * 0.22,
          d = (l === 0 ? -1 : 1) * (localDepth / 2 - 19);
        for (let n = -2; n <= 2; n++) {
          const o = l * delay,
            f = Math.abs(n) === 2,
            p = f ? localWidth * 0.22 : segment.start < 30 ? 18 : 22,
            m = f ? Math.sign(n) * ((localWidth - p) / 2) : u + n * 24,
            h = f ? m : (n * (localWidth - 38)) / 4,
            _ = h - m,
            v = -2 * d,
            y = Math.atan2(v, _);
          emit(
            'fan-' + l + '-' + n,
            (phaseT) =>
              localBox(
                lerp(m, h, phaseT),
                lerp(d, -d, phaseT),
                f ? p * 1.55 : segment.start < 30 ? 34 : 40,
                p,
                y,
                'shard',
              ),
            o,
            o + trip,
            1.3,
            localFlight(_, v),
          );
        }
      }
    },
  };
}

export function bankShot(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, flight: localFlight } = orientation(segment.variant),
    staggered = (segment.seed & 1) == 1,
    size = staggered ? 60 : Math.min(68, localDepth * 0.185),
    limitX = localWidth / 2 - size / 2,
    duration = staggered ? 3.08 : 2.6,
    sign = segment.seed & 2 ? -1 : 1,
    limitY = localDepth / 2 - size / 2,
    frequency = 3.8,
    pocket = staggered ? localPoint(sign * localWidth * 0.36, -localDepth * 0.11) : localPoint(0, lerp(-limitY, limitY, 2 / frequency));
  function reflect(e: number) {
    const t = e - 4 * Math.floor((e + 1) / 4);
    return 1 - Math.abs(t - 1);
  }
  return {
    length: duration,
    route: [waypoint(0, pocket)],
    draw(emit) {
      if (staggered) {
        const i = segment.start < 30 ? 48 : size;
        (emit(
          'rebound-center',
          (phaseT) => localBox(sign * limitX * reflect(0.5 + 7 * phaseT), lerp(-limitY, limitY, phaseT), size, i, 0, 'shard'),
          0,
          duration,
          0.82,
          localFlight(sign * 7 * limitX, 2 * limitY),
        ),
          emit(
            'rebound-side',
            (phaseT) =>
              localBox(
                sign * limitX * reflect(0.49 - 4.3 * phaseT),
                lerp(-localDepth * 0.24, limitY, phaseT),
                size,
                i,
                0,
                'shard',
              ),
            0,
            duration,
            0.82,
            localFlight(-sign * 4.3 * limitX, limitY + localDepth * 0.24),
          ));
      } else
        for (let e of [-1, 1])
          emit(
            'rebound-' + e,
            (phaseT) => localBox(e * (limitX * reflect(-1 + frequency * phaseT)), lerp(-limitY, limitY, phaseT), size, size, 0, 'shard'),
            0,
            duration,
            0.82,
            localFlight(e * frequency * limitX, 2 * limitY, -e * frequency * limitX),
          );
    },
  };
}

export function splitComet(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    width = localWidth * 0.2,
    duration = 2.62;
  return {
    length: duration,
    route: [waypoint(0, localPoint(side * localWidth * 0.205, localDepth * 0.32))],
    draw(emit) {
      for (let i of [-1, 0, 1])
        emit(
          'comet-' + i,
          (phaseT) => {
            const a = lerp(-localDepth / 2 + 5, localDepth / 2 - 5, phaseT);
            if (!i) return localBox(0, a, width, 36, 0, 'shard');
            const o = lerp(width / 2, localWidth * 0.31, smooth((phaseT - 0.48) / 0.27));
            return localBox((i * (localWidth / 2 + o)) / 2, a, localWidth / 2 - o, 26, 0, 'shard');
          },
          0,
          duration,
          0.82,
          localRail(0, 1),
        );
    },
  };
}

export function crossBurst(segment: Segment): Pattern {
  let {
    width: localWidth,
    depth: localDepth,
    box: localBox,
    point: localPoint,
    rail: localRail,
    vector: localVector,
  } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    diagonal = !!(segment.seed & 2),
    angle = diagonal ? -Math.PI / 4 : 0,
    upper = localPoint(20 + side * 100, -100),
    lower = localPoint(20 + side * 116, 0),
    [f, p] = diagonal ? [lower, upper] : [upper, lower],
    trip = 1.55,
    delay = 2.08,
    duration = delay + trip;
  return {
    length: duration,
    route: [waypoint(0, f), waypoint(1.56, f), waypoint(2.2, p)],
    draw(emit) {
      emit(
        'burst-source',
        (phaseT) => localBox(20, 0, 28, 28, angle + (Math.PI / 4) * smooth((phaseT * duration - 1.25) / 0.55)),
        0,
        duration,
        0.88,
        localRail(0, 1, true),
      );
      for (let a of [0, 1])
        for (let c = 0; c < 4; c++) {
          const u = angle + (c * Math.PI) / 2 + (a * Math.PI) / 4,
            d = Math.cos(u),
            f = Math.sin(u),
            p = (Math.abs(d) * localWidth + Math.abs(f) * localDepth) / 2 - 20 * d - 7;
          emit(
            'burst-' + a + '-' + c,
            (phaseT) => {
              const n = lerp(15, p, phaseT);
              return localBox(
                20 + d * n,
                f * n,
                18 + n * (segment.start < 30 ? 0.9 : 1.02),
                12,
                u + Math.PI / 2,
                'shard',
              );
            },
            a * delay,
            a * delay + trip,
            segment.start < 30 ? 1.04 : 0.88,
            { source: localPoint(20, 0), outlet: localVector(d, f) },
          );
        }
    },
  };
}

export function movingDock(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    offset = (segment.seed % 2 ? 1 : -1) * localWidth * 0.29,
    halfGap = segment.start < 30 ? 65 : 58 - 5 * segment.difficulty,
    duration = 2.84;
  return {
    length: duration,
    route: [waypoint(0, localPoint(offset, 0)), waypoint(2.49, localPoint(-offset, 0))],
    draw(emit) {
      for (let i of [-1, 1])
        emit(
          'quay-' + i,
          (phaseT) => {
            const a = lerp(offset, -offset, clamp((phaseT * duration) / 2.49)),
              l = (i * localWidth) / 2,
              u = a + i * halfGap;
            return localBox((l + u) / 2, 0, Math.abs(l - u), localDepth);
          },
          0,
          duration,
          0.8,
          localRail(-i, 0, true),
        );
    },
  };
}

export function airlock(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    entry = localPoint(-sign * localWidth * 0.34, 0),
    middle = localPoint(0, 0),
    exit = localPoint(sign * localWidth * 0.34, 0),
    closing = segment.start < 30 ? 1.59 : 1.73;
  return {
    length: 3.26,
    route: [waypoint(0, entry), waypoint(0.8, entry), waypoint(1.48, middle), waypoint(1.91, middle), waypoint(2.64, exit)],
    draw(emit) {
      const o = localDepth / 2 - 56;
      for (let s of [-1, 1]) {
        const c = (s * sign * localWidth) / 6;
        for (let t of [-1, 1])
          (emit(
            'post-' + s + '-' + t,
            localBox(c, t * (56 + o / 2), 14, o),
            0,
            3.26,
            0.8,
            { socket: localPoint(c, (t * localDepth) / 2) },
          ),
            emit(
              'door-' + s + '-' + t,
              localBox(c, t * 28, 14, 56),
              0,
              s < 0 ? 0.66 : 1.74,
              0.8,
              { socket: localPoint(c, t * 56) },
            ));
      }
      (emit('exit-bay', localBox((sign * localWidth) / 3, 0, localWidth / 3, localDepth, 0, 'tile'), 0, 1.6),
        emit('entry-bay', localBox((-sign * localWidth) / 3, 0, localWidth / 3, localDepth, 0, 'tile'), closing, 3.26, 1.12),
        emit('middle-bay', localBox(0, 0, localWidth / 3, localDepth, 0, 'tile'), 2.87, 3.26, 1.08));
    },
  };
}

export function blastShelter(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    early = segment.start < 30,
    sign = segment.seed % 2 ? 1 : -1,
    halfWidth = localWidth * (early ? 0.14 : 0.124),
    offset = localWidth * 0.27,
    depth = localDepth * 0.22,
    edges = [-localWidth / 2, -offset - halfWidth, -offset + halfWidth, offset - halfWidth, offset + halfWidth, localWidth / 2],
    entry = localPoint(-sign * offset, 0),
    exit = localPoint(sign * offset, 0);
  return {
    length: 3.26,
    route: [waypoint(0, entry), waypoint(early ? 1 : 0.92, entry), waypoint(2.16, exit)],
    draw(emit) {
      for (let t of [-1, 1])
        emit(
          'shield-' + t,
          localBox(t * offset, sign * t * depth, 2 * halfWidth, 18),
          0,
          3.26,
          0.8,
          localRail(-t, 0, true),
        );
      for (let t of [0, 1]) {
        let i = t * 1.66,
          a = (t ? 1 : -1) * (localDepth / 2 - 2);
        for (let o = 0; o < edges.length - 1; o++) {
          const c = (edges[o] + edges[o + 1]) / 2,
            l = o % 2 ? sign * Math.sign(c) * depth + Math.sign(a) * 12 : -a,
            f = Math.abs(l - a),
            p = (1.6 * f) / (localDepth - 4);
          emit(
            'scan-' + t + '-' + o,
            (phaseT) =>
              localBox(
                c,
                lerp(a, l, phaseT * (0.2 + 0.8 * smooth((f * phaseT) / 90))),
                edges[o + 1] - edges[o],
                6,
                0,
                'beam',
              ),
            i,
            i + p,
            0.82,
          );
        }
      }
    },
  };
}

export function zipper(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    height = localDepth / 5,
    entry = localPoint(side * localWidth * 0.37, 0),
    exit = localPoint(-side * localWidth * 0.37, 0),
    delay = 0.16,
    trip = 1.18,
    turn = 1.9;
  return {
    length: turn + 4 * delay + trip,
    route: [waypoint(0, entry), waypoint(segment.start < 30 ? 1.08 : 0.95, entry), waypoint(2.24, exit)],
    draw(emit) {
      for (let i of [0, 1])
        for (let c = 0; c < 5; c++) {
          let l = (c % 2 ? 1 : -1) * side * (i ? -1 : 1),
            p = i ? turn + (4 - c) * delay : c * delay;
          emit(
            'tooth-' + i + '-' + c,
            (phaseT) => {
              const i = lerp(
                13,
                localWidth * (segment.start < 30 ? 0.68 : 0.7),
                1 - Math.abs(2 * phaseT - 1),
              );
              return localBox((l * (localWidth - i)) / 2, (c - 2) * height, i, height - 4);
            },
            p,
            p + trip,
            0.78,
            localRail(-l, 0, true),
          );
        }
    },
  };
}

export function pistonRack(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    column = localWidth / 3,
    middle = localPoint(0, 0),
    side = localPoint((segment.seed % 2 ? 1 : -1) * column, 0),
    trip = 1.08,
    delay = 1.24;
  return {
    length: 2 * delay + trip,
    route: [waypoint(0, middle), waypoint(0.62, middle), waypoint(1.29, side), waypoint(delay + 0.62, side), waypoint(delay + 1.29, middle)],
    draw(emit) {
      for (let [t, i] of [
        [0, [-1, 1]],
        [1, [0]],
        [2, [-1, 1]],
      ] as const)
        for (let s of i) {
          let i = s === 0 ? -1 : 1,
            c = delay * t,
            d = (e: number) => {
              const t = clamp(e / 0.98),
                r = Math.min(1, (1 - Math.abs(2 * t - 1)) / 0.97);
              return lerp(25, localDepth, r * (0.68 + r * 0.32));
            };
          (emit(
            'head-' + t + '-' + s,
            (phaseT) => localBox(s * column, i * (localDepth / 2 - d(phaseT) + 12), column - 6, 24),
            c,
            c + trip,
            0.83,
            localRail(0, -i, true),
          ),
            emit(
              'rod-' + t + '-' + s,
              (phaseT) => {
                const t = d(phaseT) - 24;
                return localBox(s * column, (i * (localDepth - t)) / 2, column * 0.38, t);
              },
              c,
              c + trip,
              0.83,
              localRail(0, -i, true),
            ));
        }
    },
  };
}

export function stackYard(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    entry = localPoint(side * localWidth * 0.24, 0),
    exit = localPoint(-side * localWidth * 0.24, 0),
    speed = speedAt(segment.start),
    delay = 1.12 + 0.76 * speed,
    duration = delay + 1.2;
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(0.96, entry), waypoint(delay + 0.06, exit)],
    draw(emit) {
      const a = localDepth * 0.15,
        c = segment.start < 30 ? 0.56 : 0.59;
      for (let [e, l, p, _] of [
        [0, -1, c, 0],
        [1, 1, c - 0.025, delay],
      ]) {
        let c = p * localWidth,
          d = localDepth / 2 - a * (e + 0.5),
          v = (side * l * (localWidth - c)) / 2;
        emit(
          'stack-' + e,
          (phaseT) => {
            const i = phaseT * (duration - _),
              o = e === 0 ? smooth((i - 1.04 - 0.34 * speed) / 1.14) : 0;
            return localBox(lerp(v, -v, o), lerp(-localDepth / 2, d, clamp(i / 1.04)), c, a);
          },
          _,
          duration,
          1.12,
          localRail(0, 1),
        );
      }
    },
  };
}

export function orbitTrain(segment: Segment): Pattern {
  let {
    width: localWidth,
    depth: localDepth,
    box: localBox,
    point: localPoint,
    outerFloor: localOuterFloor,
    rail: localRail,
  } = orientation(segment.variant),
    radiusX = localWidth * (segment.seed & 2 ? 0.285 : 0.315),
    radiusY = localDepth * (segment.seed & 2 ? 0.33 : 0.29),
    direction = segment.seed % 2 ? -1 : 1,
    entry = localPoint(direction * localWidth * 0.455, 0),
    middle = localPoint(0, 0),
    straight = localDepth / 2 - 15,
    arc = (Math.PI * (radiusX + radiusY)) / 2,
    trip = 2.18,
    delay = 0.17,
    duration = trip + delay * 5;
  return {
    length: duration,
    route: [waypoint(0, entry), waypoint(0.72, entry), waypoint(1.72, middle)],
    draw(emit) {
      for (let t = 0; t < 6; t++)
        emit(
          'car-' + t,
          (phaseT) => {
            const t = phaseT * (2 * straight + arc);
            if (t <= straight) return localBox(-direction * radiusX, -straight + t, 28, 19, Math.PI / 2);
            if (t >= straight + arc) return localBox(direction * radiusX, straight + arc - t, 28, 19, -Math.PI / 2);
            const n = Math.PI * (1 - (t - straight) / arc);
            return localBox(
              direction * radiusX * Math.cos(n),
              radiusY * Math.sin(n),
              28,
              19,
              Math.atan2(-radiusY * Math.cos(n), direction * radiusX * Math.sin(n)),
            );
          },
          t * delay,
          t * delay + trip,
          0.86,
          localRail(0, 1, true),
        );
      (emit('station', localBox(0, 0, 2 * radiusX - 42, 2 * radiusY - 42, 0, 'tile'), 0, 0.82),
        localOuterFloor(emit, 67, 2.49, duration, 1.18));
    },
  };
}

export function weaveLattice(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    pitchX = localWidth / 3,
    pitchY = localDepth / 4,
    offset = side * 17,
    entry = localPoint((side * pitchX) / 2, pitchY / 2 + offset),
    exit = localPoint(0, pitchY / 2 + offset);
  return {
    length: 2.96,
    route: [waypoint(0, entry), waypoint(1.38, entry), waypoint(2, exit)],
    draw(emit) {
      for (let [a, l, u] of [
        [0, 0, 1.32],
        [1, 0.79, 2.44],
        [2, segment.start < 30 ? 2.09 : 2.22, 2.96],
      ])
        for (let e = -2; e <= 2; e++) {
          const d =
            a === 1
              ? localBox(0, e * pitchY + offset, localWidth, 14, 0, 'beam')
              : localBox(pitchX * (e + (a === 2 ? 0.5 : 0)), 0, pitchX * 0.51, localDepth, 0, 'beam');
          emit('line-' + a + '-' + e, d, l, u, 0.85);
        }
    },
  };
}

export function counterflow(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    offset = (segment.seed % 2 ? 1 : -1) * localWidth * 0.25,
    halfGap =
      segment.start < 30 ? 55 : localWidth > localDepth ? 55 - 2 * segment.difficulty : 51 - 4 * segment.difficulty,
    entry = localPoint(-offset, -localDepth * 0.26),
    exit = localPoint(offset, -localDepth * 0.26);
  return {
    length: 3.12,
    route: [waypoint(0, entry), waypoint(segment.start < 30 ? 0.93 : 0.82, entry), waypoint(2.1, exit)],
    draw(emit) {
      for (let i of [-1, 1])
        for (let c of [-1, 1]) {
          const l = (c * localWidth) / 2,
            u = i * offset + c * halfGap;
          emit(
            'gate-' + i + '-' + c,
            (phaseT) =>
              localBox(
                (l + u) / 2,
                i * (localDepth / 2 - 2) * (1 - 2 * phaseT),
                Math.abs(l - u),
                18,
              ),
            0,
            3.12,
            0.8,
            localRail(0, -i),
          );
        }
    },
  };
}

export function turntable(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    angle = (((segment.seed >>> 1) % 2) * Math.PI) / 4,
    rotation = sign * Math.PI * 0.77,
    duration = 3.2;
  return {
    length: duration,
    route: Array.from({ length: 9 }, (_unused, t) => {
      const n = t / 8,
        r = angle + Math.PI / 4 + rotation * n;
      return waypoint(n * duration, localPoint(78 * Math.cos(r), 78 * Math.sin(r)));
    }),
    draw(emit) {
      emit('hub', localBox(0, 0, 38, 38), 0, duration, 0.8, { socket: center });
      for (let i of [0, 1])
        emit(
          'arm-' + i,
          (phaseT) => localBox(0, 0, Math.hypot(localWidth, localDepth), 12, angle + (i * Math.PI) / 2 + rotation * phaseT),
          0,
          duration,
          0.8,
          { socket: center },
        );
    },
  };
}

export function spillway(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint } = orientation(segment.variant),
    sign = segment.seed % 2 ? 1 : -1,
    entry = localPoint(0, sign * 76),
    exit = localPoint(0, -sign * 76),
    clearance = 86 - segment.difficulty * 12,
    ledge = localWidth * 0.33;
  return {
    length: 3.12,
    route: [waypoint(0, entry), waypoint(1.03, entry), waypoint(2.02, exit)],
    draw(emit) {
      for (let t of [-1, 1]) {
        const n = { socket: localPoint((t * clearance) / 2, 0) };
        (emit(
          'ledge-' + t,
          localBox((t * (ledge + clearance / 2)) / 2, 0, ledge - clearance / 2, 24),
          0,
          3.12,
          0.84,
          { socket: localPoint(t * ledge, 0) },
        ),
          emit('entry-gate-' + t, localBox((t * clearance) / 4, 0, clearance / 2, 24), 0, 0.9, 0.84, n),
          emit(
            'return-gate-' + t,
            localBox((t * clearance) / 4, 0, clearance / 2, 24),
            2.37,
            3.12,
            0.84,
            n,
          ));
      }
      const o = (e: number) => localBox(0, e * sign * (localDepth / 4 - 3), localWidth, localDepth / 2 + 6, 0, 'tile');
      (emit('far-flood', o(-1), 0, 0.87), emit('near-flood', o(1), 2.57, 3.12, 1.34));
    },
  };
}

export function switchbackPress(segment: Segment): Pattern {
  let { width: localWidth, depth: localDepth, box: localBox, point: localPoint, rail: localRail } = orientation(segment.variant),
    side = segment.seed % 2 ? 1 : -1,
    entry = localPoint(side * localWidth * 0.33, -localDepth * 0.08),
    pivot = localPoint(side * localWidth * 0.29, localDepth * 0.33),
    exit = localPoint(-side * localWidth * 0.33, localDepth * 0.33);
  return {
    length: 3.85,
    route: [waypoint(0, entry), waypoint(0.36, entry), waypoint(segment.start < 30 ? 1.36 : 1.24, pivot), waypoint(2.64, exit)],
    draw(emit) {
      for (let [s, c, l, u] of [
        ['first', false, -side, 0],
        ['turn', true, -1, 1.04],
        ['return', false, side, 2.15],
      ] as const) {
        const o = c ? localDepth : localWidth;
        emit(
          s,
          (phaseT) => {
            const a = Math.min(1, phaseT / 0.49, (1 - phaseT) / 0.28),
              s = lerp(14, o * (0.64 + 0.05 * segment.difficulty), a),
              u = (l * (o - s)) / 2;
            return c ? localBox(0, u, localWidth, s) : localBox(u, 0, s, localDepth);
          },
          u,
          u + 1.7,
          0.92,
          c ? localRail(0, -l, true) : localRail(-l, 0, true),
        );
      }
    },
  };
}
