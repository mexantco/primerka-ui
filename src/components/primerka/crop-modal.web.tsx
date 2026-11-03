import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

import {
  NANO_RATIOS,
  canvasToJpegBlob,
  clamp,
  maxCropRect,
  nanoAspectValue,
  nearestNanoRatioId,
} from '@/lib/nano-crop';
import { primerkaColors } from '@/theme/primerka';

type Props = {
  visible: boolean;
  imageUrl: string | null;
  sourceBlob: Blob | null;
  onClose: () => void;
  onConfirm: (result: {
    croppedBlob: Blob;
    sourceBlob: Blob;
    aspectId: string;
    previewUri?: string;
    sourceUri?: string;
  }) => void;
};

export function CropModal({ visible, imageUrl, sourceBlob, onClose, onConfirm }: Props) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [ratioId, setRatioId] = useState('2:3');
  const [natW, setNatW] = useState(0);
  const [natH, setNatH] = useState(0);
  const [crop, setCrop] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const applyRatio = useCallback(
    (id: string, keepCenter: boolean) => {
      if (!natW) return;
      const aspect = nanoAspectValue(id);
      const rect = maxCropRect(natW, natH, aspect);
      setRatioId(id);
      setCrop((c) => {
        if (keepCenter && c.w > 0) {
          const cx = c.x + c.w / 2;
          const cy = c.y + c.h / 2;
          return {
            w: rect.w,
            h: rect.h,
            x: clamp(cx - rect.w / 2, 0, natW - rect.w),
            y: clamp(cy - rect.h / 2, 0, natH - rect.h),
          };
        }
        return { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
      });
    },
    [natH, natW],
  );

  useEffect(() => {
    if (!visible || !imageUrl) return;
    const img = imgRef.current;
    if (!img) return;
    img.onload = () => {
      setNatW(img.naturalWidth);
      setNatH(img.naturalHeight);
      applyRatio(nearestNanoRatioId(img.naturalWidth, img.naturalHeight), false);
    };
    img.src = imageUrl;
  }, [visible, imageUrl, applyRatio]);

  if (!visible || !imageUrl) return null;

  const exportCrop = async () => {
    const img = imgRef.current;
    if (!img?.naturalWidth) return;
    const maxSide = 2048;
    let cw = Math.round(crop.w);
    let ch = Math.round(crop.h);
    const scale = Math.min(1, maxSide / Math.max(cw, ch));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(cw * scale);
    canvas.height = Math.round(ch * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, crop.x, crop.y, cw, ch, 0, 0, canvas.width, canvas.height);
    const croppedBlob = await canvasToJpegBlob(canvas);
    let src = sourceBlob;
    if (!src) {
      const full = document.createElement('canvas');
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      const s = Math.min(1, 2048 / Math.max(w, h));
      full.width = Math.round(w * s);
      full.height = Math.round(h * s);
      full.getContext('2d')!.drawImage(img, 0, 0, full.width, full.height);
      src = await canvasToJpegBlob(full);
    }
    onConfirm({ croppedBlob, sourceBlob: src, aspectId: ratioId });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        boxSizing: 'border-box',
      }}>
      <div
        role="presentation"
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.45)' }}
      />
      <div
        style={{
          position: 'relative',
          background: '#fff',
          borderRadius: 12,
          padding: 16,
          maxWidth: 520,
          width: '100%',
          maxHeight: '92vh',
          overflow: 'auto',
        }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Кадр под Nano Banana</h3>
        <p style={{ margin: '0 0 8px', fontSize: 13, color: '#52525b' }}>
          Выберите пропорции и сдвиньте рамку.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {NANO_RATIOS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => applyRatio(t.id, true)}
              style={{
                fontSize: 12,
                padding: '6px 10px',
                borderRadius: 8,
                border: 0,
                cursor: 'pointer',
                background: ratioId === t.id ? primerkaColors.accent : '#f4f4f5',
                color: ratioId === t.id ? '#fff' : '#111',
              }}>
              {t.id}
            </button>
          ))}
        </div>
        <div
          style={{
            position: 'relative',
            minHeight: 320,
            background: '#18181b',
            borderRadius: 8,
            overflow: 'hidden',
            touchAction: 'none',
          }}>
          <img ref={imgRef} alt="" draggable={false} style={{ display: 'none' }} />
          {natW > 0 && (
            <CropViewport
              imageUrl={imageUrl}
              natW={natW}
              natH={natH}
              crop={crop}
              onDragStart={(sx, sy) => {
                dragRef.current = { sx, sy, ox: crop.x, oy: crop.y };
              }}
              onDrag={(x, y) => {
                const d = dragRef.current;
                if (!d) return;
                setCrop((c) => ({
                  ...c,
                  x: clamp(d.ox + (x - d.sx), 0, natW - c.w),
                  y: clamp(d.oy + (y - d.sy), 0, natH - c.h),
                }));
              }}
              onDragEnd={() => {
                dragRef.current = null;
              }}
            />
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" onClick={() => exportCrop()} style={btnPrimary}>Сохранить</button>
          <button type="button" onClick={onClose} style={btnSecondary}>Отмена</button>
        </div>
      </div>
    </div>
  );
}

function CropViewport({
  imageUrl,
  natW,
  natH,
  crop,
  onDragStart,
  onDrag,
  onDragEnd,
}: {
  imageUrl: string;
  natW: number;
  natH: number;
  crop: { x: number; y: number; w: number; h: number };
  onDragStart: (x: number, y: number) => void;
  onDrag: (x: number, y: number) => void;
  onDragEnd: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ scale: 1, offX: 0, offY: 0, viewW: 0, viewH: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const viewW = el.clientWidth;
      const viewH = el.clientHeight;
      const scale = Math.min(viewW / natW, viewH / natH);
      const dispW = natW * scale;
      const dispH = natH * scale;
      setLayout({
        scale,
        offX: (viewW - dispW) / 2,
        offY: (viewH - dispH) / 2,
        viewW,
        viewH,
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [natW, natH]);

  const { scale, offX, offY } = layout;

  return (
    <div ref={ref} style={{ width: '100%', height: 360, position: 'relative' }}>
      <img
        src={imageUrl}
        alt=""
        draggable={false}
        style={{
          position: 'absolute',
          left: offX,
          top: offY,
          width: natW * scale,
          height: natH * scale,
        }}
      />
      <div
        onPointerDown={(e) => {
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          onDragStart(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => onDrag(e.clientX, e.clientY)}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        style={{
          position: 'absolute',
          left: offX + crop.x * scale,
          top: offY + crop.y * scale,
          width: crop.w * scale,
          height: crop.h * scale,
          border: '2px solid #fff',
          boxShadow: '0 0 0 9999px rgba(0,0,0,.52)',
          cursor: 'move',
          boxSizing: 'border-box',
        }}
      />
    </div>
  );
}

const btnPrimary: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 8,
  border: 0,
  background: '#111',
  color: '#fff',
  cursor: 'pointer',
};

const btnSecondary: React.CSSProperties = {
  ...btnPrimary,
  background: '#e4e4e7',
  color: '#111',
};
