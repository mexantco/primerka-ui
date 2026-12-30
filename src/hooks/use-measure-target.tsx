import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

export type TargetRect = { x: number; y: number; w: number; h: number };

/**
 * Прямоугольник элемента в координатах окна — для выреза в оверлее обучения.
 *
 * Меряем по факту раскладки, а не считаем из стилей: кнопки лежат в портале,
 * чьё положение само вычисляется из измерений сцены, и заранее его знать
 * нельзя. Реф живёт внутри `MeasuredTarget`, наружу отдаётся только callback и
 * готовый прямоугольник.
 */
export function useMeasureTarget() {
  const [rect, setRect] = useState<TargetRect | null>(null);

  const onMeasure = useCallback((next: TargetRect | null) => {
    setRect((prev) => {
      if (!next) return null;
      if (prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h) return prev;
      return next;
    });
  }, []);

  return { rect, onMeasure };
}

type MeasuredTargetProps = {
  onMeasure: (rect: TargetRect | null) => void;
  /** Меняется — перемеряем: кнопка могла переехать, не меняя своей раскладки. */
  nonce?: number;
  children: ReactNode;
};

/**
 * Обёртка цели обучения. `collapsable={false}` обязателен для Android: без него
 * вьюха без собственных стилей схлопывается и мерить оказывается нечего.
 */
export function MeasuredTarget({ onMeasure, nonce, children }: MeasuredTargetProps) {
  const ref = useRef<ComponentRef<typeof View>>(null);

  const handleLayout = useCallback(() => {
    ref.current?.measureInWindow((x, y, w, h) => {
      onMeasure(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  }, [onMeasure]);

  // onLayout не срабатывает, когда элемент переехал без изменения собственной
  // раскладки (сдвинулся родитель, раскрылась панель), поэтому перед показом
  // шага меряем заново по сигналу сверху.
  useEffect(() => {
    handleLayout();
  }, [handleLayout, nonce]);

  return (
    <View ref={ref} onLayout={handleLayout} collapsable={false} style={styles.target}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // Обёртка не должна растягиваться по ширине родителя, иначе замеренный
  // прямоугольник окажется шире самой кнопки.
  target: { alignSelf: 'flex-start' },
});