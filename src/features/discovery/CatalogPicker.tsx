import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowLeft, Check, ChevronRight, ListFilter, Search, Tag } from 'lucide-react-native';
import { brandsFor, categories, normalize, subcategories, type Category } from '../../../shared/model';
import { matchesCatalogQuery } from '../../../shared/search';
import { currentLanguage, t } from '../../i18n/locale';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { Sheet } from '../../components/Sheet';
import {
  Button,
  CategoryIcon,
  Chip,
  Empty,
  Field,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsSectionLabel,
} from '../../components/ui';

const popularShortcuts: readonly { category: Category; sub: string }[] = [
  { category: 'Elektronik', sub: 'Kulaklık' },
  { category: 'Elektronik', sub: 'Telefon' },
  { category: 'Elektronik', sub: 'Bilgisayar' },
  { category: 'Giyim ve Aksesuar', sub: 'Spor Ayakkabı' },
  { category: 'Ev ve Mutfak', sub: 'Kahve Makinesi' },
  { category: 'Ev ve Mutfak', sub: 'Robot Süpürge' },
];

export function alphabetic<T extends string>(choices: readonly T[]): T[] {
  const compare = new Intl.Collator(currentLanguage(), { sensitivity: 'base' });
  return [...new Set(choices)].sort((a, b) => Number(a === 'Diğer') - Number(b === 'Diğer') || compare.compare(t(a), t(b)));
}

export function PickerRow({
  label,
  icon,
  selected,
  opens,
  onPress,
}: {
  label: string;
  icon?: ReactNode;
  selected?: boolean;
  opens?: boolean;
  onPress: () => void;
}) {
  const { color, layout } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [
        layout.row,
        {
          minHeight: 48,
          paddingHorizontal: 14,
          paddingVertical: 10,
          gap: 12,
          backgroundColor: pressed ? color.elevated : selected ? color.primarySoft : 'transparent',
        },
      ]}
    >
      {icon}
      <Text
        style={[
          layout.flex,
          {
            fontSize: 15,
            lineHeight: 20,
            color: selected ? color.primary : color.ink,
            ...(selected ? strongFace(color) : regularFace(color)),
          },
        ]}
      >
        {label}
      </Text>
      {selected ? <Check size={18} color={color.primary} strokeWidth={2.5} /> : opens ? <ChevronRight size={17} color={color.muted} /> : null}
    </Pressable>
  );
}

export function PickerSheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <Sheet title={title} close={close}>
      {children}
    </Sheet>
  );
}

