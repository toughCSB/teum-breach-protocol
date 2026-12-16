import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TICK_SECONDS,
  type ChassisId,
  type FrameView,
  type GameMode,
  type ReplayRecord,
  type RunConfig,
  type RunSummary,
  type SimSession,
  type Vec2,
} from '../contracts/sim';
import {
  CHASSIS_LIST,
  createShowcaseSession,
  createSimSession,
  dailyKeyToSeed,
  formatTimeMs,
  getChassisSpec,
  getTrapCatalogEntry,
  sampleAttractInput,
  TRAP_CATALOG,
} from '../core';
import { createReplayPlayer, type ReplayPlayer } from '../replay';
import { SoundEngine } from '../audio/soundEngine';
import {
  ACHIEVEMENTS,
  getTodayKey,
  loadProfile,
  loadSettings,
  recordRunIntoProfile,
  saveProfile,
  saveSettings,
  submitVerifiedRun,
  type AchievementDef,
  type PlayerProfile,
  type TeumSettings,
} from '../platform/storage';
import { ArenaRenderer, type ArenaScreenRect } from '../render/arenaRenderer';
import { DESIGN_TOKENS, SECTOR_THEMES } from '../render/palette';
import { shipSpriteUrl } from '../render/textureAtlas';
import { BlackboxOverlay } from '../ui/BlackboxOverlay';
import { CodexModal } from '../ui/CodexModal';
import { HangarModal } from '../ui/HangarModal';
import { LeaderboardModal } from '../ui/LeaderboardModal';
import { ResultOverlay } from '../ui/ResultOverlay';
import { SettingsModal } from '../ui/SettingsModal';
import { TeumLogo } from '../ui/TeumLogo';
import { InputController, type ActiveInputDevice } from './inputController';

type ScreenView = 'title' | 'ready' | 'playing' | 'paused' | 'dying' | 'result' | 'blackbox';
type ModalKind = 'hangar' | 'codex' | 'leaderboard' | 'settings' | null;

interface ReviewSessionState {
  record: ReplayRecord;
  player: ReplayPlayer;
  returnTo: 'result' | 'leaderboard' | 'title';
  priorHud: FrameView | null;
}

interface MilestoneBanner {
  id: number;
  label: string;
  tone: 'sector' | 'milestone' | 'pb';
}

const QUICK_SHIP_BADGE_KO: Record<ChassisId, string> = {
  vanguard: '자동 배리어',
  phantom: '위상 관통',
  oracle: '자동 감속',
  bulwark: '장갑3·위성',
  nova: '3스침 무적',
};

const MILESTONE_SECONDS = [10, 20, 30, 60, 90] as const;

function randomSeed(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] >>> 0;
}

