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

type MaterialFilter = 'ALL' | TrapCatalogEntry['primaryMaterial'];

const MATERIAL_TABS: ReadonlyArray<{ id: MaterialFilter; label: string }> = [
  { id: 'ALL', label: '전체' },
  { id: 'HEAVY', label: '강철 장애물' },
  { id: 'ENERGY', label: '에너지 공격' },
  { id: 'FLOOR', label: '바닥 방전' },
];

const VERB_LABELS: Record<DodgeVerb | 'all', string> = {
  all: '모든 회피 유형',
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
  { sec: 0, label: '표준 (0초)', sector: '크라이오' },
  { sec: 30, label: '가속 (30초)', sector: '용광로' },
  { sec: 60, label: '극한 (60초)', sector: '고전압' },
];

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
          opacity="0.92"
        />
        <circle cx="12" cy="12" r="3" fill="#050811" />
      </svg>
    );
  }
  if (archetype === 'beam') {
    return (
      <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="9.5" width="20" height="5" rx="1" fill="currentColor" />
        <rect x="2" y="11" width="20" height="2" fill="#FFFFFF" />
        <circle cx="4.5" cy="12" r="2.8" fill="#0d1729" stroke="currentColor" strokeWidth="1.4" />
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
        <path d="M12 12L4 9L6 12L4 15Z" fill="currentColor" opacity="0.58" />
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
        <circle cx="12" cy="12" r="3.6" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg className="trap-glyph-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="6" height="16" rx="1" fill="currentColor" />
      <rect x="15" y="4" width="6" height="16" rx="1" fill="currentColor" />
      <path d="M10.5 12H13.5" stroke="#30F5CF" strokeWidth="2.2" strokeLinecap="round" />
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
  const [matFilter, setMatFilter] = useState<MaterialFilter>('ALL');
  const [verbFilter, setVerbFilter] = useState<DodgeVerb | 'all'>('all');
  const [query, setQuery] = useState('');
  const [revealAll, setRevealAll] = useState<boolean>(true);
  const [selectedKind, setSelectedKind] = useState<string>(
    initialKind ?? catalog[0]?.kind ?? 'wall',
  );
  const [drillSec, setDrillSec] = useState<number>(0);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>(initialKind ? 'detail' : 'list');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((c) => {
      if (matFilter !== 'ALL' && c.primaryMaterial !== matFilter) return false;
      if (verbFilter !== 'all' && c.verb !== verbFilter) return false;
      if (q) {
        const hay = `#${c.number} ${c.nameKo} ${c.kind} ${VERB_LABELS[c.verb]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, matFilter, verbFilter, query]);

  const selectedEntry =
    filtered.find((c) => c.kind === selectedKind) ?? filtered[0] ?? catalog[0];
  const selectedStat = selectedEntry ? profile.codex[selectedEntry.kind] : undefined;
  const selectedSeen = Boolean(selectedStat && selectedStat.encounters > 0);
  const selectedVisible = revealAll || selectedSeen;

  const discoveredCount = Object.values(profile.codex).filter((c) => c.encounters > 0).length;
  const masteredCount = Object.values(profile.codex).filter((c) => c.drillMastered).length;
  const survivalRate =
    selectedStat && selectedStat.encounters > 0
      ? Math.round((selectedStat.survivals / selectedStat.encounters) * 100)
      : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className={`tactical-modal codex-modal is-pane-${mobilePane}`}
        role="dialog"
        aria-modal="true"
        aria-label="함정 도감 및 단독 훈련"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-top">
          <div className="codex-title-group">
            <h2>함정 도감 · 단독 훈련</h2>
            <div className="codex-progress-pills">
              <span>
                조우 <b className="display-num">{discoveredCount}/62</b>
              </span>
              <span>
                마스터 <b className="display-num is-gold">{masteredCount}/62</b>
              </span>
            </div>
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

        {/* 정돈된 AAA 필터 바: 4대 재질 탭 + 회피 유형 선택 + 즉시 검색 */}
        <div className="codex-toolbar">
          <div className="codex-mat-tabs" role="tablist" aria-label="위험 유형 필터">
            {MATERIAL_TABS.map((m) => {
              const cnt =
                m.id === 'ALL'
                  ? catalog.length
                  : catalog.filter((c) => c.primaryMaterial === m.id).length;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={matFilter === m.id}
                  className={`codex-mat-tab mat-${m.id.toLowerCase()} ${
                    matFilter === m.id ? 'is-active' : ''
                  }`}
                  onClick={() => setMatFilter(m.id)}
                >
                  <span>{m.label}</span>
                  <em className="mono-time">{cnt}</em>
                </button>
              );
            })}
          </div>

          <div className="codex-search-controls">
            <select
              className="codex-verb-select"
              aria-label="회피 방법 필터"
              value={verbFilter}
              onChange={(e) => setVerbFilter(e.target.value as DodgeVerb | 'all')}
            >
              {(Object.keys(VERB_LABELS) as Array<DodgeVerb | 'all'>).map((v) => (
                <option key={v} value={v}>
                  {VERB_LABELS[v]}
                </option>
              ))}
            </select>
            <input
              type="search"
              className="codex-search-input"
              placeholder="함정 번호 · 이름 검색…"
              aria-label="함정 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {/* 모바일 전용 목록 ↔ 상세·훈련 전환 바 (데스크톱에서는 숨김) */}
        <div className="codex-mobile-switcher" role="tablist" aria-label="도감 보기 전환">
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'list'}
            className={`codex-mobile-tab ${mobilePane === 'list' ? 'is-active' : ''}`}
            onClick={() => setMobilePane('list')}
          >
            함정 목록 ({filtered.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'detail'}
            className={`codex-mobile-tab ${mobilePane === 'detail' ? 'is-active' : ''}`}
            onClick={() => setMobilePane('detail')}
          >
            상세 · 단독 훈련
          </button>
        </div>

        <div className={`codex-layout mobile-pane-${mobilePane}`}>
          {/* 좌측 62종 아카이브 타일 그리드 */}
          <div className="codex-grid" role="listbox" aria-label="함정 목록">
            {filtered.length === 0 && (
              <p className="empty-note codex-empty">조건에 맞는 함정이 없습니다.</p>
            )}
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
                  onClick={() => {
                    setSelectedKind(entry.kind);
                    setMobilePane('detail');
                  }}
                  onDoubleClick={() => onStartDrill(entry.kind, drillSec)}
                >
                  <div className="codex-cell-top">
                    <span className="cell-num display-num">#{entry.number}</span>
                    <span className={`codex-status-pill ${statusClass}`}>
                      {mastered ? 'MASTER' : seen ? 'SEEN' : 'NEW'}
                    </span>
                  </div>
                  <div className="codex-cell-main">
                    <TrapSilhouetteIcon archetype={entry.primaryArchetype} kind={entry.kind} />
                    <strong className="cell-name">{visible ? entry.nameKo : '???'}</strong>
                  </div>
                  <div className="codex-cell-foot">
                    <span>{VERB_LABELS[entry.verb]}</span>
                    {entry.isComposite && <em className="composite-tag">복합</em>}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 우측 3D 홀로그램 시뮬레이터 인스펙터 */}
          {selectedEntry && (
            <aside className="codex-inspector">
              <button
                type="button"
                className="codex-mobile-back"
                onClick={() => setMobilePane('list')}
              >
                ← 62종 목록으로 돌아가기
              </button>
              <TrapMiniPreview
                kind={selectedEntry.kind}
                startSeconds={drillSec}
                visible={selectedVisible}
              />

              <div className="inspector-body">
                <div className="inspector-head">
                  <div className="inspector-badges">
                    <span
                      className={`material-badge mat-${selectedEntry.primaryMaterial.toLowerCase()}`}
                    >
                      {materialLabelKo(selectedEntry.primaryMaterial)}
                    </span>
                    <span className="verb-pill">{VERB_LABELS[selectedEntry.verb]}</span>
                    {selectedEntry.isComposite && <span className="verb-pill is-warn">복합 패턴</span>}
                  </div>
                  <h3>
                    <span className="display-num inspector-num">#{selectedEntry.number}</span>{' '}
                    {selectedVisible ? selectedEntry.nameKo : '???'}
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
                    <b className="mono-time">{selectedStat?.encounters ?? 0}</b>
                  </div>
                  <div>
                    <span>생존율</span>
                    <b className="mono-time">{survivalRate !== null ? `${survivalRate}%` : '—'}</b>
                  </div>
                  <div>
                    <span>충돌</span>
                    <b className="mono-time danger-text">{selectedStat?.deaths ?? 0}</b>
                  </div>
                  <div>
                    <span>연속 돌파</span>
                    <b className="mono-time">
                      {selectedStat?.drillStreak ?? 0}/5
                      {selectedStat?.drillMastered ? ' ★' : ''}
                    </b>
                  </div>
                </div>

                <div className="drill-config-box">
                  <div className="drill-time-pills" role="radiogroup" aria-label="훈련 난이도">
                    {DRILL_TIMES.map((dt) => (
                      <button
                        key={dt.sec}
                        type="button"
                        role="radio"
                        aria-checked={drillSec === dt.sec}
                        className={`drill-tier-btn ${drillSec === dt.sec ? 'is-active' : ''}`}
                        onClick={() => setDrillSec(dt.sec)}
                      >
                        <strong>{dt.label}</strong>
                        <small>{dt.sector}</small>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="cta-primary full-width"
                    onClick={() => onStartDrill(selectedEntry.kind, drillSec)}
                  >
                    #{selectedEntry.number} {selectedVisible ? selectedEntry.nameKo : '함정'} 단독 훈련 출격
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
