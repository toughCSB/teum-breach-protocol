import React, { useEffect, useRef, useState } from 'react';
import { ARENA_BOUNDS, TICK_SECONDS, type FrameView, type HazardView } from '../contracts/sim';
import { createSimSession, sampleAttractInput } from '../core';
import { shipSpriteUrl } from '../render/textureAtlas';

interface TrapMiniPreviewProps {
  kind: string;
  startSeconds: number;
  visible: boolean;
}

interface PreviewSectorStyle {
  label: string;
  bgTop: string;
  bgBot: string;
  nebula: string;
  grid: string;
  border: string;
  pillar: string;
}

function getPreviewSector(startSeconds: number): PreviewSectorStyle {
  if (startSeconds >= 60) {
    return {
      label: '고전압 발전소 · 60s',
      bgTop: '#0d061f',
      bgBot: '#050411',
      nebula: 'rgba(138, 72, 255, 0.28)',
      grid: 'rgba(155, 108, 255, 0.24)',
      border: '#b87cff',
      pillar: 'rgba(152, 92, 255, 0.34)',
    };
  }
  if (startSeconds >= 30) {
    return {
      label: '앰버 용광로 · 30s',
      bgTop: '#1f0b06',
      bgBot: '#0a0508',
      nebula: 'rgba(255, 128, 40, 0.24)',
      grid: 'rgba(255, 166, 78, 0.22)',
      border: '#ffaa44',
      pillar: 'rgba(255, 130, 52, 0.32)',
    };
  }
  return {
    label: '크라이오 주조소 · 0s',
    bgTop: '#06152c',
    bgBot: '#040814',
    nebula: 'rgba(42, 148, 255, 0.26)',
    grid: 'rgba(66, 178, 255, 0.24)',
    border: '#38bdf8',
    pillar: 'rgba(56, 168, 255, 0.34)',
  };
}

// 2.5D 원근 3D 투영 (본게임 Three.js V5와 동일한 공간감 구현)
function project3D(
  wx: number,
  wy: number,
  wz: number,
  cx: number,
  cy: number,
  baseScale: number,
  viewCx: number,
  viewCy: number,
): [number, number] {
  const dx = wx - cx;
  const dy = wy - cy;
  const dist = 640;
  const p = dist / Math.max(120, dist - wz * 1.45);
  return [viewCx + dx * baseScale * p, viewCy + dy * baseScale * p];
}

