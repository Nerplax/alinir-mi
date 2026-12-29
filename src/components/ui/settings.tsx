import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { tapHaptic } from '../../services/haptics';

export function SettingsSectionLabel({ children }: { children: ReactNode }) {
  const { color } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{
        fontSize: 11.5,
        lineHeight: 15,
        letterSpacing: 0.7,
        textTransform: 'uppercase',
        color: color.muted,
        paddingHorizontal: 6,
        paddingTop: 4,
        ...strongFace(color),
      }}
    >
      {children}
    </Text>
  );
}

export function SettingsGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { color, dark } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: color.paper,
          borderRadius: 18,
          borderWidth: dark ? 1 : StyleSheet.hairlineWidth,
          borderColor: color.line,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SettingsInsetDivider({ inset = 50 }: { inset?: number }) {
  const { color } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: color.line,
        marginStart: inset,
      }}
    />
  );
}

export function SettingsRow({
  icon: Icon,
  title,
  subtitle,
  value,
  badge,
  tone = 'default',
  onPress,
  expanded,
  hideChevron = false,
  grouped = false,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  value?: string;
  badge?: string;
  tone?: 'default' | 'danger';
  onPress: () => void;
  expanded?: boolean;
  hideChevron?: boolean;
  grouped?: boolean;
}) {
  const { color, layout } = useTheme();
  const iconColor = tone === 'danger' ? color.skip : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        layout.row,
        {
          minHeight: 52,
          paddingVertical: 11,
          paddingHorizontal: grouped ? 14 : 2,
          gap: 14,
          backgroundColor: pressed ? color.elevated : 'transparent',
          borderRadius: grouped ? 0 : 10,
        },
      ]}
    >
      <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={20} color={iconColor} strokeWidth={1.85} />
      </View>
      <View style={[layout.flex, { minWidth: 0, gap: 2 }]}>
        <Text
          textBreakStrategy="simple"
          style={{
            fontSize: 15,
            lineHeight: 20,
            color: tone === 'danger' ? color.skip : color.ink,
            minWidth: 0,
            ...strongFace(color, '600'),
          }}
        >
          {title}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={2} style={layout.small}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!value && (
        <Text numberOfLines={1} style={[layout.small, { maxWidth: 135, textAlign: 'right' }]}>
          {value}
        </Text>
      )}
      {!!badge && (
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: color.elevated,
            borderWidth: 1,
            borderColor: color.line,
          }}
        >
          <Text style={[layout.small, { color: color.ink, fontVariant: ['tabular-nums'], ...strongFace(color) }]}>
            {badge}
          </Text>
        </View>
      )}
      {!hideChevron && (
        <ChevronRight
          size={17}
          color={color.muted}
          strokeWidth={1.9}
          style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}
        />
      )}
    </Pressable>
  );
}

export function SettingsCheckRow({
  title,
  subtitle,
  active,
  onPress,
}: {
  title: string;
  subtitle?: string;
  active: boolean;
  onPress: () => void;
}) {
  const { color, layout, modalAnimation } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      onPress={() => {
        tapHaptic(modalAnimation !== 'none');
        onPress();
      }}
      style={({ pressed }) => [
        layout.between,
        {
          minHeight: 50,
          paddingVertical: 11,
          paddingHorizontal: 14,
          gap: 12,
          backgroundColor: pressed ? color.elevated : 'transparent',
        },
      ]}
    >
      <View style={[layout.flex, { minWidth: 0, gap: 2 }]}>
        <Text
          style={{
            fontSize: 15,
            lineHeight: 20,
            color: color.ink,
            ...strongFace(color, active ? '700' : '500'),
          }}
        >
          {title}
        </Text>
        {!!subtitle && <Text style={layout.small}>{subtitle}</Text>}
      </View>
      {active && <Check size={18} color={color.primary} strokeWidth={2.5} />}
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly { value: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
}) {
  const { color, dark, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={styles.segmentTrack}>
      {items.map(item => {
        const active = item.value === value;
        const Icon = item.icon;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) {
                tapHaptic(modalAnimation !== 'none');
                onChange(item.value);
              }
            }}
            style={({ pressed }) => [
              styles.segmentItem,
              active && [
                styles.segmentItemActive,
                {
                  backgroundColor: dark ? '#242934' : '#FFFFFF',
                  borderColor: dark ? 'rgba(255,255,255,0.08)' : color.line,
                },
              ],
              pressed && !active && { opacity: 0.7 },
            ]}
          >
            {Icon && <Icon size={14} color={active ? color.ink : color.muted} strokeWidth={active ? 2.2 : 1.85} />}
            <Text numberOfLines={1} style={[styles.segmentText, active && { color: color.ink, ...strongFace(color) }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    segmentTrack: {
      flexDirection: 'row',
      backgroundColor: color.elevated,
      borderRadius: 12,
      padding: 3,
      borderWidth: 1,
      borderColor: color.line,
      gap: 3,
    },
    segmentItem: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 37,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    segmentItemActive: {
      ...Platform.select({
        web: { boxShadow: '0 1px 3px rgba(0,0,0,0.12)' },
        default: { elevation: 1 },
      }),
    },
    segmentText: {
      fontSize: 13,
      lineHeight: 17,
      color: color.muted,
      ...regularFace(color),
    },
  });
