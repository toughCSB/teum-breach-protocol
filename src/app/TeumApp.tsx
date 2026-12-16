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
  const [heroSwipeDir, setHeroSwipeDir] = useState<'left' | 'right' | 'none'>('none');
  const heroSwipeRef = useRef<{ x: number; y: number; active: boolean; suppressClickUntil: number }>({
    x: 0,
    y: 0,
    active: false,
    suppressClickUntil: 0,
  });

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

  useEffect(() => {
    const spec = getChassisSpec(profile.selectedChassis);
    rendererRef.current?.setTitleChassisColor(spec.accentHex);
  }, [profile.selectedChassis]);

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
      const fromTitle = viewRef.current === 'title';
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
      if (fromTitle) {
        rendererRef.current?.triggerLaunchTransition();
      }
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
        renderer.setTitleChassisColor(getChassisSpec(profileRef.current.selectedChassis).accentHex);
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
              if (modalRef.current === 'hangar') {
                // 기체 격납고 분할 화면: 선택한 기체의 고유 자동 능력을 실시간 100Hz 시연!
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
              } else if (modalRef.current !== null) {
                accumulator = 0;
              } else {
                // V12 모바일-퍼스트 타이틀 로비: 무거운 AI 시뮬레이션을 멈추고 초경량 60fps 포털 백드롭만 렌더!
                accumulator = 0;
                const staticFrame = (attractSessionRef.current ?? makeAttract('showcase')).getFrame();
                renderer.stepVisualTimers(dt, 1);
                renderer.render({
                  frame: staticFrame,
                  interpAlpha: 1,
                  settings: curSettings,
                  skinId: curProfile.selectedSkins[curProfile.selectedChassis] ?? 'default',
                  showBeacons: false,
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

  const selectChassis = useCallback(
    (nextId: ChassisId, swipeDir: 'left' | 'right' | 'none' = 'none') => {
      soundRef.current?.unlock();
      soundRef.current?.playUiConfirm();
      setHeroSwipeDir(swipeDir);
      const next = { ...profileRef.current, selectedChassis: nextId };
      profileRef.current = next;
      attractNeedsResetRef.current = true;
      setProfile(next);
      saveProfile(next);
    },
    [],
  );

  const cycleChassis = useCallback(
    (delta: 1 | -1) => {
      const idx = CHASSIS_LIST.findIndex((c) => c.id === profileRef.current.selectedChassis);
      const safeIdx = idx >= 0 ? idx : 0;
      const nextIdx = (safeIdx + delta + CHASSIS_LIST.length) % CHASSIS_LIST.length;
      selectChassis(CHASSIS_LIST[nextIdx].id, delta > 0 ? 'left' : 'right');
    },
    [selectChassis],
  );

  // 경기장 실제 스크린 좌표를 CSS 변수로 바인딩 -> 세로형/모바일에서도 HUD가 경기장에 밀착!
  const isPortraitLayout = arenaRect ? arenaRect.viewW < arenaRect.viewH * 0.82 : false;
  const isShortLandscape = arenaRect ? arenaRect.viewH < 500 : false;

  const readyPromptText =
    activeDevice === 'touch' || isPortraitLayout
      ? '아래 영역을 한 손가락으로 드래그해 이동하세요'
      : activeDevice === 'gamepad'
        ? '왼쪽 스틱으로 이동하세요'
        : '방향키 · WASD · 마우스 드래그로 움직여 시작하세요';

  const discoveredTrapCount = useMemo(
    () => Object.values(profile.codex).filter((c) => c.encounters > 0).length,
    [profile.codex],
  );

  const isGameplayHudVisible =
    view === 'ready' || view === 'playing' || view === 'paused' || view === 'dying';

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

            {/* 중앙 생존 시간 (V11 초슬림 부유형 아케이드 타이머 + 마일스톤 숫자 팝) */}
            <div
              className={`hud-clock-cluster ${isApproachingPb ? 'is-approaching-pb' : ''} ${
                isBeatingPb ? 'is-beating-pb' : ''
              } ${milestoneBanner ? 'is-milestone-pop' : ''}`}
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

          {/* 경기장 하단 밀착 안내: ready 상태에서만 표시, 모바일에서는 엄지 컨트롤 패드 가이드 제공 */}
          {view === 'ready' && (
            <div className={`ready-prompt-dock ${isPortraitLayout ? 'is-thumb-pad' : ''}`}>
              {isPortraitLayout && <span className="thumb-pad-icon" aria-hidden="true">⇅</span>}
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

      {/* V12 모바일-퍼스트 AAA 시네마틱 메인 로비
          - 네모 격자 데모 완전 철거! 풀스크린 9:16 티타늄 에너지 포털 + 중앙 210px 히어로 기체 스와이프 쇼케이스
          - 상단: BEST + 사운드/설정 + 대형 포스터 타이틀 로고
          - 하단 엄지 존: 모드 스위처 + 대형 입체 출격 PLAY 버튼 + 네이티브 모바일 4탭 하단 네비게이션 바 */}
      {view === 'title' && modal !== 'hangar' && (
        <section
          className="mobile-lobby-overlay"
          aria-label="타이틀 화면"
          style={{ '--active-chassis': selectedChassisSpec.accentHex } as React.CSSProperties}
          onPointerDown={() => {
            soundRef.current?.unlock();
          }}
          onPointerMove={(e) => {
            if (settings.reducedMotion || e.pointerType === 'touch') return;
            const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
            const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
            rendererRef.current?.setTitlePointer(nx, ny);
          }}
        >
          <div className="mobile-lobby-shell" data-ui-interactive="true">
            {/* 1. 최상단 슬림 상태 바 (Safe Area 대응: BEST 트로피 + 사운드/설정 44px 터치 타겟) */}
            <header className="lobby-status-bar">
              <div className="lobby-best-pill" title="현재 모드 최고 생존 기록">
                <svg viewBox="0 0 20 20" aria-hidden="true" className="lobby-trophy-ic">
                  <path
                    d="M6 3H14V8.5C14 10.9 12.2 12.8 10 13C7.8 12.8 6 10.9 6 8.5V3ZM4 4.5H6V8H4.5C3.7 8 3 7.3 3 6.5V5.5C3 4.9 3.4 4.5 4 4.5ZM14 4.5H16C16.6 4.5 17 4.9 17 5.5V6.5C17 7.3 16.3 8 15.5 8H14V4.5ZM9 13H11V15.5H13.5V17H6.5V15.5H9V13Z"
                    fill="currentColor"
                  />
                </svg>
                <span className="lobby-best-tag">BEST</span>
                <strong className="display-num">
                  {titleModeBestMs > 0 ? formatTimeMs(titleModeBestMs) : '00:00.00'}
                </strong>
              </div>

              <div className="lobby-top-actions">
                <button
                  type="button"
                  className={`lobby-circle-btn ${settings.muted ? 'is-muted' : ''}`}
                  aria-label={settings.muted ? '소리 켜기' : '소리 끄기'}
                  onClick={() => {
                    soundRef.current?.unlock();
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
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    ) : (
                      <path
                        d="M14 7.2C15.1 8 15.7 9 15.7 10C15.7 11 15.1 12 14 12.8"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        fill="none"
                      />
                    )}
                  </svg>
                </button>

                <button
                  type="button"
                  className="lobby-circle-btn"
                  aria-label="환경 설정"
                  onClick={() => {
                    soundRef.current?.unlock();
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
            </header>

            {/* 2. 상단 포스터형 대형 「틈 : BREACH PROTOCOL」 타이틀 로고 */}
            <div className="lobby-title-header">
              <TeumLogo
                hero
                compact={isShortLandscape}
                reducedMotion={settings.reducedMotion || settings.flashScale === 0}
              />
            </div>

            {/* 3. 중앙 히어로 기체 3D 에너지 포털 스와이프 쇼케이스 (모바일 터치 좌우 스와이프!) */}
            <div
              className="lobby-hero-stage"
              onPointerDown={(e) => {
                heroSwipeRef.current.x = e.clientX;
                heroSwipeRef.current.y = e.clientY;
                heroSwipeRef.current.active = true;
              }}
              onPointerUp={(e) => {
                if (!heroSwipeRef.current.active) return;
                heroSwipeRef.current.active = false;
                const dx = e.clientX - heroSwipeRef.current.x;
                const dy = e.clientY - heroSwipeRef.current.y;
                if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.1) {
                  heroSwipeRef.current.suppressClickUntil = performance.now() + 260;
                  cycleChassis(dx < 0 ? 1 : -1);
                }
              }}
              onPointerCancel={() => {
                heroSwipeRef.current.active = false;
              }}
            >
              <div className="hero-carousel-row">
                <button
                  type="button"
                  className="hero-arrow-btn"
                  aria-label="이전 기체"
                  onClick={() => cycleChassis(-1)}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M12.5 4.5L7 10L12.5 15.5"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </svg>
                </button>

                <button
                  type="button"
                  className="hero-portal-focal"
                  aria-label={`${selectedChassisSpec.nameKo} 상세 격납고 열기`}
                  onClick={() => {
                    if (performance.now() < heroSwipeRef.current.suppressClickUntil) return;
                    soundRef.current?.unlock();
                    soundRef.current?.playUiConfirm();
                    setModal('hangar');
                  }}
                >
                  <span className="hero-orbit-ring is-outer" aria-hidden="true" />
                  <span className="hero-orbit-ring is-inner" aria-hidden="true" />
                  <span className="hero-core-aura" aria-hidden="true" />
                  <img
                    key={selectedChassisSpec.id}
                    src={shipSpriteUrl(selectedChassisSpec.id)}
                    alt={selectedChassisSpec.nameKo}
                    className={`hero-ship-figure swipe-${heroSwipeDir}`}
                  />
                </button>

                <button
                  type="button"
                  className="hero-arrow-btn"
                  aria-label="다음 기체"
                  onClick={() => cycleChassis(1)}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M7.5 4.5L13 10L7.5 15.5"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </svg>
                </button>
              </div>

              {/* 기체 타이틀 + 핵심 능력 뱃지 + 5종 스와이프 도트 인디케이터 */}
              <div className="hero-ship-plate">
                <div className="hero-ship-headline">
                  <strong>{selectedChassisSpec.nameKo}</strong>
                  <span className="hero-ability-pill">
                    {profile.selectedMode === 'pure'
                      ? '표준 판정'
                      : QUICK_SHIP_BADGE_KO[selectedChassisSpec.id]}
                  </span>
                </div>
                <p className="hero-ship-summary">
                  {profile.selectedMode === 'pure'
                    ? '원작 동일 표준 판정(4.0px) 순수 회피 모드'
                    : selectedChassisSpec.activeDescKo}
                </p>

                <div className="hero-dots-row" role="radiogroup" aria-label="기체 선택">
                  {CHASSIS_LIST.map((ch) => {
                    const active = ch.id === profile.selectedChassis;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`${ch.nameKo} 선택`}
                        className={`hero-dot-btn ${active ? 'is-active' : ''}`}
                        style={{ '--dot-color': ch.accentHex } as React.CSSProperties}
                        onClick={() => selectChassis(ch.id)}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 4. 하단 엄지 존: 3모드 세그먼트 + 거대 입체 출격 PLAY 버튼 */}
            <div className="lobby-thumb-zone">
              <div className="lobby-mode-switch" role="tablist" aria-label="게임 모드">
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
                    className={`lobby-mode-seg ${profile.selectedMode === m ? 'is-active' : ''}`}
                    onClick={() => {
                      soundRef.current?.unlock();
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

              <button
                type="button"
                className="lobby-play-cta"
                onClick={() => {
                  soundRef.current?.unlock();
                  soundRef.current?.playUiConfirm();
                  drillTargetRef.current = null;
                  prepareRun({ mode: profile.selectedMode, chassis: profile.selectedChassis });
                }}
              >
                <span className="lobby-play-glow" aria-hidden="true" />
                <span className="lobby-play-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M6.5 4.2L20 12L6.5 19.8V4.2Z" fill="currentColor" />
                  </svg>
                </span>
                <span className="lobby-play-copy">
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
                <kbd className="lobby-play-kbd">ENTER</kbd>
              </button>
            </div>

            {/* 5. 네이티브 모바일 게임 하단 4탭 네비게이션 바 (Safe Area Bottom 대응) */}
            <nav className="lobby-bottom-bar" aria-label="주요 메뉴">
              <button type="button" className="lobby-tab-btn is-active" aria-current="page">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 3L4 10V20H9.5V14.5H14.5V20H20V10L12 3Z"
                    fill="currentColor"
                  />
                </svg>
                <span>로비</span>
              </button>

              <button
                type="button"
                className="lobby-tab-btn"
                onClick={() => {
                  soundRef.current?.unlock();
                  soundRef.current?.playUiConfirm();
                  setModal('hangar');
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 2.5L15.2 9.5L21.5 12L15.2 14.5L12 21.5L8.8 14.5L2.5 12L8.8 9.5L12 2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    fill="none"
                  />
                  <circle cx="12" cy="12" r="2.2" fill="currentColor" />
                </svg>
                <span>기체 격납고</span>
              </button>

              <button
                type="button"
                className="lobby-tab-btn"
                onClick={() => {
                  soundRef.current?.unlock();
                  soundRef.current?.playUiConfirm();
                  setCodexFocusKind(null);
                  setModal('codex');
                }}
              >
                <span className="lobby-tab-badge display-num">{discoveredTrapCount}/62</span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.8" fill="none" />
                  <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.8" fill="none" />
                  <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.8" fill="none" />
                  <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" fill="currentColor" />
                </svg>
                <span>함정 도감</span>
              </button>

              <button
                type="button"
                className="lobby-tab-btn"
                onClick={() => {
                  soundRef.current?.unlock();
                  soundRef.current?.playUiConfirm();
                  setModal('leaderboard');
                }}
              >
                <span className="lobby-tab-badge display-num">
                  {profile.unlockedAchievements.length}/{ACHIEVEMENTS.length}
                </span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M7 4H17V9.5C17 12.2 14.9 14.3 12 14.5C9.1 14.3 7 12.2 7 9.5V4ZM5 5.5H7V9.5H5.5C4.4 9.5 3.5 8.6 3.5 7.5V7C3.5 6.2 4.2 5.5 5 5.5ZM17 5.5H19C19.8 5.5 20.5 6.2 20.5 7V7.5C20.5 8.6 19.6 9.5 18.5 9.5H17V5.5ZM10.8 14.5H13.2V17.5H16V19.5H8V17.5H10.8V14.5Z"
                    fill="currentColor"
                  />
                </svg>
                <span>순위 · 업적</span>
              </button>
            </nav>
          </div>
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
