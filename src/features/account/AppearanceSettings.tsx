import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { t } from '../../i18n/locale';
import {
  deviceAccentAvailable,
  palettes,
  regularFace,
  strongFace,
  useTheme,
  useThemedStyles,
  type AppearanceMode,
  type Palette,
} from '../../design/theme';
import {
  SegmentedControl,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsSectionLabel,
} from '../../components/ui';
import { tapHaptic } from '../../services/haptics';

function MiniCanvas({ dark, accent }: { dark: boolean; accent: string }) {
  const bg = dark ? '#0D0F13' : '#F2F4F7';
  const card = dark ? '#181B22' : '#FFFFFF';
  const border = dark ? 'rgba(255,255,255,0.08)' : 'rgba(17,20,24,0.08)';
  const ink = dark ? 'rgba(244,246,248,0.85)' : 'rgba(17,20,24,0.82)';
  const muted = dark ? 'rgba(244,246,248,0.22)' : 'rgba(17,20,24,0.16)';

  return (
    <View style={{ flex: 1, backgroundColor: bg, padding: 7, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        <View style={{ height: 4, width: '48%', borderRadius: 2, backgroundColor: ink }} />
      </View>
      <View
        style={{
          backgroundColor: card,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: border,
          padding: 5,
          gap: 4,
        }}
      >
        <View style={{ height: 4, width: '74%', borderRadius: 2, backgroundColor: ink }} />
        <View style={{ height: 3.5, width: '50%', borderRadius: 2, backgroundColor: muted }} />
        <View style={{ flexDirection: 'row', gap: 3, marginTop: 1 }}>
          <View style={{ flex: 1, height: 7, borderRadius: 3.5, backgroundColor: accent, opacity: 0.9 }} />
          <View style={{ flex: 1, height: 7, borderRadius: 3.5, backgroundColor: muted }} />
        </View>
      </View>
    </View>
  );
}

function ThemeCard({
  mode,
  label,
  active,
  accent,
  onPress,
}: {
  mode: AppearanceMode;
  label: string;
  active: boolean;
  accent: string;
  onPress: () => void;
}) {
  const { color, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: active }}
      onPress={() => {
        tapHaptic(modalAnimation !== 'none');
        onPress();
      }}
      style={({ pressed }) => [
        styles.themeCard,
        active && { borderColor: color.primary, backgroundColor: color.primarySoft },
        pressed && { opacity: 0.78 },
      ]}
    >
      <View style={styles.themeScreen}>
        {mode === 'system' ? (
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <MiniCanvas dark={false} accent={accent} />
            <View style={{ width: 1, backgroundColor: color.lineStrong }} />
            <MiniCanvas dark accent={accent} />
          </View>
        ) : (
          <MiniCanvas dark={mode === 'dark'} accent={accent} />
        )}
      </View>
      <View style={styles.themeFooter}>
        <Text numberOfLines={1} style={[styles.themeLabel, active && { color: color.ink, ...strongFace(color) }]}>
          {label}
        </Text>
        <View
          style={[
            styles.radioDot,
            active
              ? { backgroundColor: color.primary, borderColor: color.primary }
              : { borderColor: color.lineStrong },
          ]}
        >
          {active && <Check size={10} color={color.actionInk} strokeWidth={3} />}
        </View>
      </View>
    </Pressable>
  );
}

const motionOptions = [
  { value: 'fade', label: 'Yumuşak' },
  { value: 'slide', label: 'Kayarak' },
  { value: 'none', label: 'Kapalı' },
] as const;

