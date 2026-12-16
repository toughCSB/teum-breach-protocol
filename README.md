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

- **Three.js 3D PBR + 1:1 풀프레임 비비드 2.5D 사이버 아키텍처 + 5-Mip HDR `UnrealBloomPass`**
  - **4섹터 고유 비비드 사이버-아키텍처 백드롭**: 크라이오 주조소(일렉트릭 시안·핫 크림슨 메가스트럭처), 앰버 용광로(용융 골드·솔라 오렌지 리액터 분사구), 고전압 발전소(바이올렛·마젠타·아이스 시안 번개 플라즈마 도관), 코어 심층부(심층 원자로 코어)를 카메라 FOV 1:1 풀프레임 GLSL 셰이더와 부드러운 크로스페이드로 렌더링
  - **PBR 기계식 격리 챔버 & 8종 장애물 아키타입**: 프로시저럴 건메탈 바닥 패널, 외곽 중장갑 격벽과 8기 경고등, 이동 벽(레일 슈), 피스톤(유압 로드/충격 해머), 셔터(절단 조), 회전날(자이로 허브 + 회전 잔상 호), 12치 3D 압출 원형 톱날, 바닥 방전 케이지, 조준 플라즈마 광선, 4면체 크리스탈 소나기·탄막
  - 기체 항적·근접 회피·폭발 충격에 X/Y/Z 3축으로 파동치는 `25×31` 물리 탄성 스프링 그리드와 800개 GPU 속도 스트레칭 벡터 스파크
  - **다이아제틱 기체 HUD & 정밀 접근성**: 기체 주변 쿨다운/충전 원호, 근접 회피 림 플래시, 판정 코어·그레이즈 반경 강조, 3단계 섬광·블룸 제어(`0%` / `50%` / `100%`), 색각 보조
- **네온-키네틱 AAA 타이틀 & 기체별 동적 테마 로비**
  - 순백 건축적 「틈」 글자를 일렉트릭 시안·핫 크림슨 슬래시가 가르는 신형 나노바나나3 타이틀 로고 아트워크
  - `Paperlogy`·`Oxanium` 게임 전용 디스플레이 서체, 45도 컷팅 챔퍼 글로벌 헤더(`출격 로비` · `기체 격납고` · `함정 도감` · `순위 · 업적` · `환경 설정`), 선택 기체별 실시간 컬러 테마 연동, 핫 크림슨-코랄 출격 버튼
  - 특수 스킬 키 없이 방향키(`←↑↓→` / `WASD`), 마우스 드래그, 한 손가락 터치 드래그, 게임패드 스틱만으로 플레이
  - 키보드 9표본(`90ms`) Smoothstep 정밀 가속 곡선 및 0틱 즉시 제동·역방향 반전
- **62종 함정 도감 & 실시간 3D 시뮬레이터**
  - 재질별 탭(강철 장애물 · 에너지 공격 · 바닥 방전), 회피 유형 필터, 실시간 번호/이름 검색
  - 62종 전 함정의 3D 홀로그램 시뮬레이션 미리보기 및 난이도별(`0초` 크라이오 / `30초` 용광로 / `60초` 고전압) 원클릭 단독 훈련
- **사망 1초 전 직접 연습 & 블랙박스 리플레이**
  - 충돌 지점 3D 크로스헤어 마커 + `[F]` 사망 1초 전 분기 연습(이전 고스트 궤적 및 목표 지점 다이아몬드 표시)
  - `[B]` 블랙박스 다시보기(0.5× / 0.25× 슬로우모션, 3D 이동 속도 벡터 화살표, 틱 단위 탐색) 및 결정론 RLE 리플레이 서버 검증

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
