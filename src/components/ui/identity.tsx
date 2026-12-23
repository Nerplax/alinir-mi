import { createContext, useContext, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import {
  Armchair,
  Baby,
  Bike,
  BookOpen,
  Brush,
  Cable,
  CakeSlice,
  Camera,
  Car,
  CircleUserRound,
  Coffee,
  Cpu,
  CupSoda,
  Disc3,
  Dumbbell,
  Ellipsis,
  Footprints,
  Gamepad2,
  Gem,
  Guitar,
  House,
  Lamp,
  Luggage,
  Mars,
  Package,
  PawPrint,
  Puzzle,
  Refrigerator,
  Scissors,
  Shirt,
  Smartphone,
  Snowflake,
  Sparkles,
  Venus,
  Waves,
  Wrench,
  type LucideIcon,
} from 'lucide-react-native';
import { productTitle, type Category, type Post, type PublicProfile } from '../../../shared/model';
import { msg, t } from '../../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { subcategoryIcons } from '../../design/subcategoryIcons';
import { useExpoImageSource } from '../../services/media';

const categoryIcons: Record<Category, LucideIcon> = {
  Elektronik: Smartphone,
  'Giyim ve Aksesuar': Shirt,
  'Kozmetik ve Bakım': Sparkles,
  'Ev ve Mutfak': Coffee,
  'Spor ve Outdoor': Dumbbell,
  'Bilgisayar Bileşenleri': Cpu,
  'Telefon ve PC Aksesuarları': Cable,
  Oyun: Gamepad2,
  'Kişisel Bakım Cihazları': Scissors,
  'Beyaz Eşya ve İklim': Refrigerator,
  'Ev Tekstili ve Dekorasyon': Lamp,
  'Bisiklet ve Ulaşım': Bike,
  Otomotiv: Car,
  'Anne ve Bebek': Baby,
  'Evcil Hayvan': PawPrint,
  'Hobi ve Müzik': Guitar,
  'Kitap ve Kırtasiye': BookOpen,
  'Oyuncak ve Masa Oyunları': Puzzle,
  'Yapı Market ve Bahçe': Wrench,
  'Seyahat ve Bagaj': Luggage,
  'Akıllı Ev ve Güvenlik': House,
  'Kahve ve Çay': CupSoda,
  'Fotoğraf ve Video Ekipmanı': Camera,
  'Ofis ve Çalışma Alanı': Armchair,
  'Pişirme ve Pastacılık': CakeSlice,
  'Dikiş ve El Sanatları': Scissors,
  'Takı ve Mücevher': Gem,
  'Su Sporları ve Balıkçılık': Waves,
  'Banyo ve Temizlik': Brush,
  'Paten ve Kaykay': Footprints,
  'Plak ve Hi-Fi': Disc3,
  'Kış Sporları': Snowflake,
  Diğer: Package,
};

const treatments: Partial<Record<Category, [string, string]>> = {
  Elektronik: ['#E5EDE9', '#3A5D4E'],
  'Giyim ve Aksesuar': ['#EEE9DA', '#785E35'],
  'Kozmetik ve Bakım': ['#F4E5E8', '#8B5060'],
  'Ev ve Mutfak': ['#F6EBDE', '#805730'],
  'Spor ve Outdoor': ['#E6ECDC', '#53683D'],
};

const catalogIcon = (category: Category, sub?: string) =>
  (sub ? subcategoryIcons[category]?.[sub] : undefined) ?? [
    sub === 'Diğer' ? Ellipsis : categoryIcons[category] ?? Package,
  ];

function CatalogGlyph({
  category,
  sub,
  size,
  ink,
  background,
  strokeWidth,
}: {
  category: Category;
  sub?: string;
  size: number;
  ink: string;
  background: string;
  strokeWidth: number;
}) {
  const [Icon, Accent] = catalogIcon(category, sub);
  return (
    <View style={{ width: size, height: size, flexShrink: 0 }} accessible={false} pointerEvents="none">
      <Icon color={ink} size={size} strokeWidth={strokeWidth} />
      {Accent && (
        <View style={{ position: 'absolute', right: -2, bottom: -2, backgroundColor: background, borderRadius: 5, padding: 1 }}>
          <Accent color={ink} size={Math.round(size * 0.52)} strokeWidth={2.15} />
        </View>
      )}
    </View>
  );
}

export function CategoryIcon({
  category,
  sub,
  selected,
  size = 16,
  tone,
}: {
  category: Category;
  sub?: string;
  selected?: boolean;
  size?: number;
  tone?: string;
}) {
  const { color } = useTheme();
  return (
    <CatalogGlyph
      category={category}
      sub={sub}
      size={size}
      ink={tone ?? (selected ? color.selectionInk : color.primary)}
      background={selected ? color.lime : color.paper}
      strokeWidth={1.85}
    />
  );
}

export const MemberNavigation = createContext<((id: string) => void) | undefined>(undefined);

export function ProfileName({
  name,
  person,
  memberId,
  compact,
  showFullName = false,
  large = false,
}: {
  name: string;
  person?: PublicProfile;
  memberId?: string;
  compact?: boolean;
  showFullName?: boolean;
  large?: boolean;
}) {
  const { color, layout } = useTheme();
  const open = useContext(MemberNavigation);
  const navigate = open && memberId && person && person.profileVisible !== false ? () => open(memberId) : undefined;
  const GenderIcon = person?.gender === 'Kadın' ? Venus : person?.gender === 'Erkek' ? Mars : CircleUserRound;
  const shown = !showFullName && person?.username ? `@${person.username}` : name;
  const label = (
    <Text
      numberOfLines={1}
      style={[
        large ? layout.section : layout.heading,
        { flexShrink: 1 },
        compact && { fontSize: 13, lineHeight: 18 },
        navigate && { color: color.primary },
      ]}
    >
      {shown}
    </Text>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 }}>
      {navigate ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={msg('{0} profilini aç', shown)}
          hitSlop={6}
          onPress={navigate}
          style={({ pressed }) => ({ flexShrink: 1, opacity: pressed ? 0.65 : 1 })}
        >
          {label}
        </Pressable>
      ) : (
        label
      )}
      {person?.gender && (
        <View accessible accessibilityLabel={t(person.gender)}>
          <GenderIcon size={14} color={color.muted} />
        </View>
      )}
      {person?.age && (
        <Text style={layout.small} accessibilityLabel={t('Yaş aralığı') + ' ' + person.age}>
          {person.age}
        </Text>
      )}
    </View>
  );
}

