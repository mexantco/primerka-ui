import { Pressable, StyleSheet, Text } from 'react-native';

import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Подсветка «Примерить» — чуть ярче кромка. */
  iridescent?: boolean;
};

export function GlassBtn({ label, onPress, disabled, iridescent }: Props) {
  return (
    <FrostedSurface 
    borderRadius={primerkaLayout.btnRadius} 
    //accent={iridescent} 
    intensity={38}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.press,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        <Text style={styles.text} numberOfLines={2}>
          {label}
        </Text>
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
  text: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#fafafa',
    textAlign: 'center',
  },
});