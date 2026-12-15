import React, { useEffect, useRef, useState } from 'react';
import { TICK_MS, type FrameView, type RunOutcome } from '../contracts/sim';

interface BlackboxOverlayProps {
  totalTicks: number;
  initialStartTick: number;
  currentTick: number;
  currentFrame: FrameView;
  terminalOutcome?: Exclude<RunOutcome, 'alive'>;
  returnLabel?: string;
  showBeacons: boolean;
  showVectors: boolean;
  formatTimeMs: (ms: number) => string;
  onSeekTick: (tick: number) => void;
  onToggleBeacons: () => void;
  onToggleVectors: () => void;
  onTakeoverHere: (tick: number) => void;
  onRetryNewRun: () => void;
  onClose: () => void;
}

export const BlackboxOverlay: React.FC<BlackboxOverlayProps> = ({
  totalTicks,
  initialStartTick,
  currentTick,
  currentFrame,
  terminalOutcome = 'hit',
  returnLabel,
  showBeacons,
  showVectors,
  formatTimeMs,
  onSeekTick,
  onToggleBeacons,
  onToggleVectors,
  onTakeoverHere,
  onRetryNewRun,
  onClose,
}) => {
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 0.25>(0.5);
  const tickRef = useRef(currentTick);
  const accMsRef = useRef(0);
  tickRef.current = currentTick;

  const manualSeek = (tick: number, resume = false) => {
    accMsRef.current = 0;
    tickRef.current = tick;
    onSeekTick(tick);
    setPlaying(resume);
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - last));
      last = now;
      accMsRef.current += dt * speed;
      const advanceTicks = Math.floor(accMsRef.current / TICK_MS);
      if (advanceTicks > 0) {
        accMsRef.current -= advanceTicks * TICK_MS;
        const next = Math.min(totalTicks, tickRef.current + advanceTicks);
        tickRef.current = next;
        onSeekTick(next);
        if (next >= totalTicks) {
          setPlaying(false);
          return;
        }
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, totalTicks, onSeekTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        manualSeek(Math.max(initialStartTick, tickRef.current - 1), false);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        manualSeek(Math.min(totalTicks, tickRef.current + 1), false);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (tickRef.current >= totalTicks) {
          manualSeek(initialStartTick, true);
        } else {
          accMsRef.current = 0;
          setPlaying((p) => !p);
        }
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        onTakeoverHere(tickRef.current);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        onRetryNewRun();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [initialStartTick, onClose, onRetryNewRun, onSeekTick, onTakeoverHere, totalTicks]);

  const remainSec = ((totalTicks - currentTick) * TICK_MS) / 1000;
  const endNoun =
    terminalOutcome === 'cleared'
      ? '통과'
      : terminalOutcome === 'interrupted'
        ? '중단'
        : '충돌';

  return (
    <section className="blackbox-hud" aria-label="블랙박스 다시보기">
      <header className="blackbox-top">
        <button type="button" className="metal-btn compact" onClick={onClose}>
          {returnLabel ?? '결과로 [Esc]'}
        </button>
        <div className="blackbox-clock">
          <span className="blackbox-title-tag">
            블랙박스 다시보기 · {speed}×{currentFrame.chronoActive ? ' · 시간 감속' : ''}
          </span>
          <time className="display-num">{formatTimeMs(currentFrame.worldElapsedMs)}</time>
        </div>
        <button
          type="button"
          className="metal-btn compact"
          onClick={() => {
            accMsRef.current = 0;
            setSpeed((s) => (s === 0.5 ? 0.25 : 0.5));
          }}
        >
          배속 {speed}×
        </button>
      </header>

      <div className="blackbox-bottom" data-ui-interactive="true">
        <div className="blackbox-meta-row">
          <strong>
            {currentFrame.activeTrapNumber
              ? `#${currentFrame.activeTrapNumber} ${currentFrame.activeTrapNameKo}`
              : '구간 기록 분석'}
          </strong>
          <span className="mono-time">
            {currentTick >= totalTicks ? `${endNoun} 시점` : `${endNoun} ${remainSec.toFixed(2)}초 전`}
          </span>
        </div>

        <div className="scrubber-row">
          <button
            type="button"
            className="metal-btn compact"
            onClick={() => {
              if (currentTick >= totalTicks) {
                manualSeek(initialStartTick, true);
              } else {
                accMsRef.current = 0;
                setPlaying((p) => !p);
              }
            }}
          >
            {playing ? '일시정지' : currentTick >= totalTicks ? '다시 재생' : '재생'}
          </button>

          <input
            type="range"
            aria-label="블랙박스 탐색 시점"
            min={initialStartTick}
            max={totalTicks}
            step={1}
            value={currentTick}
            onChange={(e) => {
              manualSeek(Number(e.target.value), false);
            }}
          />
        </div>

        <div className="blackbox-toggles">
          <button
            type="button"
            className={`filter-pill ${showBeacons ? 'is-active' : ''}`}
            onClick={onToggleBeacons}
          >
            안전지대 표시
          </button>
          <button
            type="button"
            className={`filter-pill ${showVectors ? 'is-active' : ''}`}
            onClick={onToggleVectors}
          >
            이동 방향 표시
          </button>
          <button
            type="button"
            className="cta-rewind compact"
            onClick={() => onTakeoverHere(currentTick)}
          >
            <kbd>F</kbd> 이 시점부터 직접 조종
          </button>
        </div>
      </div>
    </section>
  );
};
