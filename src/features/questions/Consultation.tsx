import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Timer } from 'lucide-react-native';
import type { ConsultationResult, Post } from '../../../shared/model';
import { currentLanguage, msg, t } from '../../i18n/locale';
import { useTheme } from '../../design/theme';

export function useConsultationClock(endsAt?:number) {
  const [,setTime] = useState(Date.now);
  useEffect(()=>{
    if (endsAt===undefined) return;
    setTime(Date.now());
    let timer:ReturnType<typeof setTimeout>;
    function schedule(end:number) {
      const remaining = end-Date.now();
      if (remaining<=0) return;
      timer=setTimeout(()=>{
        setTime(Date.now());
        schedule(end);
      },remaining%60_000 || 60_000);
    }
    schedule(endsAt);
    return ()=>clearTimeout(timer);
  },[endsAt]);
  return Date.now();
}

export function consultationTally({first,second,comparison}:ConsultationResult) {
  return msg(comparison ? '1. ürün {0} · 2. ürün {1}' : '{0} Al · {1} Alma',first,second);
}

export function ConsultationStatus({consultation,now,detail}: {
  consultation:NonNullable<Post['consultation']>; now:number; detail?:boolean;
}) {
  const {color,layout}=useTheme();
  const minutes=Math.ceil((consultation.endsAt-now)/60_000);
  const label=minutes<=0 ? t('Oylama sona erdi') : minutes>=60 ? msg('{0} sa {1} dk kaldı',Math.floor(minutes/60),minutes%60) : msg('{0} dk kaldı',minutes);
  const date=detail ? new Date(consultation.endsAt).toLocaleString(currentLanguage()==='tr'?'tr-TR':'en-US',{
    day:'numeric', month:'short', hour:'2-digit', minute:'2-digit',
  }) : undefined;
  return <View style={[layout.row,{gap:6}]}>
    <Timer size={14} color={color.primary}/>
    <Text style={[layout.small,{flexShrink:1}]}>{label}{date ? ' · '+date : ''}</Text>
  </View>;
}
