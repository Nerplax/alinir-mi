import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { strongFace, useTheme } from '../design/theme';

export function SectionTabs<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly { value: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { color, layout, modalAnimation } = useTheme();
  const [barWidth, setBarWidth] = useState(0);
  const activeIndex = Math.max(0, items.findIndex(item => item.value === value));
  const indicator = useRef(new Animated.Value(activeIndex)).current;

  useEffect(() => {
    if (modalAnimation === 'none') {
      indicator.setValue(activeIndex);
      return;
    }
    Animated.spring(indicator, {
      toValue: activeIndex,
      friction: 10,
      tension: 150,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [activeIndex, indicator, modalAnimation]);

  const tabWidth = items.length > 0 ? barWidth / items.length : 0;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      onLayout={event => setBarWidth(event.nativeEvent.layout.width)}
      style={[styles.bar, { borderBottomColor: color.line }]}
    >
      {items.map(({ value: key, label: text, icon: Icon }) => {
        const selected = key === value;
        const tone = selected ? color.primary : color.muted;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={text}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => onChange(key)}
            style={({ pressed }) => [styles.tab, pressed && { opacity: 0.7 }]}
          >
            {Icon && <Icon size={15} color={tone} strokeWidth={selected ? 2.25 : 1.85} />}
            <Text style={[layout.small, selected && strongFace(color), { color: tone, textAlign: 'center', flexShrink: 1 }]}>
              {text}
            </Text>
          </Pressable>
        );
      })}
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            {
              width: Math.max(24, tabWidth - 20),
              backgroundColor: color.primary,
              transform: [
                {
                  translateX: indicator.interpolate({
                    inputRange: items.map((_, i) => i),
                    outputRange: items.map((_, i) => i * tabWidth + 10),
                  }),
                },
              ],
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, position: 'relative' },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
    gap: 5,
  },
  indicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 2.5,
    borderRadius: 999,
  },
});
