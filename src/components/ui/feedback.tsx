import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Sparkles, X, type LucideIcon } from 'lucide-react-native';
import { systemMessage, t } from '../../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { IconButton } from './controls';

export function SurfaceCard({
  children,
  style,
  flush = false,
  tone = 'paper',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  flush?: boolean;
  tone?: 'paper' | 'soft';
}) {
  const { color, dark } = useTheme();
  const soft = tone === 'soft';
  return (
    <View
      style={[
        {
          backgroundColor: soft ? color.elevated : color.paper,
          borderRadius: 20,
          borderWidth: soft ? 0 : dark ? 1 : StyleSheet.hairlineWidth,
          borderColor: color.line,
          overflow: 'hidden',
          ...(flush ? {} : { padding: 15, gap: 12 }),
          ...(!soft && !dark
            ? Platform.select({
                web: { boxShadow: '0 2px 10px rgba(15, 23, 24, 0.04)' },
                ios: { shadowColor: '#0F1718', shadowOpacity: 0.045, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
                android: { elevation: 1 },
                default: {},
              })
            : {}),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionHeading({
  children,
  icon: Icon,
  accessory,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  accessory?: ReactNode;
}) {
  const { color, layout } = useTheme();
  return (
    <View style={[layout.between, { paddingHorizontal: 2, paddingTop: 2, gap: 8 }]}>
      <View style={[layout.row, layout.flex, { minWidth: 0, gap: 7 }]}>
        {Icon && <Icon size={17} color={color.primary} strokeWidth={2.1} />}
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{
            fontSize: 15,
            lineHeight: 20,
            letterSpacing: -0.2,
            color: color.ink,
            flexShrink: 1,
            ...strongFace(color),
          }}
        >
          {children}
        </Text>
      </View>
      {accessory}
    </View>
  );
}

export function SectionTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  const { color, layout } = useTheme();
  return (
    <View style={layout.row}>
      <Icon size={19} color={color.primary} />
      <Text accessibilityRole="header" style={[layout.heading, layout.flex]}>
        {children}
      </Text>
    </View>
  );
}

export function Empty({ message, icon: Icon = Sparkles }: { message: string; icon?: LucideIcon }) {
  const { color, layout } = useTheme();
  return (
    <View style={[layout.panel, { alignItems: 'center', paddingVertical: 28, gap: 10 }]}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: color.tint,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon size={20} color={color.primary} strokeWidth={1.9} />
      </View>
      <Text style={[layout.muted, { textAlign: 'center', maxWidth: 280 }]}>{message}</Text>
    </View>
  );
}

export function Notice({ message, dismiss }: { message: string; dismiss?: () => void }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityRole="alert" style={[layout.between, styles.notice]}>
      <Text style={[layout.body, layout.flex, { color: color.rust }]}>{systemMessage(message)}</Text>
      {dismiss && <IconButton compact label={t('Uyarıyı kapat')} icon={X} onPress={dismiss} />}
    </View>
  );
}

export function Loading() {
  const { color } = useTheme();
  return <ActivityIndicator size="large" color={color.primary} accessibilityLabel={t('Yükleniyor')} />;
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    notice: { backgroundColor: color.rose, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 13 },
  });
