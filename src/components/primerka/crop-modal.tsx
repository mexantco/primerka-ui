import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image as RNImage,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { NANO_RATIOS, clamp, maxCropRect, nanoAspectValue, nearestNanoRatioId } from '@/lib/nano-crop';
import { describeError } from '@/lib/errors';
import { primerkaColors } from '@/theme/primerka';

export type CropModalProps = {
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

type Crop = { x: number; y: number; w: number; h: number };

export function CropModal({ visible, imageUrl, sourceBlob, onClose, onConfirm }: CropModalProps) {
  const [ratioId, setRatioId] = useState('2:3');
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, w: 0, h: 0 });
  const [view, setView] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cropRef = useRef(crop);
  const natRef = useRef(nat);
  const scaleRef = useRef(1);
  const origin = useRef({ x: 0, y: 0 });
  cropRef.current = crop;
  natRef.current = nat;

  const scale = view.w > 0 && nat.w > 0 ? Math.min(view.w / nat.w, view.h / nat.h) : 1;
  scaleRef.current = scale;
  const dispW = nat.w * scale;
  const dispH = nat.h * scale;
  const offX = (view.w - dispW) / 2;
  const offY = (view.h - dispH) / 2;

  useEffect(() => {
    if (!visible || !imageUrl) return;
    setError('');
    setNat({ w: 0, h: 0 });
    RNImage.getSize(
      imageUrl,
      (w, h) => {
        const id = nearestNanoRatioId(w, h);
        const rect = maxCropRect(w, h, nanoAspectValue(id));
        setNat({ w, h });
        setRatioId(id);
        setCrop(rect);
      },
      () => setError('Не удалось прочитать фото'),
    );
  }, [visible, imageUrl]);

  const applyRatio = (id: string) => {
    if (!nat.w) return;
    const rect = maxCropRect(nat.w, nat.h, nanoAspectValue(id));
    setRatioId(id);
    setCrop((c) => {
      if (c.w <= 0) return rect;
      const cx = c.x + c.w / 2;
      const cy = c.y + c.h / 2;
      return {
        w: rect.w,
        h: rect.h,
        x: clamp(cx - rect.w / 2, 0, nat.w - rect.w),
        y: clamp(cy - rect.h / 2, 0, nat.h - rect.h),
      };
    });
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        origin.current = { x: cropRef.current.x, y: cropRef.current.y };
      },
      onPanResponderMove: (_, g) => {
        const s = scaleRef.current || 1;
        const c = cropRef.current;
        const n = natRef.current;
        setCrop({
          ...c,
          x: clamp(origin.current.x + g.dx / s, 0, Math.max(0, n.w - c.w)),
          y: clamp(origin.current.y + g.dy / s, 0, Math.max(0, n.h - c.h)),
        });
      },
    }),
  ).current;

  const save = async () => {
    if (!imageUrl || !nat.w || busy) return;
    setBusy(true);
    setError('');
    try {
      const originX = Math.max(0, Math.round(crop.x));
      const originY = Math.max(0, Math.round(crop.y));
      const width = Math.max(1, Math.min(nat.w - originX, Math.round(crop.w)));
      const height = Math.max(1, Math.min(nat.h - originY, Math.round(crop.h)));
      const cropped = await manipulateAsync(
        imageUrl,
        [{ crop: { originX, originY, width, height } }],
        { compress: 0.9, format: SaveFormat.JPEG },
      );
      const sourceShot = await manipulateAsync(imageUrl, [], { compress: 0.92, format: SaveFormat.JPEG });
      const placeholder = new Blob(['']);
      onConfirm({
        croppedBlob: placeholder,
        sourceBlob: sourceBlob || placeholder,
        aspectId: ratioId,
        previewUri: cropped.uri,
        sourceUri: sourceShot.uri,
      });
    } catch (e) {
      setError(describeError(e) || 'Не удалось обрезать фото');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible && !!imageUrl} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.panel}>
          <Text style={styles.title}>Кадр под примерку</Text>
          <Text style={styles.hint}>Выберите пропорции и сдвиньте рамку.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ratios}>
            {NANO_RATIOS.map((t) => {
              const on = t.id === ratioId;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => applyRatio(t.id)}
                  style={[styles.ratio, on && styles.ratioOn]}>
                  <Text style={[styles.ratioText, on && styles.ratioTextOn]}>{t.id}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.viewport} onLayout={(e) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {nat.w > 0 && imageUrl ? (
              <>
                <Image
                  recyclingKey={imageUrl}
                  cachePolicy="none"
                  source={{ uri: imageUrl }}
                  style={{ position: 'absolute', left: offX, top: offY, width: dispW, height: dispH }}
                  contentFit="fill"
                />
                <View pointerEvents="none" style={[styles.dim, { left: offX, top: offY, width: dispW, height: Math.max(0, crop.y * scale) }]} />
                <View pointerEvents="none" style={[styles.dim, { left: offX, top: offY + (crop.y + crop.h) * scale, width: dispW, height: Math.max(0, dispH - (crop.y + crop.h) * scale) }]} />
                <View pointerEvents="none" style={[styles.dim, { left: offX, top: offY + crop.y * scale, width: Math.max(0, crop.x * scale), height: crop.h * scale }]} />
                <View pointerEvents="none" style={[styles.dim, { left: offX + (crop.x + crop.w) * scale, top: offY + crop.y * scale, width: Math.max(0, dispW - (crop.x + crop.w) * scale), height: crop.h * scale }]} />
                <View
                  {...pan.panHandlers}
                  style={{
                    position: 'absolute',
                    left: offX + crop.x * scale,
                    top: offY + crop.y * scale,
                    width: crop.w * scale,
                    height: crop.h * scale,
                    borderWidth: 2,
                    borderColor: '#fff',
                  }}
                />
              </>
            ) : (
              <ActivityIndicator color="#fff" />
            )}
          </View>
          {error ? <Text style={styles.err}>{error}</Text> : null}
          <View style={styles.actions}>
            <Pressable style={[styles.btn, styles.btnPrimary]} disabled={busy || !nat.w} onPress={save}>
              <Text style={styles.btnPrimaryText}>{busy ? 'Сохраняем…' : 'Выбрать'}</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnSecondary]} onPress={onClose}>
              <Text style={styles.btnSecondaryText}>Отмена</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 16 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  panel: { backgroundColor: '#fff', borderRadius: 12, padding: 16, maxHeight: '92%' },
  title: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  hint: { fontSize: 13, color: '#52525b', marginBottom: 8 },
  ratios: { gap: 6, paddingBottom: 8 },
  ratio: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f4f4f5' },
  ratioOn: { backgroundColor: primerkaColors.accent },
  ratioText: { fontSize: 12, color: '#111' },
  ratioTextOn: { color: '#fff' },
  viewport: {
    height: 360,
    backgroundColor: '#18181b',
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.52)' },
  err: { color: '#b91c1c', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8 },
  btnPrimary: { backgroundColor: '#111' },
  btnPrimaryText: { color: '#fff', fontWeight: '600' },
  btnSecondary: { backgroundColor: '#e4e4e7' },
  btnSecondaryText: { color: '#111' },
});
