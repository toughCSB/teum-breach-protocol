import type { Vec2 } from '../../contracts/sim';

export interface Waypoint { at: number; point: Vec2 }
export interface Segment {
  index: number;
  kind: string;
  variant: number;
  seed: number;
  start: number;
  anchor: Vec2;
  from: Vec2;
  difficulty: number;
  warning: number;
  stride: number;
  duration: number;
  first: boolean;
  shotTargets?: Vec2[];
  rushAims?: { origin: Vec2; target: Vec2; angle: number; locked: boolean }[];
  pursuit?: Waypoint[];
  pursuitAim?: Vec2;
}

export interface Box extends Vec2 {
  w: number;
  h: number;
  angle: number;
  style?: string;
}

export interface Motion {
  socket?: Vec2;
  source?: Vec2;
  inlet?: Vec2;
  outlet?: Vec2;
  rollingInlet?: boolean;
  holdUntilActive?: boolean;
}

export type Shape = Box | ((progress: number) => Box);
export type Emit = (part: string, shape: Shape, start?: number, end?: number,
  lead?: number, motion?: Motion) => void;

export interface Pattern {
  length: number;
  route: Waypoint[];
  draw(emit: Emit): void;
}

export interface EchoTiming { starts: number[]; lead: number; beat: number }
export interface WindowBounds { x: number; y: number; halfX: number; halfY: number }
