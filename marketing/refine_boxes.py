"""Уточнить границы плиток по фону: идём снаружи внутрь и берём первый пиксель,
который отличается от фона. У скриншотов приложения фон плоский, поэтому это
точнее, чем поиск максимума градиента (тот промахивается на соседнюю плитку).

Запуск: python marketing/refine_boxes.py spec.json [--window 50] [--tol 26]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS = Path(__file__).resolve().parents[1] / "assets" / "fonts"


def load(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        return np.asarray(im.convert("RGB")).astype(np.int16)


def is_bg(px: np.ndarray, bg: np.ndarray, tol: int) -> bool:
    return bool(np.abs(px - bg).max() <= tol)


def scan(a: np.ndarray, start: int, stop: int, fixed: int, bg: np.ndarray, tol: int,
         horizontal: bool, step: int, run: int = 8) -> int:
    """Идём от start к stop, пока не встретим подряд `run` фоновых пикселей.

    Край плитки — это начало такого участка: так мы не принимаем за край светлое
    пятно внутри фотографии и не уходим в соседнюю плитку.
    """
    idx = None
    streak = 0
    for i in range(start, stop, step):
        px = a[fixed, i] if horizontal else a[i, fixed]
        if is_bg(px, bg, tol):
            if streak == 0:
                idx = i
            streak += 1
            if streak >= run:
                return idx if idx is not None else i
        else:
            streak = 0
            idx = None
    return stop


def refine(a: np.ndarray, box, window: int, tol: int):
    x0, y0, x1, y1 = box
    h, w = a.shape[:2]
    # фон берём сразу за предсказанной рамкой — там подложка, а не фото
    samples = [
        a[max(0, y0 - 10):y0 - 2, max(0, x0):x1].reshape(-1, 3),
        a[y1 + 2:min(h, y1 + 10), max(0, x0):x1].reshape(-1, 3),
        a[max(0, y0):y1, max(0, x0 - 10):x0 - 2].reshape(-1, 3),
        a[max(0, y0):y1, x1 + 2:min(w, x1 + 10)].reshape(-1, 3),
    ]
    samples = [s for s in samples if len(s)]
    bg = np.median(np.concatenate(samples), axis=0)

    # наружу от центра плитки: центр гарантированно внутри фотографии
    cy = (y0 + y1) // 2
    cx = (x0 + x1) // 2
    nx1 = scan(a, x1, min(w - 1, x1 + window), cy, bg, tol, True, 1)
    nx0 = scan(a, x0, max(0, x0 - window), cy, bg, tol, True, -1)
    ny1 = scan(a, y1, min(h - 1, y1 + window), cx, bg, tol, False, 1)
    ny0 = scan(a, y0, max(0, y0 - window), cx, bg, tol, False, -1)
    return (min(nx0, nx1), min(ny0, ny1), max(nx0, nx1), max(ny0, ny1)), bg


def overlay(path: Path, boxes, out: Path) -> None:
    img = Image.open(path).convert("RGB")
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(str(FONTS / "Gilroy-Bold.ttf"), 46)
    for n, (x0, y0, x1, y1) in enumerate(boxes, start=1):
        d.rectangle([x0, y0, x1, y1], outline=(0, 255, 140), width=6)
        d.rectangle([x0, y0, x0 + 62, y0 + 62], fill=(0, 255, 140))
        d.text((x0 + 14, y0 + 2), str(n), font=f, fill=(0, 0, 0))
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("--window", type=int, default=50)
    ap.add_argument("--tol", type=int, default=26)
    args = ap.parse_args()

    spec = json.loads(args.spec.read_text())
    shot = Path(spec["screenshot"])
    a = load(shot)
    refined = []
    print(f"{shot.name}  {a.shape[1]}×{a.shape[0]}")
    for item in spec["boxes"]:
        approx = tuple(int(v) for v in item["box"])
        out, bg = refine(a, approx, args.window, args.tol)
        refined.append(list(out))
        print(f"  {item['name']}: {approx} -> {tuple(out)}  размер {out[2]-out[0]}×{out[3]-out[1]} "
              f"кадр {(out[2]-out[0])/(out[3]-out[1]):.3f}  фон {[round(v) for v in bg]}")
    if spec.get("overlay"):
        out_path = Path(spec["overlay"])
        overlay(shot, refined, out_path)
        json.dump({"screenshot": str(shot), "boxes": refined},
                  open(out_path.with_suffix(".json"), "w"), indent=1)
        print("оверлей:", out_path)


if __name__ == "__main__":
    main()
