export type Field = 'power' | 'war' | 'science' | 'thought' | 'letters' | 'music' | 'art' | 'screen' | 'sport' | 'etc'
/** exact: 무덤 자체의 좌표, site: 묘지·건물 좌표, area: 도시·지역만 알려짐 */
export type Precision = 'exact' | 'site' | 'area'

export interface Grave {
  id: string
  name: string
  nameEn: string
  text: string
  birth: number | null
  death: number | null
  field: Field
  jobs: string[]
  place: string
  /** 번역해 적은 장소의 원래 이름 */
  placeOriginal?: string
  /** 오해하기 쉬운 곳에 대한 설명 */
  note?: string
  country: string
  /** 좌표에서 가장 가까운 주소. 도시만 알려진 곳은 도시까지. */
  address?: string
  lng: number
  lat: number
  precision: Precision
  links: number
  image?: string
  graveImage?: string
  wiki: string
}
