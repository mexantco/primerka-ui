"""Карточки-витрины 1080×1920: фон в цветах приложения, подписи, скриншот в рамке.

Скриншот кладём как есть, без «улучшений»: интерфейс должен остаться ровно
таким, какой он в приложении. Меняются только фото внутри скриншота — это
делается до сборки, отдельным шагом.

Запуск:  python marketing/build_shots.py marketing/shots.json
Драфт:   python marketing/build_shots.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "assets" / "fonts"
OUT = Path(__file__).resolve().parent / "out"

W, H = 1080, 1920
PAD = 88
CARD_GAP = 64
CARD_BOTTOM = 72
CARD_MAX_W = 900
CARD_RADIUS = 34

# Палитра приложения: почти чёрный цинк, стекло, сиреневый акцент.
BG_TOP = (23, 23, 27)
BG_BOTTOM = (10, 10, 13)
GLOW = (124, 58, 237)
GLOW_COOL = (99, 102, 241)
KICKER = (196, 181, 253)
HEADLINE = (250, 250, 250)
SUB = (166, 166, 173)
CARD_BORDER = (255, 255, 255, 56)


def font(weight: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / f"Gilroy-{weight}.ttf"), size)


def background() -> Image.Image:
    """Вертикальный градиент, два мягких свечения (складываются) и виньетка."""
    img = Image.new("RGB", (W, H))
    draw = ImageDraw.Draw(img)
    for y in range(H):
        k = y / (H - 1)
        draw.line(
            [(0, y), (W, y)],
            fill=tuple(round(a + (b - a) * k) for a, b in zip(BG_TOP, BG_BOTTOM)),
        )

    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse([-260, -420, W + 260, 780], fill=GLOW)
    gdraw.ellipse([-180, H - 620, W + 180, H + 380], fill=GLOW_COOL)
    glow = glow.filter(ImageFilter.GaussianBlur(220)).point(lambda v: int(v * 0.13))
    img = ImageChops.add(img, glow)

    vignette = Image.new("L", (W, H), 0)
    ImageDraw.Draw(vignette).ellipse([-420, -300, W + 420, H + 300], fill=255)
    vignette = vignette.filter(ImageFilter.GaussianBlur(260))
    return Image.composite(img, Image.new("RGB", (W, H), (0, 0, 0)), vignette)


def wrap(text: str, fnt: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    lines: list[str] = []
    for paragraph in text.split("\n"):
        line = ""
        for word in paragraph.split():
            probe = f"{line} {word}".strip()
            if line and fnt.getlength(probe) > max_w:
                lines.append(line)
                line = word
            else:
                line = probe
        lines.append(line)
    return lines


def draw_block(img: Image.Image, kicker: str, headline: str, sub: str) -> int:
    """Подписи сверху. Возвращает y, с которого можно ставить карточку."""
    draw = ImageDraw.Draw(img)
    y = PAD + 24

    if kicker:
        f = font("Medium", 26)
        x = PAD
        for ch in kicker.upper():
            draw.text((x, y), ch, font=f, fill=KICKER)
            x += f.getlength(ch) + 2
        y += 54

    fh = font("Semibold", 66)
    for line in wrap(headline, fh, W - PAD * 2):
        draw.text((PAD, y), line, font=fh, fill=HEADLINE)
        y += round(66 * 1.16)
    y += 24

    if sub:
        fs = font("Regular", 31)
        for line in wrap(sub, fs, W - PAD * 2 - 30):
            draw.text((PAD, y), line, font=fs, fill=SUB)
            y += round(31 * 1.42)

    return y + CARD_GAP


def paste_card(img: Image.Image, shot: Image.Image, top: int) -> tuple[int, int, int, int]:
    """Скриншот: масштаб под остаток высоты, скругление, свечение, рамка."""
    scale = min(CARD_MAX_W / shot.width, (H - CARD_BOTTOM - top) / shot.height)
    w, h = round(shot.width * scale), round(shot.height * scale)
    card = shot.convert("RGB").resize((w, h), Image.LANCZOS).convert("RGBA")

    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=CARD_RADIUS, fill=255)
    card.putalpha(mask)

    x = (W - w) // 2

    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).rounded_rectangle(
        [x - 8, top - 8, x + w + 8, top + h + 8], radius=CARD_RADIUS + 8, fill=GLOW + (165,)
    )
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(70)))

    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        [x, top + 26, x + w, top + h + 26], radius=CARD_RADIUS, fill=(0, 0, 0, 165)
    )
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(46)))

    img.paste(card, (x, top), card)

    border = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(border).rounded_rectangle(
        [1, 1, w - 2, h - 2], radius=CARD_RADIUS, outline=CARD_BORDER, width=2
    )
    img.paste(border, (x, top), border)
    return x, top, w, h


def build(shot_path: Path, kicker: str, headline: str, sub: str, out_path: Path) -> dict:
    img = background().convert("RGBA")
    top = draw_block(img, kicker, headline, sub)
    box = paste_card(img, Image.open(shot_path), min(top, H - 320))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path)
    return {"file": str(out_path), "card": box}


def placeholder(width: int = 1080, height: int = 2340) -> Image.Image:
    """Заглушка вместо скриншота: чтобы утвердить оформление до съёмки экранов."""
    img = Image.new("RGB", (width, height), (24, 24, 27))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([40, 40, width - 40, height - 40], radius=48, outline=(72, 72, 80), width=3)
    f = font("Medium", 52)
    text = "здесь будет ваш скриншот"
    d.text(((width - f.getlength(text)) / 2, height / 2 - 46), text, font=f, fill=(122, 122, 134))
    f2 = font("Regular", 36)
    note = f"{width} × {height}"
    d.text(((width - f2.getlength(note)) / 2, height / 2 + 34), note, font=f2, fill=(96, 96, 108))
    return img


def main() -> None:
    if len(sys.argv) > 1:
        spec = json.loads(Path(sys.argv[1]).read_text())
        for item in spec["shots"]:
            print(
                build(
                    Path(item["screenshot"]),
                    item.get("kicker", ""),
                    item["headline"],
                    item.get("sub", ""),
                    OUT / f"{item['slug']}.png",
                )
            )
        return

    tmp = OUT / "_placeholder.png"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    placeholder().save(tmp)
    print(
        build(
            tmp,
            "Примерка",
            "Примерь вещь\nдо покупки",
            "Загрузите фото и товар — приложение покажет, как вещь сядет именно на вас.",
            OUT / "00-draft.png",
        )
    )


if __name__ == "__main__":
    main()
