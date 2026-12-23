import { t, priceLabel, scoreLabel, msg } from '../../i18n/locale';
import { scoreColors, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BellPlus, BellRing, Columns3, NotebookPen } from 'lucide-react-native';
import { normalize, criteria, mergeRatingSummaries, photoPaths, ratingSummaryOf } from '../../../shared/model';
import type { AppState, Post, RatingSummary } from '../../../shared/model';
import type { Perform } from '../../services/connection';
import { PhotoEditor, PhotoGallery, type PickedPhoto } from '../../components/PhotoField';
import { ActionPill, Button, Chip, Field, SectionTitle, SettingsRow } from '../../components/ui';
import { useToast } from '../../components/Toast';

type Props = { post: Post; state: AppState; perform: Perform; busy: boolean };

export function Follow({ post, state, perform, busy }: Props) {
  const toast = useToast();
  const on = !!state.me.following?.includes(post.id);
  return (
    <ActionPill
      title={on ? t('Takibi bırak') : t('Soruyu takip et')}
      icon={on ? BellRing : BellPlus}
      active={on}
      disabled={busy}
      onPress={() => {
        void perform({ type: 'follow', postId: post.id, enabled: !on });
        toast(t(on ? 'Soru takibi bırakıldı.' : 'Soru takip ediliyor.'));
      }}
    />
  );
}

export function Experience({ post, state, perform, busy }: Props) {
  const { layout } = useTheme();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [remove, setRemove] = useState(false);
  if (!post.decision || post.decision.kind === 'passed') return null;
  const own = post.authorId === state.me.id;
  if (!own && !post.experience) return null;
  const current = photoPaths({ image: post.experienceImage, images: post.experienceImages });
  return (
    <View style={layout.panel}>
      <SectionTitle icon={NotebookPen}>{t('Aldım, kullandım')}</SectionTitle>
      {!!post.experience && <Text style={layout.body}>{post.experience}</Text>}
      {!edit && <PhotoGallery paths={current} />}
      {own &&
        (edit ? (
          <>
            <Field
              label={t('Kullanım deneyimin')}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={1000}
            />
            <PhotoEditor existing={current} photos={photos} onChange={setPhotos} remove={remove} onRemove={setRemove} />
            <Button
              title={t('Deneyimi paylaş')}
              disabled={busy || !draft.trim()}
              onPress={async () => {
                if (
                  await perform({
                    type: 'experience',
                    postId: post.id,
                    text: draft,
                    photos: photos.map(item => item.data),
                    removePhoto: remove,
                  })
                )
                  setEdit(false);
              }}
            />
            <Button kind="secondary" title={t('Vazgeç')} onPress={() => setEdit(false)} />
          </>
        ) : (
          <Button
            kind="secondary"
            title={post.experience ? t('Deneyimi düzenle') : t('Deneyim ekle')}
            onPress={() => {
              setDraft(post.experience || '');
              setPhotos([]);
              setRemove(false);
              setEdit(true);
            }}
          />
        ))}
    </View>
  );
}

