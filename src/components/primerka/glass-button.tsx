import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

type Props = {
  /** Подпись. Не нужна, если кнопка показывает иконку. */
  label?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Подсветка «Примерить» — чуть ярче кромка. */
  iridescent?: boolean;
  /** Значок вместо подписи: когда действие ясно по картинке. */
  image?: number;
  /** Плюсик в углу иконки — «добавить». */
  plus?: boolean;
  /** Что прочитает скринридер: у иконочной кнопки подписи нет. */
  accessibilityLabel?: string;
};

export function GlassBtn({
  label,
  onPress,
  disabled,
  iridescent,
  image,
  plus,
  accessibilityLabel,
}: Props) {
  const a11y = accessibilityLabel ?? label ?? 'Кнопка';
  return (
    <FrostedSurface 
    borderRadius={primerkaLayout.btnRadius} 
    //accent={iridescent} 
    intensity={38}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        style={({ pressed }) => [
          styles.press,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        {image ? (
          <View style={styles.iconWrap}>
            <Image
              source={image}
              style={styles.icon}
              contentFit="contain"
              accessibilityIgnoresInvertColors
            />
            {plus ? (
              <View style={styles.plus} pointerEvents="none">
                <View style={styles.plusBarH} />
                <View style={styles.plusBarV} />
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={styles.text} numberOfLines={2}>
            {label}
          </Text>
        )}
      </Pressable>
    </FrostedSurface>
  );
}

const styles = StyleSheet.create({
  press: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.86 },
  disabled: { opacity: 0.45 },
  iconWrap: { width: 24, height: 24 },
  icon: { width: 24, height: 24 },
  // Плюсик — две полоски без подложки: кружок читался как отдельная кнопка.
  // Полоски тёмные: они лежат на белой рубашке (88% площади плюса), белые
  // слились бы с ней в невидимое пятно.
  plus: {
    position: 'absolute',
    right: -7,
    bottom: -5,
    width: 13,
    height: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusBarH: {
    position: 'absolute',
    width: 13,
    height: 2.4,
    borderRadius: 1.2,
    backgroundColor: '#0b0b0e',
  },
  plusBarV: {
    position: 'absolute',
    width: 2.4,
    height: 13,
    borderRadius: 1.2,
    backgroundColor: '#0b0b0e',
  },
  text: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#fafafa',
    textAlign: 'center',
  },
});