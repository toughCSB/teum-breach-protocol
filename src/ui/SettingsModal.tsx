import React, { useState } from 'react';
import { DEFAULT_SETTINGS, type BeaconPolicy, type TeumSettings } from '../platform/storage';

type SettingsTab = 'controls' | 'audio' | 'visual' | 'accessibility';

interface SettingsModalProps {
  settings: TeumSettings;
  onChange: (patch: Partial<TeumSettings>) => void;
  onTestAudio?: (kind: 'ui' | 'milestone' | 'pb') => void;
  onClose: () => void;
}

const TABS: ReadonlyArray<{ id: SettingsTab; label: string; desc: string }> = [
  { id: 'controls', label: '조작 · 감도', desc: '이동 속도 및 입력 반응' },
  { id: 'audio', label: '사운드', desc: '음악 · 효과음 · 미리듣기' },
  { id: 'visual', label: '화면 · 시각', desc: '블룸 · 흔들림 · 안전지대' },
  { id: 'accessibility', label: '접근성 · 프리셋', desc: '원클릭 프리셋 · 색각 보조' },
];

interface RangeControlProps {
  id: string;
  label: string;
  desc: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}

const RangeControl: React.FC<RangeControlProps> = ({
  id,
  label,
  desc,
  value,
  min,
  max,
  step,
  displayValue,
  disabled = false,
  onChange,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className={`setting-item is-slider ${disabled ? 'is-disabled' : ''}`}>
      <div className="setting-copy">
        <label htmlFor={id} className="setting-name">
          {label}
        </label>
        <p className="setting-desc">{desc}</p>
      </div>
      <div className="setting-control-range">
        <input
          id={id}
          type="range"
          className="aaa-slider"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-valuetext={displayValue}
          style={{ '--slider-progress': `${pct}%` } as React.CSSProperties}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span className="setting-value-pill mono-time">{displayValue}</span>
      </div>
    </div>
  );
};

interface SwitchControlProps {
  id: string;
  label: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}

const SwitchControl: React.FC<SwitchControlProps> = ({ id, label, desc, checked, onChange }) => (
  <div className="setting-item">
    <div className="setting-copy">
      <label htmlFor={id} className="setting-name">
        {label}
      </label>
      <p className="setting-desc">{desc}</p>
    </div>
    <label htmlFor={id} className="aaa-switch-wrap">
      <span className={`aaa-switch-state mono-time ${checked ? 'is-on' : ''}`}>
        {checked ? 'ON' : 'OFF'}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="aaa-switch-input"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="aaa-switch-track" aria-hidden="true">
        <span className="aaa-switch-thumb" />
      </span>
    </label>
  </div>
);

interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
}

