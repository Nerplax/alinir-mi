import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, ViewStyle } from 'react-native';
import { Link2, type LucideIcon } from 'lucide-react-native';
import { t } from '../../i18n/locale';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { tapHaptic } from '../../services/haptics';

export function Button({
  title,
  onPress,
  icon: Icon,
  kind = 'primary',
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  kind?: 'primary' | 'secondary' | 'light' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const ink =
    kind === 'primary'
      ? color.actionInk
      : kind === 'light'
        ? color.selectionInk
        : kind === 'danger'
          ? color.skipActiveInk
          : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], style, (pressed || disabled) && { opacity: 0.62 }]}
    >
      {Icon && <Icon size={17} color={ink} strokeWidth={2.2} />}
      <View style={styles.controlLabel}>
        <Text textBreakStrategy="simple" style={[styles.buttonText, { color: ink }]}>
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

export function IconButton({
  label,
  icon: Icon,
  onPress,
  disabled,
  active,
  compact,
  largeTarget,
  tone = 'default',
  filled = false,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  compact?: boolean;
  largeTarget?: boolean;
  tone?: 'default' | 'gold' | 'primary';
  filled?: boolean;
}) {
  const { color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const activeBg = tone === 'gold' ? color.goldBg : color.primarySoft;
  const activeBorder = tone === 'gold' ? color.goldBorder : color.primary;
  const activeInk = tone === 'gold' ? color.gold : color.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.iconButton,
        compact && { borderWidth: 0, backgroundColor: 'transparent' },
        largeTarget && { width: 48, height: 48 },
        active && { backgroundColor: activeBg, borderColor: activeBorder, borderWidth: compact ? 0 : 1 },
        (pressed || disabled) && { opacity: 0.58 },
      ]}
    >
      <Icon
        size={18}
        color={active ? activeInk : color.ink}
        fill={active && filled ? activeInk : 'none'}
        strokeWidth={active ? 2.15 : 1.9}
      />
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  children,
  compact,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  children?: ReactNode;
  compact?: boolean;
}) {
  const { color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        compact && { paddingHorizontal: 10, minHeight: 38 },
        active && styles.chipActive,
        pressed && { opacity: 0.68 },
      ]}
    >
      {children}
      <View style={styles.controlLabel}>
        <Text
          textBreakStrategy="simple"
          style={[styles.chipText, compact && { fontSize: 12 }, active && { color: color.selectionInk }]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function ActionPill({
  title,
  icon: Icon,
  active,
  tone = 'primary',
  disabled,
  onPress,
}: {
  title: string;
  icon?: LucideIcon;
  active?: boolean;
  tone?: 'primary' | 'emerald' | 'gold' | 'violet';
  disabled?: boolean;
  onPress: () => void;
}) {
  const { color, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const activeBg =
    tone === 'emerald'
      ? color.scoreHighBg
      : tone === 'gold'
        ? color.goldBg
        : tone === 'violet'
          ? color.secondBg
          : color.primarySoft;
  const activeBorder =
    tone === 'emerald'
      ? color.buyBorder
      : tone === 'gold'
        ? color.goldBorder
        : tone === 'violet'
          ? color.secondBorder
          : color.primary;
  const activeInk =
    tone === 'emerald'
      ? color.scoreHigh
      : tone === 'gold'
        ? color.gold
        : tone === 'violet'
          ? color.second
          : color.primary;
  const fg = active ? activeInk : color.ink;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        tapHaptic(modalAnimation !== 'none');
        onPress();
      }}
      style={({ pressed }) => [
        styles.actionPill,
        active && { backgroundColor: activeBg, borderColor: activeBorder },
        (pressed || disabled) && { opacity: 0.65 },
      ]}
    >
      {Icon && <Icon size={15} color={activeInk} strokeWidth={2.15} />}
      <Text numberOfLines={1} style={[styles.actionPillText, { color: fg }]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Pill({ children, green }: { children: ReactNode; green?: boolean }) {
  const { color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Text style={[styles.pill, green && { color: color.primary, backgroundColor: color.tint }]}>{children}</Text>
  );
}

export function Field({
  label,
  optional,
  icon: Icon,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { label: string; optional?: boolean; icon?: LucideIcon }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <View style={layout.row}>
        {Icon && <Icon size={15} color={focused ? color.primary : color.muted} strokeWidth={2} />}
        <Text style={[styles.label, focused && { color: color.ink }]}>
          {label}
          {optional && <Text style={layout.small}>{t('  ·  isteğe bağlı')}</Text>}
        </Text>
      </View>
      <TextInput
        {...props}
        accessibilityLabel={props.accessibilityLabel ?? label}
        placeholderTextColor={color.muted}
        onFocus={event => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={event => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          focused && { borderColor: color.primary, backgroundColor: color.paper },
          props.multiline && { minHeight: 100, paddingVertical: 12, textAlignVertical: 'top' },
          props.style,
        ]}
      />
    </View>
  );
}

export function LinkButton({ url, title }: { url: string; title: string }) {
  const { layout } = useTheme();
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ alignItems: 'flex-start', gap: 6 }}>
      <Button
        title={title}
        kind="secondary"
        icon={Link2}
        onPress={() => {
          setFailed(false);
          void Linking.openURL(url).catch(() => setFailed(true));
        }}
      />
      {failed && <Text style={layout.small}>{t('Bağlantı açılamadı.')}</Text>}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    button: {
      borderRadius: 12,
      minHeight: 46,
      maxWidth: '100%',
      paddingHorizontal: 16,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    primary: { backgroundColor: color.action },
    secondary: { backgroundColor: color.elevated, borderWidth: 1, borderColor: color.line },
    light: { backgroundColor: color.lime },
    danger: { backgroundColor: color.skipActive },
    controlLabel: { flexShrink: 1, minWidth: 0 },
    buttonText: { fontSize: 14.5, ...strongFace(color), textAlign: 'center', includeFontPadding: true },
    iconButton: {
      width: 44,
      height: 44,
      borderWidth: 1,
      borderColor: color.line,
      borderRadius: 12,
      backgroundColor: color.paper,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chip: {
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 37,
      maxWidth: '100%',
      paddingHorizontal: 13,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.line,
      backgroundColor: color.elevated,
    },
    chipActive: { backgroundColor: color.action, borderColor: color.action },
    chipText: { fontSize: 13, ...strongFace(color, '600'), color: color.ink, includeFontPadding: true },
    actionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.lineStrong,
      backgroundColor: color.elevated,
      maxWidth: '100%',
    },
    actionPillText: { fontSize: 13, lineHeight: 17, ...strongFace(color), flexShrink: 1 },
    pill: {
      fontSize: 11,
      lineHeight: 16,
      color: color.muted,
      ...strongFace(color),
      backgroundColor: color.bg,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
      alignSelf: 'flex-start',
    },
    label: { fontSize: 13, lineHeight: 18, ...strongFace(color, '600'), color: color.muted },
    input: {
      minHeight: 46,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: color.line,
      borderRadius: 12,
      backgroundColor: color.elevated,
      color: color.ink,
      fontSize: 15.5,
      lineHeight: 21,
      ...regularFace(color),
    },
  });
