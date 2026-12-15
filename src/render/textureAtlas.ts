import { Texture } from 'pixi.js';
import type { ChassisId } from '../contracts/sim';

export const SHIP_ASSET_VERSION = 'v4';

export const PBR_SHIP_CORE_ANCHORS: Record<ChassisId, { x: number; y: number }> = {
  vanguard: { x: 0.5, y: 0.5 },
  phantom: { x: 0.5, y: 0.5 },
  oracle: { x: 0.5, y: 0.5 },
  bulwark: { x: 0.5, y: 0.5 },
  nova: { x: 0.5, y: 0.5 },
};

export function shipSpriteUrl(id: ChassisId): string {
  return `/assets/sprites/ship_${id}.png?${SHIP_ASSET_VERSION}`;
}

export interface TeumTexturePack {
  /** 고해상도 타일링 2.5D 브러시드 강철 바닥 패널 */
  metalFloorTile: Texture;
  /** 외곽 산업 격벽용 타일링 중장갑 철판 */
  facilityPlateTile: Texture;
  /** 천장 스포트라이트 + 가장자리 깊이 비네트 */
  chamberSpotlight: Texture;
  /** Disc Room x Nex Machina 고디테일 원형 톱날 */
  sawBlade: Texture;
  /** 심연 리액터 터빈 */
  abyssTurbine: Texture;
  softGlow: Texture;
  dropShadow: Texture;
  thrusterFlame: Texture;
  shieldDome: Texture;
  ships: Record<ChassisId, Texture>;
  shipCoreAnchors: Record<ChassisId, { x: number; y: number }>;
  destroy(): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, resolution = 1, repeat = false): Texture {
  const tex = Texture.from({
    resource: canvas,
    resolution,
    autoGenerateMipmaps: true,
    scaleMode: 'linear',
    alphaMode: 'premultiply-alpha-on-upload',
  });
  if (repeat) {
    tex.source.addressMode = 'repeat';
  }
  return tex;
}

function imageToTexture(img: HTMLImageElement, resolution = 2): Texture {
  return Texture.from({
    resource: img,
    resolution,
    autoGenerateMipmaps: true,
    scaleMode: 'linear',
    alphaMode: 'premultiply-alpha-on-upload',
  });
}

async function loadImageAsset(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => resolve(img))
          .catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * 결정론적 의사 난수 (브러시드 메탈 노이즈용)
 */
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/**
 * 2.5D PBR 산업용 금속 격리실 바닥 타일 (256x256, 2x2 모듈, 반복 타일링)
 * 기체 스프라이트와 동급의 브러시드 강철 질감·리벳·미세 홈·명암을 제공합니다.
 */
