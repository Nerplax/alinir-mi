import { msg, priceLabel, t } from '../../i18n/locale';
import { useContext, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Boxes, Check, ChevronRight, PackagePlus, Plus, Trash2 } from 'lucide-react-native';
import { productKey, productTitle, productsOf } from '../../../shared/model';
import { questionsForOwners } from '../../../shared/community';
import type { AppState, Category, Post } from '../../../shared/model';
import type { Perform } from '../../services/connection';
import { ProductNavigation } from './ProductNavigation';
import { PhotoField, type PickedPhoto } from '../../components/PhotoField';
import { BrandField, CatalogPicker } from '../discovery/CatalogPicker';
import {
  ActionPill,
  Button,
  CategoryIcon,
  Empty,
  Field,
  IconButton,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
  SettingsSectionLabel,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useTheme } from '../../design/theme';

type Props = { state: AppState; busy: boolean; perform: Perform };

export function OwnButtons({ post, state, busy, perform }: Props & { post: Post }) {
  const toast = useToast();
  return (
    <>
      {productsOf(post).map(item => {
        const key = productKey(item);
        const owned = state.me.owned?.some(p => productKey(p) === key);
        const label = t(owned ? 'Kullanıyorum' : 'Bende de var');
        return (
          <ActionPill
            key={key}
            title={post.contender ? productTitle(item) + ' · ' + label : label}
            icon={owned ? Check : PackagePlus}
            active={owned}
            tone="emerald"
            disabled={busy}
            onPress={async () => {
              if (await perform({ type: 'owned', product: item, enabled: !owned })) {
                toast(t(owned ? 'Ürünlerimden çıkarıldı.' : 'Kullandığım ürünlere eklendi.'));
              }
            }}
          />
        );
      })}
    </>
  );
}

export function OwnedProducts({
  state,
  busy,
  perform,
  onOpen,
  standalone = false,
}: Props & { onOpen: (id: string) => void; standalone?: boolean }) {
  const { layout, color } = useTheme();
  const nav = useContext(ProductNavigation);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState<Category>();
  const [sub, setSub] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const owned = state.me.owned ?? [];
  const questions = open || standalone ? questionsForOwners(state) : [];

  async function add() {
    if (!category || !sub || !name.trim()) return;
    if (
      await perform({
        type: 'owned',
        enabled: true,
        photos: photos.map(item => item.data),
        product: { category, subcategory: sub, product: name.trim(), brand },
      })
    ) {
      setPhotos([]);
      setName('');
      setCategory(undefined);
      setSub('');
      setBrand('');
      setAdding(false);
      toast(t('Kullandığım ürünlere eklendi.'));
    }
  }

  return (
    <View style={layout.stack}>
      {!standalone && (
        <SettingsGroup>
          <SettingsRow
            grouped
            icon={Boxes}
            title={t('Kullandığım ürünler')}
            badge={String(owned.length)}
            expanded={open}
            onPress={() => setOpen(!open)}
          />
        </SettingsGroup>
      )}
      {(open || standalone) && (
        <>
          <View style={[layout.between, { paddingHorizontal: 2 }]}>
            <View style={layout.row}>
              <Boxes size={19} color={color.buy} strokeWidth={2} />
              <Text accessibilityRole="header" style={layout.section}>
                {t('Kullandığım ürünler')}
              </Text>
            </View>
            <ActionPill
              icon={Plus}
              tone="emerald"
              active={adding}
              title={adding ? t('Eklemeyi kapat') : t('Ürün ekle')}
              onPress={() => setAdding(!adding)}
            />
          </View>

          {adding && (
            <SettingsGroup style={{ padding: 14, gap: 12 }}>
              <CatalogPicker
                category={category}
                sub={sub}
                onSelect={(c, s) => {
                  setCategory(c);
                  setSub(s);
                  setBrand('');
                }}
              />
              <Field label={t('Kullandığın ürünün modeli')} value={name} onChangeText={setName} maxLength={80} />
              {category && sub && <BrandField key={category + sub} category={category} sub={sub} value={brand} onChange={setBrand} />}
              <PhotoField photos={photos} onChange={setPhotos} />
              <Button title={t('Ürünlerime ekle')} disabled={busy || !sub || !name.trim()} onPress={() => void add()} />
            </SettingsGroup>
          )}

          {owned.length > 0 ? (
            <SettingsGroup>
              {owned.map((item, index) => (
                <View key={productKey(item)}>
                  {index > 0 && <SettingsInsetDivider inset={14} />}
                  <View style={[layout.row, { paddingHorizontal: 14, paddingVertical: 11, gap: 10 }]}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => nav.open(item)}
                      style={({ pressed }) => [layout.row, layout.flex, { gap: 10, opacity: pressed ? 0.7 : 1 }]}
                    >
                      <CategoryIcon category={item.category} sub={item.subcategory} size={18} />
                      <View style={[layout.flex, { gap: 2 }]}>
                        <Text numberOfLines={1} style={layout.heading}>
                          {productTitle(item)}
                        </Text>
                        <Text style={layout.small}>{t(item.subcategory)}</Text>
                      </View>
                      <ChevronRight size={17} color={color.muted} />
                    </Pressable>
                    <IconButton
                      compact
                      label={msg('{0} modelini çıkar', productTitle(item))}
                      icon={Trash2}
                      disabled={busy}
                      onPress={() => {
                        void perform({ type: 'owned', product: item, enabled: false });
                        toast(t('Ürünlerimden çıkarıldı.'));
                      }}
                    />
                  </View>
                </View>
              ))}
            </SettingsGroup>
          ) : (
            <Empty icon={Boxes} message={t('Kullandığın bir ürünü ekle, o ürünle ilgili soruları burada gör.')} />
          )}

          <View>
            <SettingsSectionLabel>{t('Yanıtlayabileceğim sorular')}</SettingsSectionLabel>
            <SettingsGroup>
              {questions.length > 0 ? (
                questions.map((p, index) => (
                  <View key={p.id}>
                    {index > 0 && <SettingsInsetDivider inset={14} />}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => onOpen(p.id)}
                      style={({ pressed }) => [
                        layout.between,
                        { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
                        pressed && { backgroundColor: color.elevated },
                      ]}
                    >
                      <View style={[layout.flex, { gap: 2 }]}>
                        <Text numberOfLines={2} style={layout.heading}>
                          {p.question}
                        </Text>
                        <Text style={layout.small}>
                          {productTitle(p)} · {priceLabel(p.price)}
                        </Text>
                      </View>
                      <ChevronRight size={17} color={color.muted} />
                    </Pressable>
                  </View>
                ))
              ) : (
                <View style={{ padding: 14 }}>
                  <Text style={layout.muted}>
                    {t('Eklediğin ürünlerle ilgili bir soru geldiğinde burada görünür.')}
                  </Text>
                </View>
              )}
            </SettingsGroup>
          </View>
        </>
      )}
    </View>
  );
}
