import { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { msg, scoreLabel, t } from '../i18n/locale';
import { scoreColors, strongFace, useTheme, useThemedStyles, type Palette } from '../design/theme';
import { tapHaptic } from '../services/haptics';

function verdictLabel(score: number) {
  if (score >= 8.5) return 'Çok iyi';
  if (score >= 7.5) return 'İyi';
  if (score >= 5.5) return 'Orta';
  return 'Düşük';
}

export function RatingSummaryHeader({ average, count }: { average: number | null; count: number }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  if (average === null) {
    return (
      <View style={styles.emptyHeader}>
        <View style={[styles.scoreTile, { backgroundColor: color.tint }]}>
          <Star size={18} color={color.muted} />
        </View>
        <View style={layout.flex}>
          <Text style={layout.heading}>{t('Henüz özellik puanı verilmedi.')}</Text>
          <Text style={layout.small}>{t('İlk değerlendirmeyi paylaşarak topluluğa yol göster.')}</Text>
        </View>
      </View>
    );
  }
  const tone = scoreColors(average, color);
  return (
    <View style={styles.summaryHeader}>
      <View style={[styles.bigScoreBox, { backgroundColor: tone.bg }]}>
        <Text style={[styles.bigScore, { color: tone.fg }]}>{scoreLabel(average)}</Text>
        <Text style={[styles.bigScoreOutOf, { color: tone.fg }]}>/ 10</Text>
      </View>
      <View style={layout.flex}>
        <Text style={[styles.verdict, { color: tone.fg }]}>{t(verdictLabel(average))}</Text>
        <Text style={layout.small}>{msg('{0} kişi değerlendirdi', count)}</Text>
      </View>
    </View>
  );
}

export function RatingMeterRow({
  label,
  value,
  count,
}: {
  label: string;
  value: number;
  count: number;
}) {
  const { color, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tone = scoreColors(value, color);
  const progress = useRef(new Animated.Value(value / 10)).current;

  useEffect(() => {
    const target = Math.max(0, Math.min(1, value / 10));
    if (modalAnimation === 'none') {
      progress.setValue(target);
      return;
    }
    Animated.timing(progress, {
      toValue: target,
      duration: 280,
      useNativeDriver: false,
    }).start();
  }, [modalAnimation, progress, value]);

  return (
    <View style={styles.meterRow}>
      <View style={layout.between}>
        <Text style={[styles.meterLabel, layout.flex]}>{t(label)}</Text>
        {value > 0 ? (
          <View style={styles.meterScoreGroup}>
            <View style={[styles.scorePill, { backgroundColor: tone.bg }]}>
              <Text style={[styles.scorePillText, { color: tone.fg }]}>{scoreLabel(value)}</Text>
            </View>
            <Text style={layout.small}>({count})</Text>
          </View>
        ) : (
          <Text style={layout.small}>{t('Puan yok')}</Text>
        )}
      </View>
      <View style={styles.track}>
        {value > 0 && (
          <Animated.View
            style={[
              styles.fill,
              {
                backgroundColor: tone.fg,
                width: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                }),
              },
            ]}
          />
        )}
      </View>
    </View>
  );
}

export function ScoreScalePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: number;
  onChange: (next?: number) => void;
}) {
  const { color, dark, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tone = value ? scoreColors(value, color) : { fg: color.muted, bg: color.tint };
  const activeTextColor = dark ? '#0D1412' : '#FFFFFF';

  return (
    <View style={styles.pickerBlock}>
      <View style={layout.between}>
        <Text style={layout.heading}>{t(label)}</Text>
        {value !== undefined ? (
          <View style={[styles.scorePill, { backgroundColor: tone.bg }]}>
            <Text style={[styles.scorePillText, { color: tone.fg }]}>{value} / 10</Text>
          </View>
        ) : (
          <Text style={layout.small}>{t('Seçilmedi')}</Text>
        )}
      </View>
      <View style={styles.scaleStrip} accessibilityRole="radiogroup" accessibilityLabel={t(label)}>
        {Array.from({ length: 10 }, (_, index) => index + 1).map(score => {
          const isExact = value === score;
          const isFilled = value !== undefined && score < value;
          return (
            <Pressable
              key={score}
              accessibilityRole="radio"
              accessibilityLabel={`${t(label)} ${score}`}
              accessibilityState={{ selected: isExact, checked: isExact }}
              onPress={() => {
                tapHaptic(modalAnimation !== 'none');
                onChange(isExact ? undefined : score);
              }}
              style={({ pressed }) => [
                styles.scaleCell,
                score > 1 && styles.scaleDivider,
                isFilled && { backgroundColor: tone.bg },
                isExact && { backgroundColor: tone.fg },
                pressed && { opacity: 0.72 },
              ]}
            >
              <Text
                style={[
                  styles.scaleNumber,
                  isFilled && { color: tone.fg },
                  isExact && { color: activeTextColor },
                ]}
              >
                {score}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    summaryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingBottom: 6,
    },
    emptyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingBottom: 4,
    },
    scoreTile: {
      width: 44,
      height: 44,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bigScoreBox: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 3,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
    },
    bigScore: {
      fontSize: 28,
      lineHeight: 32,
      letterSpacing: -0.6,
      fontVariant: ['tabular-nums'],
      ...strongFace(color, '800'),
    },
    bigScoreOutOf: {
      fontSize: 13,
      lineHeight: 16,
      opacity: 0.8,
      ...strongFace(color),
    },
    verdict: {
      fontSize: 16,
      lineHeight: 21,
      ...strongFace(color),
    },
    meterRow: {
      gap: 6,
    },
    meterLabel: {
      fontSize: 14,
      lineHeight: 19,
      color: color.ink,
      ...strongFace(color, '600'),
    },
    meterScoreGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    scorePill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      minWidth: 38,
      alignItems: 'center',
    },
    scorePillText: {
      fontSize: 12,
      lineHeight: 16,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    track: {
      height: 8,
      borderRadius: 999,
      backgroundColor: color.scoreTrack,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: 999,
    },
    pickerBlock: {
      gap: 8,
    },
    scaleStrip: {
      flexDirection: 'row',
      borderRadius: 12,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: color.lineStrong,
      backgroundColor: color.elevated,
    },
    scaleCell: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? { cursor: 'pointer' as never } : {}),
    },
    scaleDivider: {
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: color.line,
    },
    scaleNumber: {
      fontSize: 13,
      fontVariant: ['tabular-nums'],
      color: color.ink,
      ...strongFace(color),
    },
  });
