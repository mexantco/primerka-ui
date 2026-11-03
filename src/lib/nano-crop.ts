export const NANO_RATIOS = [
  { id: '9:16', w: 9, h: 16 },
  { id: '2:3', w: 2, h: 3 },
  { id: '3:4', w: 3, h: 4 },
  { id: '1:1', w: 1, h: 1 },
  { id: '3:2', w: 3, h: 2 },
  { id: '4:3', w: 4, h: 3 },
  { id: '16:9', w: 16, h: 9 },
  { id: '21:9', w: 21, h: 9 },
] as const;

export function nanoAspectValue(id: string): number {
  const r = NANO_RATIOS.find((x) => x.id === id);
  return r ? r.w / r.h : 2 / 3;
}

export function nearestNanoRatioId(nw: number, nh: number): string {
  const r = nw / nh;
  let bestId: string = NANO_RATIOS[0].id;
  let bestD = Infinity;
  for (const t of NANO_RATIOS) {
    const d = Math.abs(t.w / t.h - r);
    if (d < bestD) {
      bestD = d;
      bestId = t.id;
    }
  }
  return bestId;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function maxCropRect(nw: number, nh: number, aspect: number) {
  let cw: number;
  let ch: number;
  if (nw / nh > aspect) {
    ch = nh;
    cw = ch * aspect;
  } else {
    cw = nw;
    ch = cw / aspect;
  }
  return { w: cw, h: ch, x: (nw - cw) / 2, y: (nh - ch) / 2 };
}

export async function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('не удалось собрать JPEG'))), 'image/jpeg', quality);
  });
}
