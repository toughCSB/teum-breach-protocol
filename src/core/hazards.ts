import type { HazardView, TelegraphHint, Vec2 } from '../contracts/sim';
import { getTrapCatalogEntry, materialOf, partArchetype } from './catalog';
import { inside } from './collision';
import { gatePosition, gateRoute } from './director';
import { buildPattern } from './patterns';
import type { Box, Motion, Pattern, Segment } from './patterns/types';
import {
  clamp, clip, entranceProgress, isSideways, lerp, orientation, retireTime, routePoint,
  slideOut, smooth, speedAt, warningLead
} from './patterns/geometry';

type EmitPart = (part: string, shape: Box, phase: HazardView['phase'], warning: number,
  remaining: number, progress: number, opacity: number, start: number, end: number,
  motion?: Motion, direction?: Vec2) => void;

function drawGate(seg: Segment, age: number, emit: EmitPart) {
  const end = seg.duration - retireTime;
  const retiring = age >= end;
  const fade = smooth((age - end) / retireTime);
  const opacity = smooth(age / 0.22) * (1 - fade);
  const gap = seg.start < 30 ? 92 : 80 - seg.difficulty * 16;
  const progress = entranceProgress(age - seg.warning, end - seg.warning, seg.warning);
  const gate = gatePosition(seg, progress);
  const phase = retiring ? 'retiring' : age < seg.warning ? 'warning' : 'active';
  const warning = retiring ? 0 : clamp(age / seg.warning);
  const rect = (role: string, x: number, y: number, w: number, h: number, dir: Vec2) => {
    if (w <= 0.001 || h <= 0.001) return;
    emit(role, { x, y, w, h, angle: 0, style: 'solid' }, phase, warning, phase === 'warning' ? 1 - warning : 0,
      retiring ? fade : progress, opacity, 0, end - seg.warning, undefined, dir);
  };
  if (seg.kind === 'wall') {
    const t = clamp(progress / 0.4);
    const advance = t * (0.5 + t * (2 - 1.5 * t)) * (1 - smooth((progress - 0.6) / 0.4));
    const sign = (seg.variant >= 2 ? -1 : 1) * (progress > 0.6 ? -1 : 1);
    if (isSideways(seg.variant)) {
      const x = seg.variant === 3 ? lerp(344, 25, advance) + 12 * fade : lerp(16, 335, advance) - 12 * fade;
      const top = gate.y - gap / 2, bottom = gate.y + gap / 2;
      rect('wall-top', x, (60 + top) / 2, 18, top - 60, { x: sign, y: 0 });
      rect('wall-bottom', x, (464 + bottom) / 2, 18, 464 - bottom, { x: sign, y: 0 });
    } else {
      const y = seg.variant === 2 ? lerp(464, 69, advance) + 12 * fade : lerp(60, 455, advance) - 12 * fade;
      const left = gate.x - gap / 2, right = gate.x + gap / 2;
      rect('wall-left', (16 + left) / 2, y, left - 16, 18, { x: 0, y: sign });
      rect('wall-right', (344 + right) / 2, y, 344 - right, 18, { x: 0, y: sign });
    }
  } else {
    const half = (gap + 40) / 2;
    const approach = 0.025 + 0.115 * smooth(age / Math.min(0.65, seg.warning));
    const t = (approach + (1 - approach) * smooth(progress / 0.41)) * (1 - fade);
    const l = (gate.x - half - 16) * t, r = (344 - gate.x - half) * t, top = (gate.y - half - 60) * t, b = (464 - gate.y - half) * t;
    rect('shutter-l', 16 + l / 2, 262, l, 404, { x: 1, y: 0 });
    rect('shutter-r', 344 - r / 2, 262, r, 404, { x: -1, y: 0 });
    rect('shutter-t', 180, 60 + top / 2, 328, top, { x: 0, y: 1 });
    rect('shutter-b', 180, 464 - b / 2, 328, b, { x: 0, y: -1 });
  }
}

function unit(x: number, y: number): Vec2 | undefined {
  const length = Math.hypot(x, y);
  return length > 1e-8 ? { x: x / length, y: y / length } : undefined;
}

