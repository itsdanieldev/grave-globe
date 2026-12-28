// 자리를 아는 무덤마다 둘레 1km 네모를 잡고, 겹치는 네모는 합쳐 .cache/areas.geojson 에 적는다.
import { readFile, writeFile } from 'node:fs/promises'
const R = 1000, at = (p) => new URL('../' + p, import.meta.url)
const graves = JSON.parse(await readFile(at('public/data/graves.json'), 'utf8')).filter((g) => g.precision !== 'area')
const boxes = [...new Map(graves.map((g) => [`${g.lat},${g.lng}`, g])).values()].map((g) => { const a = R / 111_195, o = a / Math.cos((g.lat * Math.PI) / 180); return [g.lng - o, g.lat - a, g.lng + o, g.lat + a] })
for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
  const [a, b] = [boxes[i], boxes[j]]
  if (a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) continue
  boxes[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
  boxes.splice(j, 1); i = -1; break
}
console.log(boxes.length, '구역')
await writeFile(at('.cache/areas.geojson'), JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: boxes.map(([w, s, e, n]) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]]) } }))
