import { View, type StyleProp, type ViewStyle } from 'react-native';

export const glassSupported = false;

/** На вебе нативный шейдер недоступен — отдаём обычную подложку. */
export function GlassSurface({
  style,
  fallbackStyle,
}: {
  style?: StyleProp<ViewStyle>;
  fallbackStyle?: StyleProp<ViewStyle>;
  cornerRadius?: number;
  blurRadius?: number;
  glassOpacity?: number;
  refractionStrength?: number;
}) {
  return <View style={[style, fallbackStyle]} />;
}