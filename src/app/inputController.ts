import {
  BASE_PLAYER_SPEED,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TICK_SECONDS,
  type InputFrame,
  type Vec2,
} from '../contracts/sim';

export type ActiveInputDevice = 'keyboard' | 'mouse' | 'touch' | 'gamepad';

export interface PointerOverlayState {
  active: boolean;
  isTouch: boolean;
  anchor: Vec2;
  current: Vec2;
}

const KEY_VECTORS: Record<string, Vec2> = {
  ArrowLeft: { x: -1, y: 0 },
  KeyA: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  KeyD: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  KeyW: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  KeyS: { x: 0, y: 1 },
};

function quantizeAxis(v: number): number {
  const clamped = Math.max(-1, Math.min(1, v));
  return Math.round(clamped * 127);
}

/**
 * Keyboard precision attack ramp:
 * 9 samples total (steps 0..8 -> denominator 8, reaching 100% on the 9th sampled tick = 90ms at 100Hz),
 * with 0-tick instant braking & instant reset on full key release or opposite-direction reversal.
 */
const KEY_RAMP_MAX_STEP = 8;
const KEY_RAMP_FLOOR = 0.42;

/**
 * Pure-movement input controller (v3):
 * - PC: 4 Arrow keys / WASD with 9-tick Smoothstep micro-precision attack ramp & 0-tick braking, or 1-button mouse drag anywhere
 * - Mobile / Tablet: 1-finger touch drag anywhere on screen
 * - Gamepad: Left analog stick or D-pad
 * Zero special skill or focus keys required!
 */
export class InputController {
  touchSensitivity = 1.35;
  mouseSensitivity = 1.5;
  keyboardSpeed = 0.88;

  private heldMoveKeys = new Set<string>();
  private tapVector: Vec2 | null = null;
  private keyHoldStep = 0;
  private prevKeyDir: Vec2 = { x: 0, y: 0 };
  private keyRestartPending = true;
  private releaseAfterPendingTap = false;
  private gameplayEnabled = false;

  private movePointerId: number | null = null;
  private movePointerIsMouse = false;
  private pointerAnchor: Vec2 = { x: 180, y: 322 };
  private pointerLast: Vec2 = { x: 180, y: 322 };
  private pointerLastClient: Vec2 = { x: 0, y: 0 };
  private dragBuffer: Vec2 = { x: 0, y: 0 };
  private drainDragAfterNextSample = false;

  private activeDevice: ActiveInputDevice = 'keyboard';
  private onDeviceChange?: (device: ActiveInputDevice) => void;
  private onAnyStartIntent?: () => void;
  private screenToWorld?: (clientX: number, clientY: number) => Vec2 | null;
  private resolveWorldCoords: ((clientX: number, clientY: number) => Vec2 | null) | null = null;

  private cleanupFns: Array<() => void> = [];

  constructor(opts?: {
    onDeviceChange?: (device: ActiveInputDevice) => void;
    onAnyStartIntent?: () => void;
    screenToWorld?: (clientX: number, clientY: number) => Vec2 | null;
  }) {
    this.onDeviceChange = opts?.onDeviceChange;
    this.onAnyStartIntent = opts?.onAnyStartIntent;
    this.screenToWorld = opts?.screenToWorld;
  }

