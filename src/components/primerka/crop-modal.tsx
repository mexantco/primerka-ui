import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image as RNImage,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import {
  NANO_RATIOS,
  coverView,
  cropRectFromView,
  frameRect,
  limitOffsetX,
  limitOffsetY,
  nanoAspectValue,
  nearestNanoRatioId,
  type CropFrame,
} from '@/lib/nano-crop';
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

/** Предел увеличения относительно «фото ровно закрывает рамку». */
const MAX_ZOOM = 5;

export function CropModal({ visible, imageUrl, sourceBlob, onClose, onConfirm }: CropModalProps) {
  const [ratioId, setRatioId] = useState('2:3');
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Трансформация фото: масштаб — в пикселях экрана на пиксель снимка,
  // tx/ty — левый верхний угол фото в координатах окна.
  const zoom = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startZoom = useSharedValue(1);
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);

  const aspect = nanoAspectValue(ratioId);
  const frame = useMemo<CropFrame>(() => frameRect(view.w, view.h, aspect), [view.w, view.h, aspect]);

  /** Масштаб, при котором фото ровно закрывает рамку. */
  const coverScale = nat.w > 0 && frame.w > 0 ? Math.max(frame.w / nat.w, frame.h / nat.h) : 0;
  const minZoom = coverScale;
  const maxZoom = coverScale * MAX_ZOOM;

  const ready = nat.w > 0 && view.w > 0 && frame.w > 0 && coverScale > 0;

  // Ключ сброса: сбрасываем вид при открытии и при смене размеров окна/снимка,
  // но не при смене пропорций — их applyRatio отрабатывает отдельно.
  const resetKey = useRef('');

  useEffect(() => {
    if (!visible || !imageUrl) return;
    setError('');
    setNat({ w: 0, h: 0 });
    resetKey.current = '';
    RNImage.getSize(
      imageUrl,
      (w, h) => {
        setRatioId(nearestNanoRatioId(w, h));
        setNat({ w, h });
      },
      () => setError('Не удалось прочитать фото'),
    );
  }, [visible, imageUrl]);

  useEffect(() => {
    if (!ready) return;
    const key = `${nat.w}x${nat.h}@${view.w}x${view.h}`;
    if (resetKey.current === key) return;
    resetKey.current = key;
    const v = coverView(frameRect(view.w, view.h, aspect), nat.w, nat.h);
    zoom.value = v.zoom;
    tx.value = v.tx;
    ty.value = v.ty;
  }, [ready, nat.w, nat.h, view.w, view.h, aspect, zoom, tx, ty]);

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onBegin(() => {
        startZoom.value = zoom.value;
        startTx.value = tx.value;
        startTy.value = ty.value;
      })
      .onUpdate((e) => {
        const next = Math.min(maxZoom, Math.max(minZoom, startZoom.value * e.scale));
        const k = next / startZoom.value;
        // Точка снимка под пальцами остаётся на месте — иначе зум «убегает».
        const nx = e.focalX - (e.focalX - startTx.value) * k;
        const ny = e.focalY - (e.focalY - startTy.value) * k;
        const dispW = nat.w * next;
        const dispH = nat.h * next;
        tx.value = limitOffsetX(nx, frame, dispW);
        ty.value = limitOffsetY(ny, frame, dispH);
        zoom.value = next;
      });

    const pan = Gesture.Pan()
      .maxPointers(1)
      .onBegin(() => {
        startTx.value = tx.value;
        startTy.value = ty.value;
      })
      .onUpdate((e) => {
        const dispW = nat.w * zoom.value;
        const dispH = nat.h * zoom.value;
        tx.value = limitOffsetX(startTx.value + e.translationX, frame, dispW);
        ty.value = limitOffsetY(startTy.value + e.translationY, frame, dispH);
      });

    return Gesture.Simultaneous(pinch, pan);
  }, [frame, maxZoom, minZoom, nat.w, nat.h, startTx, startTy, startZoom, tx, ty, zoom]);

  /**
   * Фото лежит неподвижно в размере «ровно по рамке», а сдвиг и увеличение
   * задаются transform'ом: так они уходят на GPU и не пересчитывают раскладку
   * на каждом кадре жеста. Масштаб в RN растёт от центра вью, поэтому к сдвигу
   * добавляем разницу размеров.
   */
  const photoStyle = useAnimatedStyle(() => {
    const w = nat.w * zoom.value;
    const h = nat.h * zoom.value;
    const k = coverScale > 0 ? zoom.value / coverScale : 1;
    return {
      transform: [
        { translateX: tx.value + w / 2 - (frame.x + (nat.w * coverScale) / 2) },
        { translateY: ty.value + h / 2 - (frame.y + (nat.h * coverScale) / 2) },
        { scale: k },
      ],
    };
  });

  const applyRatio = (id: string) => {
    if (id === ratioId) return;
    setRatioId(id);
    if (!ready) return;
    const next = frameRect(view.w, view.h, nanoAspectValue(id));
    const factor = zoom.value / coverScale;
    const nextCover = Math.max(next.w / nat.w, next.h / nat.h);
    const s = Math.min(nextCover * MAX_ZOOM, Math.max(nextCover, nextCover * factor));
    // Композицию сохраняем: точка снимка, стоявшая в центре прежней рамки,
    // оказывается в центре новой.
    const px = (frame.x + frame.w / 2 - tx.value) / zoom.value;
    const py = (frame.y + frame.h / 2 - ty.value) / zoom.value;
    zoom.value = s;
    tx.value = limitOffsetX(next.x + next.w / 2 - px * s, next, nat.w * s);
    ty.value = limitOffsetY(next.y + next.h / 2 - py * s, next, nat.h * s);
  };

  const save = async () => {
    if (!imageUrl || !ready || busy) return;
    setBusy(true);
    setError('');
    try {
      const { originX, originY, width, height } = cropRectFromView(
        { zoom: zoom.value, tx: tx.value, ty: ty.value },
        frame,
        nat.w,
        nat.h,
      );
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
      <GestureHandlerRootView style={styles.gestureRoot}>
        <View style={styles.root}>
          <Pressable style={styles.backdrop} onPress={onClose} />
          <View style={styles.panel}>
            <Text style={styles.title}>Кадр под примерку</Text>
            <Text style={styles.hint}>Пропорции задают рамку, фото двигайте и масштабируйте пальцами.</Text>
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
            <View
              style={styles.viewport}
              onLayout={(e) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
              {ready && imageUrl ? (
                <GestureDetector gesture={gesture}>
                  <View style={styles.stage} collapsable={false}>
                    <Animated.View
                      style={[
                        styles.photo,
                        {
                          left: frame.x,
                          top: frame.y,
                          width: nat.w * coverScale,
                          height: nat.h * coverScale,
                        },
                        photoStyle,
                      ]}>
                      <Image
                        recyclingKey={imageUrl}
                        cachePolicy="none"
                        source={{ uri: imageUrl }}
                        style={styles.fill}
                        contentFit="fill"
                        allowDownscaling={false}
                      />
                    </Animated.View>
                    <View
                      pointerEvents="none"
                      style={[styles.dim, { left: 0, top: 0, width: view.w, height: frame.y }]}
                    />
                    <View
                      pointerEvents="none"
                      style={[
                        styles.dim,
                        { left: 0, top: frame.y + frame.h, width: view.w, height: Math.max(0, view.h - frame.y - frame.h) },
                      ]}
                    />
                    <View
                      pointerEvents="none"
                      style={[styles.dim, { left: 0, top: frame.y, width: frame.x, height: frame.h }]}
                    />
                    <View
                      pointerEvents="none"
                      style={[
                        styles.dim,
                        { left: frame.x + frame.w, top: frame.y, width: Math.max(0, view.w - frame.x - frame.w), height: frame.h },
                      ]}
                    />
                    <View
                      pointerEvents="none"
                      style={[styles.frame, { left: frame.x, top: frame.y, width: frame.w, height: frame.h }]}
                    />
                  </View>
                </GestureDetector>
              ) : (
                <ActivityIndicator color="#fff" />
              )}
            </View>
            {error ? <Text style={styles.err}>{error}</Text> : null}
            <View style={styles.actions}>
              <Pressable style={[styles.btn, styles.btnPrimary]} disabled={busy || !ready} onPress={save}>
                <Text style={styles.btnPrimaryText}>{busy ? 'Сохраняем…' : 'Выбрать'}</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.btnSecondary]} onPress={onClose}>
                <Text style={styles.btnSecondaryText}>Отмена</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  gestureRoot: { flex: 1 },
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
  stage: { ...StyleSheet.absoluteFill },
  fill: { ...StyleSheet.absoluteFill },
  photo: { position: 'absolute' },
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.52)' },
  frame: { position: 'absolute', borderWidth: 2, borderColor: '#fff' },
  err: { color: '#b91c1c', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8 },
  btnPrimary: { backgroundColor: '#111' },
  btnPrimaryText: { color: '#fff', fontWeight: '600' },
  btnSecondary: { backgroundColor: '#e4e4e7' },
  btnSecondaryText: { color: '#111' },
});
