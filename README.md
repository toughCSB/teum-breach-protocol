<div align="center">

<img src="public/assets/ui/title_logo_wide.png" alt="틈 : BREACH PROTOCOL" width="640" />

### 변형되는 3D 공간의 틈을 읽어 생존하는 하이퍼 서바이벌 아케이드

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-3D%20HDR%20Bloom-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vitest](https://img.shields.io/badge/Vitest-65%2F65%20Passing-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)

</div>

---

## 실제 플레이 미리보기 (Live GIF)

<div align="center">

| 실시간 3D 타이틀 시연 | 3D HDR 전투 플레이 (앰버 용광로 · 회전날) |
| :---: | :---: |
| <img src="media/title-showcase.gif" alt="타이틀 실시간 3D 시연 GIF" width="430" /> | <img src="media/gameplay-demo.gif" alt="3D 전투 회피 플레이 GIF" width="430" /> |

</div>

---

## 주요 스크린샷

<div align="center">

| 메인 타이틀 & 시네마틱 3D 격리실 | 앰버 용광로 · 3D 플라즈마 회전날 |
| :---: | :---: |
| <img src="media/screen-title.png" alt="메인 타이틀 화면" width="430" /> | <img src="media/screen-forge-rotor.png" alt="앰버 용광로 섹터 회전날" width="430" /> |
| **고전압 발전소 · 3D 체커판 & 폭발 구체** | **함정 도감 · 실시간 3D 홀로그램 시뮬레이터** |
| <img src="media/screen-voltaic-floor.png" alt="고전압 발전소 체커판 바닥" width="430" /> | <img src="media/screen-codex-3d.png" alt="62종 함정 도감 및 3D 미니 프리뷰" width="430" /> |
| **분할 화면 기체 격납고** | **AAA 4탭 환경 설정 & 접근성 프리셋** |
| <img src="media/screen-hangar.png" alt="기체 격납고 화면" width="430" /> | <img src="media/screen-settings.png" alt="AAA 4탭 환경 설정" width="430" /> |

</div>

---

## 핵심 특징

- **Three.js 3D WebGL + 5-Mip HDR `UnrealBloomPass` 엔진**
  - 4개 섹터별 GLSL 우주 네뷸라(크라이오 주조소 · 앰버 용광로 · 고전압 발전소 · 코어 심층부)와 20개 방사형 3D 와이어프레임 모놀리스
  - 기체 항적·근접 회피·폭발 충격에 X/Y/Z 3축으로 파동치는 `25×31` 물리 탄성 스프링 그리드
  - 62종 전 장애물의 3D 와이어프레임·플라즈마 렌더링 및 화이트아웃 0% HDR 블룸 캘리브레이션
  - 800개 GPU 속도 스트레칭 벡터 스파크, 3D 충격파 링, 3D 아이코사헤드론 폭발 구체, 3D 기체 에너지 리본 트레일
- **100% 순수 방향 이동 조작**
  - 특수 스킬 키 없이 방향키(`←↑↓→` / `WASD`), 마우스 드래그, 한 손가락 터치 드래그, 게임패드 스틱만으로 플레이
  - 키보드 9표본(`90ms`) Smoothstep 정밀 가속 곡선 및 0틱 즉시 제동·역방향 반전
- **62종 함정 도감 & 실시간 3D 시뮬레이터**
  - 재질별 탭(강철 장애물 · 에너지 공격 · 바닥 방전), 회피 유형 필터, 실시간 번호/이름 검색
  - 62종 전 함정의 3D 홀로그램 시뮬레이션 미리보기 및 난이도별(`0초` 크라이오 / `30초` 용광로 / `60초` 고전압) 원클릭 단독 훈련
- **사망 1초 전 직접 연습 & 블랙박스 리플레이**
  - 충돌 직후 `[F]`로 사망 1초 전 시점으로 분기해 이전 고스트 궤적과 비교하며 직접 돌파 연습
  - `[B]` 블랙박스 다시보기(0.5× / 0.25× 슬로우모션, 틱 단위 탐색) 및 결정론 RLE 리플레이 서버 검증

---

## 5종 히어로 기체

| 기체 | 역할 | 속도 | 충돌 코어 | 자동 발동 고유 능력 |
| :--- | :---: | :---: | :---: | :--- |
| **뱅가드 (`AEGIS-01`)** | 균형형 | `100%` | `2.6px` | 배리어 1칸 보유 · 피격 소모 시점부터 월드 18초마다 자동 재충전 |
| **팬텀 (`SPECTER-V`)** | 기동형 | `112%` | `1.8px` | 6.5초마다 충전되는 위상 클로킹으로 에너지 광선·탄체 무피해 관통 |
| **오라클 (`CHRONOS-IX`)** | 예지형 | `96%` | `2.6px` | 안전지대 상시 표시 · 함정 `26px` 근접 시 1.6초 자동 시간 감속(`0.5×`) |
| **벌워크 (`TITAN-G`)** | 방어형 | `84%` | `2.8px` | 장갑 3칸 · 탄막/드론 요격 및 바닥 방전 `0.35초` 탈출 유예 공전 위성 |
| **노바 (`PRISM-X`)** | 그레이즈형 | `100%` | `2.6px` | 넓은 스침 감지(`+10px`) · 3회 근접 회피 시 `0.65초` 무적 + `128%` 가속 |

---

## 시작하기

### 요구 사항
- Node.js 20 이상

### 설치 및 실행

```bash
npm install
npm run dev
```

개발 서버가 기본 주소 `http://localhost:5173/`에서 실행됩니다.

### 검증 및 프로덕션 빌드

```bash
# TypeScript 타입 검사
npm run typecheck

# 전체 단위·통합·62종 함정 100Hz 패리티 테스트 (Vitest 65/65)
npm test

# 프로덕션 번들 빌드
npm run build
```

---

## 단축키

| 키 | 동작 |
| :--- | :--- |
| `←↑↓→` / `WASD` / 마우스·터치 드래그 | 기체 이동 |
| `Enter` | 타이틀에서 즉시 출격 |
| `Esc` | 일시정지 / 모달 닫기 |
| `R` | 즉시 재도전 |
| `F` | 사망 1초 전부터 직접 연습 |
| `B` | 블랙박스 다시보기 |
| `T` | 피격 원인 함정 단독 훈련 |

---

## 기술 스택

- **Frontend**: React 19, TypeScript 5.8, Vite 6
- **3D Rendering**: Three.js (`EffectComposer`, `UnrealBloomPass`, Custom GLSL Shaders)
- **Audio**: Web Audio API 프로시저럴 다이내믹 신스 엔진
- **Simulation & Replay**: 100Hz 고정 틱 결정론 엔진(`breach-03`), RLE 리플레이 코덱, 체크포인트 분기
- **Testing**: Vitest (6 suites / 65 tests)
