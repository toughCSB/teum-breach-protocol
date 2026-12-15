import React, { useMemo, useState } from 'react';
import type { DodgeVerb, TrapCatalogEntry, VisualArchetype } from '../contracts/sim';
import type { PlayerProfile } from '../platform/storage';
import { materialLabelKo } from '../render/palette';
import { TrapMiniPreview } from './TrapMiniPreview';

interface CodexModalProps {
  catalog: readonly TrapCatalogEntry[];
  profile: PlayerProfile;
  initialKind?: string | null;
  onStartDrill: (kind: string, startSeconds: number) => void;
  onClose: () => void;
}

const VERB_LABELS: Record<DodgeVerb | 'all', string> = {
  all: '전체 (62)',
  gate: '틈새 통과',
  transfer: '구역 이동',
  shelter: '엄폐 대기',
  bait: '조준 유도',
  thread: '탄막 회피',
  cross: '교차 통과',
  beat: '박자 이동',
  follow: '통로 추종',
  pursuit: '추격 따돌리기',
  skip: '왕복 회피',
  unwind: '회전 탈출',
  expand: '외곽 유지',
};

const DRILL_TIMES = [
  { sec: 0, label: '표준 (0초)' },
  { sec: 30, label: '가속 (30초)' },
  { sec: 60, label: '극한 (60초)' },
];

/**
 * 함정 유형별 직관적인 실루엣 아이콘
 */
