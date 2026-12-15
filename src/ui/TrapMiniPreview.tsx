import React, { useEffect, useRef, useState } from 'react';
import { ARENA_BOUNDS, TICK_SECONDS, type FrameView, type HazardView } from '../contracts/sim';
import { createSimSession, sampleAttractInput } from '../core';

interface TrapMiniPreviewProps {
  kind: string;
  startSeconds: number;
  visible: boolean;
}

function drawMiniFrame(ctx: CanvasRenderingContext2D, frame: FrameView, w: number, h: number): void {
  const pad = 8;
  const scale = Math.min((w - pad * 2) / ARENA_BOUNDS.w, (h - pad * 2) / ARENA_BOUNDS.h);
  const ox = (w - ARENA_BOUNDS.w * scale) / 2 - ARENA_BOUNDS.x * scale;
  const oy = (h - ARENA_BOUNDS.h * scale) / 2 - ARENA_BOUNDS.y * scale;

  ctx.clearRect(0, 0, w, h);

  // 배경
  ctx.fillStyle = '#080D16';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // 격리실 내부 배경 + 절제된 그리드
  ctx.fillStyle = '#0C1422';
  ctx.fillRect(ARENA_BOUNDS.x, ARENA_BOUNDS.y, ARENA_BOUNDS.w, ARENA_BOUNDS.h);

  ctx.strokeStyle = 'rgba(42, 59, 82, 0.45)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 4; i++) {
    const gx = ARENA_BOUNDS.x + (ARENA_BOUNDS.w * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, ARENA_BOUNDS.y);
    ctx.lineTo(gx, ARENA_BOUNDS.y + ARENA_BOUNDS.h);
    ctx.stroke();
  }
  for (let i = 1; i < 5; i++) {
    const gy = ARENA_BOUNDS.y + (ARENA_BOUNDS.h * i) / 5;
    ctx.beginPath();
    ctx.moveTo(ARENA_BOUNDS.x, gy);
    ctx.lineTo(ARENA_BOUNDS.x + ARENA_BOUNDS.w, gy);
    ctx.stroke();
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(ARENA_BOUNDS.x, ARENA_BOUNDS.y, ARENA_BOUNDS.w, ARENA_BOUNDS.h);
  ctx.clip();

  // 예고(앰버 #FFB020)
  for (const hz of frame.hazards) {
    if (hz.phase !== 'warning') continue;
    drawMiniHazard(ctx, hz, 'warning');
  }

  // 안전지대 표시(민트 시안 #30F5CF)
  for (const hint of frame.hints) {
    if (hint.state !== 'locked') continue;
    ctx.save();
    ctx.translate(hint.point.x, hint.point.y);
    ctx.fillStyle = 'rgba(48, 245, 207, 0.2)';
    ctx.strokeStyle = '#30F5CF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(10, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 활성 위험(건메탈 + 크림슨 레드 #FF3655)
  for (const hz of frame.hazards) {
    if (hz.phase !== 'active') continue;
    drawMiniHazard(ctx, hz, 'active');
  }

  // 시범 기체 (일렉트릭 블루 #36A3FF + 아이스 화이트 #F1FAFF 코어)
  const p = frame.player;
  ctx.fillStyle = 'rgba(54, 163, 255, 0.28)';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#36A3FF';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F1FAFF';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // 격벽 외곽선
  ctx.strokeStyle = '#526477';
  ctx.lineWidth = 3;
  ctx.strokeRect(ARENA_BOUNDS.x, ARENA_BOUNDS.y, ARENA_BOUNDS.w, ARENA_BOUNDS.h);

  ctx.restore();
}

function drawMiniHazard(
  ctx: CanvasRenderingContext2D,
  h: HazardView,
  phase: 'warning' | 'active',
): void {
  const hw = h.w / 2;
  const hh = h.h / 2;
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(h.angle);

  if (phase === 'warning') {
    const ramp = Math.max(0.25, h.warningProgress);
    ctx.fillStyle = `rgba(255, 176, 32, ${(0.14 + 0.22 * ramp).toFixed(2)})`;
    ctx.strokeStyle = `rgba(255, 176, 32, ${(0.55 + 0.4 * ramp).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.fillRect(-hw, -hh, h.w, h.h);
    ctx.strokeRect(-hw, -hh, h.w, h.h);
    ctx.restore();
    return;
  }

  if (h.archetype === 'beam') {
    ctx.shadowColor = '#FF3655';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#FF3655';
    ctx.fillRect(-hw, -hh, h.w, h.h);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    if (h.w >= h.h) {
      ctx.fillRect(-hw, -Math.max(1.5, hh * 0.35), h.w, Math.max(3, hh * 0.7));
    } else {
      ctx.fillRect(-Math.max(1.5, hw * 0.35), -hh, Math.max(3, hw * 0.7), h.h);
    }
  } else if (h.archetype === 'shard') {
    ctx.shadowColor = '#FF3655';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#FF3655';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(0, -hh * 0.72);
    ctx.lineTo(-hw * 0.85, 0);
    ctx.lineTo(0, hh * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (h.material === 'FLOOR') {
    ctx.shadowColor = '#FF3655';
    ctx.shadowBlur = 8;
    ctx.fillStyle = 'rgba(255, 54, 85, 0.65)';
    ctx.strokeStyle = '#FF3655';
    ctx.lineWidth = 2.2;
    ctx.fillRect(-hw, -hh, h.w, h.h);
    ctx.strokeRect(-hw, -hh, h.w, h.h);
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = '#243447';
    ctx.fillRect(-hw, -hh, h.w, h.h);
    ctx.strokeStyle = 'rgba(255, 54, 85, 0.9)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(-hw, -hh, h.w, h.h);
    ctx.fillStyle = '#FF3655';
    if (h.w >= h.h) {
      ctx.fillRect(-hw + 3, -1.5, Math.max(2, h.w - 6), 3);
    } else {
      ctx.fillRect(-1.5, -hh + 3, 3, Math.max(2, h.h - 6));
    }
  }

  ctx.restore();
}

/**
 * 함정 도감용 실시간 미니 프리뷰 캔버스.
 * 실제 시뮬레이션 엔진을 그대로 실행해 62종 전 함정의 예고(앰버) → 활성(레드) 패턴을 즉시 보여줍니다.
 */
export const TrapMiniPreview: React.FC<TrapMiniPreviewProps> = ({
  kind,
  startSeconds,
  visible,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let session = createSimSession({
      mode: 'drill',
      chassis: 'nova',
      seed: 101,
      drillKind: kind,
      startSeconds,
    });

    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      // 모션 축소 환경에서는 함정이 전개된 대표 순간 1장을 정적으로 표시
      for (let i = 0; i < 115; i++) {
        if (session.getFrame().outcome !== 'alive') break;
        session.step(sampleAttractInput(session));
      }
      drawMiniFrame(ctx, session.getFrame(), canvas.width, canvas.height);
      return;
    }

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let restartDelay = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000));
      last = now;

      if (!paused) {
        if (restartDelay > 0) {
          restartDelay -= dt;
          if (restartDelay <= 0) {
            session = createSimSession({
              mode: 'drill',
              chassis: 'nova',
              seed: 101,
              drillKind: kind,
              startSeconds,
            });
          }
        } else {
          acc += dt;
          while (acc >= TICK_SECONDS) {
            acc -= TICK_SECONDS;
            const out = session.step(sampleAttractInput(session));
            if (out.frame.outcome !== 'alive' || out.frame.tick > 700) {
              restartDelay = 0.45;
              acc = 0;
              break;
            }
          }
        }
      }

      drawMiniFrame(ctx, session.getFrame(), canvas.width, canvas.height);
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [kind, paused, startSeconds, visible]);

  if (!visible) {
    return (
      <div className="codex-preview-box is-locked">
        <span>미조우 함정</span>
        <small>실전에서 만나거나 전체 열람을 켜면 미리보기가 표시됩니다.</small>
      </div>
    );
  }

  return (
    <div className="codex-preview-box">
      <canvas
        ref={canvasRef}
        width={240}
        height={284}
        className="codex-preview-canvas"
        aria-label="선택한 함정 작동 미리보기"
      />
      <div className="codex-preview-legend">
        <span className="legend-dot is-warn">예고</span>
        <span className="legend-dot is-danger">위험</span>
        <span className="legend-dot is-safe">안전</span>
        <button
          type="button"
          className="preview-pause-btn"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? '재생' : '정지'}
        </button>
      </div>
    </div>
  );
};
