# 디지로그 (포케로그 × 디지골드)

포케로그(오픈소스 포켓몬 로그라이트, AGPL)를 바탕으로 포켓몬 자리에 디지몬골드의 디지몬 188종을 넣은 개인용 팬 게임.

## 구성
- `data/digimon.json`, `data/sprites/` : 디지골드 롬에서 뽑은 디지몬 자료(칸 번호·능력치·타입·특성·기술·진화)와 전투 그림
- `tools/gen_digimon.py` : 자료 → 포케로그 소스(종 데이터 TS, 이름·기술·타입·진화 도구 번역, 그림·아이콘)
- `tools/gen_ui.py` : 타입 표시 그림, 사탕 색, 화면 문구(포켓몬→디지몬)
- `tools/gen_logo.py` : 시작 화면 로고 「DigiRogue」(150x33 픽셀, `--preview` 로 글꼴 후보 보기)
- `tools/gen_cries.py` : 디지몬 칸 울음소리를 타입·종족값·단계가 비슷한 포켓몬 울음소리로(결과 표 `data/cry_map.json`)
- `tools/gen_trainers.py` : 트레이너 이름·직함·분류·대사 속 이름을 디지몬 세계관으로(gen_ui.py 뒤에)
- `tools/ds_music.py` : DS 롬 음악(SDAT 악보·악기·파형)을 wav 로 뽑는 재생기(반복 지점 찾기 포함)
- `tools/make_bgm.py` : 뽑은 곡 → mp3 + 포케로그 곡 자리마다 배정(`data/bgm_map.json`, 곡 특징 `data/bgm_tracks.json`)
- `tools/record_pc.py` · `음악/녹음하기.bat` : 컴퓨터에서 나오는 소리를 녹음해 `음악/` 에 mp3 로
- `tools/user_bgm.py` : `음악/` 폴더 곡(mp3·m4a·Audacity 프로젝트 등)을 장면에 넣기(make_bgm.py 뒤에). 이름 앞에 장면: 시작·메뉴·마을·들판·어둠·전투·보스·최종·회복·만남·진화
- `tools/prune_dist.py` : 배포판에서 안 쓰는 포켓몬 그림 지우기 + 배경음악 64kbps
- `digilog-src.patch` : 포케로그 코드 변경분(`POKEROGUE_BASE.txt` 커밋 기준)

## 다시 만들기
```
git clone https://github.com/pagefaultgames/pokerogue.git src && cd src
git checkout $(cat ../POKEROGUE_BASE.txt) && git submodule update --init --depth 1
git apply ../digilog-src.patch
npx pnpm@10.34.5 install --frozen-lockfile
cd .. && python tools/gen_digimon.py && python tools/gen_ui.py && python tools/gen_trainers.py && python tools/gen_cries.py && python tools/gen_logo.py
# 배경음악(롬 2개 필요, 20분쯤): 렌더 폴더 R
python tools/ds_music.py "Digimon World DS (USA).nds" R/dsw && python tools/ds_music.py "Digimon World - Dawn (USA).nds" R/dawn && python tools/make_bgm.py R
cd src && npx pnpm@10.34.5 build && cd .. && python tools/prune_dist.py   # → src/dist
```
개발 중 확인: `cd src && npx pnpm@10.34.5 start:dev --port 8000`

## 바꾼 규칙
- 디지골드에서 디지몬이 들어간 하트골드 칸(1~493번)에 같은 번호로 덮어씀. 기술·특성 번호는 포켓몬 것 그대로(이름만 디지골드 한글)
- 디지몬이 아닌 포켓몬은 시작·알 목록에서 빠지고, 적으로 나오면 같은 무게(단계·종족값)의 디지몬으로 바뀜(`digimonize`)
- 진화: 기본 갈래 하나는 레벨 진화, 나머지 갈래는 속성별 진화칩(백신·데이터·바이러스·프리), 궁극의 문장·디지멘탈·어둠의 돌 등은 이름 그대로 진화 도구
- 타입: 디지골드 이름(빛=페어리 자리, 화염·식물·번개·바람·대지·암석·곤충·기계·용·암흑)
- 속성 상성: 백신 → 바이러스 → 데이터 → 백신(화살표 쪽에 ×1.3, 반대로 ×0.8, 프리는 상성 없음). 전투 정보창 이름 위에 속성 표시, 맞을 때 「속성 상성이 유리하다!」 문구
- 포케로그 기간 이벤트(할로윈 등 로고·배너·출현 변경)는 꺼 둠
- 트레이너: 관장 → 수호자(디지골드 1부·2부 이름), 사천왕 → 어둠의 4천왕(메탈시드라몬·피노키몬·파워드라몬·피에몬), 챔피언 아포카리몬, 라이벌 매튜·정우, 나머지는 전문 타입에 맞는 디지몬 이름
- 배경음악: 디지몬 월드 DS(35곡)·던(46곡). 빠르고 격한 곡은 전투(야생 < 트레이너 < 관장 < 사천왕·보스 < 챔피언), 잔잔한 곡은 마을·호수, 어두운 곡은 묘지·동굴. 바꾸고 싶으면 `make_bgm.py` 의 MANUAL 에 적기
