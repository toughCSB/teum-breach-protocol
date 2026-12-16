import React from 'react';
import type { ChassisId, ChassisSpec } from '../contracts/sim';
import type { PlayerProfile } from '../platform/storage';
import { CHASSIS_SKINS } from '../render/palette';
import { PBR_SHIP_CORE_ANCHORS, shipSpriteUrl } from '../render/textureAtlas';

interface HangarModalProps {
  chassisList: readonly ChassisSpec[];
  profile: PlayerProfile;
  formatTimeMs: (ms: number) => string;
  onSelectChassis: (id: ChassisId) => void;
  onSelectSkin: (chassis: ChassisId, skinId: string) => void;
  onLaunch: () => void;
  onClose: () => void;
}

const AUTO_TRAIT_NOTE: Record<ChassisId, string> = {
  vanguard: '피격 1회를 흡수하며, 배리어 소모 후 18초마다 자동 재충전됩니다.',
  phantom: '작은 1.8px 코어와 112% 속도. 6.5초마다 에너지 공격을 무피해로 통과합니다.',
  oracle: '안전지대를 상시 표시하며, 함정이 26px 안으로 다가오면 1.6초 자동 감속합니다.',
  bulwark: '안정적인 84% 속도, 장갑 3칸, 탄막 요격 및 바닥 탈출 유예 위성을 운용합니다.',
  nova: '넓은 스침 감지로 3회 근접 회피 시 0.65초 완전 무적과 128% 가속이 발동합니다.',
};

function ShipPbrShowcase({
  id,
  color,
  isCustomSkin,
}: {
  id: ChassisId;
  color: string;
  isCustomSkin: boolean;
}) {
  const anchorX = PBR_SHIP_CORE_ANCHORS[id]?.x ?? 0.5;
  const coreTopPct = 50 + (0.5 - anchorX) * 85.33;

  return (
    <div
      className="hangar-ship-stage"
      style={{ '--hangar-glow': color } as React.CSSProperties}
      aria-hidden="true"
    >
      <div className="hangar-holo-ring" />
      {id === 'bulwark' && (
        <>
          <svg viewBox="-12 -12 24 24" className="hangar-wingman-drone is-left">
            <polygon points="0,-9 7,6 0,3 -7,6" fill="#10b981" stroke="#a7f3d0" strokeWidth="1.8" />
            <circle cx="0" cy="-1" r="2.2" fill="#ffffff" />
          </svg>
          <svg viewBox="-12 -12 24 24" className="hangar-wingman-drone is-right is-standby-slot">
            <polygon points="0,-9 7,6 0,3 -7,6" fill="#10b981" stroke="#a7f3d0" strokeWidth="1.8" />
            <circle cx="0" cy="-1" r="2.2" fill="#ffffff" />
          </svg>
        </>
      )}
      <img
        src={shipSpriteUrl(id)}
        alt=""
        className="hangar-ship-render"
        style={
          isCustomSkin
            ? { filter: `drop-shadow(0 0 16px ${color}) saturate(1.15)` }
            : undefined
        }
      />
      <span
        className="hangar-core-reticle"
        style={{ top: `${coreTopPct.toFixed(2)}%`, transform: 'translate(-50%, -50%)', left: '50%' }}
      />
    </div>
  );
}

