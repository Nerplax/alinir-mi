import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { Check, Info } from 'lucide-react-native';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../design/theme';

type ToastTone = 'default' | 'success';
type ToastItem = { id: number; message: string; tone: ToastTone };

const ToastContext = createContext<(message: string, tone?: ToastTone) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { color, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [item, setItem] = useState<ToastItem>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nextId = useRef(1);
  const anim = useRef(new Animated.Value(0)).current;

  const show = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      if (timer.current) clearTimeout(timer.current);
      const id = nextId.current++;
      setItem({ id, message, tone });
      if (modalAnimation === 'none') {
        anim.setValue(1);
      } else {
        anim.setValue(0);
        Animated.spring(anim, {
          toValue: 1,
          friction: 9,
          tension: 120,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }
      timer.current = setTimeout(() => {
        if (modalAnimation === 'none') {
          setItem(current => (current?.id === id ? undefined : current));
          return;
        }
        Animated.timing(anim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: Platform.OS !== 'web',
        }).start(({ finished }) => {
          if (finished) setItem(current => (current?.id === id ? undefined : current));
        });
      }, 2200);
    },
    [anim, modalAnimation],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      {item && (
        <View pointerEvents="none" style={styles.host} accessibilityLiveRegion="polite">
          <Animated.View
            style={[
              styles.toast,
              {
                opacity: anim,
                transform: [
                  {
                    translateY: anim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [14, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.iconDot, item.tone === 'success' && { backgroundColor: color.scoreHighBg }]}>
              {item.tone === 'success' ? (
                <Check size={13} color={color.scoreHigh} strokeWidth={2.8} />
              ) : (
                <Info size={13} color={color.primary} strokeWidth={2.4} />
              )}
            </View>
            <Text numberOfLines={2} style={styles.text}>
              {item.message}
            </Text>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    host: {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: 82,
      alignItems: 'center',
      zIndex: 999,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      maxWidth: 420,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 999,
      backgroundColor: color.paper,
      borderWidth: 1,
      borderColor: color.lineStrong,
      ...(Platform.OS === 'web'
        ? { boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)' }
        : { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 }),
    },
    iconDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: color.tint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    text: {
      fontSize: 13,
      lineHeight: 18,
      color: color.ink,
      flexShrink: 1,
      ...strongFace(color),
    },
  });
