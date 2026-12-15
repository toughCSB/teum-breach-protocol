import type { ChassisId, InputFrame, SimSession } from '../contracts/sim';
import { movementStep } from './chassis';
import { Session } from './session';

const drills: Record<ChassisId, { drillKind: string; seed: number }> = {
  vanguard: { drillKind: 'wall', seed: 2 },
  phantom: { drillKind: 'aimed-beam', seed: 12 },
  oracle: { drillKind: 'moving-dock', seed: 12 },
  bulwark: { drillKind: 'cross-burst', seed: 12 },
  nova: { drillKind: 'floor', seed: 12 },
};

// Only the suggested input differs from a regular drill. Every recorded axis
// runs through the same collision, cooldown, checkpoint and replay paths.
class ShowcaseSession extends Session {
  override attractInput(): InputFrame {
    const { player: p, tick } = this.getFrame();
    const toward = (x: number, y: number): InputFrame => {
      const dx = x - p.x, dy = y - p.y;
      const distance = Math.max(movementStep(p, false, 0), Math.hypot(dx, dy));
      return { qx: Math.round(127 * dx / distance), qy: Math.round(127 * dy / distance) };
    };
    switch (p.chassis) {
      case 'vanguard':
        // Let the returning wall break the shield, then escape through the gap.
        if (tick >= 285 && p.barriers) return toward(180, 262);
        break;
      case 'phantom':
        // Hold the third aim until the beam lands, then cross it.
        if (tick >= 266 && p.phaseCloakReady) return { qx: 0, qy: 0 };
        break;
      case 'oracle':
        if (tick >= 300 && !p.passiveCooldownRemaining) return toward(p.x + 70, 262);
        break;
      case 'bulwark':
        if (tick >= 310 && p.wardActive) return toward(180, 262);
        break;
      case 'nova': {
        // The first divider in this three-column checkerboard is at x = 16 + 328/3.
        // Change sides in the dark intervals and skim all three live waves.
        const side = tick < 230 || tick >= 380 ? 1 : -1;
        return toward(16 + 328 / 3 + side * 7, 262 + Math.sin(tick * 0.027) * 38);
      }
    }
    return super.attractInput();
  }
}

export function createShowcaseSession(chassis: ChassisId): SimSession {
  return new ShowcaseSession({ mode: 'drill', chassis, ...drills[chassis] });
}
