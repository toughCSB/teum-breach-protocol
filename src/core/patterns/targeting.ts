// gap-29 geometry. Timings here are in pattern space, before director scaling.
import type { Vec2 } from '../../contracts/sim';
import type { Waypoint, Pattern, Segment } from './types';
import { arena, box, center, clamp, isSideways, orientation, speedAt, warningLead, waypoint } from './geometry';
import { starStarts, updatePursuit } from './pursuit';
import { echoTiming } from './echoes';
import { crossTiming } from './chamber';

export const beamTimes = [
  [0, 1.14, 2.64],
  [0, 1.5, 2.64],
  [0, 1.26, 2.52],
],
  beamLead = 0.82,
  beamDuration = 0.32;

export const rushDuration = 0.94;

export function rushTiming(segment: Segment) {
  const speed = speedAt(segment.start),
    lead = 0.19 + 0.71 * speed;
  return {
    lead,
    second: rushDuration + 0.25 * speed + lead,
    lock: segment.start < 30 ? 0.64 : 0.56,
  };
}

export const epsilon = 1e-7;

export function rushVariant(segment: Segment, shot: number) {
  return shot === 0 ? segment.variant : (segment.variant + 1) % 4;
}

export function rushOrigin(segment: Segment, shot: number) {
  let { point: localPoint, width: localWidth, depth: localDepth } = orientation(rushVariant(segment, shot)),
    offset = (segment.seed % 2 ? 1 : -1) * localWidth * (segment.seed & 2 ? 0.31 : 0.19),
    near = localPoint(offset, 14 - localDepth / 2),
    far = localPoint(-offset, localDepth / 2 - 14),
    distance = Math.hypot(segment.from.x - near.x, segment.from.y - near.y);
  return Math.hypot(segment.from.x - far.x, segment.from.y - far.y) > distance + epsilon ? far : near;
}

export function rushAngle(segment: Segment, shot: number, origin: Vec2, target: Vec2) {
  const dx = target.x - origin.x,
    dy = target.y - origin.y;
  return dx === 0 && dy === 0
    ? Math.atan2(center.y - origin.y, center.x - origin.x)
    : isSideways(rushVariant(segment, shot)) && dx * (center.x - origin.x) < 0
      ? dy < 0
        ? -Math.PI / 2
        : Math.PI / 2
      : !isSideways(rushVariant(segment, shot)) && dy * (center.y - origin.y) < 0
        ? dx < 0
          ? Math.PI
          : 0
        : Math.atan2(dy, dx);
}

export function updateRush(segment: Segment, time: number, player: Vec2) {
  let speed = speedAt(segment.start),
    elapsed = time - segment.start,
    { second, lead, lock } = rushTiming(segment),
    secondAt = segment.warning + second / speed,
    shot = +(elapsed >= secondAt - warningLead(lead, speed)),
    aims = (segment.rushAims ??= []);
  if (aims[shot]?.locked) return;
  const origin = aims[shot]?.origin ?? rushOrigin(segment, shot);
  aims[shot] = {
    origin,
    target: { ...player },
    angle: rushAngle(segment, shot, origin, player),
    locked: elapsed >= (shot === 0 ? segment.warning : secondAt) - lock,
  };
}

