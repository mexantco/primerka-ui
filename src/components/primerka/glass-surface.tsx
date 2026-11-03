import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

type GlassComponent = React.ComponentType<{
  style?: StyleProp<ViewStyle>;
  cornerRadius?: number;
  blurRadius?: number;
  tintColor?: string;
  glassOpacity?: number;
  saturation?: number;
  brightness?: number;
  edgeGlowIntensity?: number;
  glareIntensity?: number;
  borderIntensity?: number;
  refractionStrength?: number;
  chromaticAberration?: number;
  noiseIntensity?: number;
  iridescence?: number;
  shadowOpacity?: number;
  children?: React.ReactNode;
}>;

/**
 * Модуль обращается к нативному вью на этапе импорта и падает, если сборка его
 * не содержит (приложение не пересобрано после установки пакета). Поэтому
 * подключаем лениво и через try/catch — интерфейс остаётся работоспособным.
 */
let GlassView: GlassComponent | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  GlassView = require('@uginy/react-native-liquid-glass').LiquidGlassView ?? null;
} catch {
  GlassView = null;
}

/** Шейдеры AGSL появились в Android 13 (API 33); на iOS используется Metal. */
const androidOk = Platform.OS !== 'android' || Number(Platform.Version) >= 33;

export const glassSupported = !!GlassView && androidOk;

type Props = {
  style?: StyleProp<ViewStyle>;
  fallbackStyle?: StyleProp<ViewStyle>;
  cornerRadius?: number;
  blurRadius?: number;
  glassOpacity?: number;
  refractionStrength?: number;
};

/**
 * Подложка «liquid glass»: размывает и преломляет то, что под ней.
 * Где эффект недоступен (веб, Android < 13, не пересобранное приложение) —
 * обычная полупрозрачная подложка, чтобы текст и кнопки оставались читаемыми.
 *
 * Параметры подобраны под реальную математику шейдера библиотеки, а не под README:
 * - блюр там не гауссов, а 9 сэмплов с шагом `blurRadius * 0.4`. При больших радиусах
 *   точки стоят далеко друг от друга и картинка повторяется смещёнными копиями
 *   («троится»), поэтому радиус маленький — сэмплы перекрываются и дают мягкую дымку;
 * - `chromaticAberration` сдвигает цветовые каналы на `ca * 18px` — на тексте и фото
 *   это читается как цветные дубли, поэтому выключено;
 * - `refractionStrength` смещает выборку у кромки (заметно на тонкой полосе) — выключено;
 * - `glassOpacity` — сила белого тинта (`mix(цвет, tint, opacity)`), он же отвечает
 *   за читаемость текста поверх фотографий.
 */
export function GlassSurface({
  style,
  fallbackStyle,
  cornerRadius = 0,
  blurRadius = 10,
  glassOpacity = 0.42,
  refractionStrength = 0,
}: Props) {
  if (!glassSupported) return <View style={[style, fallbackStyle]} />;
  const Glass = GlassView as GlassComponent;
  return (
    <Glass
      style={style}
      cornerRadius={cornerRadius}
      blurRadius={blurRadius}
      tintColor="#ffffff"
      glassOpacity={glassOpacity}
      saturation={1.0}
      brightness={1.0}
      refractionStrength={refractionStrength}
      chromaticAberration={0}
      edgeGlowIntensity={0.12}
      glareIntensity={0.14}
      borderIntensity={0.3}
      noiseIntensity={0}
      iridescence={0}
      shadowOpacity={0}
    />
  );
}