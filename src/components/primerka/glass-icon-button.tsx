import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';

import { FrostedSurface } from '@/components/primerka/frosted-surface';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  danger?: boolean;
};

export function GlassIconBtn({ icon, label, onPress, onPressIn, onPressOut, disabled, danger }: Props) {
  return (
    <FrostedSurface borderRadius={22} danger={danger} intensity={32} style={styles.size}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.press,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        <Ionicons name={icon} size={22} color={danger ? '#fca5a5' : '#fafafa'} />
      </Pressable>
    </FrostedSurface>
  );
}

const styles = StyleSheet.create({
  size: { width: 44, height: 44 },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
});