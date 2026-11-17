import { BlurTargetView } from 'expo-blur';
import {
  createContext,
  useContext,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

type BlurTargetRef = RefObject<React.ComponentRef<typeof BlurTargetView> | null>;

const BlurTargetContext = createContext<BlurTargetRef | null>(null);

export function useBlurTarget(): BlurTargetRef | null {
  return useContext(BlurTargetContext);
}

export function BlurTargetProvider({ children }: { children: ReactNode }) {
  const targetRef = useRef<React.ComponentRef<typeof BlurTargetView>>(null);
  return <BlurTargetContext.Provider value={targetRef}>{children}</BlurTargetContext.Provider>;
}

/** На Android expo-blur размывает только содержимое этого слоя. */
export function BlurTargetLayer({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const targetRef = useBlurTarget();
  if (Platform.OS === 'android' && targetRef) {
    return (
      <BlurTargetView ref={targetRef} style={style} collapsable={false}>
        {children}
      </BlurTargetView>
    );
  }
  return <View style={style}>{children}</View>;
}