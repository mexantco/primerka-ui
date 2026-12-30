"""Эскиз иконки: россыпь контуров одежды. Запуск из корня primerka."""

from pathlib import Path

from PIL import Image, ImageDraw

INK = (22, 22, 22, 255)
BG = (246, 243, 238, 255)
OUT = Path(__file__).resolve().parent


def new_glyph(size: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def stroke(draw: ImageDraw.ImageDraw, pts: list[tuple[float, float]], width: int, close: bool = False) -> None:
    if close:
        pts = [*pts, pts[0]]
    draw.line(pts, fill=INK, width=width, joint="curve")


def dress(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(18, size // 16)
    s = size
    stroke(
        d,
        [
            (s * 0.50, s * 0.06),
            (s * 0.33, s * 0.18),
            (s * 0.40, s * 0.40),
            (s * 0.16, s * 0.94),
            (s * 0.84, s * 0.94),
            (s * 0.60, s * 0.40),
            (s * 0.67, s * 0.18),
        ],
        w,
        close=True,
    )
    return im


def hat(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(16, size // 14)
    s = size
    d.arc([s * 0.30, s * 0.08, s * 0.70, s * 0.62], 180, 360, fill=INK, width=w)
    d.ellipse([s * 0.08, s * 0.46, s * 0.92, s * 0.74], outline=INK, width=w)
    return im


def heel(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(16, size // 14)
    s = size
    stroke(
        d,
        [
            (s * 0.18, s * 0.42),
            (s * 0.46, s * 0.34),
            (s * 0.78, s * 0.28),
            (s * 0.94, s * 0.42),
            (s * 0.62, s * 0.52),
            (s * 0.36, s * 0.58),
            (s * 0.34, s * 0.86),
            (s * 0.16, s * 0.86),
            (s * 0.18, s * 0.58),
        ],
        w,
        close=True,
    )
    return im


def swimsuit(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(16, size // 14)
    s = size
    stroke(
        d,
        [
            (s * 0.36, s * 0.06),
            (s * 0.28, s * 0.28),
            (s * 0.38, s * 0.42),
            (s * 0.30, s * 0.92),
            (s * 0.46, s * 0.70),
            (s * 0.54, s * 0.70),
            (s * 0.70, s * 0.92),
            (s * 0.62, s * 0.42),
            (s * 0.72, s * 0.28),
            (s * 0.64, s * 0.06),
            (s * 0.50, s * 0.18),
        ],
        w,
        close=True,
    )
    return im


def shirt(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(14, size // 12)
    s = size
    stroke(
        d,
        [
            (s * 0.28, s * 0.22),
            (s * 0.08, s * 0.38),
            (s * 0.22, s * 0.48),
            (s * 0.22, s * 0.88),
            (s * 0.78, s * 0.88),
            (s * 0.78, s * 0.48),
            (s * 0.92, s * 0.38),
            (s * 0.72, s * 0.22),
            (s * 0.58, s * 0.36),
            (s * 0.42, s * 0.36),
        ],
        w,
        close=True,
    )
    return im


def bag(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(14, size // 11)
    s = size
    d.arc([s * 0.30, s * 0.08, s * 0.70, s * 0.48], 200, 340, fill=INK, width=w)
    stroke(
        d,
        [
            (s * 0.22, s * 0.40),
            (s * 0.78, s * 0.40),
            (s * 0.72, s * 0.90),
            (s * 0.28, s * 0.90),
        ],
        w,
        close=True,
    )
    return im


def glasses(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(14, size // 12)
    s = size
    d.rounded_rectangle([s * 0.06, s * 0.32, s * 0.44, s * 0.68], radius=s * 0.08, outline=INK, width=w)
    d.rounded_rectangle([s * 0.56, s * 0.32, s * 0.94, s * 0.68], radius=s * 0.08, outline=INK, width=w)
    d.line([(s * 0.44, s * 0.48), (s * 0.56, s * 0.48)], fill=INK, width=w)
    return im


def coat(size: int) -> Image.Image:
    im, d = new_glyph(size)
    w = max(14, size // 13)
    s = size
    stroke(
        d,
        [
            (s * 0.50, s * 0.08),
            (s * 0.30, s * 0.20),
            (s * 0.18, s * 0.42),
            (s * 0.30, s * 0.46),
            (s * 0.32, s * 0.92),
            (s * 0.68, s * 0.92),
            (s * 0.70, s * 0.46),
            (s * 0.82, s * 0.42),
            (s * 0.70, s * 0.20),
        ],
        w,
        close=True,
    )
    d.line([(s * 0.50, s * 0.28), (s * 0.50, s * 0.70)], fill=INK, width=max(8, w // 2))
    return im


def place(base: Image.Image, glyph: Image.Image, cx: int, cy: int, angle: float) -> None:
    turned = glyph.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC)
    base.alpha_composite(turned, (int(cx - turned.width / 2), int(cy - turned.height / 2)))


def build_icon(size: int = 1024) -> Image.Image:
    icon = Image.new("RGBA", (size, size), BG)
    k = size / 1024
    place(icon, dress(int(400 * k)), int(512 * k), int(500 * k), -7)
    place(icon, hat(int(230 * k)), int(700 * k), int(250 * k), 8)
    place(icon, heel(int(230 * k)), int(760 * k), int(640 * k), -12)
    place(icon, swimsuit(int(210 * k)), int(270 * k), int(640 * k), 10)
    place(icon, shirt(int(180 * k)), int(280 * k), int(300 * k), -8)
    place(icon, bag(int(150 * k)), int(200 * k), int(470 * k), 6)
    place(icon, glasses(int(160 * k)), int(790 * k), int(420 * k), 14)
    place(icon, coat(int(180 * k)), int(530 * k), int(790 * k), 4)
    return icon


def squircle(im: Image.Image, radius_ratio: float = 0.22) -> Image.Image:
    mask = Image.new("L", im.size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=int(im.width * radius_ratio), fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def preview(icon: Image.Image) -> Image.Image:
    board = Image.new("RGBA", (1200, 560), (232, 232, 236, 255))
    big = squircle(icon.resize((360, 360), Image.Resampling.LANCZOS))
    board.alpha_composite(big, (80, 100))
    small = squircle(icon.resize((120, 120), Image.Resampling.LANCZOS))
    board.alpha_composite(small, (560, 160))
    tiny = squircle(icon.resize((60, 60), Image.Resampling.LANCZOS))
    board.alpha_composite(tiny, (760, 190))
    return board


def main() -> None:
    icon = build_icon()
    icon.save(OUT / "icon-sketch.png")
    squircle(icon).save(OUT / "icon-sketch-rounded.png")
    preview(icon).save(OUT / "icon-sketch-preview.png")


if __name__ == "__main__":
    main()