export const HangarModal: React.FC<HangarModalProps> = ({
  chassisList,
  profile,
  formatTimeMs,
  onSelectChassis,
  onSelectSkin,
  onLaunch,
  onClose,
}) => {
  const current =
    chassisList.find((c) => c.id === profile.selectedChassis) ?? chassisList[0];
  const skins = CHASSIS_SKINS[current.id] ?? CHASSIS_SKINS.vanguard;
  const bestMs = profile.bestByChassis[current.id] ?? 0;
  const masteryMs = Math.max(bestMs, profile.masteryByChassis?.[current.id] ?? 0);
  const activeSkinId = profile.selectedSkins[current.id] ?? 'default';
  const activeSkin = skins.find((s) => s.id === activeSkinId) ?? skins[0];

  const speedBars = Math.max(1, Math.min(5, Math.round((current.speedMultiplier / 1.12) * 5)));

  return (
    <div className="modal-backdrop is-hangar-backdrop" onClick={onClose}>
      <section
        className="tactical-modal hangar-modal"
        role="dialog"
        aria-modal="true"
        aria-label="기체 격납고"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-top">
          <div>
            <h2>기체 격납고</h2>
            <p className="modal-lead">
              실시간 격리실 시연에서 선택한 기체의 자동 능력을 바로 확인할 수 있습니다.
            </p>
          </div>
          <button type="button" className="metal-btn compact" onClick={onClose}>
            닫기 <kbd>Esc</kbd>
          </button>
        </header>

        <div className="chassis-tabs" role="tablist">
          {chassisList.map((ch) => {
            const selected = ch.id === current.id;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`chassis-tab ${selected ? 'is-active' : ''}`}
                style={{ '--chassis-accent': ch.accentHex } as React.CSSProperties}
                onClick={() => onSelectChassis(ch.id)}
              >
                <div className="chassis-tab-row">
                  <img src={shipSpriteUrl(ch.id)} alt="" className="chassis-tab-thumb" />
                  <div className="chassis-tab-copy">
                    <span className="tab-code">{ch.roleKo}</span>
                    <strong>{ch.nameKo}</strong>
                    <small>{ch.verbKo}</small>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="hangar-grid">
          <div className="hangar-preview-pane">
            <ShipPbrShowcase
              id={current.id}
              color={activeSkin.css}
              isCustomSkin={activeSkin.id !== 'default'}
            />
            <div className="hangar-core-caption">
              <span className="core-dot" /> 중앙 흰색 코어만 충돌 판정 ({current.coreRadius.toFixed(1)}px)
            </div>
            <div className="hangar-best-strip">
              <span>최고 기록</span>
              <b className="mono-time">{bestMs > 0 ? formatTimeMs(bestMs) : '00:00.00'}</b>
              <small>{profile.runsByChassis[current.id] ?? 0}회 출격</small>
            </div>
          </div>

          <div className="hangar-specs-pane">
            <div className="spec-headline">
              <div>
                <span className="role-pill">{current.roleKo}</span>
                <h3>{current.nameKo}</h3>
              </div>
              <span className="verb-badge" style={{ color: activeSkin.css }}>
                {current.verbKo}
              </span>
            </div>

            <div className="stat-meters">
              <div className="meter-row">
                <span>이동 속도 ({Math.round(current.speedMultiplier * 100)}%)</span>
                <div className="pip-bar">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <i key={n} className={n <= speedBars ? 'on' : ''} />
                  ))}
                </div>
              </div>
              <div className="meter-row">
                <span>보호 장갑</span>
                <b>{current.maxBarriers > 0 ? `${current.maxBarriers}칸` : '없음'}</b>
              </div>
            </div>

            <div className="ability-box">
              <div className="ability-item">
                <span className="ability-tag">기본 특성</span>
                <div>
                  <strong>{current.passiveNameKo}</strong>
                  <p>{current.passiveDescKo}</p>
                </div>
              </div>
              <div className="ability-item">
                <span className="ability-tag is-active">자동 발동</span>
                <div>
                  <strong>{current.activeNameKo}</strong>
                  <p>{current.activeDescKo}</p>
                </div>
              </div>
              <p className="material-rule-note">{AUTO_TRAIT_NOTE[current.id]}</p>
            </div>

            <div className="skin-selector">
              <span className="section-label">기체 도장 (생존 기록 달성 시 해금)</span>
              <div className="skin-row">
                {skins.map((sk) => {
                  const unlocked = masteryMs >= sk.unlockMs;
                  const chosen = sk.id === activeSkin.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      disabled={!unlocked}
                      className={`skin-chip ${chosen ? 'is-selected' : ''} ${!unlocked ? 'is-locked' : ''}`}
                      onClick={() => unlocked && onSelectSkin(current.id, sk.id)}
                    >
                      <span className="skin-swatch" style={{ background: sk.css }} />
                      <span>{sk.nameKo}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <footer className="modal-footer">
          <span className="footer-hint">
            퓨어 클래식에서는 외형만 반영되며 원작과 동일한 판정으로 진행합니다.
          </span>
          <button type="button" className="cta-primary" onClick={onLaunch}>
            <span>이 기체로 시작</span>
            <kbd>Enter</kbd>
          </button>
        </footer>
      </section>
    </div>
  );
};
