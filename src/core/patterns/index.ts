import type { Pattern, Segment } from './types';
import { rotor, floor, block, offsetWalls, switchShutter, breakRing, dominoFloor, crossBlock, outwardWave, cornerPressure, clockFloor } from './gates';
import { rush, aimedBeam } from './targeting';
import { fanVolley, bankShot, splitComet, crossBurst, movingDock, airlock, blastShelter, zipper, pistonRack, stackYard, orbitTrain, weaveLattice, counterflow, turntable, spillway, switchbackPress, ribbonTunnel, cornerBooms, rippleSteps } from './machinery';
import { echoPattern } from './echoes';
import { crossSight, driftingWindow, expandingFrame, twinLifts, slantFlash, tailCrossing, forkLanding, slidingShade, roundThePost, downpour, cornerSweep, scoop } from './chamber';
import { chaseTail, pendulumPair, skipRope, spiral, crossTraffic, starburst } from './pursuit';
import { pendulumGate, orbitPress, tidalCrossing, latticeLift, scissorRope } from './combinations';

const builders: Record<string, (segment: Segment) => Pattern> = {
  'rotor': rotor,
  'floor': floor,
  'block': block,
  'rush': rush,
  'offset-walls': segment => offsetWalls(segment, false),
  'switch-shutter': switchShutter,
  'break-ring': breakRing,
  'aimed-beam': aimedBeam,
  'domino-floor': dominoFloor,
  'cross-block': crossBlock,
  'outward-wave': outwardWave,
  'corner-pressure': cornerPressure,
  'fork-wall': segment => offsetWalls(segment, true),
  'clock-floor': clockFloor,
  'fan-volley': fanVolley,
  'bank-shot': bankShot,
  'split-comet': splitComet,
  'cross-burst': crossBurst,
  'moving-dock': movingDock,
  'airlock': airlock,
  'blast-shelter': blastShelter,
  'zipper': zipper,
  'piston-rack': pistonRack,
  'stack-yard': stackYard,
  'echo-tiles': echoPattern,
  'orbit-train': orbitTrain,
  'weave-lattice': weaveLattice,
  'counterflow': counterflow,
  'turntable': turntable,
  'spillway': spillway,
  'switchback-press': switchbackPress,
  'ribbon-tunnel': ribbonTunnel,
  'corner-booms': cornerBooms,
  'ripple-steps': rippleSteps,
  'cross-sight': crossSight,
  'drifting-window': driftingWindow,
  'expanding-frame': expandingFrame,
  'twin-lifts': twinLifts,
  'slant-flash': slantFlash,
  'tail-crossing': tailCrossing,
  'fork-landing': forkLanding,
  'sliding-shade': slidingShade,
  'round-the-post': roundThePost,
  'downpour': downpour,
  'corner-sweep': cornerSweep,
  'scoop': scoop,
  'chase-tail': chaseTail,
  'pendulum-pair': pendulumPair,
  'skip-rope': skipRope,
  'spiral': spiral,
  'cross-traffic': crossTraffic,
  'starburst': starburst,
  'echo-lane': echoPattern,
  'echo-clock': echoPattern,
  'echo-sweep': echoPattern,
  'pendulum-gate': pendulumGate,
  'orbit-press': orbitPress,
  'tidal-crossing': tidalCrossing,
  'lattice-lift': latticeLift,
  'scissor-rope': scissorRope,
};

// The original wall and shutter have bespoke motion and warning envelopes.
export function buildPattern(segment: Segment): Pattern | undefined {
  return builders[segment.kind]?.(segment);
}
