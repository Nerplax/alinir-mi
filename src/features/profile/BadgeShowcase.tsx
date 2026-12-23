import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Award, Lock, Star } from 'lucide-react-native';
import type { Category, PublicProfile } from '../../../shared/model';
import {
  CATEGORY_TIER_BY_ID,
  CATEGORY_TIER_RANK,
  CATEGORY_TIERS,
  nextCategoryTier,
  sameFeaturedBadge,
  TRUST_BADGE_IDS,
  TRUST_BADGE_META,
  TRUST_BADGE_TARGETS,
  type CategoryTier,
  type FeaturedBadge,
  type ResolvedCardBadge,
} from '../../../shared/badges';
import {
  BadgePill,
  categoryTierIcon,
  categoryTierTone,
  trustBadgeIcon,
  trustBadgeTone,
} from '../../components/BadgePill';
import { CategoryIcon } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { msg, t } from '../../i18n/locale';
import type { Perform } from '../../services/connection';

export function BadgeShowcase({
  person,
  personal,
  busy,
  perform,
}: {
  person: PublicProfile;
  personal: boolean;
  busy: boolean;
  perform: Perform;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const toast = useToast();

  const earnedCategories = (Object.entries(person.categoryBadges ?? {}) as [Category, CategoryTier][]).sort(
    ([catA, tierA], [catB, tierB]) =>
      CATEGORY_TIER_RANK[tierB] - CATEGORY_TIER_RANK[tierA] ||
      (person.helpfulByCategory?.[catB]?.reactions ?? 0) - (person.helpfulByCategory?.[catA]?.reactions ?? 0),
  );

  const earnedTrustSet = new Set(person.trustBadges ?? []);
  const earnedTrustIds = TRUST_BADGE_IDS.filter(id => earnedTrustSet.has(id));
  const lockedTrustIds = TRUST_BADGE_IDS.filter(id => !earnedTrustSet.has(id));

  const inProgressCategories = (
    Object.entries(person.helpfulByCategory ?? {}) as [Category, { answers: number; reactions: number }][]
  )
    .filter(([category]) => !person.categoryBadges?.[category])
    .sort(([, a], [, b]) => b.answers - a.answers || b.reactions - a.reactions);

  const totalEarned = earnedCategories.length + earnedTrustIds.length;
  const featured = person.featuredBadge;
  const resolvedFeatured: ResolvedCardBadge | null = featured
    ? featured.kind === 'category'
      ? person.categoryBadges?.[featured.category]
        ? { kind: 'category', category: featured.category, tier: person.categoryBadges[featured.category]! }
        : null
      : earnedTrustSet.has(featured.id)
        ? { kind: 'trust', id: featured.id }
        : null
    : null;

  async function toggleFeatured(target: FeaturedBadge) {
    const clearing = sameFeaturedBadge(featured, target);
    const reply = await perform({ type: 'featuredBadge', badge: clearing ? null : target });
    if (reply) {
      toast(t(clearing ? 'Vitrin rozeti kaldırıldı.' : 'Vitrin rozetin güncellendi.'));
    }
  }

  return (
    <View style={layout.stack}>
      {(resolvedFeatured || (personal && totalEarned > 0)) && (
        <View style={layout.panel}>
          <View style={layout.between}>
            <View style={[layout.row, layout.flex]}>
              <Star size={16} color={color.badgeGold} fill={resolvedFeatured ? color.badgeGold : 'none'} strokeWidth={2.1} />
              <Text style={[layout.heading, layout.flex]}>{t('Öne çıkan vitrin rozeti')}</Text>
            </View>
            {resolvedFeatured && <BadgePill badge={resolvedFeatured} compact={false} />}
          </View>
          <Text style={layout.small}>
            {t(
              resolvedFeatured
                ? 'Yorum ve muadil kartlarında kategori rozeti yoksa bu rozet görünür.'
                : 'Kazanılan rozetlerden birini seçerek yorum ve muadil kartlarında öne çıkarabilirsin.',
            )}
          </Text>
        </View>
      )}

      {totalEarned > 0 && (
        <View style={{ gap: 10 }}>
          <View style={layout.between}>
            <Text style={styles.sectionTitle}>{t('Kazanılan rozetler')}</Text>
            <Text style={layout.small}>{msg('{0} rozet', totalEarned)}</Text>
          </View>

          {earnedCategories.map(([category, tier]) => {
            const spec = CATEGORY_TIER_BY_ID[tier];
            const next = nextCategoryTier(tier);
            const tone = categoryTierTone(tier, color);
            const TierIcon = categoryTierIcon(tier);
            const stats = person.helpfulByCategory?.[category];
            const answers = stats?.answers ?? 0;
            const peopleCount = person.categoryPeople?.[category] ?? 0;
            const target: FeaturedBadge = { kind: 'category', category };
            const isFeatured = sameFeaturedBadge(featured, target);
            const nextRatio = next
              ? Math.min(1, Math.min(answers / next.answers, peopleCount / next.people))
              : 1;

            return (
              <View key={`cat-${category}`} style={[layout.panel, { gap: 10 }]}>
                <View style={layout.row}>
                  <View style={[styles.badgeIconBox, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                    <CategoryIcon category={category} tone={tone.fg} size={20} />
                  </View>
                  <View style={[layout.flex, { gap: 3, minWidth: 0 }]}>
                    <View style={[layout.wrap, { gap: 6 }]}>
                      <Text style={layout.heading} numberOfLines={1}>
                        {t(category)}
                      </Text>
                      <View style={[styles.tierChip, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                        <TierIcon size={11} color={tone.fg} strokeWidth={2.3} />
                        <Text style={[styles.tierChipText, { color: tone.fg }]}>
                          {msg('{0} · {1}', t(spec.label), t(spec.role))}
                        </Text>
                      </View>
                    </View>
                    <Text style={layout.small}>
                      {msg('{0} faydalı yanıt · {1} farklı kişi', answers, peopleCount)}
                    </Text>
                  </View>
                </View>

                {next && (
                  <View style={{ gap: 5 }}>
                    <View style={layout.between}>
                      <Text style={layout.small}>
                        {msg('Sonraki: {0} ({1})', t(next.label), t(next.role))}
                      </Text>
                      <Text style={[layout.small, styles.tabular]}>
                        {msg('{0}/{1} yanıt · {2}/{3} kişi', answers, next.answers, peopleCount, next.people)}
                      </Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${Math.max(6, Math.round(nextRatio * 100))}%`, backgroundColor: tone.fg },
                        ]}
                      />
                    </View>
                  </View>
                )}

                {personal && (
                  <View style={styles.cardFooter}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: isFeatured, disabled: busy }}
                      accessibilityLabel={
                        isFeatured
                          ? msg('{0} rozetini vitrinden kaldır', t(category))
                          : msg('{0} rozetini öne çıkar', t(category))
                      }
                      disabled={busy}
                      hitSlop={4}
                      onPress={() => void toggleFeatured(target)}
                      style={({ pressed }) => [
                        styles.featureBtn,
                        isFeatured && { backgroundColor: color.badgeGoldBg, borderColor: color.badgeGoldBorder },
                        (pressed || busy) && { opacity: 0.65 },
                      ]}
                    >
                      <Star
                        size={14}
                        color={isFeatured ? color.badgeGold : color.muted}
                        fill={isFeatured ? color.badgeGold : 'none'}
                        strokeWidth={2.2}
                      />
                      <Text
                        style={[
                          styles.featureBtnText,
                          { color: isFeatured ? color.badgeGold : color.ink },
                        ]}
                      >
                        {t(isFeatured ? 'Vitrinde' : 'Öne çıkar')}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}

          {earnedTrustIds.map(id => {
            const meta = TRUST_BADGE_META[id];
            const tone = trustBadgeTone(id, color);
            const Icon = trustBadgeIcon(id);
            const target: FeaturedBadge = { kind: 'trust', id };
            const isFeatured = sameFeaturedBadge(featured, target);

            return (
              <View key={`trust-${id}`} style={[layout.panel, { gap: 10 }]}>
                <View style={layout.row}>
                  <View style={[styles.badgeIconBox, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                    <Icon size={20} color={tone.fg} strokeWidth={2.1} />
                  </View>
                  <View style={[layout.flex, { gap: 2, minWidth: 0 }]}>
                    <Text style={layout.heading}>{t(meta.title)}</Text>
                    <Text style={layout.small}>{t(meta.shortSummary)}</Text>
                  </View>
                </View>

                {personal && (
                  <View style={styles.cardFooter}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: isFeatured, disabled: busy }}
                      accessibilityLabel={
                        isFeatured
                          ? msg('{0} rozetini vitrinden kaldır', t(meta.title))
                          : msg('{0} rozetini öne çıkar', t(meta.title))
                      }
                      disabled={busy}
                      hitSlop={4}
                      onPress={() => void toggleFeatured(target)}
                      style={({ pressed }) => [
                        styles.featureBtn,
                        isFeatured && { backgroundColor: color.badgeGoldBg, borderColor: color.badgeGoldBorder },
                        (pressed || busy) && { opacity: 0.65 },
                      ]}
                    >
                      <Star
                        size={14}
                        color={isFeatured ? color.badgeGold : color.muted}
                        fill={isFeatured ? color.badgeGold : 'none'}
                        strokeWidth={2.2}
                      />
                      <Text
                        style={[
                          styles.featureBtnText,
                          { color: isFeatured ? color.badgeGold : color.ink },
                        ]}
                      >
                        {t(isFeatured ? 'Vitrinde' : 'Öne çıkar')}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {(lockedTrustIds.length > 0 || inProgressCategories.length > 0 || earnedCategories.length === 0) && (
        <View style={{ gap: 10 }}>
          <View style={layout.between}>
            <Text style={styles.sectionTitle}>{t('Kilitli rozetler ve ilerleme')}</Text>
            {lockedTrustIds.length > 0 && (
              <Text style={layout.small}>{msg('{0} hedef', lockedTrustIds.length)}</Text>
            )}
          </View>

          {lockedTrustIds.length > 0 && (
            <View style={[layout.panel, { gap: 14 }]}>
              {lockedTrustIds.map((id, index) => {
                const meta = TRUST_BADGE_META[id];
                const Icon = trustBadgeIcon(id);
                const progress = person.badgeProgress?.[id] ?? {
                  current: 0,
                  target: TRUST_BADGE_TARGETS[id],
                  earned: false,
                };
                const ratio = progress.target > 0 ? Math.min(1, progress.current / progress.target) : 0;

                return (
                  <View key={`locked-${id}`} style={{ gap: 8 }}>
                    {index > 0 && <View style={[layout.divider, { marginBottom: 4 }]} />}
                    <View style={layout.row}>
                      <View style={[styles.badgeIconBox, styles.lockedIconBox]}>
                        <Icon size={18} color={color.muted} strokeWidth={1.9} />
                      </View>
                      <View style={[layout.flex, { gap: 2, minWidth: 0 }]}>
                        <View style={layout.between}>
                          <View style={[layout.row, { gap: 5, flexShrink: 1, minWidth: 0 }]}>
                            <Lock size={12} color={color.muted} strokeWidth={2.1} />
                            <Text style={[layout.heading, { flexShrink: 1 }]} numberOfLines={1}>
                              {t(meta.title)}
                            </Text>
                          </View>
                          <Text style={[styles.counterText, styles.tabular]}>
                            {progress.current} / {progress.target}
                          </Text>
                        </View>
                        <Text style={layout.small}>{t(meta.howToEarn)}</Text>
                      </View>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${ratio > 0 ? Math.max(6, Math.round(ratio * 100)) : 0}%`,
                            backgroundColor: color.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          <View style={[layout.panel, { gap: 12 }]}>
            <View style={layout.row}>
              <Award size={17} color={color.primary} strokeWidth={2.1} />
              <Text style={[layout.heading, layout.flex]}>{t('Kategori uzmanlığı seviyeleri')}</Text>
            </View>

            {inProgressCategories.length > 0 && (
              <View style={{ gap: 10 }}>
                {inProgressCategories.map(([category, { answers, reactions }]) => {
                  const bronze = CATEGORY_TIERS[0];
                  const peopleCount = person.categoryPeople?.[category] ?? 0;
                  const ratio = Math.min(1, Math.min(answers / bronze.answers, peopleCount / bronze.people));
                  return (
                    <View key={`prog-${category}`} style={{ gap: 5 }}>
                      <View style={layout.between}>
                        <Text style={[layout.body, layout.flex]} numberOfLines={1}>
                          {t(category)}
                        </Text>
                        <Text style={[layout.small, styles.tabular]}>
                          {msg('{0}/{1} yanıt · {2}/{3} kişi', answers, bronze.answers, peopleCount, bronze.people)}
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${ratio > 0 ? Math.max(8, Math.round(ratio * 100)) : 0}%`,
                              backgroundColor: color.badgeBronze,
                            },
                          ]}
                        />
                      </View>
                      <Text style={layout.small}>{msg('{0} faydalı tepki', reactions)}</Text>
                    </View>
                  );
                })}
                <View style={layout.divider} />
              </View>
            )}

            <View style={{ gap: 8 }}>
              {CATEGORY_TIERS.map(spec => {
                const tone = categoryTierTone(spec.tier, color);
                const TierIcon = categoryTierIcon(spec.tier);
                return (
                  <View key={spec.tier} style={layout.between}>
                    <View style={[styles.tierChip, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                      <TierIcon size={11} color={tone.fg} strokeWidth={2.3} />
                      <Text style={[styles.tierChipText, { color: tone.fg }]}>
                        {msg('{0} · {1}', t(spec.label), t(spec.role))}
                      </Text>
                    </View>
                    <Text style={[layout.small, styles.tabular]}>
                      {msg('{0} faydalı yanıt · {1}+ kişi', spec.answers, spec.people)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    sectionTitle: {
      fontSize: 13,
      lineHeight: 18,
      color: color.muted,
      letterSpacing: 0.2,
      textTransform: 'uppercase',
      ...strongFace(color),
    },
    badgeIconBox: {
      width: 42,
      height: 42,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    lockedIconBox: {
      backgroundColor: color.elevated,
      borderColor: color.line,
    },
    tierChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 2.5,
      borderRadius: 999,
      borderWidth: 1,
    },
    tierChipText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
    counterText: {
      fontSize: 12,
      lineHeight: 16,
      color: color.ink,
      ...strongFace(color),
    },
    tabular: {
      fontVariant: ['tabular-nums'],
    },
    progressTrack: {
      height: 6,
      borderRadius: 999,
      backgroundColor: color.scoreTrack,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
    },
    cardFooter: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
      paddingTop: 10,
    },
    featureBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 40,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.lineStrong,
      backgroundColor: color.elevated,
    },
    featureBtnText: {
      fontSize: 13,
      lineHeight: 18,
      ...strongFace(color, '600'),
    },
  });
