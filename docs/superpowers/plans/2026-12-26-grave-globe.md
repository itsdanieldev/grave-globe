# 유명인 무덤 지구본 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (Native, 사용자가 "바로 진행" 승인).

**Goal:** 지구본에서 거리 수준까지 확대하며 유명인 약 1,000명의 무덤을 탐험하는 정적 웹사이트.
**Architecture:** 수집 스크립트가 위키데이터 → `public/data/graves.json` 생성. 브라우저는 그 JSON과 MapLibre 지구본만 사용. 순수 로직(정규화·필터·표기)은 DOM과 분리해 테스트.
**Tech Stack:** Vite, TypeScript, maplibre-gl, vitest
**Spec:** ../specs/2026-12-26-grave-globe-design.md

## Global Constraints
- 한국어 UI, 모바일 대응, API 키 없음, 지도 출처 표기
- 위치 등급: `exact`(무덤 좌표) / `site`(묘지·건물 좌표). `area`(도시·지역만 알려짐, 포함). 국가·바다뿐이면 제외

## Review Focus
- 기원전 생몰년·연도 미상 → "기원전 100", "?"로 표시 (format)
- 같은 묘지에 겹친 핀 → 최대 확대에서도 각각 선택 가능 (map)
- 사진 없음/로드 실패 → 카드가 깨지지 않음 (card)
- 필터 결과 0건 → 안내와 초기화 버튼 (filters)
- 타일/데이터 로드 실패, WebGL 미지원 → 빈 화면 대신 안내 (main)

### Task 1: 데이터 — `scripts/normalize.mjs`, `scripts/fetch-graves.mjs`, `tests/normalize.test.ts`
Produces: `pickBurial(statements)`, `fieldOf(occupationQids)`, `Grave {id,name,desc,birth,death,field,country,place,lng,lat,precision,links,image?,graveImage?,wiki}`
- [x] 테스트(좌표 우선, 이장된 옛 무덤 제외, 도시는 area, 국가는 제외) → 구현 → 수집 → 유명 인물 표본 대조 → 커밋
### Task 2: 표기·필터 — `src/format.ts`, `src/filters.ts` + 테스트
Produces: `formatYear(n|null)`, `lifespan(g)`, `eraOf(g)`, `applyFilters(graves,{q,field,era})`
- [x] 테스트 → 구현 → 커밋
### Task 3: 지구본·카드·검색 — `src/map.ts`, `src/card.ts`, `src/main.ts`, `src/style.css`
- [x] 구현 → 브라우저로 데스크톱/모바일 확인 → 커밋
### Task 4: 전체 확인, README
