import { Compass, GalleryVerticalEnd, SquarePen, CircleUserRound } from 'lucide-react-native';
import type { ProductRef } from '../../shared/model';

export const tabs = [
  { key: 'feed', label: 'Akış', icon: GalleryVerticalEnd },
  { key: 'explore', label: 'Keşfet', icon: Compass },
  { key: 'ask', label: 'Soru sor', icon: SquarePen },
  { key: 'profile', label: 'Profil', icon: CircleUserRound },
] as const;
export type Tab = typeof tabs[number]['key'];
export const titles = {
  updates:'Bildirimler', product:'Ürün profili', shortlist:'Karşılaştırma',
  edit:'Soruyu düzenle', question:'Soru detayı', community:'Topluluğa katkı', owned:'Kullandığım ürünler', member:'Üye profili',
  profileEdit:'Profili düzenle', settings:'Ayarlar', accountSettings:'Hesap ve güvenlik', appearanceSettings:'Görünüm ve dil',
  shoppingSettings:'Alışveriş', safetySettings:'Gizlilik ve destek', notificationSettings:'Bildirim tercihleri',
  myQuestions:'Sorularım', savedQuestions:'Kaydettiklerim', followed:'Takipler', reports:'Şikâyetlerim',
} as const;
export type SimplePage = Exclude<keyof typeof titles,'question'|'edit'|'product'|'member'>;
export type Page = {type:'question'|'edit';id:string;entryId?:string;shared?:boolean} | {type:'product';item:ProductRef}
  | {type:'member';memberId:string} | {type:SimplePage};