export function AppearanceSettings() {
  const { settings, change, layout, color, dark, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const currentAccent = typeof color.action === 'string' ? color.action : color.primary;

  return (
    <View style={layout.stack}>
      <View style={styles.previewCard}>
        <View style={[layout.row, layout.flex, { minWidth: 0, gap: 10 }]}>
          <View style={[styles.previewDot, { backgroundColor: currentAccent }]}>
            <Text style={[styles.previewDotMark, { color: color.actionInk }]}>?</Text>
          </View>
          <View style={[layout.flex, { minWidth: 0, gap: 2 }]}>
            <Text style={styles.previewTitle}>
              Alınır mı<Text style={{ color: color.primary }}>{'\u202F?'}</Text>
            </Text>
            <Text numberOfLines={1} style={layout.small}>
              {t(settings.mode === 'dark' ? 'Koyu' : settings.mode === 'light' ? 'Açık' : 'Cihaz')} ·{' '}
              {settings.accent ? t('Cihaz rengi') : t(palettes[settings.palette].label)}
            </Text>
          </View>
        </View>
        <View style={[layout.row, { gap: 6 }]}>
          <View style={[styles.previewPill, { backgroundColor: color.buyBg, borderColor: color.buyBorder }]}>
            <Text style={[styles.previewPillText, { color: color.buy }]}>{t('Al')}</Text>
          </View>
          <View style={[styles.previewPill, { backgroundColor: currentAccent, borderColor: currentAccent }]}>
            <Text style={[styles.previewPillText, { color: color.actionInk }]}>{t('Paylaş')}</Text>
          </View>
        </View>
      </View>

      <View style={styles.sectionBlock}>
        <SettingsSectionLabel>{t('Görünüm')}</SettingsSectionLabel>
        <View style={styles.themeRow} accessibilityRole="radiogroup" accessibilityLabel={t('Görünüm')}>
          {(
            [
              ['system', t('Cihaz')],
              ['light', t('Açık')],
              ['dark', t('Koyu')],
            ] as const
          ).map(([mode, label]) => (
            <ThemeCard
              key={mode}
              mode={mode}
              label={label}
              active={settings.mode === mode}
              accent={currentAccent}
              onPress={() => change({ ...settings, mode })}
            />
          ))}
        </View>
      </View>

      <View style={styles.sectionBlock}>
        <SettingsSectionLabel>{t('Renk paleti')}</SettingsSectionLabel>
        <SettingsGroup>
          <View style={styles.swatchRow} accessibilityRole="radiogroup" accessibilityLabel={t('Renk paleti')}>
            {(Object.keys(palettes) as (keyof typeof palettes)[]).map(key => {
              const tokens = palettes[key][dark ? 'dark' : 'light'];
              const swatch = tokens[5];
              const checkInk = tokens[7];
              const active = !settings.accent && settings.palette === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityLabel={t(palettes[key].label)}
                  accessibilityState={{ checked: active }}
                  onPress={() => {
                    tapHaptic(modalAnimation !== 'none');
                    change({ ...settings, palette: key, accent: false });
                  }}
                  style={({ pressed }) => [styles.swatchCell, pressed && { opacity: 0.72 }]}
                >
                  <View
                    style={[
                      styles.swatchRing,
                      { borderColor: active ? swatch : 'transparent' },
                    ]}
                  >
                    <View
                      style={[
                        styles.swatchCircle,
                        {
                          backgroundColor: swatch,
                          borderColor: key === 'blue' ? color.lineStrong : 'rgba(255,255,255,0.14)',
                        },
                      ]}
                    >
                      {active && <Check size={16} color={checkInk} strokeWidth={2.8} />}
                    </View>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[styles.swatchLabel, active && { color: color.ink, ...strongFace(color) }]}
                  >
                    {t(palettes[key].label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {deviceAccentAvailable && (
            <>
              <SettingsInsetDivider inset={14} />
              <View style={[layout.between, { paddingHorizontal: 14, paddingVertical: 11 }]}>
                <Text style={[layout.body, layout.flex]}>{t('Cihazın vurgu rengini kullan')}</Text>
                <Switch
                  accessibilityLabel={t('Cihazın vurgu rengini kullan')}
                  value={settings.accent}
                  onValueChange={accent => change({ ...settings, accent })}
                  trackColor={{ true: color.primary }}
                />
              </View>
            </>
          )}
        </SettingsGroup>
      </View>

      <View style={styles.sectionBlock}>
        <SettingsSectionLabel>{t('Ekran geçişi')}</SettingsSectionLabel>
        <SegmentedControl
          label={t('Ekran geçişi')}
          value={settings.motion}
          onChange={motion => change({ ...settings, motion })}
          items={motionOptions.map(item => ({ value: item.value, label: t(item.label) }))}
        />
      </View>
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    sectionBlock: { gap: 8 },
    previewCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 16,
      backgroundColor: color.paper,
      borderWidth: 1,
      borderColor: color.line,
    },
    previewDot: {
      width: 34,
      height: 34,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    previewDotMark: {
      fontSize: 17,
      ...strongFace(color, '800'),
    },
    previewTitle: {
      fontSize: 15,
      lineHeight: 19,
      letterSpacing: -0.3,
      color: color.ink,
      ...strongFace(color),
    },
    previewPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
    },
    previewPillText: {
      fontSize: 11.5,
      lineHeight: 14,
      ...strongFace(color),
    },
    themeRow: {
      flexDirection: 'row',
      gap: 9,
    },
    themeCard: {
      flex: 1,
      padding: 8,
      borderRadius: 16,
      backgroundColor: color.paper,
      borderWidth: 1.5,
      borderColor: color.line,
      gap: 8,
    },
    themeScreen: {
      height: 70,
      borderRadius: 10,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: color.line,
    },
    themeFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
      gap: 4,
    },
    themeLabel: {
      fontSize: 12.5,
      lineHeight: 16,
      color: color.muted,
      flexShrink: 1,
      ...regularFace(color),
    },
    radioDot: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    swatchRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
      paddingVertical: 14,
      gap: 4,
    },
    swatchCell: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
    },
    swatchRing: {
      width: 46,
      height: 46,
      borderRadius: 23,
      borderWidth: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchLabel: {
      fontSize: 11,
      lineHeight: 14,
      color: color.muted,
      textAlign: 'center',
      ...regularFace(color),
    },
  });
