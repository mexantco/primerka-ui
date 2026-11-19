import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text } from 'react-native';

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
  /** Что прочитает скринридер: у иконочной кнопки подписи нет. */
  accessibilityLabel?: string;
};

export function GlassBtn({
  label,
  onPress,
  disabled,
  iridescent,
  image,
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
          image ? styles.pressIcon : null,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        {image ? (
          <Image
            source={image}
            style={styles.icon}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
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
  // У иконочной кнопки поле меньше: холст глифа 34px вместо 24, поэтому
  // наружный размер кнопки тот же — 44 в высоту, 52 в ширину.
  pressIcon: { paddingVertical: 5, paddingHorizontal: 9 },
  // Плюс врисован в сам глиф: там он той же заливкой, что и рубашка,
  // и не может лечь на силуэт.
  icon: { width: 34, height: 34 },
  text: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#fafafa',
    textAlign: 'center',
  },
});