export const TeumApp: React.FC = () => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const inputRef = useRef<InputController | null>(null);

  const [settings, setSettings] = useState<TeumSettings>(() => loadSettings());
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [view, setView] = useState<ScreenView>('title');
  const [modal, setModal] = useState<ModalKind>(null);
  const [codexFocusKind, setCodexFocusKind] = useState<string | null>(null);
  const [activeDevice, setActiveDevice] = useState<ActiveInputDevice>('keyboard');
  const [initError, setInitError] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [arenaRect, setArenaRect] = useState<ArenaScreenRect | null>(null);
  const [milestoneBanner, setMilestoneBanner] = useState<MilestoneBanner | null>(null);

  const [hudFrame, setHudFrame] = useState<FrameView | null>(null);
  const [lastSummary, setLastSummary] = useState<RunSummary | null>(null);
  const [lastReplay, setLastReplay] = useState<ReplayRecord | null>(null);
  const [isNewPb, setIsNewPb] = useState(false);
  const [newlyUnlocked, setNewlyUnlocked] = useState<AchievementDef[]>([]);

  const [review, setReview] = useState<ReviewSessionState | null>(null);
  const [blackboxTick, setBlackboxTick] = useState(0);
  const [blackboxStartTick, setBlackboxStartTick] = useState(0);
  const [blackboxShowBeacons, setBlackboxShowBeacons] = useState(true);
  const [blackboxShowVectors, setBlackboxShowVectors] = useState(true);

  const viewRef = useRef<ScreenView>('title');
  const modalRef = useRef<ModalKind>(null);
  const settingsRef = useRef<TeumSettings>(settings);
  const profileRef = useRef<PlayerProfile>(profile);
  const hudFrameRef = useRef<FrameView | null>(hudFrame);
  const reviewRef = useRef<ReviewSessionState | null>(review);
  const cachedResultPlayerRef = useRef<{ record: ReplayRecord; player: ReplayPlayer } | null>(null);

  const sessionRef = useRef<SimSession | null>(null);
  const activeRunIdRef = useRef<number>(0);
  const committedRunIdRef = useRef<number>(0);

  const attractSessionRef = useRef<SimSession | null>(null);
  const attractPhaseRef = useRef<'showcase' | 'tactical'>('showcase');
  const attractModeRef = useRef<Exclude<GameMode, 'drill'>>(profile.selectedMode);
  const attractNeedsResetRef = useRef<boolean>(false);

  const ghostTrailRef = useRef<Vec2[] | undefined>(undefined);
  const rewindOriginTickRef = useRef<number | null>(null);
  const deathSeqRef = useRef<{ elapsed: number } | null>(null);
  const hitstopRemainingRef = useRef<number>(0);
  const drillTargetRef = useRef<{ kind: string; startSeconds: number } | null>(null);
  const gpuLostRef = useRef<boolean>(false);

  // 생존 시간 마일스톤 및 실시간 최고 기록 돌파 추적
  const hitMilestonesRef = useRef<Set<number>>(new Set());
  const runBaselineBestRef = useRef<number>(0);
  const pbBrokenLiveRef = useRef<boolean>(false);
  const milestoneTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  viewRef.current = view;
  modalRef.current = modal;
  settingsRef.current = settings;
  profileRef.current = profile;
  hudFrameRef.current = hudFrame;
  reviewRef.current = review;

  const showMilestone = useCallback((label: string, tone: MilestoneBanner['tone']) => {
    clearTimeout(milestoneTimerRef.current);
    setMilestoneBanner({ id: Date.now(), label, tone });
    milestoneTimerRef.current = setTimeout(() => {
      setMilestoneBanner(null);
    }, 1850);
  }, []);

  const updateSettings = useCallback((patch: Partial<TeumSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    saveSettings(settings);
    soundRef.current?.applySettings({
      music: settings.music,
      effects: settings.effects,
      ui: settings.ui,
      muted: settings.muted,
    });
    if (inputRef.current) {
      inputRef.current.touchSensitivity = settings.touchSensitivity;
      inputRef.current.mouseSensitivity = settings.mouseSensitivity;
      inputRef.current.keyboardSpeed = settings.keyboardSpeed;
    }
  }, [settings]);

  useEffect(() => {
    const enabled =
      !gpuLostRef.current && (view === 'ready' || view === 'playing') && modal === null;
    inputRef.current?.setGameplayEnabled(enabled);
    rendererRef.current?.setHangarSplitOpen(view === 'title' && modal === 'hangar');
    rendererRef.current?.setTitleSplitOpen(view === 'title' && modal !== 'hangar');
  }, [view, modal]);

  const shouldShowBeacons = useCallback((frame: FrameView, modeOverride?: GameMode): boolean => {
    const pol = settingsRef.current.beaconPolicy;
    if (pol === 'off') return false;
    if (pol === 'always') return true;
    const mode = modeOverride ?? sessionRef.current?.config.mode ?? 'tactical';
    if (frame.player.chassis === 'oracle' && mode !== 'pure') {
      return true;
    }
    const kind = frame.activeTrapKind;
    if (!kind) return true;
    const encounters = profileRef.current.codex[kind]?.encounters ?? 0;
    return encounters < 3;
  }, []);

  const commitRunOnce = useCallback(
    (
      runId: number,
      summary: RunSummary,
      replay: ReplayRecord,
      opts?: { updateResultCard?: boolean },
    ) => {
      if (runId <= 0 || committedRunIdRef.current === runId) return;
      committedRunIdRef.current = runId;

      const updateCard = opts?.updateResultCard ?? true;
      let localEntryId: string | undefined;
      let submitNickname = profileRef.current.nickname;

      try {
        const firstKind = summary.encounteredKinds[0];
        const openingVerb = firstKind ? getTrapCatalogEntry(firstKind)?.verb : undefined;
        const res = recordRunIntoProfile(profileRef.current, summary, replay, openingVerb);
        profileRef.current = res.profile;
        localEntryId = res.localEntryId;
        submitNickname = res.profile.nickname;
        setProfile(res.profile);
        if (updateCard) {
          setIsNewPb(res.isNewPersonalBest);
          setNewlyUnlocked(res.newlyUnlocked);
        }
      } catch {
        if (updateCard) {
          setIsNewPb(false);
          setNewlyUnlocked([]);
        }
      }

      if (updateCard) {
        cachedResultPlayerRef.current = null;
        setLastSummary(summary);
        setLastReplay(replay);
      }

      if (!summary.practiceOnly && summary.mode !== 'drill' && summary.outcome === 'hit') {
        void submitVerifiedRun(submitNickname, replay, localEntryId);
      }
    },
    [],
  );

  const flushUncommittedSession = useCallback(() => {
    const sess = sessionRef.current;
    const runId = activeRunIdRef.current;
    if (!sess || runId <= 0 || committedRunIdRef.current === runId) return;
    if (sess.getFrame().tick <= 0) return;
    const summary = sess.interrupt();
    const replay = sess.getReplayRecord();
    commitRunOnce(runId, summary, replay, { updateResultCard: false });
  }, [commitRunOnce]);

  const goToTitle = useCallback(() => {
    flushUncommittedSession();
    drillTargetRef.current = null;
    sessionRef.current = null;
    ghostTrailRef.current = undefined;
    rewindOriginTickRef.current = null;
    deathSeqRef.current = null;
    hitstopRemainingRef.current = 0;
    cachedResultPlayerRef.current = null;
    clearTimeout(milestoneTimerRef.current);
    setMilestoneBanner(null);
    setReview(null);
    inputRef.current?.setGameplayEnabled(false);
    rendererRef.current?.resetEffects();
    soundRef.current?.stopRun(false);
    attractNeedsResetRef.current = true;
    setView('title');
  }, [flushUncommittedSession]);

  const prepareRun = useCallback(
    (override?: {
      mode?: GameMode;
      chassis?: ChassisId;
      drillKind?: string;
      startSeconds?: number;
    }) => {
      flushUncommittedSession();
      const p = profileRef.current;
      const mode = override?.mode ?? (drillTargetRef.current ? 'drill' : p.selectedMode);
      const chassis = override?.chassis ?? p.selectedChassis;
      const todayKey = getTodayKey();

      let config: RunConfig;
      if (mode === 'drill') {
        const kind = override?.drillKind ?? drillTargetRef.current?.kind ?? 'wall';
        const startSeconds = override?.startSeconds ?? drillTargetRef.current?.startSeconds ?? 0;
        drillTargetRef.current = { kind, startSeconds };
        config = {
          mode: 'drill',
          chassis,
          seed: randomSeed(),
          drillKind: kind,
          startSeconds,
        };
      } else if (mode === 'daily') {
        drillTargetRef.current = null;
        config = {
          mode: 'daily',
          chassis,
          seed: dailyKeyToSeed(todayKey),
          dailyKey: todayKey,
        };
      } else {
        drillTargetRef.current = null;
        config = {
          mode,
          chassis,
          seed: randomSeed(),
          recentOpeningVerbs: p.recentOpeningVerbs,
        };
      }

      const session = createSimSession(config);
      sessionRef.current = session;
      activeRunIdRef.current += 1;
      ghostTrailRef.current = undefined;
      rewindOriginTickRef.current = null;
      deathSeqRef.current = null;
      hitstopRemainingRef.current = 0;
      hitMilestonesRef.current = new Set();
      pbBrokenLiveRef.current = false;
      runBaselineBestRef.current =
        mode === 'pure'
          ? p.bestPureMs
          : mode === 'daily'
            ? p.bestDailyMs[todayKey] ?? 0
            : mode === 'tactical'
              ? p.bestByChassis[chassis] ?? 0
              : 0;
      clearTimeout(milestoneTimerRef.current);
      setMilestoneBanner(null);
      setReview(null);
      setNoticeBanner(null);

      inputRef.current?.reset();
      inputRef.current?.setGameplayEnabled(!gpuLostRef.current);
      rendererRef.current?.resetEffects();
      soundRef.current?.unlock();
      soundRef.current?.stopRun(false);

      setHudFrame(session.getFrame());
      setModal(null);
      setView('ready');
    },
    [flushUncommittedSession],
  );

  const startActivePlaying = useCallback(() => {
    if (gpuLostRef.current) {
      setNoticeBanner('그래픽 컨텍스트 복구 대기 중입니다. 잠시 후 다시 시도해 주세요.');
      return;
    }
    if (viewRef.current !== 'ready' || !sessionRef.current) return;
    inputRef.current?.setGameplayEnabled(true);
    soundRef.current?.startRun();
    setView('playing');
  }, []);

  const pauseActiveRun = useCallback(() => {
    if (viewRef.current !== 'playing' || !sessionRef.current) return;
    inputRef.current?.setGameplayEnabled(false);
    soundRef.current?.stopRun(false);
    setView('paused');
  }, []);

  const resumePausedRun = useCallback(() => {
    if (gpuLostRef.current) {
      setNoticeBanner('그래픽 컨텍스트 복구 대기 중입니다. 잠시 후 다시 시도해 주세요.');
      return;
    }
    if (viewRef.current !== 'paused' || !sessionRef.current) return;
    inputRef.current?.reset();
    inputRef.current?.setGameplayEnabled(true);
    soundRef.current?.resumeRun();
    setView('playing');
  }, []);

  const resolveResultPlayer = useCallback((rec: ReplayRecord): ReplayPlayer => {
    const cached = cachedResultPlayerRef.current;
    if (cached && cached.record === rec) return cached.player;
    const player = createReplayPlayer(rec);
    cachedResultPlayerRef.current = { record: rec, player };
    return player;
  }, []);

  const handleRewindTakeover = useCallback(
    (fromTick?: number) => {
      const activeReview = viewRef.current === 'blackbox' ? reviewRef.current : null;
      const sourceRecord = activeReview?.record ?? lastReplay;
      if (!sourceRecord) return;

      try {
        const player = activeReview?.player ?? resolveResultPlayer(sourceRecord);
        const target =
          typeof fromTick === 'number' ? fromTick : Math.max(0, player.totalTicks - 100);
        const forked = player.forkForTakeover(target);

        sessionRef.current = forked.session;
        activeRunIdRef.current += 1;
        ghostTrailRef.current = forked.ghostTrail;
        rewindOriginTickRef.current = player.totalTicks;
        deathSeqRef.current = null;
        hitstopRemainingRef.current = 0;
        hitMilestonesRef.current = new Set(MILESTONE_SECONDS);
        runBaselineBestRef.current = 0;
        pbBrokenLiveRef.current = true;
        clearTimeout(milestoneTimerRef.current);
        setMilestoneBanner(null);
        setReview(null);
        setModal(null);
        setNoticeBanner(null);

        inputRef.current?.reset();
        inputRef.current?.setGameplayEnabled(!gpuLostRef.current);
        rendererRef.current?.resetEffects();
        soundRef.current?.unlock();
        soundRef.current?.stopRun(false);

        setHudFrame(forked.session.getFrame());
        setView('ready');
      } catch {
        setNoticeBanner('저장된 리플레이 데이터를 분기할 수 없습니다.');
      }
    },
    [lastReplay, resolveResultPlayer],
  );

  const openBlackbox = useCallback(
    (
      recordOverride?: ReplayRecord,
      returnTo: 'result' | 'leaderboard' | 'title' = 'result',
    ) => {
      const rec = recordOverride ?? lastReplay;
      if (!rec) return;
      try {
        const player =
          rec === lastReplay ? resolveResultPlayer(rec) : createReplayPlayer(rec);
        const startTick = Math.max(0, player.totalTicks - 300);
        const initialFrame = player.frameAtTick(startTick);

        inputRef.current?.setGameplayEnabled(false);
        rendererRef.current?.resetEffects();

        setReview({
          record: rec,
          player,
          returnTo,
          priorHud: hudFrameRef.current,
        });
        setBlackboxStartTick(startTick);
        setBlackboxTick(startTick);
        setHudFrame(initialFrame);
        setModal(null);
        setNoticeBanner(null);
        setView('blackbox');
      } catch {
        setNoticeBanner('리플레이 기록이 손상되어 블랙박스를 열 수 없습니다.');
      }
    },
    [lastReplay, resolveResultPlayer],
  );

  const closeBlackbox = useCallback(() => {
    const rev = reviewRef.current;
    setReview(null);
    rendererRef.current?.resetEffects();

    if (rev?.returnTo === 'result' && lastSummary) {
      if (rev.priorHud) setHudFrame(rev.priorHud);
      setView('result');
    } else if (rev?.returnTo === 'leaderboard') {
      if (rev.priorHud) setHudFrame(rev.priorHud);
      attractNeedsResetRef.current = true;
      setView('title');
      setModal('leaderboard');
    } else {
      goToTitle();
    }
  }, [goToTitle, lastSummary]);

  const handleSeekBlackboxTick = useCallback((nextTick: number) => {
    const rev = reviewRef.current;
    setBlackboxTick(nextTick);
    if (!rev || !rendererRef.current) return;
    const frame = rev.player.frameAtTick(nextTick);
    setHudFrame(frame);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    const lifecycleAbort = new AbortController();

    const sound = new SoundEngine();
    sound.applySettings({
      music: settingsRef.current.music,
      effects: settingsRef.current.effects,
      ui: settingsRef.current.ui,
      muted: settingsRef.current.muted,
    });
    soundRef.current = sound;

    const renderer = new ArenaRenderer();
    rendererRef.current = renderer;

    const input = new InputController({
      onDeviceChange: (dev) => setActiveDevice(dev),
      onAnyStartIntent: () => {
        if (viewRef.current === 'ready' && modalRef.current === null) {
          startActivePlaying();
        }
      },
      screenToWorld: (clientX, clientY) => renderer.screenToWorld(clientX, clientY),
    });
    input.touchSensitivity = settingsRef.current.touchSensitivity;
    input.mouseSensitivity = settingsRef.current.mouseSensitivity;
    input.keyboardSpeed = settingsRef.current.keyboardSpeed;
    input.setGameplayEnabled(false);
    input.attach(host);
    inputRef.current = input;

    const makeAttract = (phase: 'showcase' | 'tactical' = 'showcase') => {
      const selMode = profileRef.current.selectedMode;
      attractModeRef.current = selMode;
      attractPhaseRef.current = phase;
      if (phase === 'showcase' && selMode !== 'pure') {
        return createShowcaseSession(profileRef.current.selectedChassis);
      }
      return createSimSession({
        mode: selMode === 'pure' ? 'pure' : 'tactical',
        chassis: profileRef.current.selectedChassis,
        seed: randomSeed(),
      });
    };
    attractSessionRef.current = makeAttract('showcase');

    const onBlurOrHide = () => {
      if (viewRef.current !== 'playing' || !sessionRef.current) return;
      const sess = sessionRef.current;
      const mode = sess.config.mode;
      const isCasual = mode === 'drill' || rewindOriginTickRef.current !== null;
      if (settingsRef.current.pauseOnBlurCasual && (isCasual || mode === 'tactical')) {
        input.setGameplayEnabled(false);
        sound.stopRun(false);
        setView('paused');
      } else {
        const runId = activeRunIdRef.current;
        const summary = sess.interrupt();
        const replay = sess.getReplayRecord();
        input.setGameplayEnabled(false);
        sound.stopRun(false);
        commitRunOnce(runId, summary, replay);
        setView('result');
      }
    };

    const onVisibility = () => {
      if (document.hidden) onBlurOrHide();
    };
    window.addEventListener('blur', onBlurOrHide, { signal: lifecycleAbort.signal });
    document.addEventListener('visibilitychange', onVisibility, { signal: lifecycleAbort.signal });

    let raf = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudSyncCounter = 0;

    renderer
      .init(host, {
        onContextLost: () => {
          gpuLostRef.current = true;
          input.setGameplayEnabled(false);
          onBlurOrHide();
          sound.stopRun(false);
          setNoticeBanner('그래픽 컨텍스트가 일시 손실되어 게임을 안전 정지했습니다.');
        },
        onContextRestored: () => {
          gpuLostRef.current = false;
          const canPlay =
            (viewRef.current === 'ready' || viewRef.current === 'playing') &&
            modalRef.current === null;
          input.setGameplayEnabled(canPlay);
          setNoticeBanner('그래픽 컨텍스트가 복구되었습니다.');
        },
        onCameraChange: (nextRect) => {
          input.reanchorPointer();
          setArenaRect(nextRect);
        },
      })
      .then(() => {
        if (disposed) return;
        setInitError(null);
        renderer.setHangarSplitOpen(viewRef.current === 'title' && modalRef.current === 'hangar');
        renderer.setTitleSplitOpen(viewRef.current === 'title' && modalRef.current !== 'hangar');
        setArenaRect(renderer.getArenaScreenRect());

        const tickLoop = (now: number) => {
          if (disposed) return;
          const rawDt = Math.max(0, (now - lastTime) / 1000);
          lastTime = now;
          const dt = Math.min(rawDt, 0.25);

          if (gpuLostRef.current) {
            accumulator = 0;
            raf = requestAnimationFrame(tickLoop);
            return;
          }

          try {
            const currentView = viewRef.current;
            const curSettings = settingsRef.current;
            const curProfile = profileRef.current;

            if (currentView === 'title') {
              if (modalRef.current !== null && modalRef.current !== 'hangar') {
                accumulator = 0;
              } else {
                if (
                  attractNeedsResetRef.current ||
                  !attractSessionRef.current ||
                  attractSessionRef.current.config.chassis !== curProfile.selectedChassis ||
                  attractModeRef.current !== curProfile.selectedMode
                ) {
                  attractSessionRef.current = makeAttract('showcase');
                  attractNeedsResetRef.current = false;
                  accumulator = 0;
                  renderer.resetEffects();
                }
                let attract = attractSessionRef.current;
                accumulator += dt;
                while (accumulator >= TICK_SECONDS) {
                  accumulator -= TICK_SECONDS;
                  const aiInput = sampleAttractInput(attract);
                  const res = attract.step(aiInput);
                  if (res.events.length > 0) {
                    renderer.ingestEvents(
                      res.events,
                      res.frame,
                      curSettings,
                      curProfile.selectedSkins[res.frame.player.chassis] ?? 'default',
                    );
                  }
                  if (res.frame.outcome !== 'alive' || res.frame.worldSeconds > 55) {
                    const nextPhase =
                      attractPhaseRef.current === 'showcase' ? 'tactical' : 'showcase';
                    attract = makeAttract(nextPhase);
                    attractSessionRef.current = attract;
                    accumulator = 0;
                    renderer.resetEffects();
                    break;
                  }
                }
                const frame = attract.getFrame();
                hudSyncCounter++;
                if (hudSyncCounter % 12 === 0 || !hudFrameRef.current) {
                  setHudFrame(frame);
                }
                renderer.stepVisualTimers(dt, frame.sector);
                renderer.render({
                  frame,
                  interpAlpha: accumulator / TICK_SECONDS,
                  settings: curSettings,
                  skinId: curProfile.selectedSkins[frame.player.chassis] ?? 'default',
                  showBeacons: curSettings.beaconPolicy !== 'off',
                  isTitleShowcase: true,
                });
              }
            } else if (currentView === 'ready' && sessionRef.current) {
              accumulator = 0;
              input.pollGamepadStartIntent();
              const frame = sessionRef.current.getFrame();
              renderer.stepVisualTimers(dt, frame.sector);
              renderer.render({
                frame,
                interpAlpha: 1,
                settings: curSettings,
                skinId: curProfile.selectedSkins[frame.player.chassis] ?? 'default',
                showBeacons: shouldShowBeacons(frame),
                pointerOverlay: input.getPointerOverlay(),
                ghostTrail: ghostTrailRef.current,
              });
            } else if (currentView === 'playing' && sessionRef.current) {
              const sess = sessionRef.current;
              const runId = activeRunIdRef.current;
              const chassisSpec = getChassisSpec(sess.config.chassis);
              const speedMul = sess.config.mode === 'pure' ? 1.0 : chassisSpec.speedMultiplier;

              let simDt = dt;
              if (hitstopRemainingRef.current > 0) {
                if (simDt <= hitstopRemainingRef.current) {
                  hitstopRemainingRef.current -= simDt;
                  simDt = 0;
                } else {
                  simDt -= hitstopRemainingRef.current;
                  hitstopRemainingRef.current = 0;
                }
              }

              if (simDt > 0) {
                accumulator += simDt;
                while (accumulator >= TICK_SECONDS) {
                  accumulator -= TICK_SECONDS;
                  const tickInput = input.sampleTickInput(speedMul);
                  const stepOut = sess.step(tickInput);

                  if (
                    rewindOriginTickRef.current !== null &&
                    ghostTrailRef.current &&
                    stepOut.frame.tick > rewindOriginTickRef.current + 45
                  ) {
                    ghostTrailRef.current = undefined;
                  }

                  // 생존 구간 마일스톤(10s/20s/30s/60s/90s) 및 실시간 최고 기록 돌파 피드백
                  if (sess.config.mode !== 'drill' && rewindOriginTickRef.current === null) {
                    const sec = stepOut.frame.worldSeconds;
                    for (const msSec of MILESTONE_SECONDS) {
                      if (sec >= msSec && !hitMilestonesRef.current.has(msSec)) {
                        hitMilestonesRef.current.add(msSec);
                        if (msSec === 30) {
                          showMilestone('섹터 02 · 앰버 용광로', 'sector');
                        } else if (msSec === 60) {
                          showMilestone('60초 생존 · 고전압 발전소', 'sector');
                        } else if (msSec === 90) {
                          showMilestone('90초 돌파 · 코어 심층부', 'sector');
                        } else {
                          showMilestone(`${msSec}초 돌파`, 'milestone');
                          sound.playMilestone(msSec);
                          renderer.triggerMilestonePulse(DESIGN_TOKENS.playerEnergy);
                        }
                      }
                    }

                    if (
                      !pbBrokenLiveRef.current &&
                      runBaselineBestRef.current > 0 &&
                      stepOut.frame.worldElapsedMs > runBaselineBestRef.current
                    ) {
                      pbBrokenLiveRef.current = true;
                      showMilestone('최고 기록 돌파!', 'pb');
                      sound.playPbBreak();
                      renderer.triggerMilestonePulse(DESIGN_TOKENS.bestGold);
                    }
                  }

                  let triggeredHitstop = false;
                  if (stepOut.events.length > 0) {
                    sound.handleSimEvents(stepOut.events);
                    renderer.ingestEvents(
                      stepOut.events,
                      stepOut.frame,
                      curSettings,
                      curProfile.selectedSkins[stepOut.frame.player.chassis] ?? 'default',
                    );

                    if (stepOut.events.some((e) => e.type === 'barrier_break')) {
                      hitstopRemainingRef.current = 0.055;
                      input.pulseHaptic('barrier');
                      triggeredHitstop = true;
                    }
                  }

                  sound.updateWorldState(
                    stepOut.frame.sector,
                    stepOut.frame.worldSeconds,
                    stepOut.frame.chronoActive,
                  );

                  if (stepOut.summary) {
                    const replay = sess.getReplayRecord();
                    input.setGameplayEnabled(false);
                    commitRunOnce(runId, stepOut.summary, replay);

                    if (stepOut.summary.outcome === 'hit') {
                      sound.stopRun(true);
                      input.pulseHaptic('death');
                      deathSeqRef.current = { elapsed: 0 };
                      setHudFrame(stepOut.frame);
                      setView('dying');
                    } else {
                      sound.stopRun(false);
                      setHudFrame(stepOut.frame);
                      setView('result');
                    }
                    accumulator = 0;
                    break;
                  }

                  if (triggeredHitstop) {
                    break;
                  }
                }
              }

              const frame = sess.getFrame();
              hudSyncCounter++;
              if (hudSyncCounter % 2 === 0) {
                setHudFrame(frame);
              }
              renderer.stepVisualTimers(dt, frame.sector);
              renderer.render({
                frame,
                interpAlpha: hitstopRemainingRef.current > 0 ? 1 : accumulator / TICK_SECONDS,
                settings: curSettings,
                skinId: curProfile.selectedSkins[frame.player.chassis] ?? 'default',
                showBeacons: shouldShowBeacons(frame),
                pointerOverlay: input.getPointerOverlay(),
                ghostTrail: ghostTrailRef.current,
              });
            } else if (currentView === 'paused' && sessionRef.current) {
              accumulator = 0;
              const frame = sessionRef.current.getFrame();
              renderer.render({
                frame,
                interpAlpha: 1,
                settings: curSettings,
                skinId: curProfile.selectedSkins[frame.player.chassis] ?? 'default',
                showBeacons: shouldShowBeacons(frame),
                ghostTrail: ghostTrailRef.current,
              });
            } else if (currentView === 'dying' && sessionRef.current && deathSeqRef.current) {
              deathSeqRef.current.elapsed += dt;
              const el = deathSeqRef.current.elapsed;
              const frame = sessionRef.current.getFrame();
              if (el > 0.06) {
                renderer.stepVisualTimers(dt * 0.5, frame.sector);
              }
              renderer.render({
                frame,
                interpAlpha: 1,
                settings: curSettings,
                skinId: curProfile.selectedSkins[frame.player.chassis] ?? 'default',
                showBeacons: false,
                deathFocusStrength: Math.min(1, el / 0.14),
                ghostTrail: ghostTrailRef.current,
              });
              if (el >= 0.42) {
                deathSeqRef.current = null;
                setView('result');
              }
            } else if (currentView === 'result' && sessionRef.current) {
              const frame = sessionRef.current.getFrame();
              renderer.stepVisualTimers(dt * 0.35, frame.sector);
              renderer.render({
                frame,
                interpAlpha: 1,
                settings: curSettings,
                skinId: curProfile.selectedSkins[frame.player.chassis] ?? 'default',
                showBeacons: false,
                deathFocusStrength: frame.outcome === 'hit' ? 0.92 : 0,
              });
            }
          } catch (loopErr) {
            setInitError(
              loopErr instanceof Error ? loopErr.message : '렌더링 루프 오류가 발생했습니다.',
            );
            return;
          }

          raf = requestAnimationFrame(tickLoop);
        };

        raf = requestAnimationFrame(tickLoop);
      })
      .catch((err) => {
        if (!disposed) {
          setInitError(
            err instanceof Error
              ? `그래픽 렌더러 초기화 실패: ${err.message}`
              : 'WebGL 그래픽 렌더러를 초기화할 수 없습니다.',
          );
        }
      });

    return () => {
      disposed = true;
      clearTimeout(milestoneTimerRef.current);
      lifecycleAbort.abort();
      cancelAnimationFrame(raf);
      input.detach();
      renderer.destroy();
      sound.dispose();
    };
  }, [commitRunOnce, shouldShowBeacons, showMilestone, startActivePlaying]);

  useEffect(() => {
    if (view !== 'blackbox' || !review || !rendererRef.current) return;
    const frame = review.player.frameAtTick(blackboxTick);
    setHudFrame(frame);
    const isLethalEnd =
      review.record.expectedOutcome === 'hit' && blackboxTick >= review.player.totalTicks;
    rendererRef.current.render({
      frame,
      interpAlpha: 1,
      settings,
      skinId: profile.selectedSkins[frame.player.chassis] ?? 'default',
      showBeacons: blackboxShowBeacons,
      deathFocusStrength: isLethalEnd ? 1 : 0,
      showBlackboxVectors: blackboxShowVectors,
      snapEffects: true,
    });
  }, [
    view,
    review,
    blackboxTick,
    blackboxShowBeacons,
    blackboxShowVectors,
    settings,
    profile.selectedSkins,
  ]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (modal) {
        if (e.code === 'Escape') {
          e.preventDefault();
          setModal(null);
        }
        return;
      }
      if (view === 'dying' && deathSeqRef.current && deathSeqRef.current.elapsed >= 0.12) {
        if (e.code === 'KeyR' || e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          deathSeqRef.current = null;
          prepareRun();
        }
      } else if (view === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'BUTTON' && tag !== 'INPUT') {
          e.preventDefault();
          drillTargetRef.current = null;
          prepareRun({
            mode: profileRef.current.selectedMode,
            chassis: profileRef.current.selectedChassis,
          });
        }
      } else if (view === 'paused') {
        if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          resumePausedRun();
        } else if (e.code === 'KeyR') {
          e.preventDefault();
          prepareRun();
        }
      } else if ((view === 'ready' || view === 'playing') && e.code === 'Escape') {
        e.preventDefault();
        if (view === 'playing' && sessionRef.current) {
          pauseActiveRun();
        } else {
          goToTitle();
        }
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [goToTitle, modal, pauseActiveRun, prepareRun, resumePausedRun, view]);

  const displayMode: GameMode =
    view === 'blackbox' && review
      ? review.record.mode
      : view !== 'title' && sessionRef.current
        ? sessionRef.current.config.mode
        : profile.selectedMode;

  const displayChassisId: ChassisId =
    view === 'blackbox' && review
      ? review.record.chassis
      : view !== 'title' && sessionRef.current
        ? sessionRef.current.config.chassis
        : profile.selectedChassis;

  const displayChassisSpec = useMemo(() => getChassisSpec(displayChassisId), [displayChassisId]);
  const selectedChassisSpec = useMemo(
    () => getChassisSpec(profile.selectedChassis),
    [profile.selectedChassis],
  );

  const todayKey = getTodayKey();
  const currentModeBestMs = useMemo(() => {
    if (displayMode === 'pure') return profile.bestPureMs;
    if (displayMode === 'daily') return profile.bestDailyMs[todayKey] ?? 0;
    return profile.bestByChassis[displayChassisId] ?? 0;
  }, [displayChassisId, displayMode, profile, todayKey]);

  const titleModeBestMs = useMemo(() => {
    if (profile.selectedMode === 'pure') return profile.bestPureMs;
    if (profile.selectedMode === 'daily') return profile.bestDailyMs[todayKey] ?? 0;
    return profile.bestByChassis[profile.selectedChassis] ?? 0;
  }, [profile, todayKey]);

  const sectorInfo = SECTOR_THEMES[Math.max(0, Math.min(3, (hudFrame?.sector ?? 1) - 1))];
  const pbRatio =
    currentModeBestMs > 0 && hudFrame
      ? Math.min(1, hudFrame.worldElapsedMs / currentModeBestMs)
      : 0;
  const isApproachingPb =
    displayMode !== 'drill' &&
    rewindOriginTickRef.current === null &&
    currentModeBestMs > 0 &&
    hudFrame !== null &&
    hudFrame.worldElapsedMs < currentModeBestMs &&
    currentModeBestMs - hudFrame.worldElapsedMs <= 2000;
  const isBeatingPb =
    displayMode !== 'drill' &&
    rewindOriginTickRef.current === null &&
    currentModeBestMs > 0 &&
    hudFrame !== null &&
    hudFrame.worldElapsedMs > currentModeBestMs;

  const isPureSession = displayMode === 'pure';

  // 기체 능력 간결 상태 문자열 (HUD 밀착 표시용)
  const compactPassiveStatus = useMemo(() => {
    if (isPureSession) return '표준 판정';
    const p = hudFrame?.player;
    if (!p) return displayChassisSpec.passiveNameKo;
    if (p.chassis === 'vanguard') {
      if (p.barriers > 0) return '배리어 대기 중';
      const rem = p.passiveCooldownRemaining ?? p.skillCooldownRemaining;
      return rem > 0 ? `배리어 충전 ${(rem / 100).toFixed(1)}초` : '배리어 준비';
    }
    if (p.chassis === 'phantom') {
      if ((p.phaseFlashTicks ?? 0) > 0) return '위상 관통!';
      if (p.phaseCloakReady) return '에너지 관통 준비';
      const rem = p.passiveCooldownRemaining ?? p.skillCooldownRemaining;
      return `관통 충전 ${(rem / 100).toFixed(1)}초`;
    }
    if (p.chassis === 'oracle') {
      const rem = p.passiveCooldownRemaining ?? p.skillCooldownRemaining;
      if (hudFrame?.chronoActive) return '시간 감속 0.5×';
      return rem > 0 ? `감속 충전 ${(rem / 100).toFixed(1)}초` : '자동 감속 준비';
    }
    if (p.chassis === 'bulwark') {
      const drones = p.interceptorCharges ?? (p.wardActive ? 1 : 0);
      if ((p.floorGraceTicks ?? 0) > 0) return '바닥 탈출 유예!';
      return `장갑 ${p.barriers}/${p.maxBarriers} · 위성 ${drones}기`;
    }
    if ((p.passiveActiveTicks ?? p.skillActiveTicks) > 0) {
      return '무적 돌파 중!';
    }
    return `프리즘 ${p.prismCharges}/${p.prismMaxCharges || 3}`;
  }, [displayChassisSpec.passiveNameKo, hudFrame, isPureSession]);

  const readyPromptText =
    activeDevice === 'touch'
      ? '화면을 한 손가락으로 드래그해 이동하세요'
      : activeDevice === 'gamepad'
        ? '왼쪽 스틱으로 이동하세요'
        : '방향키 · WASD · 마우스 드래그로 움직여 시작하세요';

  const discoveredTrapCount = useMemo(
    () => Object.values(profile.codex).filter((c) => c.encounters > 0).length,
    [profile.codex],
  );

  const isGameplayHudVisible =
    view === 'ready' || view === 'playing' || view === 'paused' || view === 'dying';

  // 경기장 실제 스크린 좌표를 CSS 변수로 바인딩 -> 1050x2076 세로형에서도 HUD가 경기장에 밀착!
  const isPortraitLayout = arenaRect ? arenaRect.viewW < arenaRect.viewH * 0.82 : false;
  const isShortLandscape = arenaRect ? arenaRect.viewH < 500 : false;
  const viewportStyle = useMemo(() => {
    if (!arenaRect) return undefined;
    return {
      '--arena-left': `${Math.round(arenaRect.left)}px`,
      '--arena-top': `${Math.round(arenaRect.top)}px`,
      '--arena-width': `${Math.round(arenaRect.width)}px`,
      '--arena-height': `${Math.round(arenaRect.height)}px`,
      '--frame-left': `${Math.round(arenaRect.frameLeft)}px`,
      '--frame-top': `${Math.round(arenaRect.frameTop)}px`,
      '--frame-width': `${Math.round(arenaRect.frameWidth)}px`,
      '--frame-height': `${Math.round(arenaRect.frameHeight)}px`,
      '--frame-bottom-y': `${Math.round(arenaRect.frameTop + arenaRect.frameHeight)}px`,
      '--frame-right-x': `${Math.round(arenaRect.frameLeft + arenaRect.frameWidth)}px`,
    } as React.CSSProperties;
  }, [arenaRect]);

  return (
    <main
      className={`breach-viewport ${isPortraitLayout ? 'is-portrait' : 'is-landscape'} ${
        isShortLandscape ? 'is-short-landscape' : ''
      }`}
      style={viewportStyle}
      data-combat={view === 'playing' ? 'true' : undefined}
      data-view={view}
    >
      {/* 전체 화면 WebGL 2.5D 기계식 격리 챔버 */}
      <div className="canvas-stage" ref={canvasHostRef} />

      {initError && (
        <div className="result-overlay">
          <div className="result-panel">
            <h3 style={{ margin: '0 0 6px' }}>그래픽 모듈 오류</h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: 0 }}>{initError}</p>
            <button
              type="button"
              className="cta-primary"
              onClick={() => window.location.reload()}
            >
              새로고침
            </button>
          </div>
        </div>
      )}

      {noticeBanner && (
        <div className="photo-banner" role="status">
          <span>{noticeBanner}</span>
          <button
            type="button"
            className="metal-btn compact"
            onClick={() => setNoticeBanner(null)}
          >
            닫기
          </button>
        </div>
      )}

      {/* 경기장 밀착형 미니멀 인게임 HUD (요청서 4.6절) */}
      {isGameplayHudVisible && hudFrame && (
        <div className="arena-hud-shell" aria-label="전투 정보">
          {/* 경기장 상단 밀착 바: 좌(기체 상태) / 중앙(생존 시간 + 최고 기록) / 우(현재 함정 + 일시정지) */}
          <header className="arena-top-bar">
            <div className="hud-ship-strip">
              <img
                src={shipSpriteUrl(displayChassisSpec.id)}
                alt=""
                className="hud-ship-thumb"
              />
              <div className="hud-ship-info">
                <div className="hud-ship-line">
                  <strong>{displayChassisSpec.nameKo}</strong>
                  {!isPureSession && displayChassisSpec.maxBarriers > 0 && (
                    <span className="hud-shield-pips" aria-label={`장갑 ${hudFrame.player.barriers}칸`}>
                      {Array.from({ length: displayChassisSpec.maxBarriers }, (_, idx) => (
                        <i
                          key={idx}
                          className={hudFrame.player.barriers > idx ? 'is-full' : ''}
                        />
                      ))}
                    </span>
                  )}
                  {!isPureSession && displayChassisSpec.id === 'nova' && (
                    <span className="hud-prism-pips" aria-label={`프리즘 충전 ${hudFrame.player.prismCharges}칸`}>
                      {[0, 1, 2].map((idx) => (
                        <i
                          key={idx}
                          className={
                            (hudFrame.player.passiveActiveTicks ?? 0) > 0
                              ? 'is-overdrive'
                              : hudFrame.player.prismCharges > idx
                                ? 'is-full'
                                : ''
                          }
                        />
                      ))}
                    </span>
                  )}
                </div>
                <span className="hud-ship-sub">{compactPassiveStatus}</span>
              </div>
            </div>

            {/* 중앙 생존 시간 (Super Hexagon 영감 — 가장 선명한 고정폭 숫자 + 작은 최고 기록) */}
            <div
              className={`hud-clock-cluster ${isApproachingPb ? 'is-approaching-pb' : ''} ${
                isBeatingPb ? 'is-beating-pb' : ''
              }`}
            >
              <time className="hud-main-clock display-num">
                {formatTimeMs(hudFrame.worldElapsedMs)}
              </time>
              {displayMode !== 'drill' && currentModeBestMs > 0 && (
                <div className="hud-pb-inline">
                  <span className="hud-pb-label mono-time">
                    최고 {formatTimeMs(currentModeBestMs)}
                  </span>
                  <div className="pb-progress-rail">
                    <div
                      className={`pb-progress-fill ${isBeatingPb ? 'is-beaten' : ''}`}
                      style={{ width: `${Math.round(pbRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 우측: 현재 함정 & 섹터 + 일시정지 */}
            <div className="hud-right-strip">
              <div className="hud-trap-chip">
                <span className="hud-sector-name" style={{ color: sectorInfo.accentCss }}>
                  {sectorInfo.shortNameKo}
                </span>
                <strong>
                  {hudFrame.activeTrapNumber
                    ? `#${hudFrame.activeTrapNumber} ${hudFrame.activeTrapNameKo}`
                    : '가동 대기'}
                </strong>
              </div>
              {view === 'playing' && (
                <button
                  type="button"
                  className="metal-btn compact hud-pause-btn"
                  data-ui-interactive="true"
                  onClick={pauseActiveRun}
                  aria-label="일시정지"
                >
                  일시정지
                </button>
              )}
            </div>
          </header>

          {/* 상태 배지 & 10·20·30·60초 마일스톤 / 최고 기록 돌파 펄스 (경기장 상단 인접) */}
          <div className="hud-status-strip">
            {milestoneBanner && (
              <span key={milestoneBanner.id} className={`hud-milestone-badge tone-${milestoneBanner.tone}`}>
                {milestoneBanner.label}
              </span>
            )}
            {hudFrame.chronoActive && <span className="hud-pill is-chrono">시간 감속 0.5×</span>}
            {rewindOriginTickRef.current !== null && (
              <span className="hud-pill is-practice">사망 1초 전 재조종 연습</span>
            )}
            {displayMode === 'drill' && (
              <span className="hud-pill">
                단독 훈련 · #{hudFrame.activeTrapNumber} {hudFrame.activeTrapNameKo}
              </span>
            )}
            {hudFrame.grazeCount > 0 && (
              <span className="hud-pill is-graze">근접 회피 {hudFrame.grazeCount}</span>
            )}
          </div>

          {/* 경기장 하단 밀착 안내: ready 상태에서만 표시, 플레이 시작 시 자동 숨김 */}
          {view === 'ready' && (
            <div className="ready-prompt-dock">
              <p>{readyPromptText}</p>
            </div>
          )}
        </div>
      )}

      {/* 일시정지 오버레이 */}
      {view === 'paused' && (
        <div className="result-overlay">
          <div className="result-panel pause-panel">
            <div className="result-header-line">
              <span className="status-kicker">전투 일시정지</span>
              <span className="result-sector-badge">{sectorInfo.shortNameKo}</span>
            </div>
            <h3 className="pause-title">일시정지</h3>
            <div className="result-cta-stack">
              <button type="button" className="cta-primary result-main-btn" onClick={resumePausedRun}>
                <span>계속하기</span>
                <kbd>Space</kbd>
              </button>
              <button type="button" className="metal-btn" onClick={() => prepareRun()}>
                <kbd>R</kbd> 처음부터 다시 시작
              </button>
              <button
                type="button"
                className="metal-btn"
                onClick={() => {
                  soundRef.current?.playUiConfirm();
                  setModal('settings');
                }}
              >
                환경 설정
              </button>
              <button type="button" className="metal-btn" onClick={goToTitle}>
                메인 화면으로
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2026 비비드 네온-키네틱 AAA 타이틀 화면 — 상단 글로벌 게임 헤더 / 좌측 3단계 직관적 커맨드 / 우측 실시간 3D 격리실 */}
      {view === 'title' && modal !== 'hangar' && (
        <section
          className="title-overlay"
          aria-label="타이틀 화면"
          style={{ '--active-chassis': selectedChassisSpec.accentHex } as React.CSSProperties}
        >
          {/* 데스크톱: 상단 비비드 글로벌 게임 헤더 */}
          {!isPortraitLayout && !isShortLandscape && (
            <header className="title-topbar" data-ui-interactive="true">
              <div className="topbar-left">
                <span className="topbar-mark" aria-hidden="true">
                  <i className="topbar-mark-slit" />
                </span>
                <span className="topbar-brand">틈</span>
                <span className="topbar-code display-num">BREACH</span>
              </div>

              <nav className="topbar-nav" aria-label="주요 메뉴">
                <button type="button" className="topbar-nav-item is-active" aria-current="page">
                  출격 로비
                </button>
                <button
                  type="button"
                  className="topbar-nav-item"
                  onClick={() => {
                    soundRef.current?.playUiConfirm();
                    setModal('hangar');
                  }}
                >
                  기체 격납고
                </button>
                <button
                  type="button"
                  className="topbar-nav-item"
                  onClick={() => {
                    soundRef.current?.playUiConfirm();
                    setCodexFocusKind(null);
                    setModal('codex');
                  }}
                >
                  <span>함정 도감</span>
                  <span className="topbar-count display-num">{discoveredTrapCount}/62</span>
                </button>
                <button
                  type="button"
                  className="topbar-nav-item"
                  onClick={() => {
                    soundRef.current?.playUiConfirm();
                    setModal('leaderboard');
                  }}
                >
                  <span>순위 · 업적</span>
                  <span className="topbar-count display-num">
                    {profile.unlockedAchievements.length}/{ACHIEVEMENTS.length}
                  </span>
                </button>
              </nav>

              <div className="topbar-right">
                <div className="topbar-best" title="현재 모드 최고 생존 기록">
                  <span className="topbar-best-label">BEST</span>
                  <strong className="display-num">
                    {titleModeBestMs > 0 ? formatTimeMs(titleModeBestMs) : '00:00.00'}
                  </strong>
                </div>

                <button
                  type="button"
                  className={`topbar-icon-btn ${settings.muted ? 'is-muted' : ''}`}
                  aria-label={settings.muted ? '소리 켜기' : '소리 끄기'}
                  title={settings.muted ? '소리 켜기' : '소리 끄기'}
                  onClick={() => {
                    soundRef.current?.playUiConfirm();
                    updateSettings({ muted: !settings.muted });
                  }}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M3 7.5H6.5L11 4V16L6.5 12.5H3V7.5Z" fill="currentColor" />
                    {settings.muted ? (
                      <path
                        d="M14 7.5L18 12.5M18 7.5L14 12.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                      />
                    ) : (
                      <path
                        d="M14 7.2C15.1 8 15.7 9 15.7 10C15.7 11 15.1 12 14 12.8"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        fill="none"
                      />
                    )}
                  </svg>
                </button>

                <button
                  type="button"
                  className="topbar-settings-btn"
                  onClick={() => {
                    soundRef.current?.playUiConfirm();
                    setModal('settings');
                  }}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <circle cx="10" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.6" fill="none" />
                    <path
                      d="M10 2.5V4.8M10 15.2V17.5M2.5 10H4.8M15.2 10H17.5M4.7 4.7L6.3 6.3M13.7 13.7L15.3 15.3M15.3 4.7L13.7 6.3M6.3 13.7L4.7 15.3"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>환경 설정</span>
                </button>
              </div>
            </header>
          )}

          {/* 좌측 비비드 AAA 커맨드 존 (나노바나나3 신형 로고 -> 45도 챔퍼 모드 -> 컬러 기체 로스터 -> 핫 크림슨 출격 버튼!) */}
          <div className="title-hero-column" data-ui-interactive="true">
            <div className="title-brand-block">
              <TeumLogo hero={!isPortraitLayout && !isShortLandscape} compact={isShortLandscape} />
              {isPortraitLayout && (
                <div className="portrait-top-utils">
                  <button
                    type="button"
                    className={`util-icon-btn ${settings.muted ? 'is-muted' : ''}`}
                    aria-label={settings.muted ? '소리 켜기' : '소리 끄기'}
                    onClick={() => {
                      soundRef.current?.playUiConfirm();
                      updateSettings({ muted: !settings.muted });
                    }}
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M3 7.5H6.5L11 4V16L6.5 12.5H3V7.5Z" fill="currentColor" />
                      {settings.muted ? (
                        <path
                          d="M14 7.5L18 12.5M18 7.5L14 12.5"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                        />
                      ) : (
                        <path
                          d="M14 7.2C15.1 8 15.7 9 15.7 10C15.7 11 15.1 12 14 12.8"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          fill="none"
                        />
                      )}
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="util-icon-btn"
                    aria-label="환경 설정"
                    onClick={() => {
                      soundRef.current?.playUiConfirm();
                      setModal('settings');
                    }}
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <circle cx="10" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.6" fill="none" />
                      <path
                        d="M10 2.5V4.8M10 15.2V17.5M2.5 10H4.8M15.2 10H17.5M4.7 4.7L6.3 6.3M13.7 13.7L15.3 15.3M15.3 4.7L13.7 6.3M6.3 13.7L4.7 15.3"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            <div className="title-command-dock">
              {/* 1단계: 45도 컷팅 비비드 모드 탭 (+ 세로/모바일 최고 기록) */}
              <div className="modern-mode-row">
                <div className="modern-mode-bar" role="tablist" aria-label="게임 모드">
                  {(
                    [
                      ['tactical', '택티컬'],
                      ['pure', '퓨어 클래식'],
                      ['daily', '오늘의 시드'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      aria-selected={profile.selectedMode === m}
                      className={`modern-mode-pill ${profile.selectedMode === m ? 'is-active' : ''}`}
                      onClick={() => {
                        soundRef.current?.playUiConfirm();
                        const next = { ...profile, selectedMode: m };
                        profileRef.current = next;
                        attractNeedsResetRef.current = true;
                        setProfile(next);
                        saveProfile(next);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {(isPortraitLayout || isShortLandscape) && (
                  <div className="title-best-block">
                    <span>BEST</span>
                    <strong className="display-num">
                      {titleModeBestMs > 0 ? formatTimeMs(titleModeBestMs) : '00:00.00'}
                    </strong>
                  </div>
                )}
              </div>

              {/* 2단계: 기체 고유 컬러로 빛나는 오픈 쇼케이스 + 5종 히어로 로스터 */}
              <div className="modern-ship-panel">
                {!isPortraitLayout && !isShortLandscape && (
                  <div className="ship-panel-head">
                    <div
                      className="ship-panel-avatar"
                      style={{ '--ship-color': selectedChassisSpec.accentHex } as React.CSSProperties}
                    >
                      <img src={shipSpriteUrl(selectedChassisSpec.id)} alt="" />
                    </div>
                    <div className="ship-panel-info">
                      <div className="ship-panel-title-row">
                        <strong>{selectedChassisSpec.nameKo}</strong>
                        <span
                          className="ship-role-chip"
                          style={{ '--ship-color': selectedChassisSpec.accentHex } as React.CSSProperties}
                        >
                          {profile.selectedMode === 'pure'
                            ? '표준 판정'
                            : QUICK_SHIP_BADGE_KO[selectedChassisSpec.id]}
                        </span>
                      </div>
                      <p className="ship-panel-desc">
                        {profile.selectedMode === 'pure'
                          ? '원작 동일 표준 판정(4.0px)으로 순수 회피 실력을 겨룹니다.'
                          : `${selectedChassisSpec.activeNameKo} — ${selectedChassisSpec.activeDescKo}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="ship-detail-link"
                      onClick={() => {
                        soundRef.current?.playUiConfirm();
                        setModal('hangar');
                      }}
                    >
                      격납고 →
                    </button>
                  </div>
                )}

                <div className="modern-ship-strip" role="radiogroup" aria-label="기체 선택">
                  {CHASSIS_LIST.map((ch) => {
                    const active = ch.id === profile.selectedChassis;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`modern-ship-chip ${active ? 'is-active' : ''}`}
                        style={{ '--ship-color': ch.accentHex } as React.CSSProperties}
                        onClick={() => {
                          soundRef.current?.playUiConfirm();
                          const next = { ...profile, selectedChassis: ch.id };
                          profileRef.current = next;
                          attractNeedsResetRef.current = true;
                          setProfile(next);
                          saveProfile(next);
                        }}
                      >
                        <img src={shipSpriteUrl(ch.id)} alt="" className="modern-ship-thumb" />
                        <span>{ch.nameKo}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3단계: 비비드 핫 크림슨-코랄 45도 컷팅 AAA 출격 버튼 (VALORANT / Cyberpunk 스타일!) */}
              <button
                type="button"
                className="modern-play-cta"
                onClick={() => {
                  soundRef.current?.playUiConfirm();
                  drillTargetRef.current = null;
                  prepareRun({ mode: profile.selectedMode, chassis: profile.selectedChassis });
                }}
              >
                <span className="play-cta-slash" aria-hidden="true" />
                <span className="play-cta-copy">
                  <strong>출격 개시</strong>
                  <small>
                    {selectedChassisSpec.nameKo} ·{' '}
                    {profile.selectedMode === 'pure'
                      ? '퓨어 클래식'
                      : profile.selectedMode === 'daily'
                        ? '오늘의 시드'
                        : '택티컬'}
                  </small>
                </span>
                <span className="play-cta-cue">
                  <kbd>ENTER</kbd>
                  <svg viewBox="0 0 22 18" aria-hidden="true">
                    <path
                      d="M3 2.5L10 9L3 15.5M12 2.5L19 9L12 15.5"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="square"
                      fill="none"
                    />
                  </svg>
                </span>
              </button>

              {/* 세로형/모바일 전용 하단 3대 메뉴 네비게이션 */}
              {(isPortraitLayout || isShortLandscape) && (
                <nav className="portrait-bottom-nav" aria-label="보조 메뉴">
                  <button
                    type="button"
                    className="portrait-nav-btn"
                    onClick={() => {
                      soundRef.current?.playUiConfirm();
                      setModal('hangar');
                    }}
                  >
                    기체 격납고
                  </button>
                  <button
                    type="button"
                    className="portrait-nav-btn"
                    onClick={() => {
                      soundRef.current?.playUiConfirm();
                      setCodexFocusKind(null);
                      setModal('codex');
                    }}
                  >
                    함정 도감
                  </button>
                  <button
                    type="button"
                    className="portrait-nav-btn"
                    onClick={() => {
                      soundRef.current?.playUiConfirm();
                      setModal('leaderboard');
                    }}
                  >
                    순위 · 업적
                  </button>
                </nav>
              )}
            </div>
          </div>

          {/* 우측 하단 1줄 실시간 시연 배지 */}
          {!isPortraitLayout && !isShortLandscape && (
            <div className="title-live-caption" aria-hidden="true">
              <span className="live-dot" />
              <span>
                LIVE · {selectedChassisSpec.nameKo}
                {hudFrame?.activeTrapNameKo ? ` vs ${hudFrame.activeTrapNameKo}` : ''}
              </span>
            </div>
          )}
        </section>
      )}

      {/* 사망 / 결과 오버레이 */}
      {view === 'result' && lastSummary && (
        <ResultOverlay
          summary={lastSummary}
          profile={profile}
          killerEntry={
            lastSummary.killerKind ? getTrapCatalogEntry(lastSummary.killerKind) : undefined
          }
          isNewPb={isNewPb}
          newlyUnlocked={newlyUnlocked}
          canRewind={Boolean(lastReplay && lastSummary.outcome === 'hit')}
          canBlackbox={Boolean(lastReplay)}
          formatTimeMs={formatTimeMs}
          onRetry={() => {
            soundRef.current?.playUiConfirm();
            if (lastSummary.mode === 'drill' && lastSummary.drillKind) {
              prepareRun({
                mode: 'drill',
                chassis: lastSummary.chassis,
                drillKind: lastSummary.drillKind,
                startSeconds: lastSummary.startSeconds,
              });
            } else {
              drillTargetRef.current = null;
              prepareRun({ mode: profile.selectedMode, chassis: profile.selectedChassis });
            }
          }}
          onRewindTakeover={() => {
            soundRef.current?.playUiConfirm();
            handleRewindTakeover();
          }}
          onOpenBlackbox={() => {
            soundRef.current?.playUiConfirm();
            openBlackbox(undefined, 'result');
          }}
          onDrillKiller={(kind) => {
            soundRef.current?.playUiConfirm();
            prepareRun({ mode: 'drill', drillKind: kind, startSeconds: 0 });
          }}
          onNextDrillTrap={
            lastSummary.mode === 'drill' && lastSummary.drillKind
              ? () => {
                  const idx = TRAP_CATALOG.findIndex((t) => t.kind === lastSummary.drillKind);
                  const nextTrap = TRAP_CATALOG[(idx + 1) % TRAP_CATALOG.length];
                  prepareRun({
                    mode: 'drill',
                    chassis: lastSummary.chassis,
                    drillKind: nextTrap.kind,
                    startSeconds: lastSummary.startSeconds,
                  });
                }
              : undefined
          }
          onBackToTitle={() => {
            soundRef.current?.playUiConfirm();
            goToTitle();
          }}
        />
      )}

      {/* 블랙박스 다시보기 오버레이 */}
      {view === 'blackbox' && review && hudFrame && (
        <BlackboxOverlay
          totalTicks={review.player.totalTicks}
          initialStartTick={blackboxStartTick}
          currentTick={blackboxTick}
          currentFrame={hudFrame}
          terminalOutcome={review.record.expectedOutcome}
          returnLabel={
            review.returnTo === 'leaderboard'
              ? '순위표로 [Esc]'
              : review.returnTo === 'title'
                ? '메인으로 [Esc]'
                : '결과로 [Esc]'
          }
          showBeacons={blackboxShowBeacons}
          showVectors={blackboxShowVectors}
          formatTimeMs={formatTimeMs}
          onSeekTick={handleSeekBlackboxTick}
          onToggleBeacons={() => setBlackboxShowBeacons((b) => !b)}
          onToggleVectors={() => setBlackboxShowVectors((v) => !v)}
          onTakeoverHere={(tick) => {
            soundRef.current?.playUiConfirm();
            handleRewindTakeover(tick);
          }}
          onRetryNewRun={() => {
            soundRef.current?.playUiConfirm();
            prepareRun({
              mode: review.record.mode,
              chassis: review.record.chassis,
              drillKind: review.record.drillKind,
              startSeconds: review.record.startSeconds,
            });
          }}
          onClose={closeBlackbox}
        />
      )}

      {/* 모달 */}
      {modal === 'hangar' && (
        <HangarModal
          chassisList={CHASSIS_LIST}
          profile={profile}
          formatTimeMs={formatTimeMs}
          onSelectChassis={(id) => {
            soundRef.current?.playUiConfirm();
            const next = { ...profile, selectedChassis: id };
            profileRef.current = next;
            attractNeedsResetRef.current = true;
            setProfile(next);
            saveProfile(next);
          }}
          onSelectSkin={(chId, skinId) => {
            soundRef.current?.playUiConfirm();
            const next = {
              ...profile,
              selectedSkins: { ...profile.selectedSkins, [chId]: skinId },
            };
            profileRef.current = next;
            setProfile(next);
            saveProfile(next);
          }}
          onLaunch={() => {
            soundRef.current?.playUiConfirm();
            drillTargetRef.current = null;
            prepareRun({ mode: profile.selectedMode, chassis: profile.selectedChassis });
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'codex' && (
        <CodexModal
          catalog={TRAP_CATALOG}
          profile={profile}
          initialKind={codexFocusKind}
          onStartDrill={(kind, sec) => {
            soundRef.current?.playUiConfirm();
            prepareRun({ mode: 'drill', drillKind: kind, startSeconds: sec });
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'leaderboard' && (
        <LeaderboardModal
          chassisList={CHASSIS_LIST}
          profile={profile}
          formatTimeMs={formatTimeMs}
          onUpdateNickname={(nick) => {
            soundRef.current?.playUiConfirm();
            const next = { ...profile, nickname: nick };
            profileRef.current = next;
            setProfile(next);
            saveProfile(next);
          }}
          onWatchBestReplay={(bestRec) => {
            soundRef.current?.playUiConfirm();
            openBlackbox(bestRec, 'leaderboard');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={updateSettings}
          onTestAudio={(kind) => {
            soundRef.current?.unlock();
            if (kind === 'ui') soundRef.current?.playUiConfirm();
            else if (kind === 'milestone') soundRef.current?.playMilestone(10);
            else soundRef.current?.playPbBreak();
          }}
          onClose={() => setModal(null)}
        />
      )}

      {!settings.photosensitivityAck && (
        <div className="photo-banner" role="region" aria-label="광과민성 보호 안내">
          <span>
            고대비 번쩍임 효과가 포함되어 있습니다. 설정에서 섬광과 화면 흔들림을 줄이거나 끌 수 있습니다.
          </span>
          <button
            type="button"
            className="metal-btn compact"
            onClick={() => updateSettings({ photosensitivityAck: true })}
          >
            확인
          </button>
        </div>
      )}
    </main>
  );
};