export function rush(segment: Segment): Pattern {
  let { second, lead } = rushTiming(segment),
    size = segment.start < 30 ? 44 : 50,
    charges = [0, 1].map((n) => {
      const r = segment.rushAims?.[n],
        a = r?.origin ?? rushOrigin(segment, n),
        s = r?.target ?? segment.from,
        c = r?.angle ?? rushAngle(segment, n, a, s),
        l = Math.cos(c),
        u = Math.sin(c),
        d = l > 0 ? arena.x + arena.w : arena.x,
        f = u > 0 ? arena.y + arena.h : arena.y,
        p = Math.min(
          Math.abs(l) < 1e-8 ? Infinity : (d - a.x) / l,
          Math.abs(u) < 1e-8 ? Infinity : (f - a.y) / u,
        ),
        h = isSideways(rushVariant(segment, n))
          ? { x: Math.sign(a.x - center.x), y: 0 }
          : { x: 0, y: Math.sign(a.y - center.y) },
        g = [-1, 1].map((e) => ({
          x: clamp(s.x - e * u * 100, 20, 340),
          y: clamp(s.y + e * l * 100, 64, 460),
        })),
        _ = (e: Vec2) => Math.abs((e.x - a.x) * u - (e.y - a.y) * l),
        v = _(g[0]) > _(g[1]) + epsilon ? g[0] : g[1];
      return {
        route: r && !r.locked ? s : v,
        body: (e: number) => {
          const t = p * e * (0.78 + 0.22 * e);
          return box(a.x + l * t, a.y + u * t, size, size);
        },
        travel: { inlet: h, outlet: { x: l, y: u } },
      };
    }),
    change = second - lead;
  return {
    length: second + rushDuration,
    route: [waypoint(0, charges[0].route), waypoint(change, charges[0].route), waypoint(change, charges[1].route)],
    draw(emit) {
      charges.forEach(({ body: t, travel: i }, a) => {
        const o = a === 0 ? 0 : second;
        emit('charge-' + a, t, o, o + rushDuration, lead, i);
      });
    },
  };
}

export function updateTargets(segment: Segment, time: number, player: Vec2) {
  const kind = segment.kind;
  if (kind === 'chase-tail') {
    updatePursuit(segment, time, player);
    return;
  }
  if (kind === 'rush') {
    updateRush(segment, time, player);
    return;
  }
  let timing = echoTiming(segment);
  if (!timing && kind !== 'aimed-beam' && kind !== 'cross-sight' && kind !== 'starburst')
    return;
  let targets = (segment.shotTargets ??= []),
    shot = targets.length,
    { starts, lead } =
      timing ??
      (kind === 'starburst'
        ? { starts: starStarts, lead: 1.65 }
        : kind === 'cross-sight'
          ? crossTiming(segment)
          : { starts: beamTimes[segment.seed % beamTimes.length], lead: beamLead }),
    speed = speedAt(segment.start);
  shot < starts.length &&
    (starts[shot] === 0 || time - segment.start - segment.warning >= starts[shot] / speed - warningLead(lead, speed)) &&
    targets.push({ ...player });
}

export function aimedBeam(segment: Segment): Pattern {
  const path: Waypoint[] = [],
    starts = beamTimes[segment.seed % beamTimes.length],
    beams = starts.map((r, i) => {
      let a = segment.shotTargets?.[i] ?? segment.anchor,
        o = [0, Math.PI / 2, segment.seed % 2 ? Math.PI / 4 : -Math.PI / 4][
          (segment.variant + i) % 3
        ];
      Math.min(a.x - arena.x, arena.x + arena.w - a.x) < 22 &&
        Math.min(a.y - arena.y, arena.y + arena.h - a.y) < 22 &&
        Math.abs(Math.cos(o) * Math.sin(o)) > 0.1 &&
        (o = 0);
      let s = Math.cos(o),
        c = Math.sin(o),
        l = { x: -c, y: s },
        u = (center.x - a.x) * l.x + (center.y - a.y) * l.y < 0 ? -1 : 1,
        d = {
          x: clamp(a.x + l.x * u * 74, arena.x + 4, arena.x + arena.w - 4),
          y: clamp(a.y + l.y * u * 74, arena.y + 4, arena.y + arena.h - 4),
        },
        f = i === 0 ? 0 : r - beamLead;
      (i > 0 && path.push(waypoint(f, path[path.length - 1].point)), path.push(waypoint(f, d)));
      const p = (center.x - a.x) * s + (center.y - a.y) * c;
      return box(a.x + p * s, a.y + p * c, 560, 10, o, 'beam');
    });
  return {
    length: starts[2] + beamDuration,
    route: path,
    draw(emit) {
      beams.forEach((t, n) => emit('shot-' + n, t, starts[n], starts[n] + beamDuration, beamLead));
    },
  };
}
