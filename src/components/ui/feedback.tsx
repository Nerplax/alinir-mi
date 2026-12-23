import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Sparkles, X, type LucideIcon } from 'lucide-react-native';
import { systemMessage, t } from '../../i18n/locale';
import { useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { IconButton } from './controls';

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