export function CatalogPicker({
  category,
  sub,
  onSelect,
  filter = false,
}: {
  category?: Category;
  sub: string;
  onSelect: (category: Category | undefined, sub: string) => void;
  filter?: boolean;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [branch, setBranch] = useState<Category>();
  const term = normalize(query);
  const groups = alphabetic(categories)
    .filter(c => term || !branch || branch === c)
    .map(c => ({
      category: c,
      subs: alphabetic(subcategories(c)).filter(s => !term || matchesCatalogQuery(term, c, s)),
    }))
    .filter(group => group.subs.length);

  function choose(c?: Category, s = '') {
    onSelect(c, s);
    setOpen(false);
  }

  const displayLabel = category ? [category, sub].filter(Boolean).map(t).join(' › ') : t(filter ? 'Tüm kategoriler' : 'Kategori seç');

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={displayLabel}
        onPress={() => {
          setQuery('');
          setBranch(category);
          setOpen(true);
        }}
        style={({ pressed }) => [styles.trigger, pressed && { opacity: 0.72 }]}
      >
        {category ? (
          <CategoryIcon category={category} sub={sub || undefined} size={17} />
        ) : (
          <ListFilter size={17} color={color.muted} strokeWidth={1.9} />
        )}
        <Text numberOfLines={1} style={[styles.triggerText, !category && !filter && { color: color.muted }]}>
          {displayLabel}
        </Text>
        <ChevronRight size={17} color={color.muted} />
      </Pressable>

      {open && (
        <PickerSheet title={t('Kategori seç')} close={() => setOpen(false)}>
          <Field
            icon={Search}
            label={t('Kategori veya alt kategori ara')}
            placeholder={t('Örn. kulaklık, kahve, ayakkabı')}
            value={query}
            onChangeText={setQuery}
          />
          {!term && !branch && (
            <View style={{ gap: 8 }}>
              <SettingsSectionLabel>{t('Popüler')}</SettingsSectionLabel>
              <View style={layout.wrap}>
                {popularShortcuts.map(item => (
                  <Chip
                    key={`${item.category}-${item.sub}`}
                    compact
                    label={t(item.sub)}
                    active={category === item.category && sub === item.sub}
                    onPress={() => choose(item.category, item.sub)}
                  >
                    <CategoryIcon
                      category={item.category}
                      sub={item.sub}
                      size={13}
                      selected={category === item.category && sub === item.sub}
                    />
                  </Chip>
                ))}
              </View>
            </View>
          )}
          {!term && branch && (
            <Button icon={ArrowLeft} title={t('Ana kategorilere dön')} kind="secondary" onPress={() => setBranch(undefined)} />
          )}
          {groups.length > 0 ? (
            !term && !branch ? (
              <SettingsGroup>
                {filter && (
                  <>
                    <PickerRow label={t('Tümü')} selected={!category} onPress={() => choose()} />
                    <SettingsInsetDivider inset={14} />
                  </>
                )}
                {groups.map((group, index) => (
                  <View key={group.category}>
                    {index > 0 && <SettingsInsetDivider inset={42} />}
                    <PickerRow
                      label={t(group.category)}
                      icon={<CategoryIcon category={group.category} />}
                      opens={group.category !== 'Diğer'}
                      onPress={() =>
                        group.category === 'Diğer' ? choose(group.category, filter ? '' : 'Diğer') : setBranch(group.category)
                      }
                    />
                  </View>
                ))}
              </SettingsGroup>
            ) : (
              <View style={{ gap: 12 }}>
                {groups.map(group => (
                  <View key={group.category} style={{ gap: 6 }}>
                    <View style={[layout.row, { paddingHorizontal: 4 }]}>
                      <CategoryIcon category={group.category} size={15} />
                      <Text style={layout.heading}>{t(group.category)}</Text>
                    </View>
                    <SettingsGroup>
                      {filter && (
                        <>
                          <PickerRow
                            label={t('Tüm ') + t(group.category)}
                            selected={category === group.category && !sub}
                            onPress={() => choose(group.category)}
                          />
                          <SettingsInsetDivider inset={14} />
                        </>
                      )}
                      {group.subs.map((child, index) => (
                        <View key={child}>
                          {index > 0 && <SettingsInsetDivider inset={42} />}
                          <PickerRow
                            label={t(child)}
                            icon={<CategoryIcon category={group.category} sub={child} />}
                            selected={category === group.category && sub === child}
                            onPress={() => choose(group.category, child)}
                          />
                        </View>
                      ))}
                    </SettingsGroup>
                  </View>
                ))}
              </View>
            )
          ) : (
            <Empty message={t('Eşleşen kategori yok.')} />
          )}
        </PickerSheet>
      )}
    </>
  );
}

export function BrandField({
  category,
  sub,
  value,
  onChange,
}: {
  category: Category;
  sub: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const brands = brandsFor(category, sub);
  const [custom, setCustom] = useState(() => !!value && !brands.includes(value));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filteredBrands = alphabetic(brands).filter(b => normalize(b).includes(normalize(query)));

  return (
    <View style={layout.stack}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value || t('Marka seç')}
        onPress={() => {
          setQuery('');
          setOpen(true);
        }}
        style={({ pressed }) => [styles.trigger, pressed && { opacity: 0.72 }]}
      >
        <Tag size={16} color={value ? color.primary : color.muted} strokeWidth={1.9} />
        <Text numberOfLines={1} style={[styles.triggerText, !value && { color: color.muted }]}>
          {value || t('Marka seç (isteğe bağlı)')}
        </Text>
        <ChevronRight size={17} color={color.muted} />
      </Pressable>

      {custom && <Field label={t('Marka adı')} value={value} onChangeText={onChange} maxLength={80} />}

      {open && (
        <PickerSheet title={t('Marka seç')} close={() => setOpen(false)}>
          <Field icon={Search} label={t('Marka ara')} value={query} onChangeText={setQuery} />
          <SettingsGroup>
            <PickerRow
              label={t('Belirtme')}
              selected={!value && !custom}
              onPress={() => {
                setCustom(false);
                onChange('');
                setOpen(false);
              }}
            />
            {filteredBrands.map(b => (
              <View key={b}>
                <SettingsInsetDivider inset={14} />
                <PickerRow
                  label={b}
                  selected={!custom && b === value}
                  onPress={() => {
                    setCustom(false);
                    onChange(b);
                    setOpen(false);
                  }}
                />
              </View>
            ))}
            <SettingsInsetDivider inset={14} />
            <PickerRow
              label={t('Diğer')}
              selected={custom}
              onPress={() => {
                if (!custom) onChange('');
                setCustom(true);
                setOpen(false);
              }}
            />
          </SettingsGroup>
        </PickerSheet>
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    trigger: {
      minHeight: 46,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: color.line,
      backgroundColor: color.elevated,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    triggerText: {
      flex: 1,
      fontSize: 15,
      lineHeight: 20,
      color: color.ink,
      ...strongFace(color, '600'),
    },
  });
