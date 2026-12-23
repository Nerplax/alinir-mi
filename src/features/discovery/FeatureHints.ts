import { criteria, normalize, type Category } from '../../../shared/model';
import { currentLanguage, t } from '../../i18n/locale';

const hints: Record<Category,[string,string]> = {
  Elektronik:['Ekran, depolama, bağlantı','Display, storage, connectivity'],
  'Giyim ve Aksesuar':['Beden, kalıp, kumaş','Size, fit, fabric'],
  'Kozmetik ve Bakım':['Cilt tipi, içerik, hacim','Skin type, ingredients, volume'],
  'Ev ve Mutfak':['Kapasite, malzeme, ölçü','Capacity, material, dimensions'],
  'Spor ve Outdoor':['Ağırlık, beden, dayanıklılık','Weight, size, durability'],
  'Bilgisayar Bileşenleri':['Soket, bellek türü, güç','Socket, memory type, power'],
  'Telefon ve PC Aksesuarları':['Uyumlu model, bağlantı, ölçü','Compatible model, connection, size'],
  Oyun:['Platform, sürüm, oyuncu sayısı','Platform, edition, player count'],
  'Kişisel Bakım Cihazları':['Başlıklar, kademe, şarj süresi','Attachments, settings, charging time'],
  'Beyaz Eşya ve İklim':['Enerji sınıfı, kapasite, ses','Energy class, capacity, noise'],
  'Ev Tekstili ve Dekorasyon':['Ölçü, kumaş, renk','Dimensions, fabric, color'],
  'Bisiklet ve Ulaşım':['Kadro boyu, fren tipi, ağırlık','Frame size, brakes, weight'],
  Otomotiv:['Araç uyumu, ölçü, malzeme','Vehicle fit, dimensions, material'],
  'Anne ve Bebek':['Yaş aralığı, içerik, adet','Age range, ingredients, pack size'],
  'Evcil Hayvan':['Hayvan türü, içerik, paket boyu','Pet type, ingredients, pack size'],
  'Hobi ve Müzik':['Malzeme, seviye, bağlantı','Material, skill level, connectivity'],
  'Kitap ve Kırtasiye':['Baskı, sayfa, boyut','Edition, pages, size'],
  'Oyuncak ve Masa Oyunları':['Yaş, oyuncu sayısı, parça sayısı','Age, player count, pieces'],
  'Yapı Market ve Bahçe':['Güç, ölçü, kullanım alanı','Power, dimensions, intended use'],
  'Seyahat ve Bagaj':['Kabin ölçüsü, hacim, ağırlık','Carry-on dimensions, capacity, weight'],
  'Akıllı Ev ve Güvenlik':['Protokol, uyum, bağlantı','Protocol, compatibility, connectivity'],
  'Kahve ve Çay':['Kavrum, öğütme, gramaj','Roast, grind, weight'],
  'Fotoğraf ve Video Ekipmanı':['Sensör, lens yuvası, çözünürlük','Sensor, lens mount, resolution'],
  'Ofis ve Çalışma Alanı':['Ölçü, ayar aralığı, malzeme','Dimensions, adjustment range, material'],
  'Pişirme ve Pastacılık':['Malzeme, ölçü, ısı dayanımı','Material, size, heat resistance'],
  'Dikiş ve El Sanatları':['İplik türü, malzeme, ölçü','Thread type, material, size'],
  'Takı ve Mücevher':['Metal, ayar, ölçü','Metal, purity, size'],
  'Su Sporları ve Balıkçılık':['Boy, malzeme, su dayanımı','Length, material, water resistance'],
  'Banyo ve Temizlik':['Yüzey uyumu, içerik, miktar','Surface compatibility, ingredients, quantity'],
  'Paten ve Kaykay':['Numara, teker ölçüsü, rulman','Size, wheel diameter, bearings'],
  'Plak ve Hi-Fi':['Bağlantılar, format, güç','Connections, format, power'],
  'Kış Sporları':['Boy, beden, malzeme','Length, size, material'],
  Diğer:['Ölçü, kullanım alanı, malzeme','Dimensions, intended use, material'],
};

const specific: [RegExp,string,string][] = [
  [/islak mendil|bebek mendili/,'Adet, parfüm, bez dokusu','Pack count, fragrance, wipe texture'],
  [/^telefon$|akilli telefon/,'Depolama, kamera, pil','Storage, camera, battery'],
  [/telefon kilifi|tablet kilifi|ekran koruyucu/,'Uyumlu model, malzeme, koruma seviyesi','Compatible model, material, protection level'],
  [/buzdolabi|derin dondurucu/,'Hacim, enerji sınıfı, ölçüler','Capacity, energy class, dimensions'],
  [/bulasik makinesi|camasir makinesi|kurutma makinesi/,'Kapasite, programlar, enerji sınıfı','Capacity, programs, energy class'],
  [/hali|perde|nevresim|battaniye/,'Ölçüler, kumaş, yıkama talimatı','Dimensions, fabric, washing instructions'],
  [/masaustu|bilgisayar|mini pc/,'İşlemci, RAM, depolama','Processor, RAM, storage'],
  [/gunes kremi/,'SPF, cilt tipi, hacim','SPF, skin type, volume'],
  [/kulaklik/,'Pil süresi, ANC, bağlantı','Battery life, ANC, connectivity'],
  [/kahve makinesi/,'Basınç, su haznesi, süt sistemi','Pressure, water tank, milk system'],
  [/^robot supurge$/,'Emiş gücü, haritalama, hazne hacmi','Suction, mapping, bin capacity'],
  [/eyeliner|ruj|fondoten/,'Renk, bitiş, kalıcılık','Shade, finish, wear time'],
  [/\bbotu?\b|ayakkabi|cizme|terlik/,'Numara, taban, su geçirmezlik','Size, sole, water resistance'],
  [/canta|valiz/,'Hacim, ölçüler, malzeme','Capacity, dimensions, material'],
];

export function featureHint(category?:Category, sub='') {
  const en=currentLanguage()==='en';
  const match=specific.find(([pattern])=>pattern.test(normalize(sub)));
  const group=category&&sub ? criteria(category,sub).slice(1) : [];
  const example=match ? match[en?2:1] : group.length ? group.map(t).join(', ') : hints[category ?? 'Diğer'][en?1:0];
  return `${en?'E.g.':'Örn.'} ${example}`;
}
