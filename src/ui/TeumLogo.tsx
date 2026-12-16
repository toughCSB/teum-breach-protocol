import React from 'react';

interface TeumLogoProps {
  compact?: boolean;
  hero?: boolean;
}

/**
 * 「틈 : BREACH PROTOCOL」 2026 네오-키네틱 AAA 타이틀 로고 아트워크.
 * 순백·옵시디언 건축적 '틈' 글자를 일렉트릭 시안 & 핫 크림슨 에너지 슬래시가 가르는 공식 브랜드 락업입니다.
 */
export const TeumLogo: React.FC<TeumLogoProps> = ({ compact = false, hero = false }) => {
  return (
    <div className={`teum-brand-lockup ${compact ? 'is-compact' : ''} ${hero ? 'is-hero' : ''}`}>
      <h1 className="teum-brand-heading">
        <span className="sr-only">틈 : BREACH PROTOCOL</span>
        <img
          src="/assets/ui/title_logo_wide.png"
          alt="틈 : BREACH PROTOCOL"
          className="teum-logo-art"
          width={1117}
          height={316}
          decoding="async"
        />
      </h1>
      <div className="teum-tagline-row">
        <span className="teum-tagline-bar" aria-hidden="true" />
        <p className="teum-tagline">변형되는 3D 공간의 틈을 돌파하는 하이퍼 서바이벌 아케이드</p>
      </div>
    </div>
  );
};
