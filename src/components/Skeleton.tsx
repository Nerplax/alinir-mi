import { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import type { DimensionValue, StyleProp, ViewStyle } from 'react-native';
import { useTheme, useThemedStyles, type Palette } from '../design/theme';

export function SkeletonBox({
  width = '100%',
  height = 16,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { color, modalAnimation } = useTheme();
  const opacity = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    if (modalAnimation === 'none') {
      opacity.setValue(0.65);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 750, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(opacity, { toValue: 0.48, duration: 750, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [modalAnimation, opacity]);

  return (
    <Animated.View
      accessible={false}
      style={[{ width, height, borderRadius: radius, backgroundColor: color.tint, opacity }, style]}
    />
  );
}

export function FeedCardSkeleton() {
  const { layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card} accessibilityLabel="Yükleniyor">
      <SkeletonBox height={250} radius={18} style={styles.photo} />
      <View style={styles.body}>
        <View style={layout.between}>
          <SkeletonBox width="58%" height={24} radius={8} />
          <SkeletonBox width="26%" height={26} radius={10} />
        </View>
        <SkeletonBox width="92%" height={16} radius={6} />
        <SkeletonBox width="70%" height={14} radius={6} />
        <View style={[layout.row, { marginTop: 4 }]}>
          <SkeletonBox width={28} height={28} radius={14} />
          <SkeletonBox width="36%" height={13} radius={6} />
        </View>
        <View style={[layout.row, { marginTop: 6 }]}>
          <SkeletonBox height={48} radius={12} style={layout.flex} />
          <SkeletonBox height={48} radius={12} style={layout.flex} />
        </View>
      </View>
    </View>
  );
}

export function FeedListSkeleton({ count = 3 }: { count?: number }) {
  const { layout } = useTheme();
  return (
    <View style={{ padding: 16, gap: 12 }} accessibilityLabel="Yükleniyor">
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={layout.panel}>
          <View style={layout.row}>
            <SkeletonBox width={68} height={68} radius={12} />
            <View style={[layout.flex, { gap: 8 }]}>
              <SkeletonBox width="42%" height={12} radius={6} />
              <SkeletonBox width="88%" height={17} radius={6} />
              <SkeletonBox width="32%" height={15} radius={6} />
            </View>
          </View>
          <View style={layout.row}>
            <SkeletonBox height={40} radius={10} style={layout.flex} />
            <SkeletonBox height={40} radius={10} style={layout.flex} />
          </View>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (_color: Palette) =>
  StyleSheet.create({
    card: { flex: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 14 },
    photo: { flex: 1, minHeight: 180 },
    body: { gap: 10 },
  });