export function Brand({ large = false }: { large?: boolean }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={layout.row}>
      <Image
        accessible={false}
        source={require('../../../assets/brand-mark.png')}
        style={[styles.brandMark, large && { width: 40, height: 40, borderRadius: 12 }]}
      />
      <Text accessibilityLabel="Alınır mı?" style={[styles.wordmark, large && { fontSize: 26 }]}>
        Alınır mı<Text style={{ color: color.primary }}>{'\u202F?'}</Text>
      </Text>
    </View>
  );
}

export function Avatar({
  name,
  image,
  large = false,
  compact = false,
}: {
  name: string;
  image?: string;
  large?: boolean;
  compact?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const source = useExpoImageSource(image);
  const style = large ? styles.largeAvatar : compact ? styles.compactAvatar : undefined;
  if (source) {
    return (
      <ExpoImage
        accessibilityLabel={name}
        source={source}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={120}
        style={[styles.avatar, style]}
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => [...part][0])
    .join('')
    .toLocaleUpperCase('tr-TR');
  return (
    <View style={[styles.avatar, style]}>
      <Text style={[styles.avatarText, large && { fontSize: 21 }, compact && { fontSize: 11 }]}>{initials || '?'}</Text>
    </View>
  );
}

export function ProductImage({ product, size = 90, fill = false }: { product: Post; size?: number; fill?: boolean }) {
  const { color } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [product.image]);
  const source = useExpoImageSource(failed ? undefined : product.image);
  const [bg, ink] = treatments[product.category] ?? [color.mint, color.primary];
  return (
    <View
      style={[
        { backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
        fill ? StyleSheet.absoluteFill : { width: size, height: size, borderRadius: 11 },
      ]}
    >
      {source ? (
        <ExpoImage
          accessibilityLabel={productTitle(product)}
          source={source}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={180}
          onError={() => setFailed(true)}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <CatalogGlyph
          category={product.category}
          sub={product.subcategory}
          size={Math.round(size * 0.39)}
          ink={ink}
          background={bg}
          strokeWidth={1.45}
        />
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    brandMark: { width: 32, height: 32, borderRadius: 9, backgroundColor: color.forest },
    wordmark: { color: color.ink, ...strongFace(color), fontSize: 21, letterSpacing: -0.65 },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: color.tint,
      borderWidth: 1,
      borderColor: color.line,
    },
    largeAvatar: { width: 56, height: 56, borderRadius: 28 },
    compactAvatar: { width: 26, height: 26, borderRadius: 13 },
    avatarText: { fontSize: 12, ...strongFace(color), color: color.ink },
  });