function bakeMetalFloorTile(): Texture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const rand = seededRand(2901);

  // 베이스 어두운 건메탈 (무광 + 중앙 가독성 유지)
  ctx.fillStyle = '#0d1522';
  ctx.fillRect(0, 0, S, S);

  const cell = S / 2;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * cell;
      const y = row * cell;
      const alt = (row + col) % 2 === 0;

      // 타일 표면 그라데이션 (미세한 2.5D 상단 광택)
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      g.addColorStop(0, alt ? '#182436' : '#141f2f');
      g.addColorStop(0.55, alt ? '#121c2a' : '#101825');
      g.addColorStop(1, '#0b121d');
      ctx.fillStyle = g;
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);

      // 상단/좌측 미세 스틸 베벨 하이라이트
      ctx.strokeStyle = 'rgba(130, 164, 198, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 3, y + cell - 3);
      ctx.lineTo(x + 3, y + 3);
      ctx.lineTo(x + cell - 3, y + 3);
      ctx.stroke();

      // 하단/우측 음각 그림자
      ctx.strokeStyle = 'rgba(3, 6, 12, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + cell - 2.5, y + 3);
      ctx.lineTo(x + cell - 2.5, y + cell - 2.5);
      ctx.lineTo(x + 3, y + cell - 2.5);
      ctx.stroke();

      // 내부 장갑 함몰 패널
      ctx.strokeStyle = 'rgba(72, 96, 122, 0.18)';
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, x + 14, y + 14, cell - 28, cell - 28, 4);
      ctx.stroke();

      // 배수/냉각 미세 슬롯 (좌우 한쪽에만 절제되게)
      if (alt) {
        ctx.fillStyle = 'rgba(5, 9, 16, 0.55)';
        for (let s = 0; s < 3; s++) {
          ctx.fillRect(x + 24 + s * 10, y + cell - 22, 6, 2.5);
        }
      } else {
        // 미세 대각선 메탈 트레드
        ctx.strokeStyle = 'rgba(98, 126, 156, 0.08)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 26, y + 26);
        ctx.lineTo(x + 42, y + 26);
        ctx.moveTo(x + cell - 42, y + cell - 26);
        ctx.lineTo(x + cell - 26, y + cell - 26);
        ctx.stroke();
      }

      // 4모서리 리벳 볼트
      for (const [rx, ry] of [
        [x + 9, y + 9],
        [x + cell - 9, y + 9],
        [x + 9, y + cell - 9],
        [x + cell - 9, y + cell - 9],
      ]) {
        ctx.fillStyle = 'rgba(4, 7, 13, 0.7)';
        ctx.beginPath();
        ctx.arc(rx + 0.8, ry + 0.8, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(116, 146, 178, 0.34)';
        ctx.beginPath();
        ctx.arc(rx, ry, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 브러시드 강철 미세 그레인 & 스크래치
  for (let i = 0; i < 420; i++) {
    const nx = rand() * S;
    const ny = rand() * S;
    const len = 8 + rand() * 28;
    const alpha = 0.015 + rand() * 0.03;
    ctx.strokeStyle = rand() > 0.5 ? `rgba(180, 210, 240, ${alpha})` : `rgba(0, 0, 0, ${alpha * 1.4})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx + len, ny);
    ctx.stroke();
  }

  return toTexture(c, 2, true);
}

/**
 * 외곽 산업 시설 벽면/피트용 타일링 중장갑 철판 (256x256)
 */
function bakeFacilityPlateTile(): Texture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const rand = seededRand(9921);

  ctx.fillStyle = '#090f19';
  ctx.fillRect(0, 0, S, S);

  // 대형 엇갈린 철판 블록 (산업 공장 벽면 깊이감)
  const plates: Array<[number, number, number, number]> = [
    [0, 0, 160, 128],
    [160, 0, 96, 128],
    [0, 128, 96, 128],
    [96, 128, 160, 128],
  ];
  for (const [x, y, w, h] of plates) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#131d2d');
    g.addColorStop(0.5, '#0e1623');
    g.addColorStop(1, '#090f18');
    ctx.fillStyle = g;
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

    ctx.strokeStyle = 'rgba(95, 126, 160, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);

    // 내부 철골 보강 리브
    ctx.strokeStyle = 'rgba(4, 7, 12, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + h / 2);
    ctx.lineTo(x + w - 12, y + h / 2);
    ctx.stroke();

    // 모서리 볼트
    for (const [bx, by] of [
      [x + 10, y + 10],
      [x + w - 10, y + 10],
      [x + 10, y + h - 10],
      [x + w - 10, y + h - 10],
    ]) {
      ctx.fillStyle = 'rgba(110, 140, 174, 0.28)';
      ctx.beginPath();
      ctx.arc(bx, by, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = `rgba(170, 205, 240, ${(0.01 + rand() * 0.02).toFixed(3)})`;
    ctx.fillRect(rand() * S, rand() * S, 10 + rand() * 24, 1);
  }

  return toTexture(c, 1, true);
}

/**
 * 격리실 천장 스포트라이트 + 가장자리 깊이 비네트 (512x512)
 */
function bakeChamberSpotlight(): Texture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S * 0.5, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.62);
  g.addColorStop(0, 'rgba(130, 195, 255, 0.24)');
  g.addColorStop(0.36, 'rgba(70, 130, 195, 0.1)');
  g.addColorStop(0.72, 'rgba(12, 20, 34, 0.0)');
  g.addColorStop(1, 'rgba(4, 7, 13, 0.46)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return toTexture(c);
}

/**
 * Disc Room × Nex Machina 스타일 고디테일 2.5D 강철 회전 톱날 (256x256)
 */
function bakeSawBlade(): Texture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const mid = S / 2;
  ctx.translate(mid, mid);

  const outerR = mid - 6;
  const rootR = outerR * 0.77;
  const teeth = 14;

  // 1. 비대칭 톱니 외곽 실루엣 + 메탈릭 방사 그라데이션
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i * Math.PI * 2) / teeth;
    const aTip = a0 + (Math.PI * 2) / (teeth * 4.2);
    const aBack = a0 + (Math.PI * 2) / (teeth * 1.45);
    const x0 = Math.cos(a0) * rootR;
    const y0 = Math.sin(a0) * rootR;
    if (i === 0) ctx.moveTo(x0, y0);
    else ctx.lineTo(x0, y0);
    ctx.lineTo(Math.cos(aTip) * outerR, Math.sin(aTip) * outerR);
    ctx.lineTo(Math.cos(aBack) * (rootR * 1.04), Math.sin(aBack) * (rootR * 1.04));
  }
  ctx.closePath();

  const bladeGrad = ctx.createRadialGradient(-16, -18, 12, 0, 0, outerR);
  bladeGrad.addColorStop(0, '#4c5e74');
  bladeGrad.addColorStop(0.55, '#2b384a');
  bladeGrad.addColorStop(0.84, '#8d1f36');
  bladeGrad.addColorStop(1, '#ff3655');
  ctx.fillStyle = bladeGrad;
  ctx.fill();

  ctx.strokeStyle = '#ff6b84';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // 2. 원형 강철 디스크 바디 + 원심 컷아웃 홀 4개
  const discGrad = ctx.createLinearGradient(-rootR, -rootR, rootR, rootR);
  discGrad.addColorStop(0, '#5a6e85');
  discGrad.addColorStop(0.45, '#2a3748');
  discGrad.addColorStop(1, '#121926');
  ctx.beginPath();
  ctx.arc(0, 0, rootR * 0.9, 0, Math.PI * 2);
  ctx.fillStyle = discGrad;
  ctx.fill();
  ctx.strokeStyle = '#ff3655';
  ctx.lineWidth = 3;
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const hx = Math.cos(a) * rootR * 0.56;
    const hy = Math.sin(a) * rootR * 0.56;
    ctx.beginPath();
    ctx.arc(hx, hy, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#090e17';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 86, 114, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 3. 중앙 대형 기계 베어링 허브 + 발광 크림슨 코어
  ctx.beginPath();
  ctx.arc(0, 0, rootR * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = '#141d2b';
  ctx.fill();
  ctx.strokeStyle = '#9bb0c7';
  ctx.lineWidth = 3;
  ctx.stroke();

  const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rootR * 0.24);
  coreGrad.addColorStop(0, '#ffffff');
  coreGrad.addColorStop(0.45, '#ff4d6d');
  coreGrad.addColorStop(1, '#850d26');
  ctx.beginPath();
  ctx.arc(0, 0, rootR * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  return toTexture(c, 2);
}

function bakeAbyssTurbine(): Texture {
  const S = 384;
  const [c, ctx] = makeCanvas(S, S);
  const mid = S / 2;
  ctx.translate(mid, mid);

  for (const [rad, width, alpha] of [
    [mid - 16, 2.5, 0.28],
    [130, 3.5, 0.32],
    [76, 2.5, 0.36],
  ] as const) {
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(110, 175, 245, ${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  // 산업용 팬 블레이드 실루엣 (바닥 아래 심연 구조)
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.fillStyle = 'rgba(70, 115, 170, 0.16)';
    ctx.beginPath();
    ctx.moveTo(34, -10);
    ctx.lineTo(mid - 26, -28);
    ctx.lineTo(mid - 20, 8);
    ctx.lineTo(34, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  return toTexture(c);
}

function bakeSoftGlow(): Texture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.56)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.16)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return toTexture(c);
}

function bakeDropShadow(): Texture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  ctx.filter = 'blur(9px)';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.84)';
  drawRoundedRect(ctx, 18, 18, S - 36, S - 36, 12);
  ctx.fill();
  return toTexture(c, 2);
}

function bakeThrusterFlame(): Texture {
  const W = 96;
  const H = 48;
  const [c, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(W, H / 2, 0, H / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.3, 'rgba(125, 232, 255, 0.92)');
  g.addColorStop(0.68, 'rgba(54, 163, 255, 0.44)');
  g.addColorStop(1, 'rgba(54, 163, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(W, H * 0.24);
  ctx.quadraticCurveTo(W * 0.45, H * 0.08, 0, H * 0.5);
  ctx.quadraticCurveTo(W * 0.45, H * 0.92, W, H * 0.76);
  ctx.closePath();
  ctx.fill();
  return toTexture(c);
}

function bakeShieldDome(): Texture {
  const S = 192;
  const [c, ctx] = makeCanvas(S, S);
  const mid = S / 2;
  ctx.translate(mid, mid);

  const r = mid - 6;
  const rg = ctx.createRadialGradient(0, 0, r * 0.38, 0, 0, r);
  rg.addColorStop(0, 'rgba(54, 163, 255, 0.02)');
  rg.addColorStop(0.74, 'rgba(54, 163, 255, 0.16)');
  rg.addColorStop(0.93, 'rgba(165, 243, 252, 0.58)');
  rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * (r - 4);
    const y = Math.sin(a) * (r - 4);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(186, 246, 255, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  return toTexture(c);
}

function bakeFallbackShip(id: ChassisId): Texture {
  const S = 192;
  const [c, ctx] = makeCanvas(S, S);
  ctx.translate(S / 2, S / 2);
  const colors: Record<ChassisId, string> = {
    vanguard: '#36A3FF',
    phantom: '#AC73FF',
    oracle: '#FFD66B',
    bulwark: '#30D998',
    nova: '#F1FAFF',
  };
  ctx.fillStyle = colors[id];
  ctx.beginPath();
  ctx.moveTo(74, 0);
  ctx.lineTo(-48, -62);
  ctx.lineTo(-28, 0);
  ctx.lineTo(-48, 62);
  ctx.closePath();
  ctx.fill();
  return toTexture(c, 2);
}

export function createTeumTexturePack(): TeumTexturePack {
  const created: Texture[] = [];
  const track = (t: Texture): Texture => {
    created.push(t);
    return t;
  };

  return {
    metalFloorTile: track(bakeMetalFloorTile()),
    facilityPlateTile: track(bakeFacilityPlateTile()),
    chamberSpotlight: track(bakeChamberSpotlight()),
    sawBlade: track(bakeSawBlade()),
    abyssTurbine: track(bakeAbyssTurbine()),
    softGlow: track(bakeSoftGlow()),
    dropShadow: track(bakeDropShadow()),
    thrusterFlame: track(bakeThrusterFlame()),
    shieldDome: track(bakeShieldDome()),
    ships: {
      vanguard: track(bakeFallbackShip('vanguard')),
      phantom: track(bakeFallbackShip('phantom')),
      oracle: track(bakeFallbackShip('oracle')),
      bulwark: track(bakeFallbackShip('bulwark')),
      nova: track(bakeFallbackShip('nova')),
    },
    shipCoreAnchors: { ...PBR_SHIP_CORE_ANCHORS },
    destroy() {
      for (const tex of created) {
        if (tex && tex !== Texture.EMPTY) {
          tex.destroy(true);
        }
      }
      created.length = 0;
    },
  };
}

export async function loadTeumTexturePack(): Promise<TeumTexturePack> {
  const [imgVanguard, imgPhantom, imgOracle, imgBulwark, imgNova] = await Promise.all([
    loadImageAsset(shipSpriteUrl('vanguard')),
    loadImageAsset(shipSpriteUrl('phantom')),
    loadImageAsset(shipSpriteUrl('oracle')),
    loadImageAsset(shipSpriteUrl('bulwark')),
    loadImageAsset(shipSpriteUrl('nova')),
  ]);

  const created: Texture[] = [];
  const track = (t: Texture): Texture => {
    created.push(t);
    return t;
  };

  try {
    return {
      metalFloorTile: track(bakeMetalFloorTile()),
      facilityPlateTile: track(bakeFacilityPlateTile()),
      chamberSpotlight: track(bakeChamberSpotlight()),
      sawBlade: track(bakeSawBlade()),
      abyssTurbine: track(bakeAbyssTurbine()),
      softGlow: track(bakeSoftGlow()),
      dropShadow: track(bakeDropShadow()),
      thrusterFlame: track(bakeThrusterFlame()),
      shieldDome: track(bakeShieldDome()),
      ships: {
        vanguard: track(imgVanguard ? imageToTexture(imgVanguard, 2) : bakeFallbackShip('vanguard')),
        phantom: track(imgPhantom ? imageToTexture(imgPhantom, 2) : bakeFallbackShip('phantom')),
        oracle: track(imgOracle ? imageToTexture(imgOracle, 2) : bakeFallbackShip('oracle')),
        bulwark: track(imgBulwark ? imageToTexture(imgBulwark, 2) : bakeFallbackShip('bulwark')),
        nova: track(imgNova ? imageToTexture(imgNova, 2) : bakeFallbackShip('nova')),
      },
      shipCoreAnchors: {
        vanguard: imgVanguard ? PBR_SHIP_CORE_ANCHORS.vanguard : { x: 0.5, y: 0.5 },
        phantom: imgPhantom ? PBR_SHIP_CORE_ANCHORS.phantom : { x: 0.5, y: 0.5 },
        oracle: imgOracle ? PBR_SHIP_CORE_ANCHORS.oracle : { x: 0.5, y: 0.5 },
        bulwark: imgBulwark ? PBR_SHIP_CORE_ANCHORS.bulwark : { x: 0.5, y: 0.5 },
        nova: imgNova ? PBR_SHIP_CORE_ANCHORS.nova : { x: 0.5, y: 0.5 },
      },
      destroy() {
        for (const tex of created) {
          if (tex && tex !== Texture.EMPTY) {
            tex.destroy(true);
          }
        }
        created.length = 0;
      },
    };
  } catch (err) {
    for (const tex of created) {
      try {
        if (tex && tex !== Texture.EMPTY) tex.destroy(true);
      } catch {
        // 부분 초기화 실패 시 정리 오류 무시
      }
    }
    throw err;
  }
}
