"""Поиск фотографий на скриншотах: то, что не похоже на цвета интерфейса.

Интерфейс приложения — это почти чёрный фон, белый текст, серые подписи и
сиреневый акцент. Фотографии (люди, вещи) в эти цвета не попадают, поэтому
блок помечаем «фото», если в нём много пикселей, далёких от всех типовых
цветов UI. Дальше — связные области и их рамки.
"""

from __future__ import annotations

from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

BASE = Path("/Users/newusername/Downloads/Telegram Desktop")
OUT = Path(__file__).resolve().parent / "probe"
FONTS = Path(__file__).resolve().parents[1] / "assets" / "fonts"

FILES = [
    "Screenshot_2026_11_20_12_08_03_52_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
    "Screenshot_2026_11_20_12_08_53_60_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
    "Screenshot_2026_11_20_12_09_03_73_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
    "Screenshot_2026_11_20_12_10_26_00_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
]

# Типовые цвета интерфейса (цинк, стекло, текст, сиреневый акцент).
UI_COLORS = np.array(
    [
        [24, 24, 27], [39, 39, 42], [63, 63, 70], [9, 9, 11], [18, 18, 21],
        [250, 250, 250], [212, 212, 216], [161, 161, 170], [113, 113, 122],
        [196, 181, 253], [124, 58, 237], [167, 139, 250], [99, 102, 241],
        [255, 255, 255], [0, 0, 0],
    ],
    dtype=np.float32,
)

BLOCK = 20
MIN_FAR = 45          # насколько пиксель должен отличаться от ближайшего цвета UI
MIN_SHARE = 0.14      # доля «далёких» пикселей в блоке, чтобы счесть его фото
MIN_BOX = 90          # минимальная сторона найденной области, px


def far_mask(a: np.ndarray) -> np.ndarray:
    flat = a.reshape(-1, 3)
    d = np.linalg.norm(flat[:, None, :] - UI_COLORS[None, :, :], axis=2).min(1)
    return (d > MIN_FAR).reshape(a.shape[:2])


def blocks(mask: np.ndarray) -> np.ndarray:
    h, w = mask.shape
    rows, cols = h // BLOCK, w // BLOCK
    grid = np.zeros((rows, cols), bool)
    for i in range(rows):
        for j in range(cols):
            grid[i, j] = mask[i * BLOCK:(i + 1) * BLOCK, j * BLOCK:(j + 1) * BLOCK].mean() > MIN_SHARE
    return grid


def regions(grid: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    """Связные области в блоках -> рамки в пикселях, крупные первыми."""
    rows, cols = grid.shape
    seen = np.zeros_like(grid)
    out = []
    for i in range(rows):
        for j in range(cols):
            if grid[i, j] and not seen[i, j]:
                q = deque([(i, j)])
                seen[i, j] = True
                cells = []
                while q:
                    y, x = q.popleft()
                    cells.append((y, x))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                        ny, nx = y + dy, x + dx
                        if 0 <= ny < rows and 0 <= nx < cols and grid[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
                ys = [c[0] for c in cells]
                xs = [c[1] for c in cells]
                x0, x1 = min(xs) * BLOCK, (max(xs) + 1) * BLOCK
                y0, y1 = min(ys) * BLOCK, (max(ys) + 1) * BLOCK
                if x1 - x0 >= MIN_BOX and y1 - y0 >= MIN_BOX:
                    out.append((len(cells), x0, y0, x1, y1))
    out.sort(reverse=True)
    return out[:4]


def overlay(im: Image.Image, boxes: list[tuple[int, int, int, int, int]], path: Path) -> None:
    img = im.copy()
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(str(FONTS / "Gilroy-Bold.ttf"), 46)
    for n, (_, x0, y0, x1, y1) in enumerate(boxes, start=1):
        d.rectangle([x0, y0, x1, y1], outline=(255, 64, 129), width=8)
        d.rectangle([x0, y0, x0 + 64, y0 + 64], fill=(255, 64, 129))
        d.text((x0 + 18, y0 + 6), str(n), font=f, fill=(255, 255, 255))
    img.save(path)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for idx, name in enumerate(FILES, start=1):
        im = Image.open(BASE / name).convert("RGB")
        a = np.asarray(im).astype(np.float32)
        mask = far_mask(a)
        boxes = regions(blocks(mask))
        print(f"\n=== скрин {idx}  {im.size[0]}×{im.size[1]}  «далёких» пикселей: {mask.mean():.1%}")
        for n, (cells, x0, y0, x1, y1) in enumerate(boxes, start=1):
            print(f"   {n}: x {x0}..{x1} ({x0/im.size[0]:.2f}..{x1/im.size[0]:.2f} шир), "
                  f"y {y0}..{y1} ({y0/im.size[1]:.2f}..{y1/im.size[1]:.2f} выс), "
                  f"{(x1-x0)}×{(y1-y0)} px, блоков {cells}")
        out = OUT / f"{idx:02d}-probe.jpg"
        overlay(im, boxes, out)
        print(f"   -> {out}")


if __name__ == "__main__":
    main()
