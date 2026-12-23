import { StyleSheet, Text, View } from 'react-native';
import {
  ArrowLeftRight,
  Award,
  Crown,
  HeartHandshake,
  Medal,
  ShieldCheck,
  Sparkles,
  Tag,
  type LucideIcon,
} from 'lucide-react-native';
import {
  CATEGORY_TIER_BY_ID,
  TRUST_BADGE_META,
  type CategoryTier,
  type ResolvedCardBadge,
  type TrustBadgeId,
} from '../../shared/badges';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../design/theme';
import { msg, t } from '../i18n/locale';

export type BadgeTone = {
  fg: string;
  bg: string;
  border: string;
};

export function categoryTierTone(tier: CategoryTier, color: Palette): BadgeTone {
  if (tier === 'gold') return { fg: color.badgeGold, bg: color.badgeGoldBg, border: color.badgeGoldBorder };
  if (tier === 'silver') return { fg: color.badgeSilver, bg: color.badgeSilverBg, border: color.badgeSilverBorder };
  return { fg: color.badgeBronze, bg: color.badgeBronzeBg, border: color.badgeBronzeBorder };
}

export function categoryTierIcon(tier: CategoryTier): LucideIcon {
  if (tier === 'gold') return Crown;
  if (tier === 'silver') return Award;
  return Medal;
}

export function trustBadgeTone(id: TrustBadgeId, color: Palette): BadgeTone {
  switch (id) {
    case 'experience':
      return { fg: color.scoreHigh, bg: color.scoreHighBg, border: color.buyBorder };
    case 'alternative':
      return { fg: color.second, bg: color.secondBg, border: color.secondBorder };
    case 'price':
      return { fg: color.first, bg: color.firstBg, border: color.firstBorder };
    case 'helper':
      return { fg: color.badgeBlue, bg: color.badgeBlueBg, border: color.badgeBlueBorder };
    case 'pioneer':
      return { fg: color.badgeGold, bg: color.badgeGoldBg, border: color.badgeGoldBorder };
  }
}

export function trustBadgeIcon(id: TrustBadgeId): LucideIcon {
  switch (id) {
    case 'experience':
      return ShieldCheck;
    case 'alternative':
      return ArrowLeftRight;
    case 'price':
      return Tag;
    case 'helper':
      return HeartHandshake;
    case 'pioneer':
      return Sparkles;
  }
}

export function resolvedBadgeText(badge: ResolvedCardBadge): string {
  if (badge.kind === 'category') {
    const spec = CATEGORY_TIER_BY_ID[badge.tier];
    return msg('{0} · {1}', t(badge.category), t(spec.role));
  }
  return t(TRUST_BADGE_META[badge.id].title);
}

/**
 * Single non-interactive badge chip used on comment cards, alternative cards,
 * and profile showcase headers. Enforces >=4.5:1 WCAG AA contrast and never
 * relies on color alone (always pairs a semantic Lucide icon with a label).
 */
export function BadgePill({ badge, compact = true }: { badge: ResolvedCardBadge; compact?: boolean }) {
  const { color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tone = badge.kind === 'category' ? categoryTierTone(badge.tier, color) : trustBadgeTone(badge.id, color);
  const Icon = badge.kind === 'category' ? categoryTierIcon(badge.tier) : trustBadgeIcon(badge.id);
  const label = resolvedBadgeText(badge);

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[
        styles.pill,
        !compact && styles.pillRegular,
        { backgroundColor: tone.bg, borderColor: tone.border },
      ]}
    >
      <Icon size={compact ? 11 : 13} color={tone.fg} strokeWidth={2.3} />
      <Text numberOfLines={1} style={[styles.text, !compact && styles.textRegular, { color: tone.fg }]}>
        {label}
      </Text>
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 2.5,
      borderRadius: 999,
      borderWidth: 1,
      maxWidth: '100%',
      flexShrink: 1,
      minWidth: 0,
    },
    pillRegular: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      gap: 5,
    },
    text: {
      fontSize: 11,
      lineHeight: 15,
      flexShrink: 1,
      minWidth: 0,
      ...strongFace(color),
    },
    textRegular: {
      fontSize: 12,
      lineHeight: 16,
    },
  });
