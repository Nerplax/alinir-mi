import { useMemo, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Link2,
  MessageCircle,
  Scale,
  Send,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Timer,
  Trash2,
  Users,
  WandSparkles,
} from 'lucide-react-native';
import {
  ageGroups,
  consultationHours,
  consultationIsOver,
  genders,
  photoLimit,
  photoPaths,
  productTitle,
  ratingSummaryOf,
  validPrice,
  voteTotals,
} from '../../../shared/model';
import type { Post, ProductRef } from '../../../shared/model';
import { suggestedModels, type ModelPage } from '../../../shared/products';
import { suggestCategoriesForText } from '../../../shared/categorySuggest';
import { validSeenOn } from '../../../shared/priceFreshness';
import type { FetchLinkPreview, Perform } from '../../services/connection';
import { editablePrice, msg, parsePrice, t } from '../../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { Choices } from '../../components/ChoiceGroup';
import { PhotoField, PhotoGallery } from '../../components/PhotoField';
import {
  Button,
  CategoryIcon,
  Chip,
  Field,
  IconButton,
  Notice,
  SectionHeading,
  SegmentedControl,
  SettingsInsetDivider,
  SettingsRow,
  SurfaceCard,
} from '../../components/ui';
import { BrandField, CatalogPicker } from '../discovery/CatalogPicker';
import { featureHint } from '../discovery/FeatureHints';
import { PriceInfoFields } from './PriceFreshness';
import { useQuestionDraft } from './questionDraft';

const singleStarters = ['Bu fiyata alınır mı?', 'Daha iyi muadili var mı?', 'Kullananlar memnun mu?'] as const;
const duelStarters = ['Hangisini almalıyım?', 'Fiyat farkına değer mi?', 'Uzun ömürlü olan hangisi?'] as const;

function ModelSuggestions({ choices, choose }: { choices: ModelPage[]; choose: (item: ProductRef) => void }) {
  const { color, layout } = useTheme();
  if (!choices.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={layout.small}>{t('Mevcut ürün profilleri')}</Text>
      {choices.map(({ key, item }) => (
        <Pressable
          accessibilityRole="button"
          key={key}
          onPress={() => choose(item)}
          style={({ pressed }) => [
            layout.row,
            {
              padding: 10,
              borderRadius: 12,
              backgroundColor: color.elevated,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: color.line,
              opacity: pressed ? 0.68 : 1,
            },
          ]}
        >
          <CategoryIcon category={item.category} sub={item.subcategory} />
          <View style={layout.flex}>
            <Text style={layout.heading}>{productTitle(item)}</Text>
            <Text style={layout.small}>
              {t(item.category)} › {t(item.subcategory)}
            </Text>
          </View>
          <ChevronRight size={16} color={color.muted} />
        </Pressable>
      ))}
    </View>
  );
}

