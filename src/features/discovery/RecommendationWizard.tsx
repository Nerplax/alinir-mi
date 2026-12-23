import { useContext, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Columns3, Search, SlidersHorizontal, Tag, WandSparkles } from 'lucide-react-native';
import type { Category, SearchFilters } from '../../../shared/model';
import { validPrice } from '../../../shared/model';
import { featureChoices, filteredModels, sortOptions, type ModelOrder } from '../../../shared/recommendations';
import type { FetchSearch } from '../../services/connection';
import { editablePrice, msg, parseBudget, parsePrice, priceLabel, t } from '../../i18n/locale';
import { useTheme } from '../../design/theme';
import {
  ActionPill,
  Button,
  Chip,
  Empty,
  Field,
  Loading,
  Notice,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
} from '../../components/ui';
import { ModelResult } from '../products/ProductPages';
import { ProductNavigation } from '../products/ProductNavigation';
import { CatalogPicker } from './CatalogPicker';
import { FollowSearch, type SearchFollowProps } from './SearchFollows';

export function RecommendationWizard({
  initialQuery = '',
  count,
  onStep,
  fetchSearch,
  ...followProps
}: SearchFollowProps & {
  initialQuery?: string;
  count: number;
  onStep: () => void;
  fetchSearch?: FetchSearch;
}) {
  const nav = useContext(ProductNavigation);
  const { layout, color } = useTheme();
  const initial = parseBudget(initialQuery);
  const [budget, setBudget] = useState(initial ? editablePrice(initial.max) : '');
  const [request, setRequest] = useState(initial?.term ?? '');
  const [category, setCategory] = useState<Category>();
  const [sub, setSub] = useState('');
  const [features, setFeatures] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<SearchFilters & { budget: number }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [allFeatures, setAllFeatures] = useState(false);
  const [limit, setLimit] = useState(8);
  const [extra, setExtra] = useState(false);
  const [floor, setFloor] = useState('');
  const [brand, setBrand] = useState('');
  const [minScore, setMinScore] = useState<number>();
  const [withPhotos, setWithPhotos] = useState(false);
  const [order, setOrder] = useState<ModelOrder>('Önerilen');
  const [sorting, setSorting] = useState(false);

  // Hydrate available feature choices from the full server catalog when picking a category.
  useEffect(() => {
    if (!fetchSearch || !category || submitted) return;
    const controller = new AbortController();
    void fetchSearch({ category, sub: sub || undefined, limit: 40 }, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [fetchSearch, category, sub, submitted]);

  // Query server /search for full budget/feature matches beyond local feed page.
  useEffect(() => {
    if (!fetchSearch || !submitted) return;
    const controller = new AbortController();
    setLoading(true);
    void fetchSearch(
      {
        request: submitted.request || undefined,
        category: submitted.category,
        sub: submitted.sub || undefined,
        brand: submitted.brand || undefined,
        minPrice: submitted.minPrice,
        budget: submitted.budget,
        minScore: submitted.minScore,
        withPhotos: submitted.withPhotos || undefined,
        features: submitted.features,
        order,
        limit: 50,
      },
      controller.signal,
    )
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchSearch, submitted, order]);

  const choices = useMemo(() => featureChoices(nav.models.values(), category, sub), [nav.models, category, sub]);
  const matches = useMemo(
    () => (submitted ? filteredModels(nav.models.values(), submitted, order) : []),
    [nav.models, submitted, order],
  );
  const extraCount = Number(!!floor.trim()) + Number(!!brand.trim()) + Number(!!minScore) + Number(withPhotos);

  function submit() {
    const parsed = parseBudget(request);
    const max = budget.trim() ? parsePrice(budget) : parsed?.max;
    if (max === undefined || !validPrice(max)) {
      setError('Önerebileceğim ürünler için geçerli bir üst bütçe gir.');
      return;
    }
    if (parsed && budget.trim() && parsed.max !== max) {
      setError('Yazdığın iki bütçe farklı. Kullanmak istediğin üst tutarı belirt.');
      return;
    }
    const min = floor.trim() ? parsePrice(floor) : undefined;
    if (min !== undefined && (!validPrice(min) || min > max)) {
      setError('Geçerli bir fiyat aralığı gir. En düşük tutar üst sınırı aşamaz.');
      return;
    }
    setError('');
    setLimit(8);
    setSorting(false);
    onStep();
    setSubmitted({
      budget: max,
      minPrice: min,
      category,
      sub,
      brand: brand.trim(),
      request: parsed?.term ?? request.trim(),
      features,
      minScore,
      withPhotos,
    });
  }

  return (
    <View style={layout.stack}>
      <View style={[layout.between, { flexWrap: 'wrap', gap: 8 }]}>
        <View style={[layout.flex, { minWidth: 160, gap: 2 }]}>
          <View style={layout.row}>
            <WandSparkles size={19} color={color.second} strokeWidth={2} />
            <Text accessibilityRole="header" style={layout.section}>
              {t('Bütçeme göre bul')}
            </Text>
          </View>
          <Text style={layout.small}>{t('Bütçene ve aradığın özelliklere göre topluluk önerileri')}</Text>
        </View>
        <ActionPill
          icon={Columns3}
          tone="gold"
          title={msg('Kısa listem ({0}/3)', count)}
          onPress={nav.openShortlist}
        />
      </View>

      {!submitted ? (
        <View style={layout.stack}>
          <SettingsGroup style={{ padding: 14, gap: 12 }}>
            <Field
              icon={Tag}
              label={t('Üst bütçem (TL)')}
              placeholder={t('Örn. 5.000')}
              value={budget}
              onChangeText={setBudget}
              maxLength={15}
              keyboardType="decimal-pad"
            />
            <CatalogPicker
              filter
              category={category}
              sub={sub}
              onSelect={(c, s) => {
                setCategory(c);
                setSub(s);
                setFeatures([]);
                setAllFeatures(false);
              }}
            />
            <Field
              label={t('Nasıl bir ürün istiyorsun?')}
              optional
              multiline
              placeholder={t('Örn. Kablosuz, kulak üstü bir kulaklık istiyorum')}
              value={request}
              onChangeText={setRequest}
              maxLength={300}
              style={{ minHeight: 74 }}
            />
            {!!category && choices.length > 0 && (
              <View style={{ gap: 8 }}>
                <SettingsInsetDivider inset={0} />
                <Text style={layout.heading}>{t('Kayıtlı ürün özellikleri')}</Text>
                <View style={layout.wrap}>
                  {choices.slice(0, allFeatures ? choices.length : 6).map(f => (
                    <Chip
                      key={f}
                      compact
                      label={f}
                      active={features.includes(f)}
                      onPress={() => setFeatures(old => (old.includes(f) ? old.filter(v => v !== f) : [...old, f]))}
                    />
                  ))}
                </View>
                {choices.length > 6 && (
                  <Chip
                    compact
                    label={allFeatures ? t('Daha az özellik') : t('Daha fazla özellik')}
                    onPress={() => setAllFeatures(!allFeatures)}
                  />
                )}
              </View>
            )}
          </SettingsGroup>

          <SettingsGroup>
            <SettingsRow
              grouped
              icon={SlidersHorizontal}
              title={t('Ek filtreler')}
              badge={extraCount > 0 ? String(extraCount) : undefined}
              expanded={extra}
              onPress={() => setExtra(!extra)}
            />
            {extra && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
                <SettingsInsetDivider inset={0} />
                <Field
                  label={t('En düşük fiyat (TL)')}
                  keyboardType="decimal-pad"
                  value={floor}
                  onChangeText={setFloor}
                  maxLength={15}
                />
                <Field label={t('Marka')} value={brand} onChangeText={setBrand} maxLength={80} />
                <View style={layout.wrap}>
                  <Chip compact label={t('Fotoğraflı')} active={withPhotos} onPress={() => setWithPhotos(!withPhotos)} />
                  {[7, 8, 9].map(score => (
                    <Chip
                      key={score}
                      compact
                      label={score + t('/10 ve üzeri')}
                      active={minScore === score}
                      onPress={() => setMinScore(minScore === score ? undefined : score)}
                    />
                  ))}
                </View>
              </View>
            )}
          </SettingsGroup>

          {!!error && <Notice message={error} dismiss={() => setError('')} />}
          <Button title={t('Önerileri göster')} icon={Search} onPress={submit} />
        </View>
      ) : (
        <View style={layout.stack}>
          <SettingsGroup style={{ padding: 14, gap: 10 }}>
            <View style={layout.between}>
              <View style={[layout.flex, { gap: 3 }]}>
                <Text style={layout.heading}>
                  {priceLabel(submitted.budget)}
                  {t(' ve altı · ')}
                  {t(submitted.sub || submitted.category || 'Tüm kategoriler')}
                </Text>
                {!!submitted.request && <Text style={layout.small}>{submitted.request}</Text>}
                {!!features.length && <Text style={layout.small}>{features.join(' · ')}</Text>}
              </View>
              <ActionPill
                icon={SlidersHorizontal}
                title={t('Düzenle')}
                onPress={() => {
                  setSubmitted(undefined);
                  onStep();
                }}
              />
            </View>
          </SettingsGroup>

          <FollowSearch {...followProps} filters={submitted} />

          <View style={layout.between}>
            <Text accessibilityRole="header" style={layout.heading}>
              {matches.length ? t('Uygun ürünler (') + matches.length + ')' : t('Sonuç yok')}
            </Text>
            <Chip compact label={t('Sırala · ') + t(order)} active={sorting} onPress={() => setSorting(!sorting)} />
          </View>
          {sorting && (
            <View style={layout.wrap}>
              {sortOptions.map(next => (
                <Chip
                  compact
                  key={next}
                  label={t(next)}
                  active={order === next}
                  onPress={() => {
                    setOrder(next);
                    setLimit(8);
                    setSorting(false);
                  }}
                />
              ))}
            </View>
          )}
          {matches.slice(0, limit).map(page => (
            <ModelResult key={page.key} page={page} features={page.specs.join(' · ')} />
          ))}
          {!matches.length &&
            (loading ? <Loading /> : <Empty icon={WandSparkles} message={t('Filtrelerine uygun ürün bulunamadı.')} />)}
          {matches.length > limit && (
            <Button title={t('Daha fazla ürün')} kind="secondary" onPress={() => setLimit(limit + 8)} />
          )}
        </View>
      )}
    </View>
  );
}
