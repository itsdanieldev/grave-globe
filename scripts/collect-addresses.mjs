// 무덤 좌표의 주소를 OpenStreetMap Nominatim 에서 받아 .cache/addresses.json 에 쌓는다. 1초에 하나만 묻고, 중단해도 이어서 받는다.
import { readFile, writeFile } from 'node:fs/promises'
const FILE = new URL('../.cache/addresses.json', import.meta.url)
const found = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{}'))
const graves = JSON.parse(await readFile(new URL('../public/data/graves.json', import.meta.url), 'utf8'))
const todo = [...new Map(graves.map((g) => [`${g.lat},${g.lng}`, g])).entries()].filter(([k]) => !(k in found))
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000))
let failed = 0
for (const [i, [key, g]] of todo.entries()) {
  const res = await fetch('https://nominatim.openstreetmap.org/reverse?' + new URLSearchParams({
    format: 'jsonv2', lat: g.lat, lon: g.lng, zoom: g.precision === 'area' ? '10' : '18', addressdetails: '1', 'accept-language': 'ko,en' }),
    { headers: { 'User-Agent': 'GraveGlobe/0.1 (static dataset builder)' } }).catch(() => null)
  if (res?.ok) { const d = await res.json(); found[key] = { name: d.name, category: d.category, type: d.type, address: d.address ?? {} }; failed = 0 }
  else if (++failed > 5) throw new Error(`계속 실패: ${res?.status}`)
  else await sleep(Math.max(Number(res?.headers.get('retry-after')) || 0, 20))
  if (i % 10 === 9 || i === todo.length - 1) { await writeFile(FILE, JSON.stringify(found)); console.log(`${i + 1}/${todo.length}`) }
  await sleep(1.1)
}