export function QuestionForm({
  perform,
  busy,
  onCreated,
  onStep,
  existing,
  owner,
  models,
  reconnect,
  fetchLinkPreview,
}: {
  perform: Perform;
  busy: boolean;
  onCreated: (id: string) => void;
  onStep?: () => void;
  existing?: Post;
  owner?: string;
  models?: ReadonlyMap<string, ModelPage>;
  reconnect?: () => void;
  fetchLinkPreview?: FetchLinkPreview;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { draft, ready, status, restored, update, clear, persist } = useQuestionDraft(owner, existing);
  const {
    product,
    brand,
    priceText,
    category,
    subcategory,
    duel,
    secondName,
    secondBrand,
    secondPrice,
    secondSpecs,
    question,
    details,
    specs,
    url,
    image,
    audience,
    filter,
    extras,
    photos,
    secondPhotos,
    submissionId,
    priceInfo,
    secondPriceInfo,
    showConsultation,
  } = draft;

  const [keepPhotos, setKeepPhotos] = useState(() => photoPaths(existing).filter(path => path.startsWith('/')));
  const [keepSecond, setKeepSecond] = useState(() => photoPaths(existing?.contender));
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkNotice, setLinkNotice] = useState('');
  const [linkFilled, setLinkFilled] = useState(false);
  const [moreOpen, setMoreOpen] = useState(() =>
    Boolean(
      existing &&
        (existing.details ||
          existing.brand ||
          existing.contender?.brand ||
          existing.specs ||
          existing.contender?.specs ||
          existing.url ||
          existing.priceInfo?.store ||
          existing.priceInfo?.seenOn ||
          existing.contender?.priceInfo?.store ||
          existing.contender?.priceInfo?.seenOn ||
          existing.audience.age ||
          existing.audience.gender ||
          existing.audience.interest ||
          existing.audience.ownersPreferred),
    ),
  );

  const modelLocked =
    !!existing &&
    !!(
      consultationIsOver(existing) ||
      existing.entries.length ||
      existing.rounds?.length ||
      existing.decision ||
      voteTotals(existing).total > 0 ||
      ratingSummaryOf(existing).count > 0 ||
      Object.keys(existing.ballots ?? {}).length > 0
    );
  const editablePrices = !existing || (duel && !modelLocked);
  const price = parsePrice(priceText);
  const contender = duel
    ? {
        product: secondName.trim(),
        brand: secondBrand,
        price: parsePrice(secondPrice),
        specs: secondSpecs,
        priceInfo: secondPriceInfo,
      }
    : undefined;
  const badDate = [priceInfo, contender?.priceInfo].some(info => info?.seenOn && !validSeenOn(info.seenOn.trim()));
  const productError =
    !product.trim() || !validPrice(price) || !category || !subcategory
      ? 'Ürün adını, fiyatını ve kategorisini ekle.'
      : contender && (!contender.product || !validPrice(contender.price))
        ? 'İkinci ürünün adını ve geçerli fiyatını ekle.'
        : badDate
          ? 'Görülme tarihi geçerli ve bugün veya öncesi olmalı.'
          : '';

  const categoryHints = useMemo(() => {
    if (modelLocked || category || product.trim().length < 3) return [];
    return suggestCategoriesForText(`${brand} ${product}`, 3);
  }, [brand, product, category, modelLocked]);

  const optionalCount =
    Number(!!specs.trim()) +
    Number(duel && !!secondSpecs.trim()) +
    Number(!!priceInfo.store?.trim() || !!priceInfo.seenOn?.trim()) +
    Number(duel && (!!secondPriceInfo.store?.trim() || !!secondPriceInfo.seenOn?.trim())) +
    Number(!!url.trim()) +
    Number(!!image.trim());

  const hasAudienceFilter = Boolean(audience.age || audience.gender || audience.interest || audience.ownersPreferred);
  const totalOptionalCount =
    Number(!!details.trim()) +
    Number(!!brand.trim()) +
    Number(duel && !!secondBrand.trim()) +
    optionalCount +
    Number(hasAudienceFilter) +
    Number(!!draft.consultationHours);

  async function fillFromLink() {
    if (!fetchLinkPreview || linkBusy) return;
    const raw = (linkInput || url).trim();
    if (!raw) {
      setLinkNotice('Önce bir ürün bağlantısı yapıştır.');
      return;
    }
    setLinkBusy(true);
    setLinkNotice('');
    setLinkFilled(false);
    try {
      const preview = await fetchLinkPreview(raw);
      if (preview.blocked) {
        update({
          url: preview.url,
          ...(preview.store || preview.seenOn
            ? { priceInfo: { store: preview.store ?? priceInfo.store, seenOn: preview.seenOn ?? priceInfo.seenOn } }
            : {}),
        });
        setLinkInput(preview.url);
        setLinkNotice(
          msg(
            '{0} otomatik okumayı engelliyor. Bağlantın ve mağaza bilgisi kaydedildi; ürün adı ile fiyatı elle girebilirsin.',
            preview.store ?? t('Bu mağaza'),
          ),
        );
        Keyboard.dismiss();
        return;
      }
      const inferred = suggestCategoriesForText(`${preview.brand ?? ''} ${preview.product}`, 1)[0];
      const patch: Partial<typeof draft> = {
        url: preview.url,
        ...(preview.product ? { product: preview.product } : {}),
        ...(preview.brand ? { brand: preview.brand } : inferred?.brand && !brand ? { brand: inferred.brand } : {}),
        ...(preview.price !== undefined && editablePrices ? { priceText: editablePrice(preview.price) } : {}),
        ...(preview.store || preview.seenOn
          ? { priceInfo: { store: preview.store ?? priceInfo.store, seenOn: preview.seenOn ?? priceInfo.seenOn } }
          : {}),
        ...(preview.specs && !specs.trim() ? { specs: preview.specs } : {}),
        ...(preview.image && !photos.length && !keepPhotos.length ? { image: preview.image } : {}),
        ...(!category && inferred ? { category: inferred.category, subcategory: inferred.subcategory } : {}),
      };
      update(patch);
      setLinkInput(preview.url);
      setLinkFilled(true);
      Keyboard.dismiss();
    } catch (err) {
      setLinkNotice(err instanceof Error ? err.message : 'Ürün sayfası okunamadı. Bilgileri elle girebilirsin.');
    } finally {
      setLinkBusy(false);
    }
  }

  async function submit() {
    if (submitting || busy || reconnect) return;
    if (productError || !category) {
      setError(productError);
      return;
    }
    const firstTitle = productTitle({ product, brand }).trim();
    const fallbackTitle = contender
      ? msg('{0} mi {1} mi?', firstTitle, productTitle(contender).trim()).slice(0, 120)
      : msg('{0} alınır mı?', firstTitle).slice(0, 120);
    const title = question.trim() || fallbackTitle;
    if (!title) {
      setError('Sorunu yaz.');
      return;
    }
    setError('');
    const input = {
      product,
      category,
      subcategory,
      price,
      priceInfo,
      question: title,
      details,
      specs,
      url,
      contender,
      brand,
      audience,
      ...(draft.consultationHours && { consultationHours: draft.consultationHours }),
      photos: photos.map(item => item.data),
      contenderPhotos: duel ? secondPhotos.map(item => item.data) : undefined,
      image: photos.length || keepPhotos.length ? undefined : image,
      ...(existing && { keepPhotos, keepContenderPhotos: keepSecond }),
    };
    setSubmitting(true);
    try {
      const key = submissionId || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      if (owner) {
        if (!submissionId) update({ submissionId: key });
        await persist();
      }
      const reply = await perform(
        existing
          ? { type: 'editQuestion', postId: existing.id, question: input }
          : { type: 'question', question: input, ...(owner && { submissionId: key }) },
      );
      if (reply?.createdId) {
        if (owner) await clear();
        onCreated(reply.createdId);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready) {
    return (
      <Text accessibilityRole="header" style={layout.title}>
        {t('Topluluğa sor')}
      </Text>
    );
  }

  const firstMatches =
    !modelLocked && models
      ? suggestedModels(models.values(), product, category ? { category, subcategory, product, brand } : undefined)
      : [];
  const secondMatches =
    duel && !modelLocked && models && category
      ? suggestedModels(models.values(), secondName, { category, subcategory, product: secondName, brand: secondBrand }, category, subcategory)
      : [];

  const starters = duel ? duelStarters : singleStarters;
  const canAutoFill = !existing && !reconnect && !!fetchLinkPreview;

  return (
    <View style={layout.stack}>
      <View style={layout.between}>
        <Text accessibilityRole="header" style={[layout.title, layout.flex]}>
          {t(existing ? 'Soruyu düzenle' : 'Topluluğa sor')}
        </Text>
        {owner && status === 'saved' && (
          <View style={layout.row}>
            <Text style={layout.small}>{t(confirmDiscard ? 'Tekrar dokun' : restored ? 'Taslak yüklendi' : 'Taslak')}</Text>
            <IconButton
              compact
              icon={Trash2}
              label={t(confirmDiscard ? 'Taslağı sil' : 'Taslağı temizle')}
              disabled={submitting || busy}
              onPress={() => {
                if (!confirmDiscard) {
                  setConfirmDiscard(true);
                  return;
                }
                setConfirmDiscard(false);
                setError('');
                void clear();
                onStep?.();
              }}
            />
          </View>
        )}
      </View>

      {reconnect && (
        <SurfaceCard tone="soft" style={{ gap: 10 }}>
          <Text style={layout.small}>{t('Çevrimdışısın. Taslağı düzenleyebilirsin, paylaşmak için yeniden bağlan.')}</Text>
          <Button kind="secondary" title={t('Tekrar dene')} disabled={busy} onPress={() => void persist().then(reconnect)} />
        </SurfaceCard>
      )}
      {status === 'failed' && <Notice message="Taslak bu cihaza kaydedilemedi." />}

      {!existing && (
        <SegmentedControl
          label={t('İlan türü')}
          value={duel ? 'duel' : 'single'}
          onChange={value => update({ duel: value === 'duel', step: 'product' })}
          items={[
            { value: 'single', label: t('Tek ürün'), icon: Scale },
            { value: 'duel', label: t('İkisi arasında kaldım'), icon: ArrowLeftRight },
          ]}
        />
      )}

      <SurfaceCard>
        {(duel || canAutoFill) && (
          <View style={layout.between}>
            {duel ? (
              <View style={[styles.sidePill, { backgroundColor: color.firstBg, borderColor: color.firstBorder }]}>
                <Text style={[styles.sidePillText, { color: color.first }]}>{t('1. ürün')}</Text>
              </View>
            ) : (
              <SectionHeading>{t('Ürün')}</SectionHeading>
            )}
            {canAutoFill && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: linkOpen }}
                onPress={() => {
                  setLinkOpen(open => !open);
                  setLinkNotice('');
                }}
                style={({ pressed }) => [
                  styles.linkPill,
                  (linkOpen || linkFilled) && {
                    backgroundColor: linkFilled ? color.scoreHighBg : color.primarySoft,
                    borderColor: linkFilled ? color.buyBorder : color.primary,
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <WandSparkles size={13} color={linkFilled ? color.scoreHigh : color.primary} strokeWidth={2.1} />
                <Text style={[styles.linkPillText, { color: linkFilled ? color.scoreHigh : color.primary }]}>
                  {t(linkFilled ? 'Dolduruldu' : 'Link yapıştır')}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {canAutoFill && linkOpen && (
          <View style={styles.linkDrawer}>
            <Field
              icon={Link2}
              label={t('Ürün sayfası bağlantısı')}
              placeholder="https://..."
              value={linkInput || url}
              onChangeText={value => {
                setLinkInput(value);
                setLinkFilled(false);
                setLinkNotice('');
              }}
              maxLength={600}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Button
              kind="secondary"
              icon={Sparkles}
              title={linkBusy ? t('Bilgiler getiriliyor…') : t('Bilgileri linkten getir')}
              disabled={linkBusy || busy}
              onPress={() => void fillFromLink()}
            />
            {!!linkNotice && <Notice message={linkNotice} dismiss={() => setLinkNotice('')} />}
            {linkFilled && (
              <Text style={[layout.small, { color: color.scoreHigh }]}>
                {t('Linkten dolduruldu. Eksik veya hatalı alanları düzenleyebilirsin.')}
              </Text>
            )}
          </View>
        )}

        <Field
          label={t('Marka ve model')}
          placeholder={t('Örn. Sony WH-1000XM5')}
          editable={!modelLocked}
          value={product}
          onChangeText={value => update({ product: value })}
          maxLength={80}
        />

        <ModelSuggestions
          choices={firstMatches}
          choose={item => {
            Keyboard.dismiss();
            update({
              product: item.product,
              brand: item.brand ?? '',
              category: item.category,
              subcategory: item.subcategory,
              ...(item.category !== category || item.subcategory !== subcategory ? { secondBrand: '' } : {}),
            });
          }}
        />

        {!!categoryHints.length && (
          <View style={{ gap: 6 }}>
            <View style={layout.row}>
              <Sparkles size={13} color={color.primary} />
              <Text style={layout.small}>{t('Önerilen kategori')}</Text>
            </View>
            <View style={layout.wrap}>
              {categoryHints.map(hint => (
                <Chip
                  key={`${hint.category}-${hint.subcategory}`}
                  compact
                  label={`${t(hint.category)} › ${t(hint.subcategory)}`}
                  onPress={() => {
                    Keyboard.dismiss();
                    update({
                      category: hint.category,
                      subcategory: hint.subcategory,
                      ...(!brand.trim() && hint.brand ? { brand: hint.brand } : {}),
                    });
                  }}
                >
                  <CategoryIcon category={hint.category} sub={hint.subcategory} size={14} />
                </Chip>
              ))}
            </View>
          </View>
        )}

        {editablePrices && (
          <Field
            icon={Tag}
            label={t('Fiyat (TL)')}
            placeholder={t('Örn. 4.299')}
            value={priceText}
            onChangeText={value => update({ priceText: value })}
            maxLength={15}
            keyboardType="decimal-pad"
          />
        )}

        {!modelLocked && (
          <CatalogPicker
            category={category}
            sub={subcategory}
            onSelect={(c, s) => update({ category: c, subcategory: s, brand: '', secondBrand: '' })}
          />
        )}

        {!!keepPhotos.length && (
          <PhotoGallery
            paths={keepPhotos}
            height={140}
            caption={index => (
              <Button
                kind="secondary"
                title={t('Mevcut fotoğrafı kaldır')}
                onPress={() => setKeepPhotos(current => current.filter((_, i) => i !== index))}
              />
            )}
          />
        )}
        <PhotoField photos={photos} onChange={value => update({ photos: value })} limit={photoLimit - keepPhotos.length} />
      </SurfaceCard>

      {duel && (
        <SurfaceCard>
          <View style={layout.between}>
            <SectionHeading>{t('İkinci ürün')}</SectionHeading>
            <View style={[styles.sidePill, { backgroundColor: color.secondBg, borderColor: color.secondBorder }]}>
              <Text style={[styles.sidePillText, { color: color.second }]}>{t('2. ürün')}</Text>
            </View>
          </View>
          <Field
            label={t('Marka ve model')}
            placeholder={t('Örn. Bose QuietComfort Ultra')}
            editable={!modelLocked}
            value={secondName}
            onChangeText={value => update({ secondName: value })}
            maxLength={80}
          />
          <ModelSuggestions
            choices={secondMatches}
            choose={item => {
              Keyboard.dismiss();
              update({ secondName: item.product, secondBrand: item.brand ?? '' });
            }}
          />
          {editablePrices && (
            <Field
              icon={Tag}
              label={t('İkinci fiyat (TL)')}
              placeholder={t('Örn. 5.199')}
              value={secondPrice}
              onChangeText={value => update({ secondPrice: value })}
              maxLength={15}
              keyboardType="decimal-pad"
            />
          )}
          {!!keepSecond.length && (
            <PhotoGallery
              paths={keepSecond}
              height={140}
              caption={index => (
                <Button
                  kind="secondary"
                  title={t('Mevcut fotoğrafı kaldır')}
                  onPress={() => setKeepSecond(current => current.filter((_, i) => i !== index))}
                />
              )}
            />
          )}
          <PhotoField
            photos={secondPhotos}
            onChange={value => update({ secondPhotos: value })}
            limit={photoLimit - keepSecond.length}
          />
        </SurfaceCard>
      )}

      <SurfaceCard>
        <Field
          icon={MessageCircle}
          label={t('Ne sormak istiyorsun?')}
          optional
          placeholder={t(duel ? 'Örn. Uçuş ve günlük kullanım için hangisi alınır?' : 'Örn. Bu fiyata alınır mı?')}
          value={question}
          onChangeText={value => update({ question: value })}
          maxLength={120}
        />
        {!question.trim() && (
          <>
            <View style={[layout.wrap, { gap: 6 }]}>
              {starters.map(starter => (
                <Pressable
                  key={starter}
                  accessibilityRole="button"
                  onPress={() => update({ question: t(starter) })}
                  style={({ pressed }) => [styles.starterPill, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.starterText}>{t(starter)}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={layout.small}>{t('Boş bırakırsan otomatik soru başlığı oluşturulur.')}</Text>
          </>
        )}
      </SurfaceCard>

      <SurfaceCard flush tone="soft">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
          onPress={() => setMoreOpen(open => !open)}
          style={({ pressed }) => [styles.moreToggle, pressed && { opacity: 0.75 }]}
        >
          <View style={styles.moreIcon}>
            <SlidersHorizontal size={16} color={color.primary} strokeWidth={2} />
          </View>
          <View style={[layout.flex, { minWidth: 0, gap: 1 }]}>
            <Text style={styles.moreTitle}>{t('Daha fazla detay ekle')}</Text>
            <Text numberOfLines={1} style={layout.small}>
              {t('İsteğe bağlı · not, marka, özellikler, süre')}
            </Text>
          </View>
          {totalOptionalCount > 0 && (
            <View style={styles.moreBadge}>
              <Text style={styles.moreBadgeText}>{totalOptionalCount}</Text>
            </View>
          )}
          <ChevronRight
            size={17}
            color={color.muted}
            strokeWidth={2}
            style={{ transform: [{ rotate: moreOpen ? '90deg' : '0deg' }] }}
          />
        </Pressable>

        {moreOpen && (
          <View style={styles.moreBody}>
            <SettingsInsetDivider inset={0} />
            <View style={{ padding: 14, gap: 12 }}>
              <Field
                label={t('Kullanım amacı veya not')}
                optional
                placeholder={t('Bütçen, kullanım şeklin veya önceliklerin...')}
                value={details}
                onChangeText={value => update({ details: value })}
                maxLength={1000}
                multiline
                style={{ minHeight: 74 }}
              />

              {!modelLocked && category && subcategory && (
                <BrandField
                  key={category + subcategory}
                  category={category}
                  sub={subcategory}
                  value={brand}
                  onChange={value => update({ brand: value })}
                />
              )}

              {duel && !modelLocked && category && subcategory && (
                <View style={{ gap: 6 }}>
                  <Text style={layout.small}>{t('Marka (2. ürün)')}</Text>
                  <BrandField
                    key={`second-${category}-${subcategory}`}
                    category={category}
                    sub={subcategory}
                    value={secondBrand}
                    onChange={value => update({ secondBrand: value })}
                  />
                </View>
              )}
            </View>

            <SettingsInsetDivider inset={14} />
            <SettingsRow
              grouped
              icon={Shapes}
              title={t('Özellikler ve fiyat bilgisi')}
              badge={optionalCount > 0 ? String(optionalCount) : undefined}
              expanded={extras}
              onPress={() => update({ extras: !extras })}
            />
            {extras && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
                <SettingsInsetDivider inset={0} />
                <PriceInfoFields value={priceInfo} onChange={value => update({ priceInfo: value })} />
                {duel && <PriceInfoFields value={secondPriceInfo} onChange={value => update({ secondPriceInfo: value })} />}
                <Field
                  icon={Shapes}
                  label={t('Ürün özellikleri')}
                  placeholder={featureHint(category, subcategory)}
                  value={specs}
                  onChangeText={value => update({ specs: value })}
                  maxLength={500}
                  multiline
                />
                {duel && (
                  <Field
                    icon={Shapes}
                    label={t('İkinci ürünün özellikleri')}
                    placeholder={featureHint(category, subcategory)}
                    value={secondSpecs}
                    onChangeText={value => update({ secondSpecs: value })}
                    maxLength={500}
                    multiline
                  />
                )}
                <Field
                  icon={Link2}
                  label={t('Ürün bağlantısı')}
                  placeholder="https://"
                  value={url}
                  onChangeText={value => update({ url: value })}
                  maxLength={600}
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {!photos.length && !keepPhotos.length && (
                  <Field
                    label={t('Fotoğraf bağlantısı')}
                    placeholder="https://"
                    value={image}
                    onChangeText={value => update({ image: value })}
                    maxLength={600}
                    keyboardType="url"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                )}
              </View>
            )}

            <SettingsInsetDivider inset={14} />
            <SettingsRow
              grouped
              icon={Users}
              title={t('Kimler yanıtlayabilir?')}
              value={hasAudienceFilter ? t('Filtre açık') : t('Herkes')}
              expanded={filter}
              onPress={() => update({ filter: !filter })}
            />
            {filter && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
                <SettingsInsetDivider inset={0} />
                <Choices
                  label={t('Cinsiyet')}
                  values={genders}
                  clearLabel={t('Herkes')}
                  value={audience.gender}
                  onSelect={gender => update({ audience: { ...audience, gender } })}
                />
                <Choices
                  label={t('Yaş aralığı')}
                  values={ageGroups}
                  clearLabel={t('Tümü')}
                  value={audience.age}
                  onSelect={age => update({ audience: { ...audience, age } })}
                />
                <CatalogPicker
                  filter
                  category={audience.interest}
                  sub=""
                  onSelect={interest => update({ audience: { ...audience, interest } })}
                />
                <View style={layout.between}>
                  <Text style={[layout.body, layout.flex]}>{t('Ürünü kullananların yorumlarını öne çıkar')}</Text>
                  <Switch
                    accessibilityLabel={t('Kullanıcı deneyimini öne çıkar')}
                    value={!!audience.ownersPreferred}
                    onValueChange={ownersPreferred => update({ audience: { ...audience, ownersPreferred } })}
                    trackColor={{ true: color.primary }}
                  />
                </View>
              </View>
            )}

            {!existing && (
              <>
                <SettingsInsetDivider inset={14} />
                <SettingsRow
                  grouped
                  icon={Timer}
                  title={t('Süreli danışma')}
                  value={draft.consultationHours ? msg('{0} saat', draft.consultationHours) : t('Süresiz')}
                  expanded={showConsultation}
                  onPress={() => update({ showConsultation: !showConsultation })}
                />
                {showConsultation && (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
                    <SettingsInsetDivider inset={0} />
                    <View style={layout.wrap}>
                      <Chip
                        compact
                        label={t('Süresiz')}
                        active={!draft.consultationHours}
                        onPress={() => update({ consultationHours: undefined })}
                      />
                      {consultationHours.map(hours => (
                        <Chip
                          key={hours}
                          compact
                          label={msg('{0} saat', hours)}
                          active={draft.consultationHours === hours}
                          onPress={() => update({ consultationHours: hours })}
                        />
                      ))}
                    </View>
                    <Text style={layout.small}>{t('Süre dolunca oylar kapanır ve sonuç bildirimlerine gelir.')}</Text>
                  </View>
                )}
              </>
            )}
          </View>
        )}
      </SurfaceCard>

      {!!error && <Notice message={error} dismiss={() => setError('')} />}
      {!error && !!productError && <Text style={[layout.small, { textAlign: 'center' }]}>{t(productError)}</Text>}
      <Button
        title={busy || submitting ? t('Kaydediliyor…') : t(existing ? 'Değişiklikleri kaydet' : 'Soruyu paylaş')}
        icon={existing ? Check : Send}
        onPress={() => void submit()}
        disabled={busy || submitting || !!reconnect}
      />
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    sidePill: {
      paddingHorizontal: 9,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
    },
    sidePillText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
    linkPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 34,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: color.primarySoft,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    linkPillText: {
      fontSize: 12,
      lineHeight: 16,
      ...strongFace(color),
    },
    linkDrawer: {
      padding: 12,
      borderRadius: 14,
      backgroundColor: color.elevated,
      gap: 10,
    },
    starterPill: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: color.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
    },
    starterText: {
      fontSize: 12.5,
      lineHeight: 16,
      color: color.ink,
      ...strongFace(color, '600'),
    },
    moreToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    moreIcon: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: color.paper,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    moreTitle: {
      fontSize: 14.5,
      lineHeight: 19,
      color: color.ink,
      ...strongFace(color, '600'),
    },
    moreBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: color.primarySoft,
    },
    moreBadgeText: {
      fontSize: 12,
      color: color.primary,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    moreBody: {
      backgroundColor: color.paper,
    },
  });
