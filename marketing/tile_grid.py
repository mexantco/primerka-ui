"""Найти прямоугольники плиток на скриншоте: проекции «не фон» по строкам и столбцам.

Визион-модель даёт координаты приблизительно (±0.03 кадра), а вклеивать картинку
надо вплотную к краям плитки — иначе по краям останутся полоски старого фото.
Плитки лежат регулярной сеткой, поэтому их границы ищем по провалам фона.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS = Path(__file__).resolve().parents[1] / "assets" / "fonts"


def background_color(a: np.ndarray) -> np.ndarray:
    """Фон кадра — медиана по углам (там всегда подложка, а не фото)."""
    h, w = a.shape[:2]
    corners = np.concatenate([
        a[:60, :w].reshape(-1, 3),
        a[h - 60:, :w].reshape(-1, 3),
        a[:, :40].reshape(-1, 3),
        a[:, w - 40:].reshape(-1, 3),
    ])
    return np.median(corners, axis=0)


def runs(flags: np.ndarray, min_len: int) -> list[tuple[int, int]]:
    out, start = [], None
    for i, f in enumerate(flags):
        if f and start is None:
            start = i
        elif not f and start is not None:
            if i - start >= min_len:
                out.append((start, i - 1))
            start = None
    if start is not None and len(flags) - start >= min_len:
        out.append((start, len(flags) - 1))
    return out


def detect(path: Path, tolerance: int = 46, min_side: int = 120, gap_cols: int = 24, gap_rows: int = 24):
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
    bg = background_color(a)
    mask = (np.abs(a - bg).max(axis=2) > tolerance)
    h, w = mask.shape
    cols = runs(mask.mean(axis=0) > 0.25, min_side)
    rows = runs(mask.mean(axis=1) > 0.25, min_side)
    boxes = []
    for y0, y1 in rows:
        for x0, x1 in cols:
            cell = mask[y0:y1 + 1, x0:x1 + 1]
            if cell.mean() < 0.5:           # ячейка в основном фон — это не плитка
                continue
            boxes.append((x0, y0, x1 + 1, y1 + 1))
    return a.shape[1], a.shape[0], bg, boxes


def overlay(path: Path, boxes, out: Path) -> None:
    img = Image.open(path).convert("RGB")
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(str(FONTS / "Gilroy-Bold.ttf"), 52)
    for n, (x0, y0, x1, y1) in enumerate(boxes, start=1):
        d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(0, 255, 140), width=10)
        d.rectangle([x0, y0, x0 + 74, y0 + 74], fill=(0, 255, 140))
        d.text((x0 + 20, y0 + 6), str(n), font=f, fill=(0, 0, 0))
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("screenshot", type=Path)
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()

    w, h, bg, boxes = detect(args.screenshot)
    print(f"{args.screenshot.name}: {w}×{h}, фон RGB {[round(v) for v in bg]}, плиток {len(boxes)}")
    for n, (x0, y0, x1, y1) in enumerate(boxes, start=1):
        print(f"  {n}: x {x0}..{x1}  y {y0}..{y1}  -> {x1 - x0}×{y1 - y0}  "
              f"кадр {(x1 - x0) / (y1 - y0):.3f}  доля x {x0 / w:.3f}..{x1 / w:.3f} y {y0 / h:.3f}..{y1 / h:.3f}")
    if args.out:
        overlay(args.screenshot, boxes, args.out)
        print("оверлей:", args.out)


if __name__ == "__main__":
    main()