export function Compare({ post, state }: Pick<Props, 'post' | 'state'>) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const items = [
    { id: post.id, name: post.product, brand: post.brand, price: post.price },
    ...post.entries.filter(e => e.product).map(e => ({ id: e.id, name: e.product!, brand: e.brand, price: e.price! })),
  ];
  const [first, setFirst] = useState(post.id);
  const [second, setSecond] = useState(items[1]?.id);
  if (items.length < 2) return null;

  const a = items.find(i => i.id === first) ?? items[0];
  const b = items.find(i => i.id === second && i.id !== a.id) ?? items.find(i => i.id !== a.id)!;

  function ratings(name: string, brand?: string): RatingSummary {
    const summaries: RatingSummary[] = [];
    for (const p of state.posts) {
      if (
        normalize(p.brand ?? '') !== normalize(brand ?? '') ||
        p.category !== post.category ||
        p.subcategory !== post.subcategory ||
        normalize(p.product) !== normalize(name)
      ) {
        continue;
      }
      const sum = ratingSummaryOf(p);
      if (sum.count > 0) summaries.push(sum);
    }
    return mergeRatingSummaries(summaries);
  }

  const pair = [a, b];
  const columns = pair.map(i => ratings(i.name, i.brand));
  const priceDiff = Math.abs(a.price - b.price);
  const cheaperIndex = a.price === b.price ? -1 : a.price < b.price ? 0 : 1;

  return (
    <View style={layout.panel}>
      <SettingsRow
        icon={Columns3}
        title={t('Ürünleri karşılaştır')}
        subtitle={msg('{0} model yan yana', items.length)}
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <View style={{ gap: 14 }}>
          {items.length > 2 &&
            pair.map((item, k) => (
              <View key={k} style={{ gap: 6 }}>
                <Text style={layout.small}>{msg('{0}. ürün', k + 1)}</Text>
                <View style={layout.wrap}>
                  {items.map(i => (
                    <Chip
                      key={i.id}
                      compact
                      label={[i.brand, i.name].filter(Boolean).join(' ')}
                      active={i.id === item.id}
                      onPress={() => {
                        if (k === 0) {
                          setFirst(i.id);
                          if (i.id === b.id) setSecond(a.id);
                        } else {
                          setSecond(i.id);
                          if (i.id === a.id) setFirst(b.id);
                        }
                      }}
                    />
                  ))}
                </View>
              </View>
            ))}

          <View style={styles.comparePair}>
            {pair.map((item, k) => {
              const isCheaper = cheaperIndex === k;
              return (
                <View
                  key={item.id}
                  style={[styles.compareCol, isCheaper && { borderColor: color.buyBorder, backgroundColor: color.buyBg }]}
                >
                  <Text numberOfLines={2} style={layout.heading}>
                    {[item.brand, item.name].filter(Boolean).join(' ')}
                  </Text>
                  <Text style={[styles.comparePrice, isCheaper && { color: color.buy }]}>{priceLabel(item.price)}</Text>
                  <Text style={layout.small}>{columns[k].count}{t(' kişi puanladı')}</Text>
                </View>
              );
            })}
          </View>

          {priceDiff > 0 && (
            <View style={styles.diffStrip}>
              <Text style={layout.small}>{t('Fiyat farkı · ')}{priceLabel(priceDiff)}</Text>
            </View>
          )}

          <View style={{ gap: 10 }}>
            {criteria(post.category, post.subcategory).map(label => {
              const avgs = columns.map(summary => {
                const stat = summary.byCriterion[label];
                return stat && stat.count > 0 ? { avg: stat.sum / stat.count, count: stat.count } : null;
              });
              const winner =
                avgs[0] && avgs[1]
                  ? avgs[0].avg > avgs[1].avg
                    ? 0
                    : avgs[1].avg > avgs[0].avg
                      ? 1
                      : -1
                  : -1;
              return (
                <View key={label} style={styles.metricRow}>
                  <Text style={styles.metricTitle}>{t(label)}</Text>
                  <View style={styles.comparePair}>
                    {avgs.map((res, k) => {
                      const tone = res ? scoreColors(res.avg, color) : { fg: color.muted, bg: color.elevated };
                      return (
                        <View
                          key={k}
                          style={[
                            styles.metricCell,
                            winner === k && { borderColor: color.buyBorder },
                          ]}
                        >
                          <View style={layout.between}>
                            <Text style={[styles.metricScore, { color: tone.fg }]}>
                              {res ? `${scoreLabel(res.avg)} / 10` : t('Puan yok')}
                            </Text>
                            {res && <Text style={layout.small}>({res.count})</Text>}
                          </View>
                          <View style={styles.miniTrack}>
                            {res && (
                              <View
                                style={{
                                  height: '100%',
                                  width: `${Math.min(100, res.avg * 10)}%`,
                                  backgroundColor: tone.fg,
                                  borderRadius: 999,
                                }}
                              />
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    comparePair: { flexDirection: 'row', gap: 10 },
    compareCol: {
      flex: 1,
      minWidth: 0,
      padding: 12,
      borderRadius: 14,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
      gap: 4,
    },
    comparePrice: {
      fontSize: 16,
      lineHeight: 21,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    diffStrip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: color.tint,
      alignSelf: 'flex-start',
    },
    metricRow: { gap: 6 },
    metricTitle: { fontSize: 13, lineHeight: 18, color: color.muted, ...strongFace(color) },
    metricCell: {
      flex: 1,
      minWidth: 0,
      padding: 10,
      borderRadius: 12,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
      gap: 6,
    },
    metricScore: {
      fontSize: 13,
      lineHeight: 17,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    miniTrack: {
      height: 5,
      borderRadius: 999,
      backgroundColor: color.scoreTrack,
      overflow: 'hidden',
    },
  });
