import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { t } from '../i18n/locale';
import { useTheme, useThemedStyles, type Palette } from '../design/theme';
import { IconButton } from './ui';

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const { color, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const backdrop = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(modalAnimation === 'none' ? 0 : 48)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  const dismiss = () => {
    if (closing.current) return;
    closing.current = true;
    if (modalAnimation === 'none') {
      close();
      return;
    }
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 0, duration: 150, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(translateY, { toValue: 64, duration: 150, useNativeDriver: Platform.OS !== 'web' }),
    ]).start(() => close());
  };

  useEffect(() => {
    if (modalAnimation === 'none') {
      backdrop.setValue(1);
      translateY.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }),
      Animated.spring(translateY, {
        toValue: 0,
        friction: 10,
        tension: 115,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
  }, [backdrop, modalAnimation, translateY]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) dragY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 72 || g.vy > 0.65) {
          dismiss();
        } else {
          Animated.spring(dragY, {
            toValue: 0,
            friction: 8,
            tension: 140,
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(dragY, {
          toValue: 0,
          friction: 8,
          tension: 140,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      },
    }),
  ).current;

  return (
    <Modal transparent visible animationType="none" onRequestClose={dismiss}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        style={styles.root}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim, opacity: backdrop }]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel={t('Pencereyi kapat')} onPress={dismiss} />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheetWrap,
            {
              transform: [{ translateY: Animated.add(translateY, dragY) }],
            },
          ]}
        >
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <View {...pan.panHandlers} style={styles.handleZone}>
              <View style={styles.handle} />
              <View style={[layout.between, styles.headerRow]}>
                <Text accessibilityRole="header" style={[layout.section, layout.flex]}>
                  {title}
                </Text>
                <IconButton compact label={t('Kapat')} icon={X} onPress={dismiss} />
              </View>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              {children}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    sheetWrap: {
      maxHeight: '92%',
      flexShrink: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    sheet: {
      maxHeight: '100%',
      flexShrink: 1,
      backgroundColor: color.paper,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: color.lineStrong,
      overflow: 'hidden',
    },
    handleZone: {
      paddingTop: 10,
      paddingHorizontal: 18,
      paddingBottom: 6,
      gap: 6,
    },
    handle: {
      width: 38,
      height: 4,
      borderRadius: 999,
      backgroundColor: color.lineStrong,
      alignSelf: 'center',
    },
    headerRow: {
      minHeight: 36,
    },
    body: {
      paddingHorizontal: 18,
      paddingTop: 6,
      paddingBottom: 22,
      gap: 14,
    },
  });
