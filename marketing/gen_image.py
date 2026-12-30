"""Генерация одной картинки через RouterAI /images (по умолчанию flux-3-image-klein).

Запуск:
  python marketing/gen_image.py --key-file ../../routerai_key.txt \
      --prompt "..." --aspect 2:3 --out marketing/gen/x.jpg
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

BASE = "https://routerai.ru/api/v1"
DEFAULT_MODEL = "black-forest-labs/flux-3-image-klein"


def load_key(explicit: str | None) -> str:
    if explicit:
        return Path(explicit).read_text(encoding="utf-8").strip().splitlines()[-1].strip()
    env = os.environ.get("ROUTERAI_API_KEY", "").strip()
    if env:
        return env
    raise SystemExit("нужен ключ RouterAI: --key-file или ROUTERAI_API_KEY")


def post(key: str, path: str, body: dict) -> dict:
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise SystemExit(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:700]}") from e


def data_uri(path: Path, max_side: int = 2000) -> str:
    import io

    with Image.open(path) as im:
        im = im.convert("RGB")
        im.thumbnail((max_side, max_side), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def generate(key: str, model: str, prompt: str, aspect: str | None, out: Path,
             refs: list[Path] | None = None) -> Path:
    body: dict = {"model": model, "prompt": prompt, "output_format": "jpeg"}
    if aspect:
        body["aspect_ratio"] = aspect
    if refs:
        body["input_references"] = [
            {"type": "image_url", "image_url": {"url": data_uri(r)}} for r in refs
        ]
    payload = post(key, "/images", body)
    if not payload.get("data"):
        raise SystemExit(f"в ответе нет data: {str(payload)[:500]}")
    item = payload["data"][0]
    if item.get("b64_json"):
        raw = base64.b64decode(item["b64_json"])
    elif item.get("url"):
        with urllib.request.urlopen(item["url"], timeout=120) as r:
            raw = r.read()
    else:
        raise SystemExit(f"ни b64_json, ни url: {str(item)[:300]}")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(raw)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--key-file")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--prompt", required=True)
    ap.add_argument("--aspect", default=None)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--ref", action="append", type=Path, help="референс-картинка (можно несколько)")
    args = ap.parse_args()

    path = generate(load_key(args.key_file), args.model, args.prompt, args.aspect, args.out, args.ref)
    with Image.open(path) as im:
        print(f"{path}  {im.size[0]}×{im.size[1]}  кадр {im.size[0]/im.size[1]:.3f}  {path.stat().st_size // 1024} КБ")


if __name__ == "__main__":
    main()
