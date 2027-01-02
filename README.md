# 26년도 로켓 시뮬레이터

2026년도 지원사업 로켓 시뮬레이터 프로젝트 소스 저장소.

## 로켓 발사 체험 (웹)

학생들이 휴대폰에서 **부품으로 로켓을 조립 → 직접 조종해 작은 행성의 궤도에 올리고 → 낙하산으로 귀환**하는 체험 웹페이지입니다.
빌드 과정 없는 정적 사이트이며, 로그인은 **Google**, 저장소는 **Cloud Firestore**를 씁니다.

| 파일 | 역할 |
|---|---|
| `index.html`, `css/style.css` | 화면(로그인 · 조립 · 비행) |
| `js/parts.js` | 부품 정의, 단(stage)별 Δv·추력중량비 계산 |
| `js/physics.js` | 행성(반지름 400 km, 대기 45 km) 주위 2D 비행 물리, 궤도 계산 |
| `js/render.js` | 비행 화면 · 지도(궤도) 화면 · 자세 표시기 그리기 |
| `js/app.js` | 화면 흐름, 조종, 임무 5개, 저장/순위표 UI |
| `js/cloud.js` | Firebase Google 로그인 + Firestore 읽기/쓰기 |
| `js/firebase-config.js` | Firebase 웹 앱 설정 값(직접 입력) |
| `firestore.rules`, `firebase.json` | 보안 규칙, Hosting 배포 설정 |

### 3D 버전 (`3d/`)

`http://localhost:5174/3d/` — 격납고에서 3D로 로켓을 조립하고(측면 부스터 2·3·4개 대칭, 인공위성·노즈콘·진공 엔진 포함), 실사풍 행성 위로 발사해 궤도에 올리고 위성을 배치합니다.

| 파일 | 역할 |
|---|---|
| `3d/main.js` | 화면 전환(조립↔비행), 조종, 카메라, 블룸, 위성 우주, 성능 측정 |
| `3d/builder.js` | 3D 조립 화면: 부품 쌓기·선택·이동·삭제, 측면 부스터 대칭, 성능 표 |
| `3d/physics3d.js` | 3D 비행 물리, 측면 부스터·위성 분리, 궤도 계산·케플러 전파, 자동 비행 |
| `3d/world.js` | 셰이더 행성(시작 시 텍스처로 굽기)·구름층·하늘·대기·발사장·연기, 품질 3단계 |
| `3d/terrain.js` | 나로우주센터·남해안 실제 지형(위성 사진·높이), 바다, 활주로·착륙장 터. 발사장 가까이는 실제 크기, 40 km부터 1/16 |
| `3d/lmModel.js` | 달 착륙선 모형(`3d/models/lm.bin`)과 금박·겉판 재질 |
| `3d/rocketModel.js` | 부품·위성 3D 모델, 엔진 불꽃 셰이더 |
| `3d/vendor/` | Three.js r160 및 후처리·환경맵 모듈 (MIT, CDN 없이 동작) |

