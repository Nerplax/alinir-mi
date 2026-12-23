import { useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { ArrowLeftRight, Scale, ThumbsDown, ThumbsUp } from 'lucide-react-native';
import { voteTotals, type Post, type VoteChoice } from '../../../shared/model';
import { msg, t } from '../../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { tapHaptic } from '../../services/haptics';

export function PostTypeBadge({ comparison, overlay = false }: { comparison: boolean; overlay?: boolean }) {
  const { color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const Icon = comparison ? ArrowLeftRight : Scale;
  const fg = overlay ? '#FFFFFF' : comparison ? color.second : color.buy;
  const iconColor = overlay ? (comparison ? '#C4B5FD' : '#34D399') : fg;
  const bg = overlay ? color.glassDark : comparison ? color.secondBg : color.buyBg;
  const border = overlay ? 'rgba(255,255,255,0.16)' : comparison ? color.secondBorder : color.buyBorder;
  return (
    <View style={[styles.typeBadge, { backgroundColor: bg, borderColor: border }]}>
      <Icon size={11} color={iconColor} strokeWidth={2.35} />
      <Text style={[styles.typeBadgeText, { color: fg }]}>{t(comparison ? 'Karşılaştırma' : 'Al / Alma')}</Text>
    </View>
  );
}

export function ThumbIcon({
  direction,
  filled = false,
  size = 16,
  color,
  strokeWidth = 2,
}: {
  direction: 'up' | 'down';
  filled?: boolean;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  if (!filled) {
    const Outline = direction === 'up' ? ThumbsUp : ThumbsDown;
    return <Outline size={size} color={color} strokeWidth={strokeWidth} />;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {direction === 'up' ? (
        <>
          <Rect x={2} y={10} width={4.2} height={11} rx={1.6} fill={color} />
          <Path
            d="M8 10.2 L11.4 3.4 C11.9 2.4 13.1 2.1 14 2.6 C14.8 3.1 15.2 4.1 14.9 5.1 L13.8 9 H19.2 C20.6 9 21.6 10.3 21.3 11.7 L19.9 18.7 C19.6 20 18.5 21 17.1 21 H9.6 C8.7 21 8 20.3 8 19.4 Z"
            fill={color}
          />
        </>
      ) : (
        <>
          <Rect x={17.8} y={3} width={4.2} height={11} rx={1.6} fill={color} />
          <Path
            d="M16 13.8 L12.6 20.6 C12.1 21.6 10.9 21.9 10 21.4 C9.2 20.9 8.8 19.9 9.1 18.9 L10.2 15 H4.8 C3.4 15 2.4 13.7 2.7 12.3 L4.1 5.3 C4.4 4 5.5 3 6.9 3 H14.4 C15.3 3 16 3.7 16 4.6 Z"
            fill={color}
          />
        </>
      )}
    </Svg>
  );
}

export function VoteBox({
  post,
  selected,
  onVote,
  disabled,
  canChoose = true,
  showBreakdown = true,
  miniBreakdown = false,
}: {
  post: Post;
  selected?: VoteChoice;
  onVote: (choice: VoteChoice) => void;
  disabled?: boolean;
  canChoose?: boolean;
  showBreakdown?: boolean;
  miniBreakdown?: boolean;
}) {
  const { color, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { buy, skip, total, percent } = voteTotals(post);
  const buyScale = useRef(new Animated.Value(1)).current;
  const skipScale = useRef(new Animated.Value(1)).current;

  function pulse(choice: VoteChoice) {
    tapHaptic(modalAnimation !== 'none', 'medium');
    if (modalAnimation === 'none') return;
    const anim = choice === 'buy' ? buyScale : skipScale;
    anim.setValue(0.95);
    Animated.spring(anim, {
      toValue: 1,
      friction: 6,
      tension: 180,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }

  const options = [
    {
      choice: 'buy' as const,
      label: t('Al'),
      count: buy,
      idleTone: color.buy,
      idleBg: color.buyBg,
      idleBorder: color.buyBorder,
      activeTone: color.buyActiveInk,
      activeBg: color.buyActive,
      scale: buyScale,
    },
    {
      choice: 'skip' as const,
      label: t('Alma'),
      count: skip,
      idleTone: color.skip,
      idleBg: color.skipBg,
      idleBorder: color.skipBorder,
      activeTone: color.skipActiveInk,
      activeBg: color.skipActive,
      scale: skipScale,
    },
  ];

  const skipPercent = total > 0 ? 100 - percent : 0;

  return (
    <View style={{ gap: 8 }}>
      <View style={layout.row}>
        {options.map(({ choice, label, count, idleTone, idleBg, idleBorder, activeTone, activeBg, scale }) => {
          const isSelected = selected === choice;
          const inactive = !!disabled || (!canChoose && !isSelected);
          const tone = isSelected ? activeTone : idleTone;
          return (
            <Animated.View key={choice} style={[layout.flex, { transform: [{ scale }] }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={msg('{0}, {1} oy', label, count)}
                accessibilityState={{ selected: isSelected, disabled: inactive }}
                disabled={inactive}
                onPress={() => {
                  pulse(choice);
                  onVote(choice);
                }}
                style={({ pressed }) => [
                  styles.vote,
                  {
                    backgroundColor: isSelected ? activeBg : idleBg,
                    borderColor: isSelected ? activeBg : idleBorder,
                  },
                  pressed && { opacity: 0.78 },
                  inactive && !isSelected && { opacity: 0.55 },
                ]}
              >
                <ThumbIcon
                  direction={choice === 'buy' ? 'up' : 'down'}
                  filled={isSelected}
                  size={17}
                  color={tone}
                  strokeWidth={2}
                />
                <Text style={[styles.voteText, layout.flex, { color: tone }]}>{label}</Text>
                <View
                  style={[
                    styles.voteBadge,
                    { backgroundColor: isSelected ? 'rgba(255,255,255,0.18)' : 'rgba(128,128,128,0.1)' },
                  ]}
                >
                  <Text style={[styles.voteCount, { color: tone }]}>{count}</Text>
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      {total > 0 && (showBreakdown || miniBreakdown) && (
        <View style={{ gap: miniBreakdown && !showBreakdown ? 3 : 4 }}>
          <View
            accessibilityLabel={msg('Yüzde {0} Al', percent)}
            style={[styles.voteTrack, miniBreakdown && !showBreakdown && { height: 4 }]}
          >
            {buy > 0 && <View style={{ flex: buy, backgroundColor: color.buyBar }} />}
            {skip > 0 && <View style={{ flex: skip, backgroundColor: color.skipBar }} />}
          </View>
          {showBreakdown ? (
            <View style={layout.between}>
              <Text style={[layout.small, { color: color.buy, ...strongFace(color) }]}>{msg('%{0} Al', percent)}</Text>
              <Text style={layout.small}>{msg('{0} oy', total)}</Text>
              <Text style={[layout.small, { color: color.skip, ...strongFace(color) }]}>
                {msg('%{0} Alma', skipPercent)}
              </Text>
            </View>
          ) : (
            <View style={layout.between}>
              <Text style={[layout.small, { fontSize: 11, color: color.buy, ...strongFace(color) }]}>
                {msg('%{0} Al', percent)}
              </Text>
              <Text style={[layout.small, { fontSize: 11 }]}>{msg('{0} oy', total)}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    typeBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
      alignSelf: 'flex-start',
    },
    typeBadgeText: { fontSize: 11, lineHeight: 14, ...strongFace(color) },
    vote: {
      flex: 1,
      minHeight: 48,
      borderWidth: 1.5,
      borderColor: 'transparent',
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 13,
      gap: 7,
    },
    voteText: { ...strongFace(color), fontSize: 15 },
    voteBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, minWidth: 26, alignItems: 'center' },
    voteCount: { ...strongFace(color), fontSize: 13 },
    voteTrack: {
      height: 6,
      flexDirection: 'row',
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: color.line,
      gap: 2,
    },
  });
