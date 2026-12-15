import type { FrameView, InputFrame, Vec2 } from '../contracts/sim';
import { movementStep } from './chassis';
import { boundedPoint, closestPointOnBox, inside } from './collision';
import { pathPoint, sampleHazards } from './hazards';
import { clamp, isSideways } from './patterns/geometry';
import type { Segment } from './patterns/types';

// On fixed, single-opening layouts, approach an edge during the warning and
// return to the route at activation. Never forecast an uncommitted player aim.
const grazeOpenings = new Set(['moving-dock', 'domino-floor', 'expanding-frame', 'drifting-window', 'floor']);

function approachEdge(frame: FrameView, segment: Segment): Vec2 | undefined {
  const p = frame.player;
  const clearance = (p.coreRadius + p.grazeRadius) / 2;
  // Only approach the transverse edge of a fixed gap. The first pair of
  // piston heads and the wall move along the perpendicular axis.
  if (segment.kind === 'wall' || segment.kind === 'piston-rack') {
    const wall = segment.kind === 'wall';
    const head = frame.hazards.find(h => h.segmentIndex === segment.index && h.active &&
      (wall ? h.progress < 0.3 : h.partRole === 'head-0-1' && h.progress < 0.4));
    if (!head) return;
    const center = pathPoint(segment, segment.start + segment.warning);
    const axis = isSideways(segment.variant) ? 'y' : 'x';
    const delta = head[axis] - center[axis];
    const span = wall && axis === 'y' ? head.h : head.w;
    const offset = Math.abs(delta) - span / 2 - clearance;
    if (offset <= 0) return;
    return { ...center, [axis]: center[axis] + Math.sign(delta) * offset };
  }
  const until = segment.start + segment.warning - frame.worldSeconds;
  if (until <= 0 || until > 0.45 || !grazeOpenings.has(segment.kind)) return;
  const activation = segment.start + segment.warning;
  const opening = sampleHazards(segment, activation + 1e-7).filter(h => h.active);
  const center = pathPoint(segment, activation);
  let best: Vec2 | undefined;
  let distance = Infinity;
  for (const h of opening) {
    const edge = closestPointOnBox(center, h);
    const dx = center.x - edge.x, dy = center.y - edge.y;
    const d = Math.hypot(dx, dy);
    if (d <= clearance || d >= distance) continue;
    const candidate = boundedPoint(edge.x + dx * clearance / d, edge.y + dy * clearance / d);
    if (opening.some(other => inside(candidate, other, p.coreRadius + 1))) continue;
    best = candidate;
    distance = d;
  }
  return best;
}

// The demo uses the same quantizer as a controller. It never modifies an aim,
// director or player and has no immunity that a recorded run cannot reproduce.
export function steer(frame: FrameView, segment?: Segment, novaRecoveryTicks = 0): InputFrame {
  const p = frame.player;
  const step = movementStep(p, p.coreRadius === 4, novaRecoveryTicks);
  const hint = frame.hints[0];
  let target: Vec2 = segment ? pathPoint(segment, frame.worldSeconds + (frame.chronoActive ? 0.0325 : 0.065)) :
    hint?.state === 'locked' ? hint.point : { x: 180, y: 262 };
  const edge = segment && p.coreRadius !== 4 && p.chassis === 'nova'
    ? approachEdge(frame, segment) : undefined;
  if (edge) target = edge;
  if (hint?.state === 'tracking' && segment?.kind === 'rush') {
    // Bait without following the not-yet-locked aim.
    target = { x: 180, y: 262 };
  }
  const dx = target.x - p.x, dy = target.y - p.y;
  const scale = Math.max(step, Math.hypot(dx, dy));
  let qx = Math.round(dx * 127 / scale), qy = Math.round(dy * 127 / scale);
  const near = frame.hazards.filter(h => h.active || (h.phase === 'warning' && h.activeAtSeconds! - frame.worldSeconds < 0.12));
  if (!edge && near.length && (segment?.kind === 'chase-tail' || near.some(h => inside(p, h, p.coreRadius + step)))) {
    let best = -Infinity;
    for (let i = -1; i < 16; i++) {
      const x = i < 0 ? qx : Math.round(127 * Math.cos(i * Math.PI / 8));
      const y = i < 0 ? qy : Math.round(127 * Math.sin(i * Math.PI / 8));
      const unitStep = step / Math.max(127, Math.hypot(x, y));
      const pos = boundedPoint(p.x + x * unitStep, p.y + y * unitStep);
      const ahead = boundedPoint(p.x + x * unitStep * 5, p.y + y * unitStep * 5);
      let score = -Math.hypot(pos.x - target.x, pos.y - target.y);
      for (const h of near) {
        if (inside(pos, h, p.coreRadius)) score -= h.active ? 10000 : 30;
        if (inside(ahead, h, p.coreRadius + 2)) score -= 60;
        if (segment?.kind === 'chase-tail') score += 0.1 * clamp(Math.hypot(ahead.x - h.x, ahead.y - h.y), 0, 90);
      }
      if (score > best) { best = score; qx = x; qy = y; }
    }
  }
  return { qx, qy };
}
