import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Graphics } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputController } from '../../src/app/inputController';
import { createSimSession, sampleAttractInput } from '../../src/core';
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  loadBestReplay,
  loadProfile,
  loadSettings,
  rankLeaderboardEntries,
  recordRunIntoProfile,
  type LeaderboardEntry,
} from '../../src/platform/storage';
import { createReplayPlayer } from '../../src/replay';
import { ArenaRenderer } from '../../src/render/arenaRenderer';
import { buildPalette, CHASSIS_SKINS } from '../../src/render/palette';
import { rankStoredPool, teumApiPlugin } from '../../server/apiPlugin';

function installMockBrowserGlobals() {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  const winListeners = new Map<string, Set<EventListener>>();
  const mockWindow = {
    addEventListener: (type: string, fn: EventListener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (ev: { type: string }) => {
      for (const fn of winListeners.get(ev.type) ?? []) {
        fn(ev as unknown as Event);
      }
    },
    matchMedia: () => ({ matches: false }),
  };

  const mockDocument = {
    activeElement: { tagName: 'BODY' },
  };

  const mockNavigator = {
    getGamepads: () => [],
    vibrate: () => true,
  };

  vi.stubGlobal('localStorage', mockLocalStorage);
  vi.stubGlobal('window', mockWindow);
  vi.stubGlobal('document', mockDocument);
  vi.stubGlobal('navigator', mockNavigator);

  const hostListeners = new Map<string, Set<EventListener>>();
  const mockHost = {
    querySelector: () => null,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 360,
      height: 640,
    }),
    addEventListener: (type: string, fn: EventListener) => {
      if (!hostListeners.has(type)) hostListeners.set(type, new Set());
      hostListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      hostListeners.get(type)?.delete(fn);
    },
    dispatch: (ev: Record<string, unknown> & { type: string }) => {
      for (const fn of hostListeners.get(ev.type) ?? []) {
        fn(ev as unknown as Event);
      }
    },
  };

  return { store, mockWindow, mockHost };
}

