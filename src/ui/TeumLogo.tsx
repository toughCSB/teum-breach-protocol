import React from 'react';

interface TeumLogoProps {
  compact?: boolean;
  hero?: boolean;
}

/**
 * 「틈 : BREACH PROTOCOL」 2026 모던 기하학 키네틱 SVG 타이틀 로고.
 * ㅌ(상단 블록)과 ㅁ(하단 블록)이 맞물려 있다가 벌어지며,
 * 중앙 ㅡ(빛의 틈) 사이로 순백·시안 광학 슬릿이 열리는 브랜드 시그니처입니다.
 */
export const TeumLogo: React.FC<TeumLogoProps> = ({ compact = false, hero = false }) => {
  return (
    <div className={`teum-brand-lockup ${compact ? 'is-compact' : ''} ${hero ? 'is-hero' : ''}`}>
      <h1 className="teum-brand-heading">
        <span className="sr-only">틈 : BREACH PROTOCOL</span>

        <span className="teum-glyph-stage" aria-hidden="true">
          <svg
            viewBox="0 0 128 136"
            className="teum-glyph-svg"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="teum-metal-top" x1="16" y1="6" x2="112" y2="56" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="68%" stopColor="#E2ECF7" />
                <stop offset="100%" stopColor="#A9C1D9" />
              </linearGradient>
              <linearGradient id="teum-metal-bottom" x1="16" y1="80" x2="112" y2="130" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#EAF2FA" />
                <stop offset="65%" stopColor="#CBD9E8" />
                <stop offset="100%" stopColor="#8FA7C2" />
              </linearGradient>
              <linearGradient id="teum-slit-beam" x1="0" y1="68" x2="128" y2="68" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
                <stop offset="18%" stopColor="#38BDF8" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#FFFFFF" stopOpacity="1" />
                <stop offset="82%" stopColor="#30F5CF" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#30F5CF" stopOpacity="0" />
              </linearGradient>
              <filter id="teum-slit-glow" x="-24%" y="-240%" width="148%" height="580%">
                <feGaussianBlur stdDeviation="4.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* 상단 초성 「ㅌ」 — 정교한 모따기 기하학 강철 획 */}
            <g className="teum-glyph-top">
              <path
                d="M22 10H108L102 22H36V31H96L91 42H36V48H106L100 59H22V10Z"
                fill="url(#teum-metal-top)"
              />
              {/* 미세 건축 노치 포인트 */}
              <rect x="22" y="10" width="4" height="12" fill="#38BDF8" />
            </g>

            {/* 중앙 중성 「ㅡ」 — 실제로 갈라진 '틈' 사이로 터져 나오는 빛의 슬릿 */}
            <g className="teum-glyph-slit">
              <rect
                x="4"
                y="65.5"
                width="120"
                height="5"
                rx="2.5"
                fill="url(#teum-slit-beam)"
                filter="url(#teum-slit-glow)"
              />
              <rect x="18" y="67" width="92" height="2" rx="1" fill="#FFFFFF" />
            </g>

            {/* 하단 종성 「ㅁ」 — 묵직한 건축적 하부 격벽 */}
            <g className="teum-glyph-bottom">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M22 79H106V119L96 129H22V79ZM36 91V117H92V91H36Z"
                fill="url(#teum-metal-bottom)"
              />
            </g>
          </svg>
        </span>

        <span className="teum-wordmark-stack">
          <span className="teum-sub-title">BREACH PROTOCOL</span>
          <span className="teum-tagline">움직이는 공간의 틈을 찾아 살아남는 아케이드</span>
        </span>
      </h1>
    </div>
  );
};
