import { FIELDS, lifespan, PRECISIONS } from './format'
import type { Grave } from './types'

type Child = Node | string | null | undefined | false
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'children'>> = {}, ...children: Child[]) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children.filter((c): c is Node | string => Boolean(c)))
  return el
}

const file = (name: string) => encodeURIComponent(name.replaceAll(' ', '_'))
export const photo = (name: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${file(name)}?width=500`
export const source = (name: string, label: string) => h('a', { href: `https://commons.wikimedia.org/wiki/File:${file(name)}`, target: '_blank', rel: 'noopener' }, label)

export const personRow = (g: Grave, onPick: (g: Grave) => void) =>
  h('li', {}, h('button', { type: 'button', className: 'row', onclick: () => onPick(g) },
    h('span', {}, g.name), h('small', {}, lifespan(g)), h('small', {}, [g.place, g.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', '))))

interface Actions { close(): void; pick(g: Grave): void; list(gs: Grave[]): void; stand?(g: Grave): void }
const closeButton = (a: Actions) => h('button', { type: 'button', className: 'close', ariaLabel: '닫기', onclick: a.close }, '×')

export function personCard(g: Grave, neighbors: Grave[], a: Actions): Node[] {
  const card = document.getElementById('card')!
  const credit = h('p', { className: 'credit' })
  const image = (name: string, className: string, alt: string, onFail: () => void) =>
    h('img', { className, alt, src: photo(name), referrerPolicy: 'no-referrer', onerror: onFail })

  let portrait: HTMLElement | null = null
  if (g.image) portrait = image(g.image, 'portrait', `${g.name}의 모습`, () => { portrait!.remove(); card.classList.add('no-photo') })
  let grave: HTMLElement | null = null
  if (g.graveImage) grave = h('figure', { className: 'grave-photo' }, image(g.graveImage, '', `${g.name}의 무덤`, () => grave!.remove()))
  card.classList.toggle('no-photo', !g.image)

  if (g.text) credit.append('소개 글: 위키백과·위키데이터. ')
  if (g.image) credit.append(source(g.image, '인물 사진 출처'), ' ')
  if (g.graveImage) credit.append(source(g.graveImage, '무덤 사진 출처'))

  const p = PRECISIONS[g.precision]
  return [
    closeButton(a), portrait,
    h('div', { className: 'epitaph' },
      h('h2', {}, g.name), h('p', { className: 'years' }, lifespan(g)), h('p', { className: 'jobs' }, g.jobs.join(', ') || FIELDS[g.field])),
    g.text && h('p', { className: 'text' }, g.text),
    g.precision !== 'area' && a.stand && h('button', { type: 'button', className: 'enter', onclick: () => a.stand!(g) }, '무덤 앞에 서기'),
    grave,
    h('p', { className: 'where' },
      h('strong', {}, g.place), g.placeOriginal && h('small', {}, g.placeOriginal), h('span', { className: 'address' }, g.address ?? g.country), h('small', {}, `${p.label}. ${g.note ?? p.note}`)),
    h('div', { className: 'links' },
      h('a', { href: g.wiki, target: '_blank', rel: 'noopener' }, g.wiki.includes('wikidata') ? '위키데이터에서 보기' : g.wiki.includes('//en.') ? '영어 위키백과 읽기' : '위키백과 읽기'),
      g.precision !== 'area' && h('a', { href: `https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lng}`, target: '_blank', rel: 'noopener' }, '길찾기')),
    neighbors.length > 1 && h('p', { className: 'neighbors' },
      h('button', { type: 'button', className: 'plain', onclick: () => a.list(neighbors) }, `같은 곳의 다른 인물 ${neighbors.length - 1}명`)),
    credit,
  ].filter((x): x is HTMLElement => Boolean(x))
}

export function groupCard(gs: Grave[], a: Actions): Node[] {
  return [closeButton(a), h('h2', {}, gs[0].place), h('p', { className: 'jobs' }, `이곳의 인물 ${gs.length}명`),
    h('ul', { className: 'people' }, ...gs.map((g) => personRow(g, a.pick)))]
}
