# 잠든 이들의 지구본

지구본에서 묘지의 길까지 내려가며 유명 인물 약 1,100명의 무덤을 찾아보는 웹사이트.

```bash
npm install
npm run dev      # 개발 서버
npm test         # 테스트
npm run build    # dist/ 에 정적 파일 생성. 아무 정적 호스팅에나 올리면 된다
npm run data     # 위키데이터·위키백과에서 인물 자료를 다시 받는다 (소개 글은 요청 제한 때문에 오래 걸림)
```

## 지도 그림
멀리서는 자연색 지구본, 가까이서는 모형 도시처럼 그린다. 땅과 길의 색은 `src/map-style.ts`, 구름과 햇빛은 `src/clouds.ts`, 창문 있는 건물·담·나무·묘비·건널목과 그림자는 `src/town.ts`.

무덤 둘레 1km 는 OSM 원본에서 잘라낸 `public/areas/*.json` 을 쓴다(`src/areas.ts`). 건물의 층수·용도·색·지붕, 길의 너비와 차로 수, 나무와 묘 하나하나의 자리가 여기서 온다. 그 밖의 곳은 OpenFreeMap 타일로 그린다. 기록에 없는 외벽 색, 지붕, 나무와 묘비 자리는 상상으로 채운다.

### 원본에서 다시 만들기
`osmium-tool` 이 필요하다. 전 세계 원본(약 96GB)을 저장하지 않고 흘려보내며 잘라내므로 디스크는 거의 쓰지 않는다.
```bash
node scripts/area-boxes.mjs    # 무덤 둘레 네모를 .cache/areas.geojson 에 적는다
python3 scripts/planet-stream.py 2026/planet-261221.osm.pbf | osmium extract -s simple -F pbf -p .cache/areas.geojson -o .cache/graves.osm.pbf --overwrite -
node scripts/build-areas.mjs
```
주소는 `node scripts/collect-addresses.mjs` 로 받고 `node scripts/build-data.mjs` 로 인물 자료에 넣는다.

## 무덤 앞에 서기
`src/stand.ts` 가 눈높이 3D 장면을 실제에 가까운 질감과 빛으로 그린다(돌·잔디·자갈·하늘은 `src/surfaces.ts`, 지도와 함께 쓰는 나무는 `src/foliage.ts`, 건물은 `src/town.ts`). 느린 기기에서는 풀을 솎고 해상도를 낮춘다. 무덤을 가운데 두고 돌며 볼 수 있다. 각도 조절판은 `src/dial.ts` 로 지도와 함께 쓴다. 둘레의 길·건물·녹지·물은 실제 좌표로 가져오고(`Globe.surroundings`), 무덤 모양·이웃 묘비·나무는 상상이다. 비석·봉분·실내 중 무엇을 그릴지는 `graveKind` 가 정한다.

## 자료를 고치려면
- `scripts/corrections.mjs`: 제외할 인물, 잘못된 위치, 덧붙일 설명
- `scripts/place-names.txt`: 묘지 이름의 한국어 번역
- 고친 뒤 `npm run data`

## 출처
인물·위치: Wikidata (CC0). 소개 글: 한국어 위키백과 (CC BY-SA). 사진: Wikimedia Commons (파일별 라이선스, 카드에서 링크).
지형: Tilezen Joerd, Natural Earth. 지도: OpenFreeMap, OpenMapTiles, OpenStreetMap 기여자 (ODbL, `public/areas` 포함). 주소: Nominatim, OpenStreetMap 기여자.

## 배포 설정
GitHub Pages 의 Source 는 반드시 "GitHub Actions" 로 둔다. 브랜치 배포로 두면 빌드하지 않은 원본이 완성본을 덮어써 사이트가 빈 화면이 된다.

나뭇잎과 나무껍질 사진: [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT, Daniel Greenheck). `scripts/build-foliage.py` 로 `src/assets/foliage.webp` 를 만든다.

잔디와 돌 사진: [ambientCG](https://ambientcg.com) Grass004, Rock030 (CC0). 자갈: EZ-Tree 의 흙 사진 (MIT). `scripts/build-surfaces.py` 로 `src/assets/{turf,stone,gravel}.webp` 를 만든다.
