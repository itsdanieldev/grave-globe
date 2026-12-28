"""잎 달린 가지 사진을 겹쳐 잎 뭉치 그림을 만든다: src/assets/foliage.webp (2x2 칸: 참나무, 물푸레, 솔잎, 나무껍질)
쓰는 법: python3 scripts/build-foliage.py <@dgreenheck/ez-tree 꾸러미를 푼 폴더>   사진 출처: EZ-Tree (MIT, Daniel Greenheck)"""
import random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
src, out = Path(sys.argv[1]) / 'src/lib/assets', Path(__file__).parent.parent / 'src/assets/foliage.webp'
S = 512
random.seed(4)

def clump(name, count, size, gain):
    twig = Image.open(src / f'leaves/{name}_color.png').convert('RGBA')
    twig = twig.crop(twig.getbbox())
    twig.thumbnail((size, size), Image.LANCZOS)
    cell = Image.new('RGBA', (S, S))
    for i in range(count):
        # 밑동이 가운데로 모이도록 돌려 붙인다. 먼저 붙인 안쪽 것은 어둡다.
        t = twig.transpose(Image.FLIP_LEFT_RIGHT) if random.random() < .5 else twig
        board = Image.new('RGBA', (S, S))
        k = .62 + .38 * i / count
        r, g, b, a = t.split()
        t = Image.merge('RGBA', [c.point(lambda v, k=k: int(v * k)) for c in (r, g, b)] + [a])
        reach = 30 if i < count * .6 else 0
        board.paste(t, (S // 2 - t.width // 2, S // 2 - t.height + 40 - reach), t)
        cell.alpha_composite(board.rotate(360 * i / count * 2.4 + random.uniform(-20, 20), Image.BICUBIC, center=(S // 2, S // 2)))
    px = np.asarray(cell).astype(float)
    rgb, alpha = px[..., :3], px[..., 3:]
    # 형광빛을 빼고 차분한 초록으로 맞춘다.
    grey = rgb.mean(axis=2, keepdims=True)
    rgb = np.clip((grey + (rgb - grey) * .62) * np.array(gain), 0, 255)
    # 비치는 가장자리에 엉뚱한 색이 번지지 않도록 빈 곳을 둘레 색으로 채운다.
    solid = alpha > 90
    fill = Image.fromarray(np.where(solid, rgb, 0).astype('uint8')).filter(ImageFilter.GaussianBlur(14))
    weight = Image.fromarray((solid[..., 0] * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(14))
    around = np.asarray(fill) / np.maximum(np.asarray(weight)[..., None] / 255, .02)
    mean = rgb[solid[..., 0]].mean(axis=0)
    w = np.clip(np.asarray(weight)[..., None] / 60, 0, 1)
    rgb = np.where(solid, rgb, np.clip(around * w + mean * (1 - w), 0, 255))
    return Image.fromarray(np.dstack([rgb, alpha]).astype('uint8'), 'RGBA')

sheet = Image.new('RGBA', (S * 2, S * 2))
sheet.paste(clump('oak', 13, 262, (.92, .93, .80)), (0, 0))
sheet.paste(clump('ash', 17, 262, (1.12, 1.05, 1.0)), (S, 0))
sheet.paste(clump('pine', 13, 252, (.88, .92, .95)), (0, S))
sheet.paste(Image.open(src / 'bark/oak_color_1k.jpg').convert('RGB').resize((S, S), Image.LANCZOS), (S, S))
out.parent.mkdir(exist_ok=True)
sheet.save(out, quality=82, alpha_quality=80, method=6, exact=True)
print(out.stat().st_size // 1024, 'KB')
