import React from 'react';

interface TeumLogoProps {
  compact?: boolean;
  hero?: boolean;
}

/**
 * 「틈 : BREACH PROTOCOL」 나노바나나3 3D 메탈릭·광학 시그니처 타이틀 로고.
 */
export const TeumLogo: React.FC<TeumLogoProps> = ({ compact = false, hero = false }) => {
  return (
    <div className={`teum-logo-lockup ${compact ? 'is-compact' : ''} ${hero ? 'is-hero' : ''}`}>
      <h1 className="teum-logo-heading">
        <span className="sr-only">틈 : BREACH PROTOCOL</span>
        <img
          src="/assets/ui/title_logo_wide.png"
          alt="틈 : BREACH PROTOCOL"
          className="teum-logo-art"
          width={1100}
          height={251}
          decoding="async"
        />
      </h1>
      <p className="teum-tagline">변형되는 3D 공간의 틈을 읽어 생존하는 하이퍼 아케이드</p>
    </div>
  );
};
