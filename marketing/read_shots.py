"""Прочитать скриншоты приложения через RouterAI (/chat/completions, vision).

Ключ берём из routerai_key.txt бэкенда: --key-file или ROUTERAI_API_KEY.

Запуск:
  python marketing/read_shots.py --key-file ../../routerai_key.txt
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

BASE = "https://routerai.ru/api/v1"
DEFAULT_MODEL = "google/gemini-2.5-flash"
SHOTS_DIR = Path("/Users/newusername/Downloads/Telegram Desktop")

FILES = [
    "Screenshot_2026_11_20_12_08_03_52_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
    "Screenshot_2026_11_20_12_08_53_60_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
    "Screenshot_2026_11_20_12_09_03_73_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
    "Screenshot_2026_11_20_12_10_26_00_45f3eaf2e4d35675410a5b1b3bd13f72.jpg",
]

PROMPT = """You are given ONE Android screenshot (1240x2772) of a Russian mobile app «Примерка» — \
an AI clothes try-on app: the user adds garments (by link or photo), the app generates photos of \
a person wearing them, the user saves looks and can publish them to a community feed.

Answer in EXACTLY this format, no extra prose, keep the field names:

SCREEN: <which section of the app this is, in Russian, max 8 words>
UI_TEXT: <every meaningful Russian UI label you can read, verbatim, comma separated; skip the status bar>
PHOTOS: <one line per photographic region that is an actual photo (a person or a garment/product), \
in exactly this format:
  PERSON|GARMENT x0=0.00 x1=0.00 y0=0.00 y1=0.00 - short description in Russian
Coordinates are fractions of the full image, 0 = left/top edge. List EVERY photo including small \
thumbnails, but skip icons, logos, illustrations and flat UI colour blocks. For a person say whether \
it looks like a real photograph or an AI-generated render. If there are no photos, write "нет">
CAPTION_FIT: <one of 1, 2, 3 or NONE — which marketing headline fits this screen: \
1 = «Делитесь образами» (publish and browse other people's looks), \
2 = «Любимые товары — в коллекции» (a collection of saved garments), \
3 = «Соберите образ из нескольких вещей» (assembling one look from several garments). \
Add a five-word reason.>"""


def load_key(explicit: str | None) -> str:
    if explicit:
        return Path(explicit).read_text(encoding="utf-8").strip().splitlines()[-1].strip()
    env = os.environ.get("ROUTERAI_API_KEY", "").strip()
    if env:
        return env
    raise SystemExit("нужен ключ RouterAI: --key-file или ROUTERAI_API_KEY")


def data_uri(path: Path, max_side: int = 1200) -> str:
    with Image.open(path) as im:
        im = im.convert("RGB")
        im.thumbnail((max_side, max_side), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def ask(key: str, model: str, path: Path, prompt: str) -> str:
    body = json.dumps(
        {
            "model": model,
            "temperature": 0,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": data_uri(path)}},
                    ],
                }
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE}/chat/completions",
        data=body,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=240) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise SystemExit(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:600]}") from e
    usage = payload.get("usage") or {}
    print(f"    (usage: {usage.get('prompt_tokens')}/{usage.get('completion_tokens')} токенов)", file=sys.stderr)
    return payload["choices"][0]["message"]["content"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--key-file")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--only", type=int, help="только один скрин, по номеру 1..4")
    args = ap.parse_args()

    key = load_key(args.key_file)
    for idx, name in enumerate(FILES, start=1):
        if args.only and idx != args.only:
            continue
        print(f"\n{'=' * 70}\nСКРИН {idx}: {name[:24]}…\n{'=' * 70}")
        print(ask(key, args.model, SHOTS_DIR / name, PROMPT))


if __name__ == "__main__":
    main()
