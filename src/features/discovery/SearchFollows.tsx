import { t, searchLabel } from '../../i18n/locale';
import { useContext, useState } from 'react';
import { Bell, BellRing } from 'lucide-react-native';
import { Text, View } from 'react-native';
import type { Profile, SearchFilters } from '../../../shared/model';
import { filteredModels, searchKey } from '../../../shared/recommendations';
import { ProductNavigation } from '../products/ProductNavigation';
import { ModelResult } from '../products/ProductPages';
import type { Perform } from '../../services/connection';
import { Button } from '../../components/ui';
import { useTheme } from '../../design/theme';

export type SearchFollowProps = { me:Profile; busy:boolean; perform:Perform };

export function FollowSearch({me,busy,perform,filters}: SearchFollowProps & {filters:SearchFilters}) {
  if (!searchLabel(filters)) return null;
  const following = !!me.searches?.some(s => s.key === searchKey(filters));
  return <Button title={following ? t('Arama takibini bırak') : t('Bu aramayı takip et')} icon={following ? BellRing : Bell}
    kind="secondary" disabled={busy} onPress={()=>void perform({type:'followSearch',filters,enabled:!following})}/>;
}

export function FollowedSearches(props:SearchFollowProps) {
  const {layout}=useTheme();
  const {models}=useContext(ProductNavigation);
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState('');
  const [limit,setLimit]=useState(6);
  const searches=props.me.searches ?? [];
  if(!searches.length) return null;
  return <View style={layout.panel}><Button kind="secondary" icon={BellRing} title={t('Takip ettiğim aramalar (')+searches.length+')'} onPress={()=>setOpen(!open)}/>
    {open && searches.map(s=>{
      const active=selected===s.key;
      const results=active ? filteredModels(models.values(),s.filters) : [];
      return <View key={s.key} style={layout.stack}>
        <Button kind="secondary" title={searchLabel(s.filters)} onPress={()=>{setSelected(active?'':s.key);setLimit(6);}}/>
        {active && <><FollowSearch {...props} filters={s.filters}/>
          <Text style={layout.heading}>{results.length ? results.length+t(' uygun ürün') : t('Henüz uygun ürün yok.')}</Text>
          {results.slice(0,limit).map(p=><ModelResult key={p.key} page={p}/>)}
          {results.length>limit && <Button kind="secondary" title={t("Daha fazla model")} onPress={()=>setLimit(limit+6)}/>}
        </>}
      </View>;
    })}
  </View>;
}
