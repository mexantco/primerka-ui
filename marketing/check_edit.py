"""Сравнить две картинки через RouterAI vision: что изменилось.

Запуск: python marketing/check_edit.py --key-file ../../routerai_key.txt \
    --a original.jpg --b edited.jpg --question "..."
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


def load_key(explicit: str | None) -> str:
    if explicit:
        return Path(explicit).read_text(encoding="utf-8").strip().splitlines()[-1].strip()
    env = os.environ.get("ROUTERAI_API_KEY", "").strip()
    if env:
        return env
    raise SystemExit("нужен ключ RouterAI")


def data_uri(path: Path, max_side: int = 1400) -> str:
    with Image.open(path) as im:
        im = im.convert("RGB")
        im.thumbnail((max_side, max_side), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--key-file")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--a", required=True, type=Path, help="было")
    ap.add_argument("--b", required=True, type=Path, help="стало")
    ap.add_argument("--question", required=True)
    args = ap.parse_args()

    content = [
        {"type": "text", "text": f"Image 1 is BEFORE, image 2 is AFTER.\n\n{args.question}"},
        {"type": "image_url", "image_url": {"url": data_uri(args.a)}},
        {"type": "image_url", "image_url": {"url": data_uri(args.b)}},
    ]
    body = json.dumps(
        {"model": args.model, "temperature": 0, "messages": [{"role": "user", "content": content}]}
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE}/chat/completions",
        data=body,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {load_key(args.key_file)}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise SystemExit(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:600]}") from e
    print(payload["choices"][0]["message"]["content"])


if __name__ == "__main__":
    main()
