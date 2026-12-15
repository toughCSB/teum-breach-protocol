import React, { useId } from 'react';

interface TeumLogoProps {
  compact?: boolean;
  hero?: boolean;
}

/**
 * 「틈 : BREACH PROTOCOL」 AAA 키네틱 기하학 워드마크.
 * 뭉툭한 아이콘형 박스를 폐기하고, 날카로운 순백 기하학 「틈」 레터링의 중앙을
 * 미세하게 갈라 일렉트릭 시안-민트 광학 슬릿(Optical Breach Slit)이 가로지르는
 * 최신 스팀/콘솔 하이엔드 아케이드 타이틀 아이덴티티를 구현합니다.
 */
export const TeumLogo: React.FC<TeumLogoProps> = ({ compact = false, hero = false }) => {
  const uid = useId().replace(/:/g, '');
  const gradMain = `teum-face-${uid}`;
  const gradSlit = `teum-slit-${uid}`;
  const filterGlow = `teum-glow-${uid}`;

  return (
    <div className={`teum-logo-lockup ${compact ? 'is-compact' : ''} ${hero ? 'is-hero' : ''}`}>
      <div className="teum-glyph-stage" aria-hidden="true">
        <svg
          className="teum-glyph-svg"
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={gradMain} x1="16" y1="8" x2="104" y2="112" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#E4F3FF" />
              <stop offset="100%" stopColor="#9EC3E6" />
            </linearGradient>
            <linearGradient id={gradSlit} x1="0" y1="60" x2="120" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#36A3FF" stopOpacity="0" />
              <stop offset="18%" stopColor="#38BDF8" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="82%" stopColor="#30F5CF" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#30F5CF" stopOpacity="0" />
            </linearGradient>
            <filter id={filterGlow} x="-24%" y="-80%" width="148%" height="260%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 외곽 초정밀 광학 파인더 코너 틱 */}
          <path d="M6 18V6H18" stroke="#38BDF8" strokeOpacity="0.55" strokeWidth="1.5" />
          <path d="M102 6H114V18" stroke="#38BDF8" strokeOpacity="0.55" strokeWidth="1.5" />
          <path d="M6 102V114H18" stroke="#30F5CF" strokeOpacity="0.55" strokeWidth="1.5" />
          <path d="M102 114H114V102" stroke="#30F5CF" strokeOpacity="0.55" strokeWidth="1.5" />

          {/* 초성 'ㅌ' — 날카로운 45도 컷 기하학 모노그램 */}
          <g className="teum-glyph-upper">
            <path
              d="M24 14H98L92 24H37V31H86L82 40H37V47H96L91 56H24V14Z"
              fill={`url(#${gradMain})`}
            />
            <rect x="24" y="31" width="4" height="9" fill="#FF3655" />
          </g>

          {/* 중앙 광학 '틈(Breach Slit)' — 중성 'ㅡ' 자체가 좌우로 갈라지며 빛을 분출 */}
          <g className="teum-slit-beam" filter={`url(#${filterGlow})`}>
            <rect x="2" y="61" width="116" height="4.5" rx="2.25" fill={`url(#${gradSlit})`} />
            <rect x="18" y="62.2" width="84" height="2" rx="1" fill="#FFFFFF" />
          </g>
          <g className="teum-glyph-mid">
            <path d="M10 60.5H52L49 66H13L10 60.5Z" fill="#0B1324" stroke="#38BDF8" strokeWidth="1.2" />
            <path d="M68 60.5H110L107 66H71L68 60.5Z" fill="#0B1324" stroke="#30F5CF" strokeWidth="1.2" />
            {/* 중앙 틈새를 가르는 다이아몬드 코어 */}
            <polygon points="60,57.5 65.5,63.25 60,69 54.5,63.25" fill="#FFFFFF" />
          </g>

          {/* 종성 'ㅁ' — 하단 개방형 프레임 */}
          <g className="teum-glyph-lower">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M24 75H96V108H24V75ZM37 85V98H83V85H37Z"
              fill={`url(#${gradMain})`}
            />
            <rect x="52" y="90.5" width="16" height="2.2" rx="1.1" fill="#30F5CF" />
          </g>
        </svg>
      </div>

      <div className="teum-title-text">
        <h1 className="teum-display-title">
          <span className="sr-only">틈 : </span>
          <span className="teum-sub-title">BREACH PROTOCOL</span>
        </h1>
        <span className="teum-title-bar" aria-hidden="true" />
        <p className="teum-tagline">변형되는 공간의 틈을 읽어 생존하는 하이퍼 아케이드</p>
      </div>
    </div>
  );
};
