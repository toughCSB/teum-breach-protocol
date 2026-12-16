import React from 'react';

interface TeumLogoProps {
  compact?: boolean;
  hero?: boolean;
  reducedMotion?: boolean;
}

/**
 * 「틈 : BREACH PROTOCOL」 V11 티타늄-시안 에너지 균열 통합 워드마크.
 * 두 개의 건축적 모노리스 사이로 일렉트릭 시안(#00E5FF) 에너지 균열이 새어나오는 공식 브랜드 마크입니다.
 */
export const TeumLogo: React.FC<TeumLogoProps> = ({
  compact = false,
  hero = false,
  reducedMotion = false,
}) => {
  return (
    <div
      className={`teum-brand-lockup ${compact ? 'is-compact' : ''} ${hero ? 'is-hero' : ''} ${
        reducedMotion ? 'is-static' : ''
      }`}
    >
      <h1 className="teum-brand-heading">
        <span className="sr-only">틈 : BREACH PROTOCOL</span>
        <span className="teum-logo-stage">
          <img
            src="/assets/ui/title_logo_v11.png"
            alt="틈 : BREACH PROTOCOL"
            className="teum-logo-art"
            width={1344}
            height={619}
            decoding="async"
          />
          {!reducedMotion && <span className="teum-rift-pulse" aria-hidden="true" />}
        </span>
      </h1>
      {!compact && (
        <p className="teum-tagline">변형되는 공간의 틈을 돌파하는 하이퍼 서바이벌 아케이드</p>
      )}
    </div>
  );
};
