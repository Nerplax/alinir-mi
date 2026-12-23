import { useState } from 'react';
import { Text, View } from 'react-native';
import { CalendarDays, CircleCheck, Store, Tag } from 'lucide-react-native';
import { canRespond, type Post, type Profile, type Side } from '../../../shared/model';
import { freshnessDay, isOldPrice, marketDay, priceQuote, type PriceInfo } from '../../../shared/priceFreshness';
import type { Perform } from '../../services/connection';
import { currentLanguage, msg, t } from '../../i18n/locale';
import { ActionPill, Button, Chip, Field } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useTheme } from '../../design/theme';

export function PriceInfoFields({value,onChange,expanded=false}:{
  value:PriceInfo; onChange:(next:PriceInfo)=>void; expanded?:boolean;
}) {
  const [open,setOpen]=useState(expanded||!!(value.store||value.seenOn));
  const {layout}=useTheme();
  return <View style={layout.stack}>
    {!expanded&&<Button icon={Tag} kind="secondary" title={t(open?'Fiyat kaynağını kapat':'Fiyat kaynağı ekle')} onPress={()=>setOpen(!open)}/>}
    {open&&<>
      <Field icon={Store} label={t('Mağaza')} optional value={value.store??''} maxLength={80}
        onChangeText={store=>onChange({...value,store})}/>
      <Field icon={CalendarDays} label={t('Fiyatı gördüğün tarih')} placeholder={t('YYYY-AA-GG')} optional
        value={value.seenOn??''} maxLength={10} onChangeText={seenOn=>onChange({...value,seenOn})}/>
      <View style={layout.wrap}><Chip compact label={t('Bugün')} active={value.seenOn===marketDay()}
        onPress={()=>onChange({...value,seenOn:marketDay()})}/></View>
    </>}
  </View>;
}

function readableDate(day:string) {
  return new Intl.DateTimeFormat(currentLanguage()==='tr'?'tr-TR':'en-GB',{
    day:'numeric',month:'long',year:'numeric',timeZone:'UTC',
  }).format(new Date(day+'T00:00:00.000Z'));
}

export function PriceFreshness({post,side='first',me,busy,perform,compact=false}:{
  post:Post; side?:Side; me:Profile; busy:boolean; perform:Perform; compact?:boolean;
}) {
  const {layout,color}=useTheme();
  const toast = useToast();
  const item=side==='first'?post:post.contender;
  if(!item)return null;
  const {priceInfo:info,priceChecks:checks}=item;
  const day=freshnessDay(info,checks);
  const old=day&&isOldPrice(day);
  const parts=[
    info?.store,
    info?.seenOn && msg('{0} tarihinde görüldü',readableDate(info.seenOn)),
    old?t('Fiyat eski olabilir'):undefined,
    checks?.count?msg('{0} kişi fiyatı gördü',checks.count):undefined,
  ].filter(Boolean);
  if(checks?.latest&&(!info?.seenOn||marketDay(checks.latest)>info.seenOn)){
    parts.push(msg('Son onay {0}',readableDate(marketDay(checks.latest))));
  }
  if(compact&&!parts.length)return null;
  return <View style={{gap:7}}>
    <Text style={[layout.small,old&&{color:color.rust}]}>
      {parts.length?parts.join(' · '):t('Fiyatın görüldüğü tarih paylaşılmadı.')}
    </Text>
    {!compact&&post.authorId!==me.id&&canRespond(post,me)&&
      <View style={{ alignItems: 'flex-start' }}>
        <ActionPill
          icon={CircleCheck}
          active={!!checks?.mine}
          tone="emerald"
          title={t(checks?.mine ? 'Fiyat onaylandı' : 'Bu fiyatı gördüm')}
          disabled={busy}
          onPress={async () => {
            if (await perform({type:'confirmPrice',postId:post.id,side,round:post.rounds?.length??0,
              quote:priceQuote(item),enabled:!checks?.mine})) {
              toast(t(checks?.mine ? 'Fiyat onayı kaldırıldı.' : 'Fiyatı doğruladın.'));
            }
          }}
        />
      </View>}
  </View>;
}
