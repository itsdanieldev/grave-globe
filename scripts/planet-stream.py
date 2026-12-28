"""OSM 전 세계 원본(약 96GB)을 저장하지 않고 차례대로 표준 출력에 흘려보낸다.
쓰는 법: python3 scripts/planet-stream.py 2026/planet-261221.osm.pbf | osmium extract -s simple -F pbf -p .cache/areas.geojson -o .cache/graves.osm.pbf -"""
import sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from collections import deque
URL, PART, AHEAD = 'https://osm-pds.s3.amazonaws.com/' + sys.argv[1], 32 << 20, 8

def ask(headers, method='GET'):
    return urllib.request.urlopen(urllib.request.Request(URL, headers=headers, method=method), timeout=60)

def part(start, size):
    end, etag = min(start + PART, size) - 1, None
    for n in range(12):
        try:
            with ask({'Range': f'bytes={start}-{end}'}) as r:
                data = r.read()
            if r.status == 206 and len(data) == end - start + 1:
                return data
        except Exception as e:
            print(f'{start}: {e}', file=sys.stderr, flush=True)
        time.sleep(min(2 ** n, 30))
    raise SystemExit(f'받지 못했다: {start}')

with ask({}, 'HEAD') as r:
    size = int(r.headers['Content-Length'])
began, sent = time.time(), 0
with ThreadPoolExecutor(AHEAD) as pool:
    queue, at = deque(), 0
    while at < size or queue:
        while at < size and len(queue) < AHEAD:
            queue.append(pool.submit(part, at, size)); at += PART
        data = queue.popleft().result()
        sys.stdout.buffer.write(data); sent += len(data)
        if sent // (1 << 30) != (sent - len(data)) // (1 << 30):
            print(f'{sent / 1e9:.0f}/{size / 1e9:.0f}GB {sent / 1e6 / (time.time() - began):.0f}MB/s', file=sys.stderr, flush=True)
