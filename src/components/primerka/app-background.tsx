import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export const APP_BACKGROUND_SOURCE = require('../../../assets/images/app-background.jpg');

/** Полноэкранный фон приложения (градиентное фото). */
export function AppBackground() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image
        source={APP_BACKGROUND_SOURCE}
        style={StyleSheet.absoluteFill}
        contentFit="fill"
        cachePolicy="memory-disk"
        priority="high"
      />
    </View>
  );
}

/** Тот же фон внутри панелей. Размер задаёт родитель — Image его не пересчитывает. */
export function AppSheetBackground({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <Image
      source={APP_BACKGROUND_SOURCE}
      style={[{ width: '100%' }, style]}
      contentFit="fill"
      cachePolicy="memory-disk"
      priority="high"
      recyclingKey="primerka-app-bg"
    />
  );
}
