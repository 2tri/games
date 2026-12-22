# games

폰 홈 화면에 추가해서 인터넷 없이 하는 웹 게임 모음. 설치할 것 없이 파일만으로 동작한다.

| 폴더 | 게임 | 내용 |
|---|---|---|
| `2048/` | 쑥쑥 2048 | 같은 과일을 합쳐 👶를 만드는 2048 퍼즐 |
| `nds/` | NDS 플레이어 | 저장소의 `.nds` 롬(LFS)을 브라우저에서 실행 (EmulatorJS) |
| `layout/` | 배치 시뮬레이터 | 새집 평면(2D)·3D에 가구를 놓아 보는 도구. `index.html` 한 파일, 외부 라이브러리·인터넷 없음, 저장 키 `layout:hw60` |
| `orders/` | 주문 기록 분석 | 쇼핑몰 주문 내역 엑셀을 넣으면 분류·결제 수단·값 변화·재구매 간격 등을 보여 주는 도구. `index.html` 한 파일, 외부 라이브러리 없음(글꼴만 Google Fonts), 자료는 그 기기에만 저장 키 `orders:data1`·`orders:cat1`·`orders:kind1`. 옆에 `data/orders.csv`가 있으면 열자마자 보여 준다(저장소에는 넣지 않음). 주문 내용은 저장소에 넣지 않음 |

## 폴더 하나의 구성

- `index.html` — 게임 전체 (CSS·JS 포함)
- `manifest.json` — 홈 화면 이름·아이콘
- `sw.js` — 오프라인 캐시. **`index.html`을 고치면 `VERSION` 값도 바꿔야** 폰이 새 파일을 받는다
- `icon-180/192/512.png`

## 저장

진행·별점·도감·최고 점수는 그 폰의 브라우저 저장소(localStorage)에만 남는다. 홈 화면 앱을 지우면 같이 지워질 수 있다.

## 앱 주소 켜기 (처음 한 번)

저장소 Settings → Pages → Source 「Deploy from a branch」 → Branch `main` / `(root)` → Save.
1~2분 뒤 `https://2tri.github.io/games/` 에서 열린다.

## NDS 플레이어 (`nds/`)

- 주소: `https://2tri.github.io/games/nds/` (다른 롬: `.../nds/?rom=폴더/파일.nds`)
- 에뮬레이터: EmulatorJS 4.2.3 (CDN `cdn.emulatorjs.org/4.2.3/`, 버전 고정). 코어 melonDS 기본, DeSmuME 2015 선택 가능
- **롬 경로**: `nds/index.html` 의 `DEFAULT_ROM` (저장소 루트 기준)
- **LFS 처리**: GitHub Pages·raw 주소는 LFS 파일 대신 134바이트 포인터만 준다. 그래서 롬은
  `https://media.githubusercontent.com/media/2tri/games/main/<경로>` 에서 받는다 (공개 저장소 · CORS 허용 확인).
- 처음 한 번 받은 롬은 그 기기 브라우저 저장소(IndexedDB)에 보관 → 다음부터는 안 받음 (LFS 대역폭 절약)
- 가상 패드: 터치 기기에서 EmulatorJS 가 자동 표시. 아래 화면은 터치/마우스
- 한국어 메뉴: CDN 의 `ko-KO.json` 이 문법 오류라 고친 사본 `nds/ko-KO.json` 사용