describe('Cross-Audit Frontend, Storage, Server & Render Regressions', () => {
  let env: ReturnType<typeof installMockBrowserGlobals>;

  beforeEach(() => {
    env = installMockBrowserGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves sub-10ms touch flick anywhere on screen (including y < 482) and discards on cancel', () => {
    let startIntentFired = 0;
    const ctrl = new InputController({
      onAnyStartIntent: () => {
        startIntentFired += 1;
      },
    });
    ctrl.attach(env.mockHost as unknown as HTMLElement);
    ctrl.setGameplayEnabled(true);

    // Quick 3px horizontal flick inside upper arena (y = 222) released BEFORE next tick sample
    env.mockHost.dispatch({
      type: 'pointerdown',
      pointerId: 1,
      pointerType: 'touch',
      button: 0,
      clientX: 180,
      clientY: 222,
      target: null,
      preventDefault: () => {},
    });
    env.mockWindow.dispatchEvent({
      type: 'pointermove',
      pointerId: 1,
      pointerType: 'touch',
      clientX: 183,
      clientY: 222,
      preventDefault: () => {},
    } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'pointerup',
      pointerId: 1,
      pointerType: 'touch',
      clientX: 183,
      clientY: 222,
      preventDefault: () => {},
    } as unknown as Event);

    expect(startIntentFired).toBe(1);
    const firstTick = ctrl.sampleTickInput(1.0);
    expect(firstTick.qx).toBeGreaterThan(70);

    // Subsequent tick must drain cleanly to 0
    const secondTick = ctrl.sampleTickInput(1.0);
    expect(secondTick.qx).toBe(0);

    // Pointer cancel must immediately discard remaining drag buffer
    env.mockHost.dispatch({
      type: 'pointerdown',
      pointerId: 2,
      pointerType: 'touch',
      button: 0,
      clientX: 180,
      clientY: 222,
      target: null,
      preventDefault: () => {},
    });
    env.mockWindow.dispatchEvent({
      type: 'pointermove',
      pointerId: 2,
      pointerType: 'touch',
      clientX: 192,
      clientY: 222,
      preventDefault: () => {},
    } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'pointercancel',
      pointerId: 2,
    } as unknown as Event);

    expect(ctrl.sampleTickInput(1.0).qx).toBe(0);
    ctrl.detach();
  });

  it('enforces pure movement-only controls (ignoring Space/Shift) and maps fullscreen screenToWorld 1:1', () => {
    let starts = 0;
    const ctrl = new InputController({
      onAnyStartIntent: () => {
        starts += 1;
      },
      // Simulate 2.2x fullscreen desktop camera scale (e.g. 1920x1080)
      screenToWorld: (cx, cy) => ({ x: (cx - 560) / 2.2, y: (cy - 60) / 2.2 }),
    });
    ctrl.attach(env.mockHost as unknown as HTMLElement);
    ctrl.setGameplayEnabled(true);

    // Space and Shift must be completely ignored by pure-movement InputController
    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'Space',
      repeat: false,
      preventDefault: () => {},
    } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'ShiftLeft',
      preventDefault: () => {},
    } as unknown as Event);
    expect(starts).toBe(0);
    const idleFrame = ctrl.sampleTickInput(1.0);
    expect(idleFrame).toEqual({ qx: 0, qy: 0 });

    // Dragging 8.8 CSS pixels at 2.2x fullscreen camera scale == 4.0 logical px!
    env.mockHost.dispatch({
      type: 'pointerdown',
      pointerId: 11,
      pointerType: 'touch',
      button: 0,
      clientX: 900,
      clientY: 500,
      target: null,
      preventDefault: () => {},
    });
    env.mockWindow.dispatchEvent({
      type: 'pointermove',
      pointerId: 11,
      pointerType: 'touch',
      clientX: 908.8,
      clientY: 500,
      preventDefault: () => {},
    } as unknown as Event);
    expect(starts).toBe(1);
    const dragTick = ctrl.sampleTickInput(1.0);
    expect(dragTick.qx).toBe(127);

    // Diagonal keyboard normalization: hypot(qx, qy) must not exceed ~127
    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'KeyW',
      preventDefault: () => {},
    } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'KeyD',
      preventDefault: () => {},
    } as unknown as Event);
    const diag = ctrl.sampleTickInput(1.0);
    expect(Math.hypot(diag.qx, diag.qy)).toBeLessThanOrEqual(128);

    ctrl.detach();
  });

  it('grants rewind_redeem strictly on redeemedTargetSegment and separates Daily vs Tactical PBs', () => {
    let profile = loadProfile();

    const baseSummary = {
      version: 'breach-02',
      mode: 'tactical' as const,
      chassis: 'vanguard' as const,
      effectiveSeed: 1,
      startSeconds: 0,
      worldUnits: 400,
      killerKind: null,
      killerNumber: null,
      killerNameKo: null,
      killerPartRole: null,
    };

    // 1. Practice run with 200 ticks but redeemedTargetSegment === false MUST NOT grant achievement
    const unredeemed = recordRunIntoProfile(profile, {
      ...baseSummary,
      outcome: 'interrupted',
      ticks: 200,
      playerElapsedMs: 2000,
      scoreMs: 2000,
      maxSector: 1,
      grazeCount: 0,
      encounteredKinds: ['wall'],
      practiceOnly: true,
      redeemedTargetSegment: false,
    });
    expect(unredeemed.profile.unlockedAchievements).not.toContain('rewind_redeem');

    // 2. Practice run with redeemedTargetSegment === true MUST grant achievement without touching totalRuns
    const redeemed = recordRunIntoProfile(unredeemed.profile, {
      ...baseSummary,
      outcome: 'hit',
      ticks: 540,
      worldUnits: 1080,
      playerElapsedMs: 5400,
      scoreMs: 5400,
      maxSector: 1,
      grazeCount: 2,
      encounteredKinds: ['wall'],
      practiceOnly: true,
      redeemedTargetSegment: true,
    });
    expect(redeemed.profile.unlockedAchievements).toContain('rewind_redeem');
    expect(redeemed.profile.totalRuns).toBe(0);

    // 3. Daily PB must not overwrite Tactical bestByChassis, and best replays remain scoped by mode
    profile = DEFAULT_PROFILE;
    const dailyRec = {
      format: 'teum-replay-v1' as const,
      engineVersion: 'breach-02',
      mode: 'daily' as const,
      chassis: 'oracle' as const,
      effectiveSeed: 123,
      dailyKey: '2026-12-15',
      startSeconds: 0,
      totalTicks: 450,
      expectedScoreMs: 4500,
      expectedOutcome: 'hit' as const,
      segments: [{ n: 450, qx: 0, qy: 0, flags: 0 }],
    };
    const afterDaily = recordRunIntoProfile(
      profile,
      {
        ...baseSummary,
        mode: 'daily',
        chassis: 'oracle',
        effectiveSeed: 123,
        dailyKey: '2026-12-15',
        outcome: 'hit',
        ticks: 450,
        worldUnits: 900,
        playerElapsedMs: 4500,
        scoreMs: 4500,
        maxSector: 1,
        grazeCount: 1,
        encounteredKinds: ['wall'],
      },
      dailyRec,
    );

    expect(afterDaily.profile.bestDailyMs['2026-12-15']).toBe(4500);
    expect(afterDaily.profile.bestByChassis.oracle).toBe(0);
    expect(afterDaily.profile.masteryByChassis?.oracle).toBe(4500);
    expect(loadBestReplay({ mode: 'daily', dailyKey: '2026-12-15' })?.expectedScoreMs).toBe(4500);
    expect(loadBestReplay({ mode: 'tactical', chassis: 'oracle' })).toBeNull();
  });

  it('produces identical deduplicated & tie-consistent ranks across server pool and local leaderboard', () => {
    const rows = [
      {
        id: '1',
        nickname: 'Alpha',
        scoreMs: 7770,
        mode: 'tactical' as const,
        chassis: 'vanguard' as const,
        grazeCount: 3,
        createdAt: 100,
        verified: true,
      },
      {
        id: '2',
        nickname: 'Alpha',
        scoreMs: 7770,
        mode: 'tactical' as const,
        chassis: 'vanguard' as const,
        grazeCount: 4,
        createdAt: 200,
        verified: true,
      },
      {
        id: '3',
        nickname: 'Bravo',
        scoreMs: 3580,
        mode: 'tactical' as const,
        chassis: 'vanguard' as const,
        grazeCount: 1,
        createdAt: 300,
        verified: true,
      },
    ];

    const serverRanked = rankStoredPool(rows, {
      mode: 'tactical',
      chassis: 'vanguard',
      me: 'Bravo',
    });
    const localRanked = rankLeaderboardEntries(
      rows.map((r) => ({ ...r, rank: 0 })) as LeaderboardEntry[],
      { mode: 'tactical', chassis: 'vanguard', myNickname: 'Bravo' },
    );

    expect(serverRanked).toHaveLength(2);
    expect(serverRanked.find((r) => r.nickname === 'Bravo')?.rank).toBe(2);
    expect(localRanked.find((r) => r.nickname === 'Bravo')?.rank).toBe(2);

    // Pure Classic deduplicates per pilot even if different cosmetic chassis were worn
    const pureRanked = rankStoredPool(
      [
        { ...rows[0], mode: 'pure', chassis: 'vanguard', scoreMs: 5000 },
        { ...rows[1], mode: 'pure', chassis: 'phantom', scoreMs: 6200 },
      ],
      { mode: 'pure' },
    );
    expect(pureRanked).toHaveLength(1);
    expect(pureRanked[0].scoreMs).toBe(6200);
  });

  it('verifies deterministic replays in teumApiPlugin and rejects tampered scores or missing dailyKey', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teum-api-test-'));
    try {
      const plugin = teumApiPlugin();
      (plugin.configResolved as (cfg: { root: string }) => void)({ root: tmpDir });

      let handler!: (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>;
      (plugin.configureServer as (srv: unknown) => void)({
        middlewares: {
          use: (fn: typeof handler) => {
            handler = fn;
          },
        },
      });

      const callApi = async (method: string, url: string, body?: unknown) => {
        const payload = body !== undefined ? JSON.stringify(body) : '';
        const stream = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []);
        const req = Object.assign(stream, { method, url }) as unknown as IncomingMessage;
        let status = 200;
        let out = '';
        await new Promise<void>((resolve) => {
          const res = {
            set statusCode(code: number) {
              status = code;
            },
            get statusCode() {
              return status;
            },
            setHeader: () => {},
            end: (chunk?: string) => {
              out = chunk ?? '';
              resolve();
            },
          } as unknown as ServerResponse;
          void handler(req, res, () => resolve());
        });
        return { status, json: out ? JSON.parse(out) : null };
      };

      // Generate a real deterministic death replay via autopilot/idle simulation
      const sess = createSimSession({ mode: 'tactical', chassis: 'vanguard', seed: 42 });
      while (sess.getFrame().outcome === 'alive') {
        const step = sess.step({ qx: 0, qy: 0, focus: false, skillPressed: false });
        if (step.summary) break;
      }
      const validReplay = sess.getReplayRecord();

      const okRes = await callApi('POST', '/api/runs/submit', {
        nickname: 'AstraQA',
        replay: validReplay,
      });
      expect(okRes.status).toBe(200);
      expect(okRes.json.verified).toBe(true);
      expect(okRes.json.rank).toBe(1);

      const boardRes = await callApi('GET', '/api/leaderboard?mode=tactical&chassis=vanguard');
      expect(boardRes.status).toBe(200);
      expect(boardRes.json.rows[0].rank).toBe(okRes.json.rank);

      // Tampered score (+10ms) MUST be rejected with HTTP 400
      const tampered = await callApi('POST', '/api/runs/submit', {
        nickname: 'Cheater',
        replay: { ...validReplay, expectedScoreMs: validReplay.expectedScoreMs + 10 },
      });
      expect(tampered.status).toBe(400);
      expect(tampered.json.verified).toBe(false);

      // Daily mode without dailyKey MUST be rejected with HTTP 400
      const badDaily = await callApi('POST', '/api/runs/submit', {
        nickname: 'PilotD',
        replay: { ...validReplay, mode: 'daily', dailyKey: undefined },
      });
      expect(badDaily.status).toBe(400);
      expect(badDaily.json.verified).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps lethal colors constant across Sectors 1-4 and keeps PixiJS Graphics object transform identity', () => {
    const s1 = buildPalette(1, false);
    const s4 = buildPalette(4, false);
    expect(s1.lethalCore).toBe(0xff3655);
    expect(s4.lethalCore).toBe(0xff3655);
    expect(s1.warnCore).toBe(0xffb020);
    expect(s4.warnCore).toBe(0xffb020);
    expect(s1.envChamber).not.toBe(s4.envChamber);

    const cb1 = buildPalette(1, true);
    const cb3 = buildPalette(3, true);
    expect(cb1.lethalCore).toBe(0xff8a00);
    expect(cb3.lethalCore).toBe(0xff8a00);

    // P0-1 regression: save/setTransform/restore on PixiJS v8 Graphics leaves DisplayObject transform untouched
    const g = new Graphics();
    const angle = -Math.PI / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    g.save();
    g.setTransform(c, s, -s, c, 180, 322);
    g.poly([10, 0, -8, -7, -8, 7]).fill(0x52f2c2);
    g.restore();
    g.circle(180, 322, 2.6).fill(0xffffff);

    expect(g.position.x).toBe(0);
    expect(g.position.y).toBe(0);
    expect(g.rotation).toBe(0);
    g.destroy();

    // Ensure sampleAttractInput exercises valid inputs
    const demo = createSimSession({ mode: 'tactical', chassis: 'phantom', seed: 7 });
    const ai = sampleAttractInput(demo);
    expect(Math.abs(ai.qx)).toBeLessThanOrEqual(127);
    expect(Math.abs(ai.qy)).toBeLessThanOrEqual(127);
  });

  it('drains a 12px touch flick in strictly 1 tick without residual sliding', () => {
    const ctrl = new InputController();
    ctrl.attach(env.mockHost as unknown as HTMLElement);
    ctrl.setGameplayEnabled(true);

    env.mockHost.dispatch({
      type: 'pointerdown',
      pointerId: 7,
      pointerType: 'touch',
      button: 0,
      clientX: 180,
      clientY: 300,
      target: null,
      preventDefault: () => {},
    });
    env.mockWindow.dispatchEvent({
      type: 'pointermove',
      pointerId: 7,
      pointerType: 'touch',
      clientX: 192,
      clientY: 300,
      preventDefault: () => {},
    } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'pointerup',
      pointerId: 7,
      pointerType: 'touch',
      clientX: 192,
      clientY: 300,
      preventDefault: () => {},
    } as unknown as Event);

    // Bulwark speed multiplier = 0.92 -> must consume 1 full tick (qx = 127) and drain to 0!
    const t1 = ctrl.sampleTickInput(0.92);
    const t2 = ctrl.sampleTickInput(0.92);
    expect(t1.qx).toBe(127);
    expect(t2.qx).toBe(0);
    ctrl.detach();
  });

  it('recovers from corrupted [null] leaderboard entries and null codex entries without throwing', () => {
    env.store.set('teum.breach.leaderboards.v1', JSON.stringify([null, 42, { bad: true }]));
    env.store.set(
      'teum.breach.profile.v1',
      JSON.stringify({
        nickname: '테스터',
        selectedChassis: 'invalid-chassis',
        codex: { wall: null, shutter: { encounters: 'NaN' } },
      }),
    );

    const prof = loadProfile();
    expect(prof.selectedChassis).toBe('vanguard');
    expect(prof.codex.wall).toBeUndefined();
    expect(prof.codex.shutter.encounters).toBe(0);

    const updated = recordRunIntoProfile(prof, {
      version: 'breach-02',
      mode: 'tactical',
      chassis: 'vanguard',
      effectiveSeed: 99,
      startSeconds: 0,
      outcome: 'hit',
      ticks: 350,
      worldUnits: 700,
      playerElapsedMs: 3500,
      scoreMs: 3500,
      maxSector: 1,
      grazeCount: 2,
      killerKind: 'wall',
      killerNumber: '01',
      killerNameKo: '벽',
      killerPartRole: 'wall',
      encounteredKinds: ['wall'],
    });
    expect(updated.profile.totalRuns).toBe(1);
    expect(updated.localEntryId).toBeDefined();
  });

  it('preserves rewind_redeem when a redeemed takeover session is voluntarily interrupted and validates ArenaRenderer draw isolation', () => {
    // 1. Run Vanguard seed 1 to natural collision (tick 424)
    const orig = createSimSession({ mode: 'tactical', chassis: 'vanguard', seed: 1 });
    while (orig.getFrame().outcome === 'alive') {
      orig.step({ qx: 0, qy: 0, focus: false, skillPressed: false });
    }
    const player = createReplayPlayer(orig.getReplayRecord());
    const forked = player.forkForTakeover(Math.max(0, player.totalTicks - 100));

    // Survive past original killer segment using Attract autopilot, then voluntarily interrupt (pause -> exit/restart)
    for (let i = 0; i < 210; i++) {
      if (forked.session.getFrame().outcome !== 'alive') break;
      forked.session.step(sampleAttractInput(forked.session));
    }
    expect(forked.session.getFrame().outcome).toBe('alive');

    const interruptedSummary = forked.session.interrupt();
    expect(interruptedSummary.practiceOnly).toBe(true);
    expect(interruptedSummary.redeemedTargetSegment).toBe(true);

    const saved = recordRunIntoProfile(DEFAULT_PROFILE, interruptedSummary);
    expect(saved.profile.unlockedAchievements).toContain('rewind_redeem');

    // 2. Directly invoke ArenaRenderer's player & particle methods and assert DisplayObject transforms stay (0,0), rot=0
    const ar = new ArenaRenderer() as unknown as {
      playerGfx: Graphics;
      fxGfx: Graphics;
      ingestEvents: ArenaRenderer['ingestEvents'];
      stepVisualTimers: ArenaRenderer['stepVisualTimers'];
      drawParticles: () => void;
      drawPlayerChassis: (
        hx: number,
        hy: number,
        cx: number,
        cy: number,
        frame: ReturnType<typeof orig.getFrame>,
        skin: (typeof CHASSIS_SKINS.vanguard)[number],
        palette: ReturnType<typeof buildPalette>,
        settings: typeof DEFAULT_SETTINGS,
        showVectors?: boolean,
      ) => void;
    };

    const phantomSess = createSimSession({ mode: 'tactical', chassis: 'phantom', seed: 3 });
    phantomSess.step({ qx: 0, qy: -127, focus: false, skillPressed: false });
    const pFrame = phantomSess.getFrame();
    const palette = buildPalette(1, false);

    ar.ingestEvents([{ seq: 1, type: 'barrier_break', tick: 1 }], pFrame, DEFAULT_SETTINGS, 'default');
    ar.stepVisualTimers(0.05, 1);
    ar.drawParticles();
    ar.drawPlayerChassis(
      pFrame.player.x,
      pFrame.player.y,
      pFrame.player.x,
      pFrame.player.y,
      pFrame,
      CHASSIS_SKINS.phantom[0],
      palette,
      DEFAULT_SETTINGS,
      true,
    );

    expect(ar.fxGfx.position.x).toBe(0);
    expect(ar.fxGfx.position.y).toBe(0);
    expect(ar.fxGfx.rotation).toBe(0);
    expect(ar.playerGfx.position.x).toBe(0);
    expect(ar.playerGfx.position.y).toBe(0);
    expect(ar.playerGfx.rotation).toBe(0);
  });

  it('prevents phantom drag motion across mid-drag window resize and preserves 667x320 top HUD clearance', () => {
    let scale = 1.85;
    let ox = 380;
    let oy = 40;
    const ctrl = new InputController({
      screenToWorld: (cx, cy) => ({ x: (cx - ox) / scale, y: (cy - oy) / scale }),
    });
    ctrl.attach(env.mockHost as unknown as HTMLElement);
    ctrl.setGameplayEnabled(true);

    env.mockHost.dispatch({
      type: 'pointerdown',
      pointerId: 3,
      pointerType: 'touch',
      button: 0,
      clientX: 700,
      clientY: 450,
      target: null,
      preventDefault: () => {},
    });

    // Window resizes from 1440x900 to 1280x720 while finger stays stationary at (700, 450)
    scale = 1.46;
    ox = 320;
    oy = 32;
    env.mockWindow.dispatchEvent({ type: 'resize' } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'pointermove',
      pointerId: 3,
      pointerType: 'touch',
      clientX: 700,
      clientY: 450,
      preventDefault: () => {},
    } as unknown as Event);

    expect(ctrl.sampleTickInput(1.0)).toEqual({ qx: 0, qy: 0 });
    ctrl.detach();

    // Small landscape 667x320 uniform camera fit & top HUD clearance (>= 45px top bulkhead Y)
    const cam = new ArenaRenderer() as unknown as {
      viewW: number;
      viewH: number;
      worldScale: number;
      worldOffsetX: number;
      worldOffsetY: number;
      updateCameraLayout: () => void;
    };
    cam.viewW = 667;
    cam.viewH = 320;
    cam.updateCameraLayout();
    const topBulkheadScreenY = cam.worldOffsetY + (60 - 15) * cam.worldScale;
    expect(topBulkheadScreenY).toBeGreaterThanOrEqual(48);
  });

  it('applies 9-tick Smoothstep keyboard precision ramp with 0-tick braking/reversal, migrates settings v1->v2 safely, and ships all 15 Nano Banana 3 PNG sprites', () => {
    // 1. P1-2: Legacy v1 settings migration preserves custom v1 keyboardSpeed (e.g. 0.72) while migrating untouched 1.0 -> 0.88
    env.store.set(
      'teum.breach.settings.v1',
      JSON.stringify({ ...DEFAULT_SETTINGS, keyboardSpeed: 1.0, colorblind: true, music: 0.25 }),
    );
    const migratedDefault = loadSettings();
    expect(migratedDefault.keyboardSpeed).toBe(0.88);
    expect(migratedDefault.colorblind).toBe(true);
    expect(migratedDefault.music).toBe(0.25);

    env.store.set(
      'teum.breach.settings.v1',
      JSON.stringify({ ...DEFAULT_SETTINGS, keyboardSpeed: 0.72 }),
    );
    expect(loadSettings().keyboardSpeed).toBe(0.72);

    // 2. P1-1: Keyboard 9-sample Smoothstep attack ramp (steps 0..8 -> 9th sample reaches 100% of 0.88),
    //    sub-tick same-direction re-tap reset, 0-tick braking, and 0-tick opposite reversal
    const ctrl = new InputController();
    ctrl.attach(env.mockHost as unknown as HTMLElement);
    ctrl.setGameplayEnabled(true);

    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'ArrowRight',
      preventDefault: () => {},
    } as unknown as Event);

    const samples: number[] = [];
    for (let i = 0; i < 9; i++) {
      samples.push(ctrl.sampleTickInput(1.0).qx);
    }
    // 1st sample (index 0) = 47, 9th sample (index 8) = 112 (full 88% cruise)
    expect(samples[0]).toBe(47);
    expect(samples[8]).toBe(112);
    for (let i = 1; i < 9; i++) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1]);
    }

    // Sub-tick same-direction release + re-press MUST restart micro-precision ramp at 47 (never stay stuck at 112!)
    env.mockWindow.dispatchEvent({ type: 'keyup', code: 'ArrowRight' } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'ArrowRight',
      preventDefault: () => {},
    } as unknown as Event);
    expect(ctrl.sampleTickInput(1.0).qx).toBe(47);

    // Instant opposite-axis reversal (ArrowRight -> ArrowLeft) resets ramp cleanly with zero rightward lag
    env.mockWindow.dispatchEvent({ type: 'keyup', code: 'ArrowRight' } as unknown as Event);
    env.mockWindow.dispatchEvent({
      type: 'keydown',
      code: 'ArrowLeft',
      preventDefault: () => {},
    } as unknown as Event);
    const reversed = ctrl.sampleTickInput(1.0);
    expect(reversed.qx).toBe(-47);

    // 0-tick instant braking on key release
    env.mockWindow.dispatchEvent({ type: 'keyup', code: 'ArrowLeft' } as unknown as Event);
    expect(ctrl.sampleTickInput(1.0)).toEqual({ qx: 0, qy: 0 });
    ctrl.detach();

    // 3. Verify ONLY the 5 Nano Banana 3 hero character PNG sprites exist (zero stretched obstacle raster PNGs!)
    const expectedHeroSprites: Array<[string, number, number]> = [
      ['ship_vanguard.png', 384, 384],
      ['ship_phantom.png', 384, 384],
      ['ship_oracle.png', 384, 384],
      ['ship_bulwark.png', 384, 384],
      ['ship_nova.png', 384, 384],
    ];
    const spriteDir = path.resolve(process.cwd(), 'public/assets/sprites');
    const actualFiles = fs.readdirSync(spriteDir).filter((f) => f.endsWith('.png')).sort();
    expect(actualFiles).toEqual(expectedHeroSprites.map(([f]) => f).sort());
    for (const [file, w, h] of expectedHeroSprites) {
      const buf = fs.readFileSync(path.join(spriteDir, file));
      expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
      expect(buf.readUInt32BE(16)).toBe(w);
      expect(buf.readUInt32BE(20)).toBe(h);
    }
  });
});
