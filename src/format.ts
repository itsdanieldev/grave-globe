import type { Field, Grave, Precision } from './types'

export const FIELDS: Record<Field, string> = {
  power: '정치·군주', war: '군사·탐험', science: '과학·의학', thought: '철학·종교', letters: '문학',
  music: '음악', art: '미술·건축', screen: '영화·공연', sport: '스포츠', etc: '그 밖의 인물',
}

export const PRECISIONS: Record<Precision, { label: string; note: string }> = {
  exact: { label: '정확한 위치', note: '무덤 자리를 가리켜요.' },
  site: { label: '묘지 위치', note: '묘지나 건물까지만 알려져 있어요. 안에서 무덤을 찾아야 해요.' },
  area: { label: '도시만 알려짐', note: '도시나 지역까지만 알려져 있어요. 핀은 무덤 자리가 아니에요.' },
}

export const formatYear = (y: number | null) => (y === null ? '?' : y < 0 ? `기원전 ${-y}` : String(y))

export const lifespan = (g: Pick<Grave, 'birth' | 'death'>) =>
  g.birth === null && g.death === null ? '생몰년 미상' : `${formatYear(g.birth)}–${formatYear(g.death)}`
