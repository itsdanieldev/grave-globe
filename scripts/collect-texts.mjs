// graves.json 에 실린 인물의 한국어 위키백과 머리말을 받아 .cache/texts.json 에 쌓는다. 중단해도 이어서 받는다.
import { readFile, writeFile } from 'node:fs/promises'
const FILE = new URL('../.cache/texts.json', import.meta.url)
const texts = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{}'))
const graves = JSON.parse(await readFile(new URL('../public/data/graves.json', import.meta.url), 'utf8'))
const titles = graves.filter((g) => g.wiki.startsWith('https://ko.')).map((g) => decodeURIComponent(g.wiki.split('/wiki/')[1]).replaceAll('_', ' ')).filter((t) => !(t in texts))
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000))
for (let i = 0; i < titles.length;) {
  const batch = titles.slice(i, i + 20)
  const res = await fetch('https://ko.wikipedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20', titles: batch.join('|') }),
    { headers: { 'User-Agent': 'GraveGlobe/0.1 (static dataset builder)' } })
  if (!res.ok) { await sleep(Math.max(Number(res.headers.get('retry-after')) || 0, 5)); continue }
  for (const t of batch) texts[t] = ''
  for (const p of (await res.json()).query.pages) texts[p.title] = p.extract ?? ''
  await writeFile(FILE, JSON.stringify(texts))
  console.log(`${(i += 20)}/${titles.length}`)
  await sleep(1)
}
