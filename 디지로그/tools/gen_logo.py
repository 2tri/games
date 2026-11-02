#!/usr/bin/env python3
"""시작 화면 로고(150x33 픽셀)를 「DigiRogue」로 다시 그린다. 원본은 logo.png.orig 로 보관.
python tools/gen_logo.py [글꼴번호]  — 글꼴번호 없으면 기본(FONTS[0]). --preview 면 후보 전부를 미리보기로만 그림."""
import os, sys, shutil
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(os.path.dirname(HERE), 'src')
P = os.path.join(SRC, 'assets/images/logo.png')
W, H, TEXT = 150, 33, 'DigiRogue'
F = 'C:/Windows/Fonts/'
FONTS = [('seguibli.ttf', 'Segoe UI Black 기울임'), ('seguibl.ttf', 'Segoe UI Black'), ('comicbd.ttf', 'Comic 굵게'),
         ('ariblk.ttf', 'Arial Black'), ('comicz.ttf', 'Comic 굵은 기울임')]
NAVY, NAVY2 = (24, 36, 88, 255), (10, 14, 40, 255)

def glyph_mask(fontfile):
    """글자 모양(1비트)을 로고 칸(테두리 3칸 여유)에 꽉 차게"""
    font = ImageFont.truetype(F + fontfile, 64)
    m = Image.new('L', (900, 160)); d = ImageDraw.Draw(m); d.text((20, 20), TEXT, font=font, fill=255)
    m = m.crop(m.getbbox())
    tw, th = W - 8, H - 7
    scale = min(tw / m.width, th / m.height)
    m = m.resize((max(1, round(m.width * scale)), max(1, round(m.height * scale))), Image.LANCZOS)
    return m.point(lambda v: 255 if v >= 110 else 0)

def grow(m, r):
    out = Image.new('L', m.size); px = m.load(); o = out.load()
    for y in range(m.height):
        for x in range(m.width):
            if any(0 <= x + dx < m.width and 0 <= y + dy < m.height and px[x + dx, y + dy]
                   for dx in range(-r, r + 1) for dy in range(-r, r + 1) if abs(dx) + abs(dy) <= r + (r > 1)):
                o[x, y] = 255
    return out

def render(fontfile):
    mask = glyph_mask(fontfile); gw, gh = mask.size
    ox, oy = (W - gw) // 2 - 1, (H - gh) // 2 - 1
    full = Image.new('L', (W, H)); full.paste(mask, (ox, oy))
    outline = grow(full, 2)
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sh = Image.new('L', (W, H)); sh.paste(outline, (1, 2)); im.paste(NAVY2, (0, 0), sh)   # 그림자
    im.paste(NAVY, (0, 0), outline)                                                         # 테두리
    fill = Image.new('RGBA', (W, H)); fp = fill.load()
    for y in range(H):                                                                      # 위 노랑 → 아래 주황
        t = min(1, max(0, (y - oy) / max(1, gh - 1)))
        for x in range(W): fp[x, y] = (255, int(236 - 130 * t), int(70 - 54 * t), 255)
    im.paste(fill, (0, 0), full)
    fpx = full.load(); ip = im.load()
    for y in range(1, H):                                                                   # 윗가장자리 반짝임
        for x in range(W):
            if fpx[x, y] and not fpx[x, y - 1]: ip[x, y] = (255, 252, 214, 255)
    return im

TMP = os.environ.get('TEMP', '.')
if '--preview' in sys.argv:
    sheet = Image.new('RGBA', (W * 3 + 20, (H * 3 + 10) * len(FONTS)), (60, 90, 120, 255))
    for i, (ff, _) in enumerate(FONTS):
        sheet.paste(render(ff).resize((W * 3, H * 3), Image.NEAREST), (10, i * (H * 3 + 10) + 5), render(ff).resize((W * 3, H * 3), Image.NEAREST))
    sheet.save(os.path.join(TMP, 'logo_candidates.png')); print([n for _, n in FONTS])
else:
    k = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    if not os.path.exists(P + '.orig'): shutil.copyfile(P, P + '.orig')
    im = render(FONTS[k][0]); im.save(P)
    big = Image.new('RGBA', (W * 3, H * 3), (60, 90, 120, 255)); big.paste(im.resize((W * 3, H * 3), Image.NEAREST), (0, 0), im.resize((W * 3, H * 3), Image.NEAREST))
    big.save(os.path.join(TMP, 'logo_new_big.png')); print('로고', FONTS[k][1])