  attach(canvasHost: HTMLElement): void {
    this.detach();

    const getWorldCoords = (clientX: number, clientY: number): Vec2 | null => {
      if (this.screenToWorld) {
        const mapped = this.screenToWorld(clientX, clientY);
        if (mapped) return mapped;
      }
      const canvas = canvasHost.querySelector('canvas') ?? canvasHost;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: ((clientX - rect.left) * LOGICAL_WIDTH) / rect.width,
        y: ((clientY - rect.top) * LOGICAL_HEIGHT) / rect.height,
      };
    };
    this.resolveWorldCoords = getWorldCoords;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, select, a, [data-ui-interactive="true"]')) {
        return;
      }
      if (!this.gameplayEnabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.movePointerId !== null) return;

      const coords = getWorldCoords(e.clientX, e.clientY);
      if (!coords) return;

      this.movePointerId = e.pointerId;
      this.movePointerIsMouse = e.pointerType === 'mouse';
      this.setDevice(this.movePointerIsMouse ? 'mouse' : 'touch');
      this.pointerAnchor = coords;
      this.pointerLast = coords;
      this.pointerLastClient = { x: e.clientX, y: e.clientY };
      this.dragBuffer = { x: 0, y: 0 };
      this.drainDragAfterNextSample = false;

      try {
        canvasHost.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore synthetic events without capture support
      }
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== this.movePointerId) return;
      const coords = getWorldCoords(e.clientX, e.clientY);
      if (!coords) return;

      const dxRaw = coords.x - this.pointerLast.x;
      const dyRaw = coords.y - this.pointerLast.y;
      const dist = Math.hypot(coords.x - this.pointerAnchor.x, coords.y - this.pointerAnchor.y);
      if (dist >= 1.5) {
        this.onAnyStartIntent?.();
      }

      const sens = this.movePointerIsMouse ? this.mouseSensitivity : this.touchSensitivity;
      this.addDragDelta(dxRaw * sens, dyRaw * sens);
      this.pointerLast = coords;
      this.pointerLastClient = { x: e.clientX, y: e.clientY };
      e.preventDefault();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === this.movePointerId) {
        const coords = getWorldCoords(e.clientX, e.clientY);
        if (coords) {
          const sens = this.movePointerIsMouse ? this.mouseSensitivity : this.touchSensitivity;
          this.addDragDelta(
            (coords.x - this.pointerLast.x) * sens,
            (coords.y - this.pointerLast.y) * sens,
          );
        }
        this.movePointerId = null;
        this.drainDragAfterNextSample = true;
      }
    };

    const onPointerCancelOrLost = (e: PointerEvent) => {
      if (e.pointerId === this.movePointerId) {
        this.movePointerId = null;
        this.dragBuffer = { x: 0, y: 0 };
        this.drainDragAfterNextSample = false;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!this.gameplayEnabled || e.altKey || e.ctrlKey || e.metaKey) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') return;

      if (Object.prototype.hasOwnProperty.call(KEY_VECTORS, e.code)) {
        this.setDevice('keyboard');
        if (!this.heldMoveKeys.has(e.code)) {
          const wasIdle = this.heldMoveKeys.size === 0;
          this.heldMoveKeys.add(e.code);
          if (wasIdle) {
            // Re-pressing after releasing all keys (even within the same 10ms tick!) always starts a fresh micro-precision ramp
            this.keyRestartPending = true;
            this.releaseAfterPendingTap = false;
          }
          this.tapVector = this.computeKeyVector();
          this.dragBuffer = { x: 0, y: 0 };
          this.onAnyStartIntent?.();
        }
        e.preventDefault();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (this.heldMoveKeys.has(e.code)) {
        this.heldMoveKeys.delete(e.code);
        if (this.heldMoveKeys.size === 0) {
          if (this.tapVector) {
            this.releaseAfterPendingTap = true;
          } else {
            this.keyHoldStep = 0;
            this.prevKeyDir = { x: 0, y: 0 };
            this.keyRestartPending = true;
          }
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, select, a, [data-ui-interactive="true"]')) {
        return;
      }
      if (e.cancelable) e.preventDefault();
    };

    const onWindowResize = () => {
      this.reanchorPointer();
    };

    canvasHost.addEventListener('pointerdown', onPointerDown, { passive: false });
    canvasHost.addEventListener('lostpointercapture', onPointerCancelOrLost);
    canvasHost.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancelOrLost);
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onWindowResize);

    this.cleanupFns.push(
      () => canvasHost.removeEventListener('pointerdown', onPointerDown),
      () => canvasHost.removeEventListener('lostpointercapture', onPointerCancelOrLost),
      () => canvasHost.removeEventListener('touchstart', onTouchStart),
      () => window.removeEventListener('pointermove', onPointerMove),
      () => window.removeEventListener('pointerup', onPointerUp),
      () => window.removeEventListener('pointercancel', onPointerCancelOrLost),
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('resize', onWindowResize),
    );
  }

  detach(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.resolveWorldCoords = null;
    this.reset();
  }

  /** Called right after ArenaRenderer updates camera transform on window/ResizeObserver resize */
  reanchorPointer(): void {
    if (this.movePointerId !== null && this.resolveWorldCoords) {
      const updated = this.resolveWorldCoords(this.pointerLastClient.x, this.pointerLastClient.y);
      if (updated) {
        this.pointerAnchor = updated;
        this.pointerLast = updated;
      }
      this.dragBuffer = { x: 0, y: 0 };
      this.drainDragAfterNextSample = false;
    }
  }

  setGameplayEnabled(enabled: boolean): void {
    if (this.gameplayEnabled !== enabled) {
      this.gameplayEnabled = enabled;
      if (!enabled) {
        this.reset();
      }
    }
  }

  reset(): void {
    this.heldMoveKeys.clear();
    this.tapVector = null;
    this.keyHoldStep = 0;
    this.prevKeyDir = { x: 0, y: 0 };
    this.keyRestartPending = true;
    this.releaseAfterPendingTap = false;
    this.movePointerId = null;
    this.dragBuffer = { x: 0, y: 0 };
    this.drainDragAfterNextSample = false;
  }

  getActiveDevice(): ActiveInputDevice {
    return this.activeDevice;
  }

  getPointerOverlay(): PointerOverlayState {
    return {
      active: this.movePointerId !== null,
      isTouch: !this.movePointerIsMouse,
      anchor: this.pointerAnchor,
      current: this.pointerLast,
    };
  }

  pollGamepadStartIntent(): void {
    const pad = this.readGamepad();
    if (!pad) return;
    if (Math.hypot(pad.x, pad.y) > 0.2) {
      this.setDevice('gamepad');
      this.onAnyStartIntent?.();
    }
  }

  /**
   * Sample 100Hz pure-movement InputFrame ({ qx, qy }).
   */
  sampleTickInput(chassisSpeedMultiplier: number): InputFrame {
    const pad = this.readGamepad();

    // Priority 1: Keyboard 4-way / 8-way directional keys
    const heldVec = this.computeKeyVector();
    const keyDir = heldVec.x !== 0 || heldVec.y !== 0 ? heldVec : this.tapVector;
    this.tapVector = null;

    if (keyDir && (keyDir.x !== 0 || keyDir.y !== 0)) {
      const dot = keyDir.x * this.prevKeyDir.x + keyDir.y * this.prevKeyDir.y;
      const hadPrev = this.prevKeyDir.x !== 0 || this.prevKeyDir.y !== 0;
      if (this.keyRestartPending || !hadPrev || dot < 0) {
        this.keyHoldStep = 0;
        this.keyRestartPending = false;
      } else {
        this.keyHoldStep = Math.min(KEY_RAMP_MAX_STEP, this.keyHoldStep + 1);
      }
      this.prevKeyDir = { x: keyDir.x, y: keyDir.y };

      const t = this.keyHoldStep / KEY_RAMP_MAX_STEP;
      const smooth = t * t * (3 - 2 * t);
      const ramp = KEY_RAMP_FLOOR + (1 - KEY_RAMP_FLOOR) * smooth;

      if (this.releaseAfterPendingTap && this.heldMoveKeys.size === 0) {
        this.releaseAfterPendingTap = false;
        this.keyHoldStep = 0;
        this.prevKeyDir = { x: 0, y: 0 };
        this.keyRestartPending = true;
      }

      const len = Math.hypot(keyDir.x, keyDir.y) || 1;
      const scale = this.keyboardSpeed * ramp;
      const nx = (keyDir.x / len) * scale;
      const ny = (keyDir.y / len) * scale;
      this.dragBuffer = { x: 0, y: 0 };
      return {
        qx: quantizeAxis(nx),
        qy: quantizeAxis(ny),
      };
    }

    // 0-tick instant braking when directional keys are released
    this.keyHoldStep = 0;
    this.prevKeyDir = { x: 0, y: 0 };
    this.keyRestartPending = true;
    this.releaseAfterPendingTap = false;

    // Priority 2: Gamepad left stick / D-pad
    if (pad && (pad.x !== 0 || pad.y !== 0)) {
      this.setDevice('gamepad');
      this.dragBuffer = { x: 0, y: 0 };
      return {
        qx: quantizeAxis(pad.x),
        qy: quantizeAxis(pad.y),
      };
    }

    // Priority 3: 1-finger touch / mouse relative drag buffer
    const stepMax = BASE_PLAYER_SPEED * TICK_SECONDS * chassisSpeedMultiplier;
    const dragMag = Math.hypot(this.dragBuffer.x, this.dragBuffer.y);
    if (dragMag > 0.01 && stepMax > 0) {
      const takeMag = Math.min(dragMag, stepMax);
      const takeX = (this.dragBuffer.x / dragMag) * takeMag;
      const takeY = (this.dragBuffer.y / dragMag) * takeMag;
      if (this.drainDragAfterNextSample && this.movePointerId === null) {
        this.dragBuffer = { x: 0, y: 0 };
        this.drainDragAfterNextSample = false;
      } else {
        this.dragBuffer.x -= takeX;
        this.dragBuffer.y -= takeY;
      }

      const ratio = takeMag / stepMax;
      const ux = (takeX / takeMag) * ratio;
      const uy = (takeY / takeMag) * ratio;
      return {
        qx: quantizeAxis(ux),
        qy: quantizeAxis(uy),
      };
    }

    this.drainDragAfterNextSample = false;
    return { qx: 0, qy: 0 };
  }

  pulseHaptic(kind: 'barrier' | 'death'): void {
    const strength = kind === 'death' ? 0.85 : 0.45;
    const ms = kind === 'death' ? 160 : 85;

    try {
      const pads = navigator.getGamepads?.() ?? [];
      for (const pad of pads) {
        const actuator = (
          pad as Gamepad & {
            vibrationActuator?: {
              playEffect?: (
                type: string,
                params: { duration: number; strongMagnitude: number; weakMagnitude: number },
              ) => Promise<unknown>;
            };
          }
        )?.vibrationActuator;
        actuator
          ?.playEffect?.('dual-rumble', {
            duration: ms,
            strongMagnitude: strength,
            weakMagnitude: strength * 0.7,
          })
          ?.catch(() => {});
      }
    } catch {
      // Ignore unsupported gamepad rumble
    }

    try {
      if (this.activeDevice === 'touch' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(kind === 'death' ? [35, 25, 65] : 30);
      }
    } catch {
      // Ignore unsupported mobile vibrate
    }
  }

  private setDevice(device: ActiveInputDevice): void {
    if (this.activeDevice !== device) {
      this.activeDevice = device;
      this.onDeviceChange?.(device);
    }
  }

  private addDragDelta(dx: number, dy: number): void {
    if (!dx && !dy) return;
    if (this.dragBuffer.x * dx + this.dragBuffer.y * dy < -0.5) {
      this.dragBuffer = { x: 0, y: 0 };
    }
    const maxBufferPx = BASE_PLAYER_SPEED * TICK_SECONDS * 2.4;
    const nx = this.dragBuffer.x + dx;
    const ny = this.dragBuffer.y + dy;
    const mag = Math.hypot(nx, ny);
    const clampScale = mag > maxBufferPx ? maxBufferPx / mag : 1;
    this.dragBuffer = { x: nx * clampScale, y: ny * clampScale };
  }

  private computeKeyVector(): Vec2 {
    let left = false;
    let right = false;
    let up = false;
    let down = false;
    for (const code of this.heldMoveKeys) {
      const v = KEY_VECTORS[code];
      if (!v) continue;
      if (v.x < 0) left = true;
      if (v.x > 0) right = true;
      if (v.y < 0) up = true;
      if (v.y > 0) down = true;
    }
    return {
      x: Number(right) - Number(left),
      y: Number(down) - Number(up),
    };
  }

  private readGamepad(): Vec2 | null {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        return null;
      }
      const pads = navigator.getGamepads();
      let fallbackMove: Vec2 | null = null;

      for (const pad of pads) {
        if (!pad || !pad.connected) continue;
        const sx = pad.axes[0] ?? 0;
        const sy = pad.axes[1] ?? 0;
        const deadzone = 0.14;
        const mag = Math.hypot(sx, sy);
        let move: Vec2 = { x: 0, y: 0 };
        if (mag > deadzone) {
          const norm = Math.min(1, (mag - deadzone) / (0.95 - deadzone));
          move = { x: (sx / mag) * norm, y: (sy / mag) * norm };
        } else {
          const dUp = pad.buttons[12]?.pressed ? 1 : 0;
          const dDown = pad.buttons[13]?.pressed ? 1 : 0;
          const dLeft = pad.buttons[14]?.pressed ? 1 : 0;
          const dRight = pad.buttons[15]?.pressed ? 1 : 0;
          const dx = dRight - dLeft;
          const dy = dDown - dUp;
          if (dx || dy) {
            const dLen = Math.hypot(dx, dy) || 1;
            move = { x: dx / dLen, y: dy / dLen };
          }
        }

        if (move.x !== 0 || move.y !== 0) {
          return move;
        }
        fallbackMove ??= move;
      }

      return fallbackMove;
    } catch {
      return null;
    }
  }
}
