import type { HazardView, Vec2 } from '../contracts/sim';
import type { Box } from './patterns/types';
import { clamp } from './patterns/geometry';

/** Project a world point onto the current OBB for proximity triggers and contact effects. */
export function closestPointOnBox(point: Vec2, box: Box): Vec2 {
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  const dx = point.x - box.x, dy = point.y - box.y;
  const u = clamp(dx * c + dy * s, -box.w / 2, box.w / 2);
  const v = clamp(-dx * s + dy * c, -box.h / 2, box.h / 2);
  return { x: box.x + u * c - v * s, y: box.y + u * s + v * c };
}

export function inside(point: Vec2, box: Box, radius: number): boolean {
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  const dx = point.x - box.x, dy = point.y - box.y;
  const x = dx * c + dy * s, y = -dx * s + dy * c;
  return Math.hypot(x - clamp(x, -box.w / 2, box.w / 2), y - clamp(y, -box.h / 2, box.h / 2)) <= radius;
}

// Intersect the changing expanded slabs, then reject the square corners outside
// the actual Minkowski sum. All coordinates are relative to the moving center.
function linear(x0: number, y0: number, w0: number, h0: number,
  x1: number, y1: number, w1: number, h1: number, radius: number) {
  if ((x0 > w0 + radius && x1 > w1 + radius) || (x0 < -w0 - radius && x1 < -w1 - radius) ||
    (y0 > h0 + radius && y1 > h1 + radius) || (y0 < -h0 - radius && y1 < -h1 - radius)) return false;
  let from = 0, to = 1;
  for (let axis = 0; axis < 2; axis++) {
    const a = axis ? y0 : x0, b = axis ? y1 : x1;
    const p = axis ? h0 : w0, q = axis ? h1 : w1;
    for (let sign = -1; sign <= 1; sign += 2) {
      const start = sign * a - p - radius, end = sign * b - q - radius;
      if (start > 0) from = Math.max(from, start / (start - end));
      if (end > 0) to = Math.min(to, start / (start - end));
      if (from > to) return false;
    }
  }
  const sx = x0 + (x1 - x0) * from < 0 ? -1 : 1;
  const sy = y0 + (y1 - y0) * from < 0 ? -1 : 1;
  const px = sx * x0 - w0, py = sy * y0 - h0;
  const dx = sx * (x1 - x0) - (w1 - w0), dy = sy * (y1 - y0) - (h1 - h0);
  if (px + dx * from <= 0 || py + dy * from <= 0 || px + dx * to <= 0 || py + dy * to <= 0) return true;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? clamp(-(px * dx + py * dy) / len2, from, to) : from;
  const x = px + dx * t, y = py + dy * t;
  return x * x + y * y <= radius * radius;
}

export function sweep(start: Vec2, end: Vec2, previous: Box, current: Box, radius: number): boolean {
  const x0 = start.x - previous.x, y0 = start.y - previous.y, x1 = end.x - current.x, y1 = end.y - current.y;
  const w0 = previous.w / 2, h0 = previous.h / 2, w1 = current.w / 2, h1 = current.h / 2;
  const a = previous.angle, b = current.angle;
  if (!a && !b) return linear(x0, y0, w0, h0, x1, y1, w1, h1, radius);
  const bound = Math.max(w0 + h0, w1 + h1) + radius;
  if ((x0 > bound && x1 > bound) || (x0 < -bound && x1 < -bound) ||
    (y0 > bound && y1 > bound) || (y0 < -bound && y1 < -bound)) return false;
  const c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(b), s1 = Math.sin(b);
  const u0 = x0 * c0 + y0 * s0, v0 = y0 * c0 - x0 * s0, u1 = x1 * c1 + y1 * s1, v1 = y1 * c1 - x1 * s1;
  if (a === b) return linear(u0, v0, w0, h0, u1, v1, w1, h1, radius);

  const delta = Math.abs(b - a) <= Math.PI ? b - a : Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const dx = x1 - x0, dy = y1 - y0;
  const magnitude = Math.max(Math.abs(x0) + Math.abs(y0), Math.abs(x1) + Math.abs(y1));
  const curvature = delta * delta * magnitude + 2 * Math.abs(delta) * (Math.abs(dx) + Math.abs(dy));
  // Bound the error of the chord in rotating local coordinates. Only ambiguous
  // intervals need another midpoint, including those straddling the angle wrap.
  function test(lo: number, x: number, y: number, hi: number, u: number, v: number): boolean {
    const p = w0 + (w1 - w0) * lo, q = h0 + (h1 - h0) * lo, r = w0 + (w1 - w0) * hi, s = h0 + (h1 - h0) * hi;
    const error = curvature * (hi - lo) ** 2 / 8;
    if (!linear(x, y, p, q, u, v, r, s, radius + error)) return false;
    if (error < 1e-5 || (error < radius && linear(x, y, p, q, u, v, r, s, radius - error))) return true;
    const mid = (lo + hi) / 2, angle = a + delta * mid, c = Math.cos(angle), sn = Math.sin(angle);
    const mx = x0 + dx * mid, my = y0 + dy * mid;
    const tx = mx * c + my * sn, ty = my * c - mx * sn;
    return test(lo, x, y, mid, tx, ty) || test(mid, tx, ty, hi, u, v);
  }
  return test(0, u0, v0, 1, u1, v1);
}

export function touches(start: Vec2, end: Vec2, prev: HazardView | undefined, h: HazardView, radius: number) {
  if (!h.active) return false;
  if (prev?.phase === 'warning') return inside(end, h, radius);
  return sweep(start, end, prev ?? h, h, radius);
}

export function boundedPoint(x: number, y: number): Vec2 {
  return { x: clamp(x, 20, 340), y: clamp(y, 64, 460) };
}
