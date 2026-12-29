"""무덤 장면의 바탕 그림을 만든다: src/assets/{turf,stone,gravel}.webp
쓰는 법: python3 scripts/build-surfaces.py <Grass004.jpg> <Rock030.jpg> <dirt_color.jpg>
출처: ambientCG Grass004, Rock030 (CC0), EZ-Tree 의 흙 사진 (MIT, Daniel Greenheck)"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
out = Path(__file__).parent.parent / 'src/assets'
grass, rock, dirt = sys.argv[1:4]

def level(path, size, mean, spread, blur):
    """큰 얼룩을 빼고 밝기를 고르게 맞춘 회색 결. 이어 붙여도 반복이 덜 보인다."""
    im = Image.open(path).convert('L').resize((size, size), Image.LANCZOS)
    a = np.asarray(im).astype(float)
    wide = np.asarray(Image.fromarray(np.tile(a, (3, 3)).astype('uint8')).filter(ImageFilter.GaussianBlur(blur)))[size:2 * size, size:2 * size].astype(float)
    d = a - wide
    return Image.fromarray(np.clip(mean + d / d.std() * spread, 0, 255).astype('uint8'))

g = np.asarray(Image.open(grass).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(float)
grey = g.mean(axis=2, keepdims=True)
Image.fromarray(np.clip(grey + (g - grey) * 0.8, 0, 255).astype('uint8')).save(out / 'turf.webp', quality=74, method=6)
level(rock, 768, 150, 30, 60).save(out / 'stone.webp', quality=78, method=6)
level(dirt, 768, 140, 38, 40).save(out / 'gravel.webp', quality=72, method=6)
for n in ('turf', 'stone', 'gravel'): print(n, (out / f'{n}.webp').stat().st_size // 1024, 'KB')
