import React, { useEffect } from 'react';
import type { RunSummary, TrapCatalogEntry } from '../contracts/sim';
import type { AchievementDef, PlayerProfile } from '../platform/storage';
import { materialLabelKo } from '../render/palette';

interface ResultOverlayProps {
  summary: RunSummary;
  profile: PlayerProfile;
  killerEntry?: TrapCatalogEntry;
  isNewPb: boolean;
  newlyUnlocked: readonly AchievementDef[];
  canRewind: boolean;
  canBlackbox: boolean;
  formatTimeMs: (ms: number) => string;
  onRetry: () => void;
  onRewindTakeover: () => void;
  onOpenBlackbox: () => void;
  onDrillKiller: (kind: string) => void;
  onNextDrillTrap?: () => void;
  onBackToTitle: () => void;
}

export const ResultOverlay: React.FC<ResultOverlayProps> = ({
  summary,
  profile,
  killerEntry,
  isNewPb,
  newlyUnlocked,
  canRewind,
  canBlackbox,
  formatTimeMs,
  onRetry,
  onRewindTakeover,
  onOpenBlackbox,
  onDrillKiller,
  onNextDrillTrap,
  onBackToTitle,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyR') {
        e.preventDefault();
        onRetry();
      } else if (e.code === 'KeyF' && canRewind) {
        e.preventDefault();
        onRewindTakeover();
      } else if (e.code === 'KeyB' && canBlackbox) {
        e.preventDefault();
        onOpenBlackbox();
      } else if (e.code === 'KeyT' && summary.killerKind) {
        e.preventDefault();
        onDrillKiller(summary.killerKind);
      } else if (e.code === 'Escape') {
        e.preventDefault();
        onBackToTitle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    canBlackbox,
    canRewind,
    onBackToTitle,
    onDrillKiller,
    onOpenBlackbox,
    onRetry,
    onRewindTakeover,
    summary.killerKind,
  ]);

  const bestMs =
    summary.mode === 'pure'
      ? profile.bestPureMs
      : summary.mode === 'daily' && summary.dailyKey
        ? profile.bestDailyMs[summary.dailyKey] ?? 0
        : profile.bestByChassis[summary.chassis] ?? 0;

  const killerStat = summary.killerKind ? profile.codex[summary.killerKind] : undefined;
  const killerMat = summary.killerMaterial ?? killerEntry?.primaryMaterial;

  // 최고 기록과의 차이 또는 다음 구간 목표 계산
  const gapToBestMs = !summary.practiceOnly && summary.mode !== 'drill' && bestMs > summary.scoreMs
    ? bestMs - summary.scoreMs
    : 0;

  const statusLabel =
    summary.mode === 'drill'
      ? summary.outcome === 'cleared'
        ? '단독 훈련 통과'
        : '훈련 중 충돌'
      : summary.practiceOnly
        ? summary.redeemedTargetSegment
          ? '사망 구간 돌파 성공'
          : '재조종 연습 종료'
        : summary.outcome === 'interrupted'
          ? '출격 중단'
          : isNewPb
            ? '최고 기록 경신'
            : '생존 종료';

  return (
    <section className="result-overlay" aria-label="출격 결과">
      <div className="result-panel">
        <div className="result-header-line">
          <span
            className={`status-kicker outcome-${summary.outcome} ${isNewPb || summary.redeemedTargetSegment ? 'is-gold' : ''}`}
          >
            {statusLabel}
          </span>
          {summary.mode !== 'drill' && !summary.practiceOnly && (
            <span className="result-sector-badge">섹터 0{summary.maxSector}</span>
          )}
        </div>

        {/* 대형 고정폭 생존 시간 & 최고 기록과의 차이 */}
        <div className="result-hero-score">
          <time className={`display-num ${isNewPb ? 'is-pb-gold' : ''}`}>
            {formatTimeMs(summary.scoreMs)}
          </time>

          {isNewPb && (
            <p className="result-delta-line is-gold">
              ★ 새로운 최고 기록을 달성했습니다
            </p>
          )}
          {!isNewPb && gapToBestMs > 0 && (
            <p className="result-delta-line">
              최고 기록까지 <strong className="mono-time">{(gapToBestMs / 1000).toFixed(2)}초</strong>
            </p>
          )}
          {!isNewPb && gapToBestMs === 0 && summary.mode !== 'drill' && !summary.practiceOnly && bestMs > 0 && (
            <p className="result-delta-line">
              최고 기록 <strong className="mono-time">{formatTimeMs(bestMs)}</strong>
            </p>
          )}
          {summary.mode === 'drill' && summary.drillKind && (
            <p className="result-delta-line">
              연속 통과{' '}
              <strong className="mono-time">
                {profile.codex[summary.drillKind]?.drillStreak ?? 0} / 5
              </strong>
              {profile.codex[summary.drillKind]?.drillMastered ? ' · 마스터 완료' : ''}
            </p>
          )}
        </div>

        {/* 명확한 피격 원인 + 원클릭 단독 훈련 */}
        {summary.killerKind && (
          <div className="killer-card">
            <div className="killer-info">
              <strong>
                #{summary.killerNumber ?? '??'} {summary.killerNameKo ?? summary.killerKind}에 충돌
              </strong>
              <small>
                {killerMat ? materialLabelKo(killerMat) : '위험 장애물'} · 조우{' '}
                {killerStat?.encounters ?? 1}회 / 충돌 {killerStat?.deaths ?? 1}회
              </small>
            </div>
            {summary.mode !== 'drill' && (
              <button
                type="button"
                className="metal-btn compact"
                onClick={() => onDrillKiller(summary.killerKind!)}
              >
                <kbd>T</kbd> 단독 훈련
              </button>
            )}
          </div>
        )}

        {/* 핵심 지표 한 줄 요약 */}
        <div className="run-micro-stats">
          <span>근접 회피 {summary.grazeCount}회</span>
          <span>조우 함정 {summary.encounteredKinds.length}종</span>
          {summary.practiceOnly && <span className="warn-text">재조종 연습</span>}
        </div>

        {newlyUnlocked.length > 0 && (
          <div className="unlocked-toast-list">
            {newlyUnlocked.map((a) => (
              <div key={a.id} className="unlocked-toast">
                <strong>업적 달성 · {a.titleKo}</strong>
                <span>{a.descKo}</span>
              </div>
            ))}
          </div>
        )}

        {/* 핵심 3대 액션: 즉시 재도전 [R] -> 사망 1초 전 연습 [F] -> 블랙박스 다시보기 [B] */}
        <div className="result-cta-stack">
          <button type="button" className="cta-primary result-main-btn" autoFocus onClick={onRetry}>
            <kbd>R</kbd>
            <span>{summary.mode === 'drill' ? '같은 함정 다시 훈련' : '즉시 재도전'}</span>
          </button>

          {canRewind && (
            <button type="button" className="cta-rewind result-rewind-btn" onClick={onRewindTakeover}>
              <kbd>F</kbd>
              <span>사망 1초 전부터 직접 연습</span>
            </button>
          )}

          <div className="result-secondary-row">
            {canBlackbox && (
              <button type="button" className="metal-btn" onClick={onOpenBlackbox}>
                <kbd>B</kbd> 블랙박스 다시보기
              </button>
            )}
            {summary.mode === 'drill' && onNextDrillTrap && (
              <button type="button" className="metal-btn" onClick={onNextDrillTrap}>
                다음 함정 훈련
              </button>
            )}
            <button type="button" className="metal-btn" onClick={onBackToTitle}>
              <kbd>Esc</kbd> 메인 화면
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