function drawPattern(seg: Segment, pattern: Pattern, age: number, emit: EmitPart, starts: Set<number>) {
  const speed = speedAt(seg.start), length = pattern.length / speed;
  const time = age - seg.warning;
  const fadeIn = smooth(age / 0.22);
  pattern.draw((part, shape, rawStart = 0, rawEnd = pattern.length, rawLead = 0.55, motion) => {
    const start = rawStart / speed, end = rawEnd / speed, lead = warningLead(rawLead, speed);
    const warningStart = start === 0 ? -seg.warning : start - lead;
    const stop = Math.min(length, end);
    if (stop <= start) return;
    starts.add(start);
    if (time < warningStart) return;
    const tail = seg.kind === 'skip-rope' && stop < length ? 0.07 :
      stop === length && seg.kind !== 'stack-yard' ? retireTime : 0.24;
    const fade = clamp((time - stop) / tail);
    if (fade >= 1) return;
    const progress = clamp((time - start) / (end - start));
    const travel = motion?.rollingInlet || motion?.holdUntilActive ? progress :
      entranceProgress(time - start, end - start, start - warningStart);
    let box = typeof shape === 'function' ? shape(travel) : shape;
    const phase = time >= stop ? 'retiring' : time < start ? 'warning' : 'active';
    const warmup = start === warningStart ? 1 : clamp((time - warningStart) / (start - warningStart));
    const warning = lead === 0 ? 1 : 0.24 + 0.76 * warmup;
    const reveal = start === 0 ? 1 : smooth((time - warningStart) / 0.12);
    let dir: Vec2 | undefined;
    if (typeof shape === 'function') {
      const next = shape(clamp(travel + 0.001));
      dir = unit(next.x - box.x, next.y - box.y);
    }
    if (!dir && motion?.inlet) dir = unit(-motion.inlet.x, -motion.inlet.y);
    if (motion && phase !== 'active') {
      const amount = phase !== 'warning' ? smooth(fade) : motion.rollingInlet ?
        0.6 * (1 - warmup ** 2) : 1 - smooth((time - warningStart) / Math.min(0.36, (start - warningStart) * 0.5));
      if (amount > 0) {
        const source = motion.socket ?? (phase === 'warning' ? motion.source : undefined);
        if (source) {
          box = {
            ...box, x: lerp(box.x, source.x, amount), y: lerp(box.y, source.y, amount),
            w: box.w * (1 - amount), h: box.h * (1 - amount)
          };
          if (Math.min(box.w, box.h) < 0.001) return;
        } else {
          const offset = phase === 'retiring' ? motion.outlet : motion.inlet;
          if (offset) box = slideOut(box, offset, amount, phase === 'retiring');
        }
      }
    }
    if (phase === 'retiring' && box.style === 'beam') box = { ...box, h: box.h * (1 - smooth(fade)) };
    emit(part, box, phase, warning, phase === 'warning' ? 1 - warmup : 0,
      phase === 'retiring' ? fade : progress, fadeIn * reveal * (1 - smooth(motion ? (fade - 0.65) / 0.35 : fade)),
      start, stop, motion, dir);
  });
}

// Parts that describe one continuous attack share credit. Independent projectiles do not.
function groupFor(kind: string, role: string, stage: number) {
  switch (kind) {
    case 'spiral': return role.replace(/-\d+$/, '');
    case 'piston-rack': return role.replace(/^(head|rod)/, 'piston');
    case 'pendulum-pair': return role.replace(/^(cord|weight)/, 'swing');
    case 'pendulum-gate': return role === 'cord' || role === 'weight' ? 'pendulum' : 'gate';
    case 'cross-sight': case 'floor': case 'ripple-steps': case 'weave-lattice':
    case 'offset-walls': case 'fork-wall': case 'rotor': case 'switch-shutter':
    case 'skip-rope': case 'cross-traffic': return 'wave-' + stage;
    case 'wall': case 'shutter': case 'chase-tail': case 'turntable': case 'corner-sweep':
    case 'moving-dock': case 'drifting-window': case 'sliding-shade': return kind;
    default: return role;
  }
}

