import { t, dateLabel, msg } from '../../i18n/locale';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { CalendarCheck } from 'lucide-react-native';
import { monthDelay, photoPaths, productTitle, purchasedItem, reviewDue } from '../../../shared/model';
import type { AppState, Post } from '../../../shared/model';
import { useTheme } from '../../design/theme';
import type { Perform } from '../../services/connection';
import { Button, Chip, Field, SectionTitle } from '../../components/ui';
import { PhotoEditor, PhotoGallery, type PickedPhoto } from '../../components/PhotoField';

export function MonthReview({ post, state, busy, perform }: { post:Post; state:AppState; busy:boolean; perform:Perform }) {
  const { layout } = useTheme();
  const [editing,setEditing] = useState(false);
  const [again,setAgain] = useState<boolean>();
  const [note,setNote] = useState('');
  const [photos,setPhotos] = useState<PickedPhoto[]>([]);
  const [remove,setRemove] = useState(false);
  const item = purchasedItem(post);
  const review = post.monthReview;
  const own = post.authorId === state.me.id;
  if (!item || !post.purchasedAt || (!own && !review)) return null;
  const due = reviewDue(post);
  return <View style={layout.panel}>
    <SectionTitle icon={CalendarCheck}>{t('Bir ay sonra yine alır mıydın?')}</SectionTitle>
    <Text style={layout.small}>{productTitle(item)}</Text>
    {review && !editing && <>
      <Text style={layout.green}>{review.again ? t('Yine alırım') : t('Tekrar almam')}</Text>
      {!!review.text && <Text style={layout.body}>{review.text}</Text>}
      <PhotoGallery paths={photoPaths(review)}/>
    </>}
    {own && !due && <Text style={layout.muted}>{msg('{0} tarihinde değerlendirebilirsin.',dateLabel(post.purchasedAt+monthDelay))}</Text>}
    {own && due && !editing && <Button title={review ? t('Aylık değerlendirmeyi düzenle') : t('30 günlük deneyimimi paylaş')} icon={CalendarCheck} onPress={() => {
      setAgain(review?.again); setNote(review?.text ?? ''); setPhotos([]); setRemove(false); setEditing(true);
    }} />}
    {editing && <>
      <View style={layout.wrap}>
        <Chip label={t("Yine alırım")} active={again===true} onPress={()=>setAgain(true)} />
        <Chip label={t("Tekrar almam")} active={again===false} onPress={()=>setAgain(false)} />
      </View>
      <Field label={t("Bir ayda ne fark ettin?")} optional multiline maxLength={1000} value={note} onChangeText={setNote}/>
      <PhotoEditor existing={photoPaths(review)} photos={photos} onChange={setPhotos} remove={remove} onRemove={setRemove}/>
      <Button title={t("Değerlendirmeyi paylaş")} disabled={busy || again===undefined} onPress={async()=>{
        if (again!==undefined && await perform({type:'monthReview',postId:post.id,purchasedAt:post.purchasedAt!,again,text:note,photos:photos.map(item=>item.data),removePhoto:remove})) setEditing(false);
      }}/>
      <Button title={t("Vazgeç")} kind="secondary" onPress={()=>setEditing(false)} />
    </>}
  </View>;
}