function SegmentControl<T extends string | number>({
  label,
  desc,
  value,
  options,
  onChange,
}: {
  label: string;
  desc: string;
  value: T;
  options: ReadonlyArray<SegmentOption<T>>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="setting-item">
      <div className="setting-copy">
        <span className="setting-name">{label}</span>
        <p className="setting-desc">{desc}</p>
      </div>
      <div className="aaa-segment" role="radiogroup" aria-label={label}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              role="radio"
              aria-checked={active}
              className={`aaa-segment-btn ${active ? 'is-active' : ''}`}
              onClick={() => onChange(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const TabIcon: React.FC<{ id: SettingsTab }> = ({ id }) => {
  if (id === 'controls') {
    return (
      <svg viewBox="0 0 20 20" className="settings-tab-icon" aria-hidden="true">
        <path
          d="M10 2.5L13 6H7L10 2.5ZM10 17.5L7 14H13L10 17.5ZM2.5 10L6 7V13L2.5 10ZM17.5 10L14 13V7L17.5 10Z"
          fill="currentColor"
        />
        <circle cx="10" cy="10" r="2" fill="currentColor" />
      </svg>
    );
  }
  if (id === 'audio') {
    return (
      <svg viewBox="0 0 20 20" className="settings-tab-icon" aria-hidden="true">
        <path d="M3 7.5H6.5L11 4V16L6.5 12.5H3V7.5Z" fill="currentColor" />
        <path
          d="M14 7.2C15.1 8 15.7 9 15.7 10C15.7 11 15.1 12 14 12.8M15.8 4.8C17.5 6.1 18.4 7.9 18.4 10C18.4 12.1 17.5 13.9 15.8 15.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    );
  }
  if (id === 'visual') {
    return (
      <svg viewBox="0 0 20 20" className="settings-tab-icon" aria-hidden="true">
        <rect x="2.5" y="3.5" width="15" height="10.5" rx="1.2" stroke="currentColor" strokeWidth="1.6" fill="none" />
        <path d="M7 16.5H13M10 14V16.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <polygon points="10,6.2 12.6,8.7 10,11.2 7.4,8.7" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className="settings-tab-icon" aria-hidden="true">
      <circle cx="10" cy="10" r="7.2" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="M6.5 10L9 12.5L14 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onTestAudio,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('controls');
  const [resetNotice, setResetNotice] = useState(false);

  const handleResetDefaults = () => {
    onChange({
      ...DEFAULT_SETTINGS,
      photosensitivityAck: settings.photosensitivityAck,
    });
    onTestAudio?.('ui');
    setResetNotice(true);
    window.setTimeout(() => setResetNotice(false), 1800);
  };

  const applyPreset = (preset: 'arcade' | 'ranked' | 'safe') => {
    if (preset === 'arcade') {
      onChange({
        keyboardSpeed: 0.88,
        flashScale: 1,
        shakeScale: 1,
        reducedMotion: false,
        emphasizeHitbox: false,
        beaconPolicy: 'first3',
      });
    } else if (preset === 'ranked') {
      onChange({
        keyboardSpeed: 0.88,
        flashScale: 0.5,
        shakeScale: 0.5,
        reducedMotion: false,
        emphasizeHitbox: true,
        beaconPolicy: 'always',
      });
    } else {
      onChange({
        flashScale: 0,
        shakeScale: 0,
        reducedMotion: true,
        emphasizeHitbox: true,
        beaconPolicy: 'always',
      });
    }
    onTestAudio?.('ui');
  };

  const isSafePreset = settings.flashScale === 0 && settings.shakeScale === 0 && settings.reducedMotion;
  const isRankedPreset =
    !isSafePreset && settings.emphasizeHitbox && settings.flashScale === 0.5 && settings.shakeScale === 0.5;
  const isArcadePreset =
    !isSafePreset && !isRankedPreset && settings.flashScale === 1 && settings.shakeScale === 1 && !settings.reducedMotion;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="tactical-modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="환경 설정"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-top">
          <div>
            <h2>환경 설정</h2>
            <p className="modal-lead">조작 감도, 사운드, 3D 시각 효과 및 접근성을 실시간으로 조정합니다.</p>
          </div>
          <button type="button" className="metal-btn compact" onClick={onClose}>
            닫기 <kbd>Esc</kbd>
          </button>
        </header>

        <div className="settings-shell">
          {/* 좌측 AAA 카테고리 네비게이션 */}
          <nav className="settings-nav" role="tablist" aria-label="설정 카테고리">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`settings-nav-btn ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setActiveTab(t.id);
                    onTestAudio?.('ui');
                  }}
                >
                  <TabIcon id={t.id} />
                  <span className="settings-nav-copy">
                    <strong>{t.label}</strong>
                    <small>{t.desc}</small>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* 우측 설정 본문 */}
          <div className="settings-content" role="tabpanel">
            {activeTab === 'controls' && (
              <div className="settings-panel-stack">
                <RangeControl
                  id="set-kb-speed"
                  label="키보드 이동 속도"
                  desc="방향키·WASD 최대 순항 속도입니다. 짧게 누를 때는 자동으로 미세 조정이 적용됩니다."
                  value={settings.keyboardSpeed}
                  min={0.5}
                  max={1.0}
                  step={0.02}
                  displayValue={`${Math.round(settings.keyboardSpeed * 100)}%`}
                  onChange={(v) => onChange({ keyboardSpeed: v })}
                />
                <RangeControl
                  id="set-mouse-sens"
                  label="마우스 드래그 감도"
                  desc="마우스 버튼을 누른 채 끌 때 기체가 반응하는 배율입니다."
                  value={settings.mouseSensitivity}
                  min={0.6}
                  max={4.0}
                  step={0.1}
                  displayValue={`${settings.mouseSensitivity.toFixed(1)}×`}
                  onChange={(v) => onChange({ mouseSensitivity: v })}
                />
                <RangeControl
                  id="set-touch-sens"
                  label="터치 드래그 감도"
                  desc="모바일·태블릿에서 한 손가락으로 드래그할 때의 이동 배율입니다."
                  value={settings.touchSensitivity}
                  min={0.6}
                  max={2.5}
                  step={0.05}
                  displayValue={`${settings.touchSensitivity.toFixed(2)}×`}
                  onChange={(v) => onChange({ touchSensitivity: v })}
                />
                <SwitchControl
                  id="set-pause-blur"
                  label="창 전환 시 자동 일시정지"
                  desc="플레이 중 다른 창으로 이동하면 즉시 일시정지해 기록 손실을 방지합니다."
                  checked={settings.pauseOnBlurCasual}
                  onChange={(v) => onChange({ pauseOnBlurCasual: v })}
                />

                <div className="keymap-card">
                  <span className="keymap-title">조작 및 단축키 안내</span>
                  <div className="keymap-grid">
                    <div>
                      <span>이동 (순수 방향 조작)</span>
                      <b>
                        <kbd>←↑↓→</kbd> <kbd>WASD</kbd> · 드래그
                      </b>
                    </div>
                    <div>
                      <span>일시정지 / 닫기</span>
                      <b>
                        <kbd>Esc</kbd>
                      </b>
                    </div>
                    <div>
                      <span>즉시 재도전</span>
                      <b>
                        <kbd>R</kbd>
                      </b>
                    </div>
                    <div>
                      <span>사망 1초 전 직접 연습</span>
                      <b>
                        <kbd>F</kbd>
                      </b>
                    </div>
                    <div>
                      <span>블랙박스 다시보기</span>
                      <b>
                        <kbd>B</kbd>
                      </b>
                    </div>
                    <div>
                      <span>피격 함정 단독 훈련</span>
                      <b>
                        <kbd>T</kbd>
                      </b>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'audio' && (
              <div className="settings-panel-stack">
                <SwitchControl
                  id="set-mute"
                  label="전체 음소거"
                  desc="배경 음악, 효과음, 메뉴 사운드를 한 번에 끕니다."
                  checked={settings.muted}
                  onChange={(v) => onChange({ muted: v })}
                />
                <RangeControl
                  id="set-music"
                  label="배경 음악"
                  desc="섹터 전환에 따라 긴장감이 상승하는 다이내믹 신스 사운드입니다."
                  value={settings.music}
                  min={0}
                  max={1}
                  step={0.05}
                  displayValue={`${Math.round(settings.music * 100)}%`}
                  disabled={settings.muted}
                  onChange={(v) => onChange({ music: v })}
                />
                <RangeControl
                  id="set-sfx"
                  label="전투 효과음"
                  desc="함정 예고, 근접 회피 반음계, 실드 파괴 및 충돌 충격음입니다."
                  value={settings.effects}
                  min={0}
                  max={1}
                  step={0.05}
                  displayValue={`${Math.round(settings.effects * 100)}%`}
                  disabled={settings.muted}
                  onChange={(v) => onChange({ effects: v })}
                />
                <RangeControl
                  id="set-ui-audio"
                  label="메뉴 인터페이스 음량"
                  desc="버튼 선택, 탭 전환, 설정 확정 시 재생되는 조작음입니다."
                  value={settings.ui}
                  min={0}
                  max={1}
                  step={0.05}
                  displayValue={`${Math.round(settings.ui * 100)}%`}
                  disabled={settings.muted}
                  onChange={(v) => onChange({ ui: v })}
                />

                {onTestAudio && (
                  <div className="audio-test-strip">
                    <div className="setting-copy">
                      <span className="setting-name">사운드 미리듣기</span>
                      <p className="setting-desc">현재 볼륨 설정으로 실제 게임 효과음을 바로 확인합니다.</p>
                    </div>
                    <div className="audio-test-actions">
                      <button
                        type="button"
                        className="metal-btn compact"
                        disabled={settings.muted}
                        onClick={() => onTestAudio('ui')}
                      >
                        메뉴음
                      </button>
                      <button
                        type="button"
                        className="metal-btn compact"
                        disabled={settings.muted}
                        onClick={() => onTestAudio('milestone')}
                      >
                        구간 돌파음
                      </button>
                      <button
                        type="button"
                        className="metal-btn compact"
                        disabled={settings.muted}
                        onClick={() => onTestAudio('pb')}
                      >
                        최고기록음
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'visual' && (
              <div className="settings-panel-stack">
                <SegmentControl<BeaconPolicy>
                  label="안전지대 표시"
                  desc="민트 시안 다이아몬드로 안전한 회피 위치를 안내합니다. (오라클은 항상 표시)"
                  value={settings.beaconPolicy}
                  options={[
                    { value: 'first3', label: '처음 3회 (권장)' },
                    { value: 'always', label: '항상 표시' },
                    { value: 'off', label: '끄기' },
                  ]}
                  onChange={(v) => {
                    onChange({ beaconPolicy: v });
                    onTestAudio?.('ui');
                  }}
                />
                <SegmentControl<number>
                  label="번쩍임 · HDR 블룸 강도"
                  desc="네온 발광과 이벤트 섬광의 세기를 조절합니다. 끄기 선택 시 눈의 피로를 최소화합니다."
                  value={settings.flashScale}
                  options={[
                    { value: 0, label: '끄기 0%' },
                    { value: 0.5, label: '완화 50%' },
                    { value: 1, label: '기본 100%' },
                  ]}
                  onChange={(v) => {
                    onChange({ flashScale: v });
                    onTestAudio?.('ui');
                  }}
                />
                <SegmentControl<number>
                  label="충돌 화면 흔들림"
                  desc="실드 파괴 및 사망 순간의 3D 카메라 충격 반동 강도입니다."
                  value={settings.shakeScale}
                  options={[
                    { value: 0, label: '끄기 0%' },
                    { value: 0.5, label: '50%' },
                    { value: 1, label: '100%' },
                  ]}
                  onChange={(v) => {
                    onChange({ shakeScale: v });
                    onTestAudio?.('ui');
                  }}
                />
                <SwitchControl
                  id="set-hitbox"
                  label="충돌 코어 · 스침 범위 강조"
                  desc="기체 중심의 실제 판정 코어와 근접 회피 경계를 더욱 뚜렷하게 표시합니다."
                  checked={settings.emphasizeHitbox}
                  onChange={(v) => onChange({ emphasizeHitbox: v })}
                />
              </div>
            )}

            {activeTab === 'accessibility' && (
              <div className="settings-panel-stack">
                <div className="preset-section">
                  <span className="setting-name">원클릭 플레이 프리셋</span>
                  <p className="setting-desc">플레이 성향과 시각 편의에 맞는 권장 구성을 즉시 적용합니다.</p>
                  <div className="preset-grid">
                    <button
                      type="button"
                      className={`preset-card ${isArcadePreset ? 'is-active' : ''}`}
                      onClick={() => applyPreset('arcade')}
                    >
                      <strong>표준 아케이드</strong>
                      <small>풀 3D HDR 블룸 · 흔들림 100% · 기본 감도</small>
                    </button>
                    <button
                      type="button"
                      className={`preset-card ${isRankedPreset ? 'is-active' : ''}`}
                      onClick={() => applyPreset('ranked')}
                    >
                      <strong>정밀 랭크 모드</strong>
                      <small>코어 강조 ON · 블룸/흔들림 50% · 안전지대 상시</small>
                    </button>
                    <button
                      type="button"
                      className={`preset-card ${isSafePreset ? 'is-active' : ''}`}
                      onClick={() => applyPreset('safe')}
                    >
                      <strong>광과민성 안전</strong>
                      <small>번쩍임 0% · 흔들림 0% · 모션 및 입자 축소 ON</small>
                    </button>
                  </div>
                </div>

                <SwitchControl
                  id="set-colorblind"
                  label="색각 보조 색상 팔레트"
                  desc="위험 장애물을 고대비 주황색(#FF8A00)으로 전환해 안전지대와 명확히 구분합니다."
                  checked={settings.colorblind}
                  onChange={(v) => onChange({ colorblind: v })}
                />
                <SwitchControl
                  id="set-reduced-motion"
                  label="모션 및 입자 효과 줄이기"
                  desc="3D 카메라 틸트, 스파크 파티클, 배경 회전을 절제하고 블룸 강도를 낮춥니다."
                  checked={settings.reducedMotion}
                  onChange={(v) => onChange({ reducedMotion: v })}
                />
              </div>
            )}
          </div>
        </div>

        <footer className="modal-footer settings-footer">
          <div className="settings-footer-left">
            <button type="button" className="metal-btn compact" onClick={handleResetDefaults}>
              기본값으로 초기화
            </button>
            <span className={`settings-save-note ${resetNotice ? 'is-highlight' : ''}`}>
              {resetNotice ? '기본 설정으로 복원되었습니다.' : '모든 변경 사항은 즉시 자동 저장됩니다.'}
            </span>
          </div>
          <button type="button" className="cta-primary compact-cta" onClick={onClose}>
            확인 · 닫기
          </button>
        </footer>
      </section>
    </div>
  );
};