export function sampleHazards(seg: Segment, time: number, pattern = buildPattern(seg)): HazardView[] {
  const age = time - seg.start;
  if (age < 0 || age >= seg.duration) return [];
  const hazards: HazardView[] = [];
  const entry = getTrapCatalogEntry(seg.kind)!;
  const starts = new Set<number>([0]);
  const emit: EmitPart = (role, raw, phase, warningProgress, countdownRatio, progress, opacity, start, end, motion, dir) => {
    const archetype = partArchetype(entry, role, raw.style);
    const box = clip(raw)[0];
    if (!box) return;
    const anchor = motion?.socket ?? motion?.source;
    const flow = dir ?? (archetype === 'beam' ? { x: Math.cos(box.angle), y: Math.sin(box.angle) } :
      unit(180 - box.x, 262 - box.y) ?? orientation(seg.variant).vector(0, 1));
    const half = (Math.abs(flow.x * Math.cos(box.angle) + flow.y * Math.sin(box.angle)) * box.w +
      Math.abs(flow.y * Math.cos(box.angle) - flow.x * Math.sin(box.angle)) * box.h) / 2;
    hazards.push({
      ...box, id: seg.index + '-' + role, segmentIndex: seg.index, kind: seg.kind, number: entry.number,
      partRole: role, attackGroup: '', material: materialOf(archetype), archetype, phase, active: phase === 'active',
      warningProgress, countdownRatio, progress, opacity, flowDir: flow,
      anchorPoint: anchor ? { ...anchor } : { x: clamp(box.x - flow.x * half, 16, 344), y: clamp(box.y - flow.y * half, 60, 464) },
      activeAtSeconds: seg.start + seg.warning + start, retireAtSeconds: seg.start + seg.warning + end, justActivated: false,
    });
  };
  if (pattern) drawPattern(seg, pattern, age, emit, starts);
  else drawGate(seg, age, emit);
  const stages = [...starts].sort((a, b) => a - b).map(start => seg.start + seg.warning + start);
  for (const h of hazards) {
    h.stageOrder = stages.indexOf(h.activeAtSeconds!) + 1;
    h.attackGroup = groupFor(seg.kind, h.partRole, h.stageOrder);
  }
  return hazards;
}

export function pathPoint(seg: Segment, time: number, pattern = buildPattern(seg)): Vec2 {
  const elapsed = time - seg.start - seg.warning;
  return pattern ? routePoint(pattern, elapsed * speedAt(seg.start))
    : gateRoute(seg, clamp(elapsed / (seg.stride - seg.warning)));
}

// Route hints never advance the live director. Predicted lanes of an uncommitted
// shot are not safe pockets, even if the layout has an anchor fallback.
export function telegraph(seg: Segment, time: number, player: Vec2, radius: number,
  hazards: HazardView[], pattern?: Pattern): TelegraphHint {
  const base = { kind: seg.kind, segmentIndex: seg.index };
  const aim = seg.rushAims?.at(-1);
  if ((seg.kind === 'rush' && !aim?.locked) || seg.kind === 'chase-tail' ||
    (['aimed-beam', 'cross-sight', 'starburst', 'echo-tiles'].includes(seg.kind) && !seg.shotTargets?.length)) {
    const point = aim?.target ?? player;
    return { ...base, state: 'tracking', point: { x: point.x, y: point.y } };
  }
  const speed = speedAt(seg.start);
  const elapsed = (time - seg.start - seg.warning) * speed;
  const point = pathPoint(seg, time, pattern);
  const safe = (p: Vec2, boxes: HazardView[]) => p.x >= 20 && p.x <= 340 && p.y >= 64 && p.y <= 460 &&
    !boxes.some(h => h.active && inside(p, h, radius));
  const hint: TelegraphHint = { ...base, state: 'locked', point: { ...point } };
  const first = seg.start + seg.warning;
  if (!safe(point, hazards) || (time < first && !safe(point, sampleHazards(seg, first + 1e-7, pattern)))) {
    hint.state = 'expired';
  }
  const next = pattern?.route.find(w => w.at > Math.max(0, elapsed) && (w.point.x !== point.x || w.point.y !== point.y));
  if (next && hint.state === 'locked' && !seg.shotTargets && !seg.rushAims && !seg.kind.startsWith('echo-')) {
    if (safe(next.point, sampleHazards(seg, first + next.at / speed + 1e-7, pattern))) hint.nextPoint = { ...next.point };
  }
  if (seg.kind === 'blast-shelter') {
    const scan = hazards.find(h => h.archetype === 'beam' && h.phase !== 'retiring');
    if (scan?.flowDir && Math.abs(scan.flowDir.y) > 0.5) hint.shelterSourceY = scan.flowDir.y > 0 ? 60 : 464;
  }
  return hint;
}
