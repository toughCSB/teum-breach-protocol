import React, { useEffect, useState } from 'react';
import type { ChassisId, ChassisSpec, GameMode, ReplayRecord } from '../contracts/sim';
import {
  ACHIEVEMENTS,
  fetchLeaderboard,
  getTodayKey,
  loadBestReplay,
  type LeaderboardEntry,
  type PlayerProfile,
} from '../platform/storage';

interface LeaderboardModalProps {
  chassisList: readonly ChassisSpec[];
  profile: PlayerProfile;
  formatTimeMs: (ms: number) => string;
  onUpdateNickname: (nickname: string) => void;
  onWatchBestReplay?: (record: ReplayRecord) => void;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  chassisList,
  profile,
  formatTimeMs,
  onUpdateNickname,
  onWatchBestReplay,
  onClose,
}) => {
  const [tab, setTab] = useState<'records' | 'achievements'>('records');
  const [boardMode, setBoardMode] = useState<Exclude<GameMode, 'drill'>>(profile.selectedMode);
  const [boardChassis, setBoardChassis] = useState<ChassisId>(profile.selectedChassis);
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [source, setSource] = useState<'server' | 'local'>('local');
  const [loading, setLoading] = useState(false);

  const [nickInput, setNickInput] = useState(profile.nickname);
  const [nickError, setNickError] = useState('');

  const todayKey = getTodayKey();
  const scopedBestReplay = loadBestReplay({
    mode: boardMode,
    chassis: boardMode === 'tactical' ? boardChassis : undefined,
    dailyKey: boardMode === 'daily' ? todayKey : undefined,
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLeaderboard({
      mode: boardMode,
      chassis: boardMode === 'tactical' ? boardChassis : undefined,
      dailyKey: boardMode === 'daily' ? todayKey : undefined,
      myNickname: profile.nickname,
    })
      .then((res) => {
        if (!cancelled) {
          setRows(res.rows);
          setSource(res.source);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [boardMode, boardChassis, profile.nickname, todayKey]);

  const handleSaveNick = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nickInput.trim();
    if (!/^[가-힣a-zA-Z0-9_-]{2,12}$/.test(trimmed)) {
      setNickError('한글·영문·숫자 2~12자로 입력해 주세요.');
      return;
    }
    setNickError('');
    onUpdateNickname(trimmed);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="tactical-modal leaderboard-modal"
        role="dialog"
        aria-modal="true"
        aria-label="순위 및 업적"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-top">
          <div>
            <h2>순위 · 업적</h2>
            <p className="modal-lead">
              {source === 'server' ? '서버 검증 완료 기록' : '로컬 저장 기록'} · 달성 업적{' '}
              <strong className="mono-time">
                {profile.unlockedAchievements.length}/{ACHIEVEMENTS.length}
              </strong>
            </p>
          </div>
          <div className="modal-top-actions">
            <button
              type="button"
              className={`filter-pill ${tab === 'records' ? 'is-active' : ''}`}
              onClick={() => setTab('records')}
            >
              순위표
            </button>
            <button
              type="button"
              className={`filter-pill ${tab === 'achievements' ? 'is-active' : ''}`}
              onClick={() => setTab('achievements')}
            >
              업적 ({profile.unlockedAchievements.length}/{ACHIEVEMENTS.length})
            </button>
            <button type="button" className="metal-btn compact" onClick={onClose}>
              닫기 <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        {tab === 'records' ? (
          <>
            <div className="board-controls">
              <div className="mode-pills">
                <button
                  type="button"
                  className={`filter-pill ${boardMode === 'tactical' ? 'is-active' : ''}`}
                  onClick={() => setBoardMode('tactical')}
                >
                  택티컬 (기체별)
                </button>
                <button
                  type="button"
                  className={`filter-pill ${boardMode === 'pure' ? 'is-active' : ''}`}
                  onClick={() => setBoardMode('pure')}
                >
                  퓨어 클래식
                </button>
                <button
                  type="button"
                  className={`filter-pill ${boardMode === 'daily' ? 'is-active' : ''}`}
                  onClick={() => setBoardMode('daily')}
                >
                  오늘의 시드 ({todayKey})
                </button>
              </div>

              {boardMode === 'tactical' && (
                <div className="mode-pills">
                  {chassisList.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      className={`filter-pill ${boardChassis === ch.id ? 'is-active' : ''}`}
                      onClick={() => setBoardChassis(ch.id)}
                    >
                      {ch.nameKo}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rank-table">
              <div className="rank-head">
                <span>순위</span>
                <span>이름</span>
                <span>기체</span>
                <span>근접 회피</span>
                <span>생존 시간</span>
              </div>
              <div className="rank-body">
                {loading && <p className="empty-note">기록을 불러오는 중…</p>}
                {!loading && rows.length === 0 && (
                  <p className="empty-note">아직 기록이 없습니다. 첫 생존 기록을 남겨 보세요.</p>
                )}
                {!loading &&
                  rows.map((r) => {
                    const ch = chassisList.find((c) => c.id === r.chassis);
                    return (
                      <div key={r.id} className={`rank-row ${r.me ? 'is-me' : ''}`}>
                        <b className={`mono-time ${r.rank <= 3 ? 'top-rank' : ''}`}>
                          {String(r.rank).padStart(2, '0')}
                        </b>
                        <span className="rank-nick">
                          {r.nickname}
                          {r.me && <em className="me-tag">나</em>}
                          {r.verified && <small className="verified-tag">✓</small>}
                        </span>
                        <span>{ch?.nameKo ?? r.chassis}</span>
                        <span className="mono-time">{r.grazeCount}회</span>
                        <time className="mono-time">{formatTimeMs(r.scoreMs)}</time>
                      </div>
                    );
                  })}
              </div>
            </div>

            <footer className="modal-footer split-footer">
              <form className="nick-form" onSubmit={handleSaveNick}>
                <label htmlFor="pilot-nick">이름</label>
                <input
                  id="pilot-nick"
                  type="text"
                  maxLength={12}
                  value={nickInput}
                  onChange={(e) => setNickInput(e.target.value)}
                />
                <button type="submit" className="metal-btn compact">
                  변경
                </button>
                {nickError && <span className="form-err">{nickError}</span>}
              </form>

              {scopedBestReplay && onWatchBestReplay && (
                <button
                  type="button"
                  className="metal-btn compact"
                  onClick={() => onWatchBestReplay(scopedBestReplay)}
                >
                  내 최고 기록 다시보기
                </button>
              )}
            </footer>
          </>
        ) : (
          <div className="achievements-grid">
            {ACHIEVEMENTS.map((ach) => {
              const unlocked = profile.unlockedAchievements.includes(ach.id);
              return (
                <div key={ach.id} className={`ach-item ${unlocked ? 'is-unlocked' : ''}`}>
                  <span className="ach-icon">{unlocked ? '★' : '○'}</span>
                  <div>
                    <strong>{ach.titleKo}</strong>
                    <p>{ach.descKo}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
