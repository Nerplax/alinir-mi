import { t, parsePrice, priceLabel, scoreLabel, msg, editablePrice } from '../../i18n/locale';
import { useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BellRing, Bookmark, BookOpen, Check, Columns3, PackagePlus, Trash2 } from 'lucide-react-native';
import type { AppState, ProductRef } from '../../../shared/model';
import { productKey, productTitle, ratingSummaryOf, validPrice, voteTotals } from '../../../shared/model';
import { ProductNavigation } from './ProductNavigation';
import type { Perform } from '../../services/connection';
import {
  ActionPill,
  Button,
  Empty,
  Field,
  IconButton,
  Notice,
  ProductImage,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';

type Props = { state: AppState; busy: boolean; perform: Perform };

export function ProductBuyingTools({
  item,
  state,
  busy,
  perform,
  inline,
  showOwned,
}: Props & { item: ProductRef; inline?: boolean; showOwned?: boolean }) {
  const { layout } = useTheme();
  const toast = useToast();
  const nav = useContext(ProductNavigation);
  const key = productKey(item);
  const list = state.me.shortlist ?? [];
  const saved = list.some(p => productKey(p) === key);
  const own = state.me.owned?.some(p => productKey(p) === key) ?? false;
  const watch = state.me.watches?.find(w => productKey(w.item) === key);
  const [edit, setEdit] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const full = list.length >= 3 && !saved;

  async function save() {
    const threshold = parsePrice(amount);
    if (!validPrice(threshold)) {
      setError('Geçerli bir hedef fiyat gir.');
      return;
    }
    if (await perform({ type: 'priceWatch', product: item, threshold })) {
      setEdit(false);
      toast(t('Fiyat bildirimi kaydedildi.'));
    }
  }

  const content = (
    <View style={{ gap: 10 }}>
      <View style={[layout.wrap, { gap: 8 }]}>
        {showOwned && (
          <ActionPill
            icon={own ? Check : PackagePlus}
            tone="emerald"
            active={own}
            title={own ? t('Kullanıyorum') : t('Bende de var')}
            disabled={busy}
            onPress={() => {
              void perform({ type: 'owned', product: item, enabled: !own });
              toast(t(own ? 'Ürünlerimden çıkarıldı.' : 'Kullandığım ürünlere eklendi.'));
            }}
          />
        )}
        <ActionPill
          icon={Bookmark}
          tone="gold"
          active={saved}
          title={saved ? t('Kısa listede') : t('Kısa liste')}
          disabled={busy || full}
          onPress={() => {
            void perform({ type: 'shortlist', product: item, enabled: !saved });
            toast(t(saved ? 'Kısa listeden çıkarıldı.' : 'Kısa listeye eklendi.'));
          }}
        />
        <ActionPill
          icon={BellRing}
          active={!!watch}
          tone="primary"
          title={watch ? priceLabel(watch.threshold) : t('Fiyat alarmı')}
          onPress={() => {
            setAmount(watch ? editablePrice(watch.threshold) : '');
            setError('');
            setEdit(!edit);
          }}
        />
        {!!list.length && (
          <ActionPill
            icon={Columns3}
            title={msg('Kısa listem ({0}/3)', list.length)}
            onPress={nav.openShortlist}
          />
        )}
      </View>
      {full && <Text style={layout.small}>{t('Yeni bir model eklemek için kısa listenden birini çıkar.')}</Text>}
      {edit && (
        <View style={{ gap: 10, paddingTop: 4 }}>
          <SettingsInsetDivider inset={0} />
          <Field
            label={t('Bildirim eşiği (TL)')}
            placeholder={t('Örn. 1.750')}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            maxLength={15}
          />
          <Text style={layout.small}>{t('Yeni bir paylaşım bu tutara veya altına indiğinde bir kez haber alırsın.')}</Text>
          {!!error && <Notice message={error} />}
          <View style={layout.wrap}>
            <Button title={t('Bildirimi kaydet')} disabled={busy} onPress={() => void save()} />
            {watch && (
              <Button
                title={t('Fiyat bildirimini kapat')}
                kind="secondary"
                disabled={busy}
                onPress={async () => {
                  if (await perform({ type: 'priceWatch', product: item, threshold: null })) {
                    setEdit(false);
                    toast(t('Fiyat bildirimi kapatıldı.'));
                  }
                }}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );

  return inline ? content : <SettingsGroup style={{ padding: 14 }}>{content}</SettingsGroup>;
}

export function Shortlist({ state, busy, perform }: Props) {
  const { layout, color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const toast = useToast();
  const nav = useContext(ProductNavigation);
  const list = state.me.shortlist ?? [];
  const cols = list.map(item => ({ item, page: nav.models.get(productKey(item)) }));
  const prices = cols.map(c => c.page?.price).filter((p): p is number => p !== undefined);
  const lowestPrice = prices.length > 1 ? Math.min(...prices) : undefined;
  const width = 172;

  function row(label: string, cells: { text: string; highlight?: boolean }[]) {
    return (
      <View style={styles.tableRow}>
        <Text style={styles.rowLabel}>{label}</Text>
        <View style={styles.colRow}>
          {cells.map((cell, i) => (
            <View key={i} style={[styles.cell, { width }]}>
              <Text style={[layout.body, cell.highlight && { color: color.scoreHigh, ...strongFace(color) }]}>
                {cell.text}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={layout.stack}>
      <View style={{ gap: 3, paddingHorizontal: 2 }}>
        <View style={layout.row}>
          <Columns3 size={20} color={color.gold} strokeWidth={2} />
          <Text accessibilityRole="header" style={layout.section}>
            {t('Kısa listem')}
          </Text>
        </View>
        <Text style={layout.small}>
          {list.length
            ? list.length + t(' / 3 model')
            : t('Ürün profillerinden üç modele kadar ekleyip burada karşılaştırabilirsin.')}
        </Text>
      </View>

      {!list.length && <Empty icon={Columns3} message={t('Kısa listen şu an boş.')} />}
      {!!list.length && (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingBottom: 8 }}>
          <SettingsGroup style={{ padding: 14, gap: 14 }}>
            <View style={styles.colRow}>
              {cols.map(({ item, page }) => {
                const votes = voteTotals(page ?? {});
                return (
                  <Pressable
                    key={productKey(item)}
                    accessibilityRole="button"
                    onPress={() => nav.open(item)}
                    style={({ pressed }) => [styles.headerCard, { width }, pressed && { opacity: 0.72 }]}
                  >
                    {page?.coverPhoto && page.posts[0] && (
                      <ProductImage product={{ ...page.posts[0], image: page.coverPhoto }} size={44} />
                    )}
                    <Text numberOfLines={2} style={layout.heading}>
                      {productTitle(item)}
                    </Text>
                    <Text style={layout.small}>{t(item.subcategory)}</Text>
                    {votes.total > 0 && (
                      <View style={[styles.voteBadge, { backgroundColor: votes.percent >= 50 ? color.buyBg : color.skipBg }]}>
                        <Text style={[styles.voteBadgeText, { color: votes.percent >= 50 ? color.buy : color.skip }]}>
                          {msg('%{0} Al · {1} oy', votes.percent, votes.total)}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
            {row(
              t('Son paylaşılan fiyat'),
              cols.map(({ page }) => ({
                text: page?.price === undefined ? t('Fiyat yok') : priceLabel(page.price),
                highlight: lowestPrice !== undefined && page?.price === lowestPrice,
              })),
            )}
            {row(
              t('Öne çıkan özellikler'),
              cols.map(({ page }) => {
                if (!page) return { text: t('Bilgi yok') };
                const byCriterion = ratingSummaryOf(page).byCriterion;
                const best = Object.entries(byCriterion)
                  .filter(([, stat]) => stat.count > 0)
                  .map(([name, stat]) => ({ name, avg: stat.sum / stat.count }))
                  .sort((a, b) => b.avg - a.avg)
                  .slice(0, 2)
                  .map(r => t(r.name) + ' · ' + scoreLabel(r.avg) + '/10');
                return { text: best.join('\n') || page.specs[0] || t('Henüz özellik bilgisi yok') };
              }),
            )}
            {row(
              t('30 gün sonra'),
              cols.map(({ page }) => {
                const reviews =
                  page?.purchases.flatMap(p => (p.monthReview ? [p.monthReview] : [])).sort((a, b) => b.at - a.at) ?? [];
                if (!reviews.length) return { text: t('Henüz değerlendirme yok') };
                const note = reviews.find(r => r.text)?.text;
                const yes = reviews.filter(r => r.again).length;
                return {
                  text: yes + ' / ' + reviews.length + t(' kişi yine alır') + (note ? '\n“' + note + '”' : ''),
                  highlight: yes > reviews.length / 2,
                };
              }),
            )}
            <View style={[styles.colRow, { paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line }]}>
              {cols.map(({ item }) => (
                <View key={productKey(item)} style={[layout.row, { width }]}>
                  <View style={layout.flex}>
                    <ActionPill icon={BookOpen} title={t('Ürün profili')} onPress={() => nav.open(item)} />
                  </View>
                  <IconButton
                    compact
                    label={msg('{0} modelini çıkar', productTitle(item))}
                    icon={Trash2}
                    disabled={busy}
                    onPress={() => {
                      void perform({ type: 'shortlist', product: item, enabled: false });
                      toast(t('Kısa listeden çıkarıldı.'));
                    }}
                  />
                </View>
              ))}
            </View>
          </SettingsGroup>
        </ScrollView>
      )}
    </View>
  );
}

export function WatchList({ state }: Pick<Props, 'state'>) {
  const nav = useContext(ProductNavigation);
  const [open, setOpen] = useState(true);
  const watches = state.me.watches ?? [];
  if (!watches.length) return null;
  return (
    <SettingsGroup>
      <SettingsRow
        grouped
        icon={BellRing}
        title={t('Fiyat bildirimlerim')}
        badge={String(watches.length)}
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open &&
        watches.map(({ item, threshold }) => (
          <View key={productKey(item)}>
            <SettingsInsetDivider inset={50} />
            <SettingsRow
              grouped
              icon={BookOpen}
              title={productTitle(item)}
              subtitle={t(item.subcategory)}
              badge={priceLabel(threshold)}
              onPress={() => nav.open(item)}
            />
          </View>
        ))}
    </SettingsGroup>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    colRow: { flexDirection: 'row', gap: 10 },
    headerCard: {
      padding: 12,
      borderRadius: 12,
      backgroundColor: color.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
      gap: 5,
    },
    voteBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      marginTop: 2,
    },
    voteBadgeText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
    tableRow: {
      gap: 8,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: color.line,
    },
    rowLabel: {
      fontSize: 12,
      lineHeight: 16,
      letterSpacing: 0.2,
      color: color.muted,
      ...strongFace(color),
    },
    cell: {
      paddingHorizontal: 4,
    },
  });