function drawExtrudedBox3D(
  ctx: CanvasRenderingContext2D,
  h: HazardView,
  zBottom: number,
  zTop: number,
  fillStyle: string,
  wireStyle: string,
  glowColor: string,
  cx: number,
  cy: number,
  baseScale: number,
  viewCx: number,
  viewCy: number,
  coreStyle?: string,
): void {
  const hw = h.w / 2;
  const hh = h.h / 2;
  const cos = Math.cos(h.angle);
  const sin = Math.sin(h.angle);
  const localCorners: ReadonlyArray<[number, number]> = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];

  const bot: Array<[number, number]> = [];
  const top: Array<[number, number]> = [];
  for (const [lx, ly] of localCorners) {
    const wx = h.x + lx * cos - ly * sin;
    const wy = h.y + lx * sin + ly * cos;
    bot.push(project3D(wx, wy, zBottom, cx, cy, baseScale, viewCx, viewCy));
    top.push(project3D(wx, wy, zTop, cx, cy, baseScale, viewCx, viewCy));
  }

  // 반투명 딥 크리스탈 측면 & 상면 채움
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(bot[0][0], bot[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(bot[i][0], bot[i][1]);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(top[0][0], top[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(top[i][0], top[i][1]);
  ctx.closePath();
  ctx.fill();

  // 중앙 에너지 코어 바 (활성 블록·회전날)
  if (coreStyle) {
    const horiz = h.w >= h.h;
    const cw = horiz ? Math.max(2, h.w - 4) * 0.48 : Math.max(1.5, Math.min(3.5, h.w * 0.2));
    const ch = horiz ? Math.max(1.5, Math.min(3.5, h.h * 0.2)) : Math.max(2, h.h - 4) * 0.48;
    const zMid = (zBottom + zTop) * 0.65;
    const cPts: ReadonlyArray<[number, number]> = [
      [-cw, -ch],
      [cw, -ch],
      [cw, ch],
      [-cw, ch],
    ].map(([lx, ly]) =>
      project3D(
        h.x + lx * cos - ly * sin,
        h.y + lx * sin + ly * cos,
        zMid,
        cx,
        cy,
        baseScale,
        viewCx,
        viewCy,
      ),
    );
    ctx.save();
    ctx.fillStyle = coreStyle;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(cPts[0][0], cPts[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(cPts[i][0], cPts[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 면도날 3D 네온 와이어프레임 (하단·상단·4수직 모서리)
  ctx.save();
  ctx.strokeStyle = wireStyle;
  ctx.lineWidth = 1.35;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 9;

  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    ctx.moveTo(bot[i][0], bot[i][1]);
    ctx.lineTo(bot[n][0], bot[n][1]);
    ctx.moveTo(top[i][0], top[i][1]);
    ctx.lineTo(top[n][0], top[n][1]);
    ctx.moveTo(bot[i][0], bot[i][1]);
    ctx.lineTo(top[i][0], top[i][1]);
  }
  ctx.stroke();
  ctx.restore();
}

function drawMiniFrame3D(
  ctx: CanvasRenderingContext2D,
  frame: FrameView,
  w: number,
  h: number,
  clockSec: number,
  startSeconds: number,
  trail: ReadonlyArray<{ x: number; y: number }>,
  shipImg: HTMLImageElement | null,
): void {
  const sec = getPreviewSector(startSeconds);
  const cx = ARENA_BOUNDS.x + ARENA_BOUNDS.w / 2;
  const cy = ARENA_BOUNDS.y + ARENA_BOUNDS.h / 2;
  const pad = 26;
  const baseScale = Math.min((w - pad * 2) / ARENA_BOUNDS.w, (h - pad * 2) / ARENA_BOUNDS.h);
  const viewCx = w / 2;
  const viewCy = h / 2;

  ctx.clearRect(0, 0, w, h);

  // 1. 깊은 우주 네뷸라 배경
  const bg = ctx.createRadialGradient(viewCx, viewCy * 0.88, 12, viewCx, viewCy, Math.max(w, h) * 0.78);
  bg.addColorStop(0, sec.bgTop);
  bg.addColorStop(1, sec.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const neb = ctx.createRadialGradient(
    viewCx + Math.sin(clockSec * 0.6) * 28,
    viewCy + Math.cos(clockSec * 0.5) * 22,
    8,
    viewCx,
    viewCy,
    w * 0.65,
  );
  neb.addColorStop(0, sec.nebula);
  neb.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, w, h);

  // 2. 외곽 방사형 3D 와이어프레임 기둥 (Geometry Wars 3 스타일 깊이감)
  ctx.save();
  ctx.strokeStyle = sec.pillar;
  ctx.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + clockSec * 0.08;
    const r0 = Math.max(ARENA_BOUNDS.w, ARENA_BOUNDS.h) * 0.66;
    const r1 = r0 + 130;
    const p0 = project3D(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0, -30, cx, cy, baseScale, viewCx, viewCy);
    const p1 = project3D(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1, -85, cx, cy, baseScale, viewCx, viewCy);
    const perpX = -Math.sin(ang) * 5;
    const perpY = Math.cos(ang) * 5;
    ctx.beginPath();
    ctx.moveTo(p0[0] - perpX, p0[1] - perpY);
    ctx.lineTo(p1[0] - perpX * 1.4, p1[1] - perpY * 1.4);
    ctx.lineTo(p1[0] + perpX * 1.4, p1[1] + perpY * 1.4);
    ctx.lineTo(p0[0] + perpX, p0[1] + perpY);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  // 3. 경기장 다크 플레이트 & 3D 네온 그리드
  const a0 = project3D(ARENA_BOUNDS.x, ARENA_BOUNDS.y, 0, cx, cy, baseScale, viewCx, viewCy);
  const a1 = project3D(ARENA_BOUNDS.x + ARENA_BOUNDS.w, ARENA_BOUNDS.y, 0, cx, cy, baseScale, viewCx, viewCy);
  const a2 = project3D(ARENA_BOUNDS.x + ARENA_BOUNDS.w, ARENA_BOUNDS.y + ARENA_BOUNDS.h, 0, cx, cy, baseScale, viewCx, viewCy);
  const a3 = project3D(ARENA_BOUNDS.x, ARENA_BOUNDS.y + ARENA_BOUNDS.h, 0, cx, cy, baseScale, viewCx, viewCy);

  ctx.fillStyle = 'rgba(3, 6, 15, 0.86)';
  ctx.beginPath();
  ctx.moveTo(a0[0], a0[1]);
  ctx.lineTo(a1[0], a1[1]);
  ctx.lineTo(a2[0], a2[1]);
  ctx.lineTo(a3[0], a3[1]);
  ctx.closePath();
  ctx.fill();

  // 내부 정밀 네온 그리드
  ctx.save();
  ctx.strokeStyle = sec.grid;
  ctx.lineWidth = 0.8;
  const cols = 10;
  const rows = 12;
  ctx.beginPath();
  for (let i = 1; i < cols; i++) {
    const gx = ARENA_BOUNDS.x + (ARENA_BOUNDS.w * i) / cols;
    const pTop = project3D(gx, ARENA_BOUNDS.y, 0, cx, cy, baseScale, viewCx, viewCy);
    const pBot = project3D(gx, ARENA_BOUNDS.y + ARENA_BOUNDS.h, 0, cx, cy, baseScale, viewCx, viewCy);
    ctx.moveTo(pTop[0], pTop[1]);
    ctx.lineTo(pBot[0], pBot[1]);
  }
  for (let j = 1; j < rows; j++) {
    const gy = ARENA_BOUNDS.y + (ARENA_BOUNDS.h * j) / rows;
    const pL = project3D(ARENA_BOUNDS.x, gy, 0, cx, cy, baseScale, viewCx, viewCy);
    const pR = project3D(ARENA_BOUNDS.x + ARENA_BOUNDS.w, gy, 0, cx, cy, baseScale, viewCx, viewCy);
    ctx.moveTo(pL[0], pL[1]);
    ctx.lineTo(pR[0], pR[1]);
  }
  ctx.stroke();
  ctx.restore();

  // 4. 클립 영역 내 함정 & 안전지대 & 기체
  ctx.save();
  ctx.beginPath();
  ctx.rect(a0[0] - 8, a0[1] - 8, a1[0] - a0[0] + 16, a2[1] - a0[1] + 16);
  ctx.clip();

  // 4-1. 예고(Warning) — 딥 앰버 3D 압출 와이어프레임 (화이트아웃 0%)
  for (const hz of frame.hazards) {
    if (hz.phase !== 'warning') continue;
    const ramp = Math.max(0.15, Math.min(1, hz.warningProgress));
    drawExtrudedBox3D(
      ctx,
      hz,
      0,
      5 + ramp * 13,
      `rgba(92, 48, 6, ${(0.28 + 0.24 * ramp).toFixed(2)})`,
      `rgba(255, 176, 32, ${(0.62 + 0.36 * ramp).toFixed(2)})`,
      '#FFB020',
      cx,
      cy,
      baseScale,
      viewCx,
      viewCy,
    );
  }

  // 4-2. 안전지대(민트 시안 3D 회전 다이아몬드)
  for (const hint of frame.hints) {
    if (hint.state !== 'locked') continue;
    const [sx, sy] = project3D(hint.point.x, hint.point.y, 7, cx, cy, baseScale, viewCx, viewCy);
    const pulse = 7 + Math.sin(clockSec * 7) * 1.6;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(clockSec * 1.6);
    ctx.strokeStyle = '#30F5CF';
    ctx.fillStyle = 'rgba(48, 245, 207, 0.14)';
    ctx.lineWidth = 1.8;
    ctx.shadowColor = '#30F5CF';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -pulse);
    ctx.lineTo(pulse, 0);
    ctx.lineTo(0, pulse);
    ctx.lineTo(-pulse, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 4-3. 활성 위험(Active) — 3D 압출 크리스탈 / 플라즈마 레이저 / 4면체 스피어
  for (const hz of frame.hazards) {
    if (hz.phase !== 'active') continue;
    if (hz.archetype === 'beam') {
      const horiz = hz.w >= hz.h;
      const len = (horiz ? hz.w : hz.h) * 0.5;
      const cos = Math.cos(hz.angle + (horiz ? 0 : Math.PI / 2));
      const sin = Math.sin(hz.angle + (horiz ? 0 : Math.PI / 2));
      const pA = project3D(hz.x - cos * len, hz.y - sin * len, 10, cx, cy, baseScale, viewCx, viewCy);
      const pB = project3D(hz.x + cos * len, hz.y + sin * len, 10, cx, cy, baseScale, viewCx, viewCy);
      const thick = Math.max(2.6, (horiz ? hz.h : hz.w) * baseScale * 0.72);
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(255, 54, 85, 0.65)';
      ctx.shadowColor = '#FF3655';
      ctx.shadowBlur = 18;
      ctx.lineWidth = thick * 1.4;
      ctx.beginPath();
      ctx.moveTo(pA[0], pA[1]);
      ctx.lineTo(pB[0], pB[1]);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.shadowBlur = 8;
      ctx.lineWidth = Math.max(1.8, thick * 0.42);
      ctx.beginPath();
      ctx.moveTo(pA[0], pA[1]);
      ctx.lineTo(pB[0], pB[1]);
      ctx.stroke();
      ctx.restore();
    } else if (hz.archetype === 'shard') {
      const rot =
        hz.flowDir && Math.hypot(hz.flowDir.x, hz.flowDir.y) > 0.01
          ? Math.atan2(hz.flowDir.y, hz.flowDir.x)
          : hz.angle;
      const [sx, sy] = project3D(hz.x, hz.y, 11, cx, cy, baseScale, viewCx, viewCy);
      const L = Math.max(7, Math.max(hz.w, hz.h) * baseScale * 0.55);
      const T = Math.max(4.5, Math.min(hz.w, hz.h) * baseScale * 0.55);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(235, 38, 72, 0.85)';
      ctx.strokeStyle = '#FFD0DA';
      ctx.lineWidth = 1.25;
      ctx.shadowColor = '#FF3655';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(-L * 0.78, -T);
      ctx.lineTo(-L * 0.42, 0);
      ctx.lineTo(-L * 0.78, T);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      const h3d = hz.material === 'FLOOR' ? 20 : hz.archetype === 'rotor' ? 14 : 22;
      drawExtrudedBox3D(
        ctx,
        hz,
        0,
        h3d,
        hz.material === 'FLOOR' ? 'rgba(96, 8, 28, 0.54)' : 'rgba(66, 8, 24, 0.68)',
        '#FF3655',
        '#FF3655',
        cx,
        cy,
        baseScale,
        viewCx,
        viewCy,
        hz.material === 'FLOOR' ? undefined : 'rgba(255, 110, 140, 0.85)',
      );
    }
  }

  // 4-4. 기체 에너지 리본 잔상
  if (trail.length > 1) {
    ctx.save();
    for (let i = 1; i < trail.length; i++) {
      const ratio = i / trail.length;
      const p0 = project3D(trail[i - 1].x, trail[i - 1].y, 9, cx, cy, baseScale, viewCx, viewCy);
      const p1 = project3D(trail[i].x, trail[i].y, 9, cx, cy, baseScale, viewCx, viewCy);
      ctx.strokeStyle = `rgba(56, 189, 248, ${(ratio * 0.65).toFixed(2)})`;
      ctx.lineWidth = 1 + ratio * 3.8;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4-5. 실제 노바 히어로 기체 스프라이트 + 최상단 아이스 화이트 판정 코어
  const p = frame.player;
  const [px, py] = project3D(p.x, p.y, 12, cx, cy, baseScale, viewCx, viewCy);
  const shipSize = Math.max(20, p.visualRadius * baseScale * 4.2);

  ctx.save();
  ctx.translate(px, py);
  if (shipImg && shipImg.complete && shipImg.naturalWidth > 0) {
    ctx.rotate(p.facingAngle);
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.drawImage(shipImg, -shipSize / 2, -shipSize / 2, shipSize, shipSize);
  } else {
    ctx.fillStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 통일된 중앙 충돌 코어
  ctx.save();
  ctx.fillStyle = '#040814';
  ctx.beginPath();
  ctx.arc(px, py, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(px, py, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();

  // 5. 경기장 3D 네온 외곽선 + 4모서리 회전 파일런
  const topA0 = project3D(ARENA_BOUNDS.x, ARENA_BOUNDS.y, 12, cx, cy, baseScale, viewCx, viewCy);
  const topA1 = project3D(ARENA_BOUNDS.x + ARENA_BOUNDS.w, ARENA_BOUNDS.y, 12, cx, cy, baseScale, viewCx, viewCy);
  const topA2 = project3D(ARENA_BOUNDS.x + ARENA_BOUNDS.w, ARENA_BOUNDS.y + ARENA_BOUNDS.h, 12, cx, cy, baseScale, viewCx, viewCy);
  const topA3 = project3D(ARENA_BOUNDS.x, ARENA_BOUNDS.y + ARENA_BOUNDS.h, 12, cx, cy, baseScale, viewCx, viewCy);

  ctx.save();
  ctx.strokeStyle = sec.border;
  ctx.lineWidth = 1.6;
  ctx.shadowColor = sec.border;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(a0[0], a0[1]);
  ctx.lineTo(a1[0], a1[1]);
  ctx.lineTo(a2[0], a2[1]);
  ctx.lineTo(a3[0], a3[1]);
  ctx.closePath();
  ctx.stroke();

  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(topA0[0], topA0[1]);
  ctx.lineTo(topA1[0], topA1[1]);
  ctx.lineTo(topA2[0], topA2[1]);
  ctx.lineTo(topA3[0], topA3[1]);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  for (const [bx, by] of [topA0, topA1, topA2, topA3]) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(clockSec * 1.8);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = sec.border;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(4.5, 0);
    ctx.lineTo(0, 4.5);
    ctx.lineTo(-4.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/**
 * 함정 도감용 실시간 3D 홀로그램 시뮬레이터 프리뷰.
 * 본게임 V5 Three.js 3D 스타일과 동일한 우주 네뷸라·3D 압출 와이어프레임·실제 노바 기체로 62종 전 함정을 시연합니다.
 */
export const TrapMiniPreview: React.FC<TrapMiniPreviewProps> = ({
  kind,
  startSeconds,
  visible,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shipImgRef = useRef<HTMLImageElement | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.src = shipSpriteUrl('nova');
    shipImgRef.current = img;
  }, []);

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
    const trail: Array<{ x: number; y: number }> = [];

    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      for (let i = 0; i < 115; i++) {
        if (session.getFrame().outcome !== 'alive') break;
        session.step(sampleAttractInput(session));
      }
      drawMiniFrame3D(ctx, session.getFrame(), canvas.width, canvas.height, 1.5, startSeconds, trail, shipImgRef.current);
      return;
    }

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let restartDelay = 0;
    let visualClock = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000));
      last = now;
      visualClock += dt;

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
            trail.length = 0;
          }
        } else {
          acc += dt;
          while (acc >= TICK_SECONDS) {
            acc -= TICK_SECONDS;
            const out = session.step(sampleAttractInput(session));
            trail.push({ x: out.frame.player.x, y: out.frame.player.y });
            if (trail.length > 18) trail.shift();
            if (out.frame.outcome !== 'alive' || out.frame.tick > 700) {
              restartDelay = 0.45;
              acc = 0;
              break;
            }
          }
        }
      }

      drawMiniFrame3D(
        ctx,
        session.getFrame(),
        canvas.width,
        canvas.height,
        visualClock,
        startSeconds,
        trail,
        shipImgRef.current,
      );
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [kind, paused, startSeconds, visible]);

  const sec = getPreviewSector(startSeconds);

  if (!visible) {
    return (
      <div className="codex-preview-box is-locked">
        <span>미조우 함정</span>
        <small>실전에서 만나거나 전체 열람을 켜면 3D 홀로그램 시뮬레이션이 활성화됩니다.</small>
      </div>
    );
  }

  return (
    <div className="codex-preview-box">
      <div className="codex-preview-head">
        <span className="preview-live-tag">
          <i /> LIVE 3D SIM
        </span>
        <span className="preview-sector-tag">{sec.label}</span>
      </div>
      <canvas
        ref={canvasRef}
        width={340}
        height={356}
        className="codex-preview-canvas"
        aria-label="선택한 함정 3D 작동 미리보기"
      />
      <div className="codex-preview-legend">
        <div className="preview-legend-dots">
          <span className="legend-dot is-warn">예고</span>
          <span className="legend-dot is-danger">위험</span>
          <span className="legend-dot is-safe">안전</span>
        </div>
        <button
          type="button"
          className="preview-pause-btn"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? '재생' : '일시정지'}
        </button>
      </div>
    </div>
  );
};
