// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Vec2 } from '../../contracts/sim';
import type { Box, Waypoint, Pattern, Emit } from './types';

import { ARENA_BOUNDS as arena } from '../../contracts/sim';
export { arena };
export const retireTime = 0.36;


export function difficultyStage(seconds: number) {
  return 1 + Math.floor(Math.max(0, seconds) / 30);
}

export const baseSpeed = 1.24;

export function speedAt(seconds: number) {
  const stage = difficultyStage(seconds);
  if (stage === 1) return 1.04;
  if (stage === 2) return baseSpeed * 1.14;
  const extraStages = stage - 3;
  return baseSpeed * (1.3 + (0.14 * extraStages) / (extraStages + 3));
}

export const isSideways = (variant: number) => variant === 1 || variant === 3;

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value)),
  smooth = (value: number) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  },
  lerp = (start: number, end: number, progress: number) => start + (end - start) * progress;

export function entranceProgress(elapsed: number, duration: number, warning: number) {
  let ramp = Math.min(0.4, warning * 0.7),
    lead = ramp / 3;
  return elapsed <= -ramp ? 0 : clamp(elapsed >= lead ? elapsed / duration : (lead * ((elapsed + ramp) / (ramp + lead)) ** 4) / duration);
}

export function clip<T extends Box>(shape: T): T[] {
  let cos = Math.cos(shape.angle),
    sin = Math.sin(shape.angle),
    extentX = (Math.abs(cos) * shape.w + Math.abs(sin) * shape.h) / 2,
    extentY = (Math.abs(sin) * shape.w + Math.abs(cos) * shape.h) / 2,
    left = arena.x,
    right = left + arena.w,
    top = arena.y,
    bottom = top + arena.h;
  if (shape.x - extentX >= left && shape.x + extentX <= right && shape.y - extentY >= top && shape.y + extentY <= bottom) return [shape];
  if (Math.min(Math.abs(cos), Math.abs(sin)) < 1e-8) {
    const e = Math.max(left, shape.x - extentX),
      n = Math.min(right, shape.x + extentX),
      u = Math.max(top, shape.y - extentY),
      d = Math.min(bottom, shape.y + extentY);
    if (n - e < 0.001 || d - u < 0.001) return [];
    const f = Math.abs(sin) > 0.5;
    return [
      {
        ...shape,
        x: (e + n) / 2,
        y: (u + d) / 2,
        w: f ? d - u : n - e,
        h: f ? n - e : d - u,
      },
    ];
  }
  let horizontal = shape.w >= shape.h,
    axisX = horizontal ? cos : -sin,
    axisY = horizontal ? sin : cos,
    length = horizontal ? shape.w : shape.h,
    thickness = horizontal ? shape.h : shape.w,
    marginX = (Math.abs(axisY) * thickness) / 2,
    marginY = (Math.abs(axisX) * thickness) / 2;
  if (2 * marginX >= arena.w || 2 * marginY >= arena.h) return [];
  const enterX = (left + marginX - shape.x) / axisX,
    exitX = (right - marginX - shape.x) / axisX,
    enterY = (top + marginY - shape.y) / axisY,
    exitY = (bottom - marginY - shape.y) / axisY,
    start = Math.max(-length / 2, Math.min(enterX, exitX), Math.min(enterY, exitY)),
    end = Math.min(length / 2, Math.max(enterX, exitX), Math.max(enterY, exitY));
  if (end - start < 0.001) return [];
  const mid = (start + end) / 2;
  return [
    {
      ...shape,
      x: shape.x + axisX * mid,
      y: shape.y + axisY * mid,
      w: horizontal ? end - start : thickness,
      h: horizontal ? thickness : end - start,
    },
  ];
}

export const center = { x: arena.x + arena.w / 2, y: arena.y + arena.h / 2 },
  box = (x: number, y: number, w: number, h: number, angle = 0, style?: string): Box => ({
    x,
    y,
    w,
    h,
    angle,
    style,
  }),
  waypoint = (at: number, point: Vec2): Waypoint => ({ at, point });

