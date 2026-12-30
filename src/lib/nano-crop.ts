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

/** Прямоугольник в координатах окна кропа. */
export type CropFrame = { x: number; y: number; w: number; h: number };

/**
 * Рамка кропа: наибольший прямоугольник заданной пропорции, влезающий в окно.
 * Пропорция задана жёстко, поэтому рамка на экране неподвижна — двигается и
 * масштабируется фото под ней.
 */
export function frameRect(viewW: number, viewH: number, aspect: number): CropFrame {
  let w = viewW;
  let h = w / aspect;
  if (h > viewH) {
    h = viewH;
    w = h * aspect;
  }
  return { x: (viewW - w) / 2, y: (viewH - h) / 2, w, h };
}

/** Вид фото по умолчанию: масштаб «ровно закрывает рамку» и центрирование. */
export function coverView(frame: CropFrame, natW: number, natH: number) {
  const zoom = Math.max(frame.w / natW, frame.h / natH);
  return {
    zoom,
    tx: frame.x + (frame.w - natW * zoom) / 2,
    ty: frame.y + (frame.h - natH * zoom) / 2,
  };
}

/**
 * Кроп в пикселях снимка по текущему виду фото. Считается от рамки, а не
 * наоборот: пропорция вырезанного всегда равна пропорции рамки, исказить её
 * жестом нельзя.
 */
export function cropRectFromView(
  view: { zoom: number; tx: number; ty: number },
  frame: CropFrame,
  natW: number,
  natH: number,
) {
  const originX = clamp(Math.round((frame.x - view.tx) / view.zoom), 0, Math.max(0, natW - 1));
  const originY = clamp(Math.round((frame.y - view.ty) / view.zoom), 0, Math.max(0, natH - 1));
  const width = clamp(Math.round(frame.w / view.zoom), 1, natW - originX);
  const height = clamp(Math.round(frame.h / view.zoom), 1, natH - originY);
  return { originX, originY, width, height };
}

/** Сдвиг фото по X ограничен так, чтобы внутри рамки не было пустоты. */
export function limitOffsetX(v: number, frame: CropFrame, dispW: number) {
  'worklet';
  return Math.min(frame.x, Math.max(frame.x + frame.w - dispW, v));
}

/** То же по Y. */
export function limitOffsetY(v: number, frame: CropFrame, dispH: number) {
  'worklet';
  return Math.min(frame.y, Math.max(frame.y + frame.h - dispH, v));
}

export async function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('не удалось собрать JPEG'))), 'image/jpeg', quality);
  });
}