- 조립: 부품 카드를 탭하면 쌓이고, 위로 끌면 원하는 자리에 붙어요. 선택한 부품을 끌어 옮길 수 있고, 측면 부스터·날개는 2·3·4개 대칭. "🎨 꾸미기"에서 몸통·포인트 색, 깃발, 이모지 마크, 불꽃 종류(연료·불꽃 반응), 발사 방식(일반/전자기 사출)을 고릅니다. 예제 로켓 10종.
- 기발한 부품: 고고도 풍선(로쿤), 냥이 캡슐, 과학 실험실(고도별 실험·과학 점수), 태양 돛, 이온 엔진, 페어링, 열 방패.
- 날씨와 실패: 발사 전 브리핑에서 맑음·구름 많음·강풍·뇌우를 고르고 발사 기준(GO/NO-GO)을 확인. 바람·돌풍·제트기류, 번개, 최대 동압·옆바람 하중에 의한 파손, 날개 없는 자세 불안정, 재진입 열, 발사탑 충돌, 연료 부족 궤도 실패를 계산하고 결과 화면에서 원인과 과학 설명을 보여 줍니다.
- 그래픽 품질: PC는 "높음"(그림자·블룸·고해상도 행성), 휴대폰은 "중간"으로 시작하고, 3초 평균이 26fps 아래로 떨어지면 자동으로 한 단계 낮춥니다. 메뉴 → "성능 측정(40초)"으로 기기별 평균·하위 1% fps를 기록합니다.
- `3d/textures/`의 지구 이미지 출처: NASA Earth Observatory — Blue Marble Next Generation(2004년 7월, 지형·해저지형. 바다색을 어둡게 조정, `east_*`는 한반도·일본 둘레), Earth at Night 2012. NASA 이미지는 퍼블릭 도메인이며 NASA는 출처 표기를 요청합니다.
- `naro_*.jpg`·`goheung_*.jpg`(나로우주센터와 고흥 둘레 위성 사진): Contains modified Copernicus Sentinel data 2026 (Sentinel-2, 2026-10-08, AWS Open Data). 밝기와 바다색을 조정함.
- `naro_h.png`·`korea_h.png`(지형 높이): AWS Terrain Tiles. SRTM data courtesy of the U.S. Geological Survey, ETOPO1 (DOC/NOAA/NESDIS/NCEI).
- `3d/models/lm.bin`(달 착륙선): NASA 3D Resources “Apollo Lunar Module”을 가볍게 줄이고 재질을 새로 입힘. 창문은 직접 추가.
- `3d/textures/`의 달 이미지 출처: NASA's Scientific Visualization Studio — CGI Moon Kit (달 정찰 궤도선 LRO의 LROC 색 지도).
- `3d/textures/earth_clouds_2048.jpg`(지구 구름): three.js 저장소(r160, MIT)의 `earth_clouds_2048.png`에서 구름 농도만 뽑아 줄인 것.
- `3d/audio/`의 교신 음성: 1969년 아폴로 11호의 실제 녹음. NASA “Apollo 11 Highlights”(Internet Archive, 퍼블릭 도메인 표시)와 NASA Historical Sounds의 첫발 음성을 짧게 자르고 크기를 고르게 맞춤. 장면 연결과 한국어 자막은 `apollo.js`, 재생은 `radio.js`. 영어 원문은 NASA Apollo Lunar Surface Journal 대화록과 대조.
- 달 탐사(새턴 5·N1): 지구 궤도 → 달 궤도 → 착륙 → 표면 탐사 → 이륙·도킹 → 지구 귀환. `moon.js`(달 궤도 계산), `moontrip.js`(달까지), `landsite.js`(착륙지 지형), `landing.js`(착륙~귀환 안내), `lander.js`·`moonbase.js`·`moonview.js`(모형·지형·달 그림).
- 배치한 위성은 지금은 이 기기(localStorage)에만 저장되어 실제 시간에 맞춰 공전합니다. 반 공유 우주는 Firestore 연결 단계에서 추가합니다.

### 로컬 실행

```powershell
python scripts/dev_server.py 5174
```
브라우저에서 http://localhost:5174 를 엽니다. `firebase-config.js`가 비어 있으면 "설정 전 체험하기"(저장 안 됨)로 들어갈 수 있습니다.

### Firebase 설정

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만듭니다.
2. **Authentication → 로그인 방법 → Google** 사용 설정.
3. **Firestore Database → 데이터베이스 만들기** (프로덕션 모드, 서울 `asia-northeast3` 권장).
4. **프로젝트 설정 → 내 앱 → 웹 앱 추가**에서 나온 `firebaseConfig` 값을 `js/firebase-config.js`에 붙여 넣습니다.
5. 규칙 배포와 호스팅(Firebase CLI 필요):
   ```powershell
   npm install -g firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,hosting
   ```
6. 다른 도메인에서 서비스한다면 **Authentication → 설정 → 승인된 도메인**에 추가합니다.

### Firestore 데이터 구조

- `users/{uid}` — 이름·사진(순위표 표시용)
- `users/{uid}/designs/{id}` — 내 로켓 설계 (본인만 읽기/쓰기)
- `flights/{id}` — 비행 기록 (로그인한 사용자 모두 읽기 → 순위표, 본인 명의로만 생성, 수정 불가)

## REA (Reverse Engineer Anything) 설정

REA 소스는 이 저장소에 포함하지 않고 `rea/` 폴더에 따로 받습니다(`.gitignore` 처리).
빌드에는 Node **24.22.1**이 정확히 필요하므로 `.tools/`에 별도로 둡니다.

1. Node 24.22.1 zip을 https://nodejs.org/dist/v24.22.1/ 에서 받아 `.tools/node-v24.22.1-win-x64/`에 풉니다.
2. 아래 명령으로 소스를 받고 빌드합니다.
   ```powershell
   git clone https://github.com/morluto/rea.git rea
   cd rea
   git checkout rea-agents-6.10.1
   npm pack rea-agents@6.10.1   # 압축을 풀고 package/native/windows/build/ 의 파일 2개를 native/windows/build/ 로 복사
   npm ci
   npm run build
   ```
   (1~2단계의 npm은 `.tools/node-v24.22.1-win-x64`가 PATH 맨 앞에 있는 상태에서 실행합니다.)
3. 실행: `.\rea.ps1 --version`, `.\rea.ps1 doctor`
