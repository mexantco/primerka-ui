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
  /** Мелкая строка под подписью: сколько кредитов спишется за действие. */
  hint?: string;
};

export function GlassBtn({
  label,
  onPress,
  disabled,
  iridescent,
  image,
  accessibilityLabel,
  hint,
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
          <>
            <Text style={styles.text} numberOfLines={2}>
              {label}
            </Text>
            {hint ? (
              <Text style={styles.hint} numberOfLines={1}>
                {hint}
              </Text>
            ) : null}
          </>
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
  // Кнопка с иконкой той же высоты, что и с подписью: строка Gilroy 14px
  // (17.15) + поле 10 сверху и снизу = 37.15. Холст глифа 30px, значит поле
  // по вертикали 3.5, а по горизонтали 6 — наружу ширина выходит 42.
  pressIcon: { paddingVertical: 3.5, paddingHorizontal: 6 },
  // Плюс врисован в сам глиф: там он той же заливкой, что и рубашка,
  // и не может лечь на силуэт.
  icon: { width: 30, height: 30 },
  text: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#fafafa',
    textAlign: 'center',
  },
  hint: {
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(250,250,250,0.72)',
    textAlign: 'center',
    marginTop: 1,
  },
});