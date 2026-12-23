import { useContext, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BookOpen,
  Camera,
  ChevronRight,
  Images,
  List,
  MessageCircle,
  Star,
  ThumbsUp,
} from 'lucide-react-native';
import {
  criteria,
  photoLimit,
  productKey,
  productTitle,
  ratingSummaryOf,
  targetSummary,
  voteTotals,
} from '../../../shared/model';
import type { AppState, ProductRef } from '../../../shared/model';
import { modelScore } from '../../../shared/recommendations';
import { modelPhotos, type ModelPage } from '../../../shared/products';
import { displayName, handleLabel, msg, priceLabel, scoreLabel, t } from '../../i18n/locale';
import { scoreColors, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import type { Perform } from '../../services/connection';
import {
  ActionPill,
  Button,
  CategoryIcon,
  Empty,
  ProfileName,
  SectionTitle,
  SettingsGroup,
  SettingsInsetDivider,
} from '../../components/ui';
import { RatingMeterRow, RatingSummaryHeader } from '../../components/FeatureRatings';
import { SectionTabs } from '../../components/SectionTabs';
import { PhotoField, PhotoGallery, type PickedPhoto } from '../../components/PhotoField';
import { PriceFreshness } from '../questions/PriceFreshness';
import { QuestionRow } from '../questions/QuestionSummary';
import { SafetyMenu } from '../account/Legal';
import { ProductNavigation } from './ProductNavigation';
import { ProductBuyingTools } from './BuyingTools';

export { ProductNavigation } from './ProductNavigation';

const productSections = [
  { name: 'Özet', icon: List },
  { name: 'Değerlendirmeler', icon: Star },
  { name: 'Fotoğraflar', icon: Images },
  { name: 'Sorular', icon: MessageCircle },
] as const;

export function ProductLink({ item, label }: { item: ProductRef; label?: string }) {
  const nav = useContext(ProductNavigation);
  return <ActionPill icon={BookOpen} tone="violet" title={label ?? t('Ürün profili')} onPress={() => nav.open(item)} />;
}

export function ModelResult({ page, features }: { page: ModelPage; features?: string }) {
  const { layout, color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const nav = useContext(ProductNavigation);
  const votes = voteTotals(page);
  const reason = page.reasons[0];
  const ratings = ratingSummaryOf(page).count;
  const avgScore = ratings > 0 ? modelScore(page) : null;
  const scoreTone = avgScore !== null ? scoreColors(avgScore, color) : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={productTitle(page.item) + t(' ürün profili')}
      onPress={() => nav.open(page.item)}
      style={({ pressed }) => [styles.modelCard, pressed && { opacity: 0.72 }]}
    >
      <View style={layout.between}>
        <View style={[layout.row, layout.flex, { minWidth: 0 }]}>
          <CategoryIcon category={page.item.category} sub={page.item.subcategory} size={17} />
          <Text numberOfLines={1} style={[layout.heading, layout.flex]}>
            {productTitle(page.item)}
          </Text>
        </View>
        {page.price !== undefined && (
          <View style={styles.priceBadge}>
            <Text style={styles.priceBadgeText}>{priceLabel(page.price)}</Text>
          </View>
        )}
        <ChevronRight size={17} color={color.muted} />
      </View>

      <View style={[layout.wrap, { gap: 6 }]}>
        <Text style={layout.small}>{t(page.item.subcategory)}</Text>
        {votes.total > 0 ? (
          <View style={[styles.signalBadge, { backgroundColor: votes.percent >= 50 ? color.buyBg : color.skipBg }]}>
            <Text style={[styles.signalBadgeText, { color: votes.percent >= 50 ? color.buy : color.skip }]}>
              {msg('%{0} Al · {1} oy', votes.percent, votes.total)}
            </Text>
          </View>
        ) : page.duelVotes ? (
          <View style={[styles.signalBadge, { backgroundColor: color.secondBg }]}>
            <Text style={[styles.signalBadgeText, { color: color.second }]}>
              {page.duelWins} / {page.duelVotes}
              {t(' karşılaştırma tercihi')}
            </Text>
          </View>
        ) : null}
        {avgScore !== null && scoreTone && (
          <View style={[styles.signalBadge, { backgroundColor: scoreTone.bg }]}>
            <Text style={[styles.signalBadgeText, { color: scoreTone.fg }]}>
              {scoreLabel(avgScore)}/10 · {ratings}
            </Text>
          </View>
        )}
      </View>

      {!!features && (
        <Text style={layout.small} numberOfLines={2}>
          {features}
        </Text>
      )}
      {reason && (
        <Text style={layout.muted} numberOfLines={2}>
          “{reason.text}”
        </Text>
      )}
    </Pressable>
  );
}

export function ProductPage({
  item,
  state,
  busy,
  perform,
  onQuestion,
}: {
  item: ProductRef;
  state: AppState;
  busy: boolean;
  perform: Perform;
  onQuestion: (id: string) => void;
}) {
  const { layout, color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { models, browseCategory } = useContext(ProductNavigation);
  const key = productKey(item);
  const page = models.get(key);
  const [section, setSection] = useState<(typeof productSections)[number]['name']>('Özet');
  const [draft, setDraft] = useState<PickedPhoto[]>([]);
  const [adding, setAdding] = useState(false);

  const votes = voteTotals(page ?? {});
  const targets = targetSummary(page?.votes ?? {}, page?.voteSummary);
  const ratingSum = ratingSummaryOf(page);
  const avgRating = ratingSum.average;
  const avgTone = avgRating !== null ? scoreColors(avgRating, color) : undefined;
  const uploaded = modelPhotos(state.photos, key);
  const photos = page?.photos ?? [];
  const remaining = Math.max(0, photoLimit - uploaded.filter(p => p.authorId === state.me.id).length);

  return (
    <View style={layout.stack}>
      <SettingsGroup style={{ padding: 16, gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={msg('{0} kategorisine git', t(item.subcategory))}
          onPress={() => browseCategory(item.category, item.subcategory)}
          style={({ pressed }) => [styles.breadcrumb, pressed && { opacity: 0.7 }]}
        >
          <CategoryIcon category={item.category} sub={item.subcategory} size={14} />
          <Text numberOfLines={1} style={styles.breadcrumbText}>
            {t(item.category)} › {t(item.subcategory)}
          </Text>
          <ChevronRight size={13} color={color.primary} />
        </Pressable>

        <View style={[layout.between, { alignItems: 'flex-start', gap: 10 }]}>
          <Text accessibilityRole="header" style={[layout.title, layout.flex]}>
            {productTitle(item)}
          </Text>
          {page?.price !== undefined && (
            <View style={styles.heroPriceBox}>
              <Text style={styles.heroPrice}>{priceLabel(page.price)}</Text>
              <Text style={styles.heroPriceCaption}>{t('Son paylaşılan fiyat')}</Text>
            </View>
          )}
        </View>

        <View style={styles.statsStrip}>
          <View style={styles.statCell}>
            <Text
              style={[
                styles.statValue,
                votes.total > 0 && { color: votes.percent >= 50 ? color.buy : color.skip },
              ]}
            >
              {votes.total > 0 ? `%${votes.percent}` : '—'}
            </Text>
            <Text style={layout.small}>{votes.total > 0 ? msg('{0} oy', votes.total) : t('Al')}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statCell}>
            <Text style={[styles.statValue, avgTone && { color: avgTone.fg }]}>
              {avgRating !== null ? scoreLabel(avgRating) : '—'}
            </Text>
            <Text style={layout.small}>{ratingSum.count ? msg('{0} kişi', ratingSum.count) : t('Puan')}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statCell}>
            <Text style={styles.statValue}>{page?.posts.length ?? 0}</Text>
            <Text style={layout.small}>{t('Sorular')}</Text>
          </View>
        </View>

        <SettingsInsetDivider inset={0} />
        <ProductBuyingTools inline showOwned item={item} state={state} busy={busy} perform={perform} />
      </SettingsGroup>

      <SectionTabs
        label={t('Ürün profili')}
        value={section}
        onChange={setSection}
        items={productSections.map(({ name, icon }) => ({
          value: name,
          label: t(name === 'Değerlendirmeler' ? 'İnceleme' : name),
          icon,
        }))}
      />

      {section === 'Özet' && (
        <View style={layout.stack}>
          {!!photos.length && <PhotoGallery paths={[page?.coverPhoto ?? photos[0]]} height={225} />}

          <SettingsGroup style={{ padding: 15, gap: 11 }}>
            <SectionTitle icon={ThumbsUp}>{t('Topluluğun kararı')}</SectionTitle>
            {votes.total > 0 ? (
              <View style={{ gap: 6 }}>
                <View style={styles.ratioTrack}>
                  {votes.buy > 0 && <View style={{ flex: votes.buy, backgroundColor: color.buyBar }} />}
                  {votes.skip > 0 && <View style={{ flex: votes.skip, backgroundColor: color.skipBar }} />}
                </View>
                <View style={layout.between}>
                  <Text style={[layout.small, { color: color.buy, ...strongFace(color) }]}>
                    {votes.buy}
                    {t(' Al')} (%{votes.percent})
                  </Text>
                  <Text style={[layout.small, { color: color.skip, ...strongFace(color) }]}>
                    {votes.skip}
                    {t(' Alma')} (%{100 - votes.percent})
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={layout.small}>{t('Henüz Al / Alma oyu yok')}</Text>
            )}
            <SettingsInsetDivider inset={0} />
            <View style={{ gap: 2 }}>
              <Text style={layout.heading}>{t('Kaç liraya alınır?')}</Text>
              <Text style={layout.body}>
                {targets.median !== null
                  ? priceLabel(targets.median) + t(' ortanca hedef · ') + targets.count + t(' kişi')
                  : t('Henüz hedef fiyat yok.')}
              </Text>
            </View>
            {!!page?.duelVotes && (
              <Text style={layout.small}>
                {msg('İkili karşılaştırmalarda {0} tercihin {1} tanesi bu ürüne verildi.', page.duelVotes, page.duelWins)}
              </Text>
            )}
          </SettingsGroup>

          {page?.pricePost && <PriceFreshness {...page.pricePost} me={state.me} busy={busy} perform={perform} />}

          {!!page && page.byPrice.size > 1 && (
            <SettingsGroup style={{ padding: 15, gap: 10 }}>
              <Text style={layout.heading}>{t('Fiyata göre oylar')}</Text>
              {[...page.byPrice]
                .sort(([a], [b]) => a - b)
                .map(([price, map], index) => {
                  const summary = page.byPriceSummary?.get(price);
                  const totals = voteTotals({ votes: map, voteSummary: summary });
                  const target = targetSummary(map, summary);
                  return (
                    <View key={price} style={{ gap: 3 }}>
                      {index > 0 && <SettingsInsetDivider inset={0} />}
                      <View style={[layout.between, index > 0 && { paddingTop: 6 }]}>
                        <Text style={layout.heading}>{priceLabel(price)}</Text>
                        <Text style={layout.small}>
                          {totals.buy}
                          {t(' Al · ')}
                          {totals.skip}
                          {t(' Alma')}
                        </Text>
                      </View>
                      {target.median !== null && (
                        <Text style={layout.small}>
                          {t('Ortanca hedef ')}
                          {priceLabel(target.median)} · {target.count}
                          {t(' kişi')}
                        </Text>
                      )}
                    </View>
                  );
                })}
            </SettingsGroup>
          )}
        </View>
      )}

      {section === 'Değerlendirmeler' && (
        <View style={layout.stack}>
          <SettingsGroup style={{ padding: 15, gap: 12 }}>
            <SectionTitle icon={Star}>{t('Özellikler ve puanlar')}</SectionTitle>
            {page?.specs.map(s => (
              <Text key={s} style={layout.muted}>
                {s}
              </Text>
            ))}
            <RatingSummaryHeader average={avgRating} count={ratingSum.count} />
            {ratingSum.count > 0 && (
              <View style={{ gap: 10 }}>
                {criteria(item.category, item.subcategory).map(name => {
                  const stat = ratingSum.byCriterion[name];
                  const avg = stat && stat.count > 0 ? stat.sum / stat.count : 0;
                  return <RatingMeterRow key={name} label={name} value={avg} count={stat?.count ?? 0} />;
                })}
              </View>
            )}
          </SettingsGroup>

          {page?.purchases
            .filter(p => p.experience || p.monthReview)
            .map(p => (
              <SettingsGroup key={p.id} style={{ padding: 15, gap: 8 }}>
                <ProfileName
                  name={displayName(state.people[p.authorId]?.name)}
                  person={state.people[p.authorId]}
                  memberId={p.authorId}
                />
                {!!p.experience && <Text style={layout.body}>{p.experience}</Text>}
                {p.monthReview && (
                  <>
                    <View
                      style={[
                        styles.signalBadge,
                        { backgroundColor: p.monthReview.again ? color.buyBg : color.skipBg, alignSelf: 'flex-start' },
                      ]}
                    >
                      <Text style={[styles.signalBadgeText, { color: p.monthReview.again ? color.buy : color.skip }]}>
                        {p.monthReview.again ? t('30 gün sonra yine alırım') : t('30 gün sonra tekrar almam')}
                      </Text>
                    </View>
                    {!!p.monthReview.text && <Text style={layout.body}>{p.monthReview.text}</Text>}
                  </>
                )}
              </SettingsGroup>
            ))}

          {!!page?.reasons.length && (
            <SettingsGroup style={{ padding: 15, gap: 10 }}>
              <Text style={layout.heading}>{t('Kullanıcıların gerekçeleri')}</Text>
              {page.reasons.slice(0, 3).map((r, i) => (
                <View key={r.postId + i}>
                  {i > 0 && <SettingsInsetDivider inset={0} />}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onQuestion(r.postId)}
                    style={({ pressed }) => [{ paddingTop: i > 0 ? 8 : 0, gap: 2, opacity: pressed ? 0.65 : 1 }]}
                  >
                    <Text style={layout.small}>{handleLabel(state.people[r.authorId])}</Text>
                    <Text style={layout.body}>{r.text}</Text>
                  </Pressable>
                </View>
              ))}
            </SettingsGroup>
          )}
        </View>
      )}

      {section === 'Fotoğraflar' && (
        <View style={layout.stack}>
          {remaining > 0 && (
            <Button
              title={adding ? t('Eklemeyi kapat') : t('Galeriye fotoğraf ekle')}
              icon={Camera}
              kind="secondary"
              onPress={() => setAdding(!adding)}
            />
          )}
          {adding && remaining > 0 && (
            <SettingsGroup style={{ padding: 14, gap: 12 }}>
              <PhotoField photos={draft} onChange={setDraft} limit={remaining} />
              <Button
                title={t('Fotoğrafları paylaş')}
                disabled={busy || !draft.length}
                onPress={async () => {
                  if (draft.length && (await perform({ type: 'gallery', product: item, photos: draft.map(i => i.data) }))) {
                    setDraft([]);
                    setAdding(false);
                  }
                }}
              />
            </SettingsGroup>
          )}
          {!photos.length && <Empty icon={Images} message={t('Bu modelin ilk fotoğrafını paylaşabilirsin.')} />}
          <PhotoGallery
            paths={photos}
            height={235}
            caption={index => {
              const photo = uploaded.find(p => p.image === photos[index]);
              if (!photo) return null;
              return photo.authorId === state.me.id ? (
                <Button
                  title={t('Galeriden kaldır')}
                  kind="secondary"
                  disabled={busy}
                  onPress={() => void perform({ type: 'removeGallery', image: photo.image })}
                />
              ) : (
                <SafetyMenu {...{ state, busy, perform }} subject={photo.authorId} />
              );
            }}
          />
        </View>
      )}

      {section === 'Sorular' && (
        <View style={layout.stack}>
          {!page?.posts.length && <Empty icon={MessageCircle} message={t('Henüz bu modelle ilgili soru yok.')} />}
          {page?.posts.map(p => (
            <QuestionRow key={p.id} post={p} onOpen={onQuestion} />
          ))}
        </View>
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    modelCard: {
      padding: 14,
      borderRadius: 16,
      backgroundColor: color.paper,
      borderWidth: 1,
      borderColor: color.line,
      gap: 7,
    },
    priceBadge: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
    },
    priceBadgeText: {
      fontSize: 13,
      lineHeight: 17,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    signalBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    signalBadgeText: {
      fontSize: 11.5,
      lineHeight: 15,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    breadcrumb: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: color.primarySoft,
    },
    breadcrumbText: {
      fontSize: 12,
      lineHeight: 16,
      color: color.primary,
      flexShrink: 1,
      ...strongFace(color),
    },
    heroPriceBox: {
      alignItems: 'flex-end',
      flexShrink: 0,
    },
    heroPrice: {
      fontSize: 20,
      lineHeight: 24,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color, '800'),
    },
    heroPriceCaption: {
      fontSize: 11,
      lineHeight: 14,
      color: color.muted,
    },
    statsStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
      paddingTop: 12,
    },
    statCell: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
    },
    statValue: {
      fontSize: 18,
      lineHeight: 22,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color, '800'),
    },
    statDivider: {
      width: StyleSheet.hairlineWidth,
      height: 26,
      backgroundColor: color.lineStrong,
    },
    ratioTrack: {
      height: 6,
      flexDirection: 'row',
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: color.line,
      gap: 2,
    },
  });