export function routePoint(pattern: Pattern, time: number): Vec2 {
  let { route } = pattern,
    next = route.findIndex((e) => e.at > time);
  if (next === 0) return route[0].point;
  if (next === -1) return route[route.length - 1].point;
  const from = route[next - 1],
    to = route[next],
    progress = (time - from.at) / (to.at - from.at);
  return { x: lerp(from.point.x, to.point.x, progress), y: lerp(from.point.y, to.point.y, progress) };
}

export function slideOut(shape: Box, direction: Vec2, fraction: number, retiring: boolean): Box {
  let cos = Math.abs(Math.cos(shape.angle)),
    sin = Math.abs(Math.sin(shape.angle)),
    halfX = retiring ? (cos * shape.w + sin * shape.h) / 2 : 0,
    halfY = retiring ? (sin * shape.w + cos * shape.h) / 2 : 0,
    vx = direction.x,
    vy = direction.y,
    diagonalLimit = Infinity;
  if (retiring && Math.min(cos, sin) >= 1e-8) {
    let n = shape.w >= shape.h,
      r = n ? Math.cos(shape.angle) : -Math.sin(shape.angle),
      i = n ? Math.sin(shape.angle) : Math.cos(shape.angle),
      a = (n ? shape.w : shape.h) / 2,
      o = (n ? shape.h : shape.w) / 2,
      f = Math.abs(i) * o,
      p = Math.abs(r) * o;
    ((halfX = Math.abs(r) * a - f), (halfY = Math.abs(i) * a - p));
    const m = -i * vx + r * vy;
    if (Math.abs(m) >= 1e-8) {
      const n = Math.abs(i) * (arena.w / 2 - f) + Math.abs(r) * (arena.h / 2 - p),
        a = -i * (shape.x - center.x) + r * (shape.y - center.y);
      diagonalLimit = (Math.sign(m) * n - a) / m;
    }
  }
  const travelX =
    Math.abs(vx) < 1e-8
      ? Infinity
      : ((vx > 0 ? arena.x + arena.w + halfX : arena.x - halfX) - shape.x) / vx,
    travelY =
      Math.abs(vy) < 1e-8
        ? Infinity
        : ((vy > 0 ? arena.y + arena.h + halfY : arena.y - halfY) - shape.y) / vy,
    distance = Math.max(0, Math.min(travelX, travelY, diagonalLimit)) * fraction;
  return { ...shape, x: shape.x + vx * distance, y: shape.y + vy * distance };
}

export function orientation(variant: number) {
  const sideways = isSideways(variant),
    angle = [0, -Math.PI / 2, Math.PI, Math.PI / 2][variant],
    cos = Math.round(Math.cos(angle)),
    sin = Math.round(Math.sin(angle)),
    width = sideways ? arena.h : arena.w,
    depth = sideways ? arena.w : arena.h;
  function vector(e: number, t: number) {
    return { x: e * cos - t * sin, y: e * sin + t * cos };
  }
  function rail(e: number, t: number, n = false) {
    const r = vector(-e, -t);
    return { inlet: r, outlet: n ? r : vector(e, t) };
  }
  function flight(e: number, t: number, n = e) {
    return { inlet: vector(-e, -t), outlet: vector(n, t), rollingInlet: true };
  }
  function point(e: number, t: number) {
    return { x: center.x + e * cos - t * sin, y: center.y + e * sin + t * cos };
  }
  function makeBox(e: number, t: number, n: number, i: number, a = 0, o?: string) {
    const s = point(e, t);
    return box(s.x, s.y, n, i, angle + a, o);
  }
  function outerFloor(emit: Emit, t: number, n: number, r: number, i = 0.55) {
    const a = width / 2 - t,
      o = depth / 2 - t;
    for (let s of [-1, 1])
      (emit('rim-side' + s, makeBox(s * (t + a / 2), 0, a, depth, 0, 'tile'), n, r, i),
        emit('rim-end' + s, makeBox(0, s * (t + o / 2), 2 * t, o, 0, 'tile'), n, r, i));
  }
  return {
    width,
    depth,
    box: makeBox,
    point,
    outerFloor,
    rail,
    flight,
    vector,
  };
}

export function warningLead(lead: number, speed: number) {
  return Math.max(0.5, lead / speed);
}