const TrapSilhouetteIcon: React.FC<{ archetype: VisualArchetype; kind: string }> = ({
  archetype,
  kind,
}) => {
  if (archetype === 'rotor') {
    return (
      <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 2L14 6L18.5 4.5L17.5 9L22 11L18 13.5L19.5 18L15 17L13 21.5L10.5 17.5L6 19L7 14.5L2.5 12.5L6.5 10L5 5.5L9.5 6.5Z"
          fill="currentColor"
          opacity="0.88"
        />
        <circle cx="12" cy="12" r="3" fill="#080D16" />
      </svg>
    );
  }
  if (archetype === 'beam') {
    return (
      <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="10" width="20" height="4" rx="1" fill="currentColor" />
        <rect x="2" y="11.2" width="20" height="1.6" fill="#F1FAFF" />
        <circle cx="4" cy="12" r="2.6" fill="#526477" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (archetype === 'shard') {
    if (kind === 'downpour') {
      return (
        <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 19L4.5 11L7 13L9.5 11Z" fill="currentColor" />
          <path d="M12 21L9.5 8L12 10.5L14.5 8Z" fill="currentColor" />
          <path d="M17 17L14.5 6L17 8.5L19.5 6Z" fill="currentColor" />
        </svg>
      );
    }
    return (
      <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M21 12L11 6.5L13 12L11 17.5Z" fill="currentColor" />
        <path d="M12 12L4 9L6 12L4 15Z" fill="currentColor" opacity="0.55" />
      </svg>
    );
  }
  if (archetype === 'hatch') {
    return (
      <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="8" height="8" rx="1" fill="currentColor" />
        <rect x="13" y="13" width="8" height="8" rx="1" fill="currentColor" />
        <rect x="13" y="3" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
        <rect x="3" y="13" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
      </svg>
    );
  }
  if (archetype === 'drone') {
    return (
      <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,3 20,8 20,16 12,21 4,16 4,8" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="3.5" fill="currentColor" />
      </svg>
    );
  }
  // crusher: 이동 벽 / 피스톤 / 셔터
  return (
    <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="6" height="16" rx="1" fill="currentColor" />
      <rect x="15" y="4" width="6" height="16" rx="1" fill="currentColor" />
      <path d="M10.5 12H13.5" stroke="#30F5CF" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

export const CodexModal: React.FC<CodexModalProps> = ({
  catalog,
  profile,
  initialKind,
  onStartDrill,
  onClose,
}) => {
  const [verbFilter, setVerbFilter] = useState<DodgeVerb | 'all'>('all');
  const [revealAll, setRevealAll] = useState<boolean>(true);
  const [selectedKind, setSelectedKind] = useState<string>(
    initialKind ?? catalog[0]?.kind ?? 'wall',
  );
  const [drillSec, setDrillSec] = useState<number>(0);

  const filtered = useMemo(
    () => (verbFilter === 'all' ? catalog : catalog.filter((c) => c.verb === verbFilter)),
    [catalog, verbFilter],
  );

  const selectedEntry =
    filtered.find((c) => c.kind === selectedKind) ?? filtered[0] ?? catalog[0];
  const selectedStat = selectedEntry ? profile.codex[selectedEntry.kind] : undefined;
  const selectedSeen = Boolean(selectedStat && selectedStat.encounters > 0);
  const selectedVisible = revealAll || selectedSeen;

  const discoveredCount = Object.values(profile.codex).filter((c) => c.encounters > 0).length;
  const masteredCount = Object.values(profile.codex).filter((c) => c.drillMastered).length;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="tactical-modal codex-modal"
        role="dialog"
        aria-modal="true"
        aria-label="함정 도감 및 단독 훈련"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-top">
          <div>
            <h2>함정 도감 · 단독 훈련</h2>
            <p className="modal-lead">
              조우 <strong className="mono-time">{discoveredCount}/62</strong> · 마스터{' '}
              <strong className="mono-time">{masteredCount}/62</strong>
            </p>
          </div>
          <div className="modal-top-actions">
            <label className="inline-toggle">
              <input
                type="checkbox"
                checked={revealAll}
                onChange={(e) => setRevealAll(e.target.checked)}
              />
              <span>전체 함정 열람</span>
            </label>
            <button type="button" className="metal-btn compact" onClick={onClose}>
              닫기 <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <div className="verb-filter-bar" role="tablist" aria-label="회피 방법 필터">
          {(Object.keys(VERB_LABELS) as Array<DodgeVerb | 'all'>).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={verbFilter === v}
              className={`filter-pill ${verbFilter === v ? 'is-active' : ''}`}
              onClick={() => setVerbFilter(v)}
            >
              {VERB_LABELS[v]}
            </button>
          ))}
        </div>

        <div className="codex-layout">
          <div className="codex-grid" role="listbox" aria-label="함정 목록">
            {filtered.map((entry) => {
              const stat = profile.codex[entry.kind];
              const seen = Boolean(stat && stat.encounters > 0);
              const mastered = Boolean(stat?.drillMastered);
              const visible = revealAll || seen;
              const isSelected = selectedEntry?.kind === entry.kind;
              const statusClass = mastered ? 'is-mastered' : seen ? 'is-seen' : 'is-unseen';

              return (
                <button
                  key={entry.kind}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`codex-cell mat-${entry.primaryMaterial.toLowerCase()} ${statusClass} ${
                    isSelected ? 'is-selected' : ''
                  }`}
                  onClick={() => setSelectedKind(entry.kind)}
                  onDoubleClick={() => onStartDrill(entry.kind, drillSec)}
                >
                  <div className="codex-cell-top">
                    <span className="cell-num">#{entry.number}</span>
                    <span
                      className={`codex-status-dot ${statusClass}`}
                      title={mastered ? '마스터 완료' : seen ? '조우함' : '미조우'}
                    />
                  </div>
                  <div className="codex-cell-main">
                    <TrapSilhouetteIcon archetype={entry.primaryArchetype} kind={entry.kind} />
                    <strong className="cell-name">{visible ? entry.nameKo : '???'}</strong>
                  </div>
                  <span className="cell-meta">
                    {materialLabelKo(entry.primaryMaterial)}
                    {entry.isComposite ? ' · 복합' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedEntry && (
            <aside className="codex-inspector">
              <TrapMiniPreview
                kind={selectedEntry.kind}
                startSeconds={drillSec}
                visible={selectedVisible}
              />

              <div className="inspector-body">
                <div className="inspector-head">
                  <div className="inspector-badges">
                    <span className={`material-badge mat-${selectedEntry.primaryMaterial.toLowerCase()}`}>
                      {materialLabelKo(selectedEntry.primaryMaterial)}
                    </span>
                    <span className="verb-pill">{VERB_LABELS[selectedEntry.verb]}</span>
                  </div>
                  <h3>
                    #{selectedEntry.number} {selectedVisible ? selectedEntry.nameKo : '???'}
                  </h3>
                </div>

                <p className="inspector-desc">
                  {selectedVisible
                    ? selectedEntry.summaryKo
                    : '실전에서 만나거나 상단의 [전체 함정 열람]을 켜면 상세 정보가 공개됩니다.'}
                </p>

                <div className="telemetry-grid">
                  <div>
                    <span>조우</span>
                    <b className="mono-time">{selectedStat?.encounters ?? 0}회</b>
                  </div>
                  <div>
                    <span>통과</span>
                    <b className="mono-time">{selectedStat?.survivals ?? 0}회</b>
                  </div>
                  <div>
                    <span>충돌</span>
                    <b className="mono-time danger-text">{selectedStat?.deaths ?? 0}회</b>
                  </div>
                  <div>
                    <span>마스터</span>
                    <b className="mono-time">
                      {selectedStat?.drillStreak ?? 0}/5
                      {selectedStat?.drillMastered ? ' ★' : ''}
                    </b>
                  </div>
                </div>

                <div className="drill-config-box">
                  <span className="section-label">훈련 난이도</span>
                  <div className="drill-time-pills">
                    {DRILL_TIMES.map((dt) => (
                      <button
                        key={dt.sec}
                        type="button"
                        className={`filter-pill ${drillSec === dt.sec ? 'is-active' : ''}`}
                        onClick={() => setDrillSec(dt.sec)}
                      >
                        {dt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="cta-primary full-width"
                    onClick={() => onStartDrill(selectedEntry.kind, drillSec)}
                  >
                    #{selectedEntry.number} {selectedVisible ? selectedEntry.nameKo : '함정'} 훈련 시작
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </section>
    </div>
  );
};
