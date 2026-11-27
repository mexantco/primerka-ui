import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { primerkaColors } from '@/theme/primerka';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Маленький плюс в углу — камера «добавить фото». */
  plus?: boolean;
  /** Точка непрочитанного в углу иконки — как бейдж поддержки в меню профиля. */
  dot?: boolean;
};

export function GlassIconBtn({
  icon,
  label,
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  danger,
  plus,
  dot,
}: Props) {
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
        <View>
          <Ionicons name={icon} size={22} color={danger ? '#fca5a5' : '#fafafa'} />
          {dot ? <View style={styles.dot} /> : null}
          {plus ? (
            <View style={styles.plus}>
              <Ionicons name="add" size={11} color="#0b0b0e" />
            </View>
          ) : null}
        </View>
      </Pressable>
    </FrostedSurface>
  );
}

const styles = StyleSheet.create({
  size: { width: 44, height: 44 },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  dot: {
    position: 'absolute',
    top: -2,
    right: -3,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: primerkaColors.supportBadge,
  },
  plus: {
    position: 'absolute',
    right: -5,
    bottom: -3,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#fafafa',
    alignItems: 'center',
    justifyContent: 'center',
  },
});