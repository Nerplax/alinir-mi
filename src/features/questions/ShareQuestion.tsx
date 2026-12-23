import { useState, type ReactNode } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Copy, Ellipsis, Share2 } from 'lucide-react-native';
import { questionPath } from '../../../shared/questionLinks';
import { apiAddress } from '../../services/connection';
import { currentLanguage, t } from '../../i18n/locale';
import { Sheet } from './Polls';
import { useTheme } from '../../design/theme';
import { Button, IconButton } from '../../components/ui';
import { useToast } from '../../components/Toast';

export function ShareQuestion({id,options}: {id:string;options?:(close:()=>void)=>ReactNode}) {
  const {layout} = useTheme();
  const toast = useToast();
  const [panel,setPanel] = useState<'options'|'share'>();
  const [feedback,setFeedback] = useState('');
  const url = apiAddress.replace(/\/$/,'') + questionPath(id) + '?lang=' + currentLanguage();

  async function copy() {
    try {
      const copied = await Clipboard.setStringAsync(url);
      if (copied) {
        toast(t('Bağlantı kopyalandı.'));
        setPanel(undefined);
      } else {
        setFeedback('Bağlantıyı seçip kopyalayabilirsin.');
      }
    } catch {
      setFeedback('Bağlantıyı seçip kopyalayabilirsin.');
    }
  }

  async function share() {
    try {
      if (Platform.OS === 'web') await navigator.share({url,title:'Alınır mı?'});
      else await Share.share(Platform.OS==='ios' ? {url} : {message:url}, {dialogTitle:t('İlanı paylaş')});
    } catch (error) {
      if (!(error instanceof Error) || error.name!=='AbortError') setFeedback('Bağlantıyı seçip kopyalayabilirsin.');
    }
  }

  const close = () => setPanel(undefined);
  const showShare = () => { setFeedback(''); setPanel('share'); };
  return <>
    <IconButton compact label={t(options?'İlan seçenekleri':'İlanı paylaş')} icon={options?Ellipsis:Share2}
      onPress={options?()=>setPanel('options'):showShare}/>
    {panel && <Sheet title={t(panel==='options'?'İlan seçenekleri':'İlanı paylaş')} close={close}>
      {panel==='options' ? <>
        {options?.(close)}
        <Button kind="secondary" title={t('İlanı paylaş')} icon={Share2} onPress={showShare}/>
      </> : <>
        <Text selectable style={layout.body}>{url}</Text>
        <View style={layout.stack}>
          {(Platform.OS !== 'web' || !!globalThis.navigator?.share) &&
            <Button title={t('Uygulamaya gönder')} icon={Share2} onPress={()=>void share()}/>}
          <Button kind="secondary" title={t('Bağlantıyı kopyala')} icon={Copy} onPress={()=>void copy()}/>
        </View>
        {!!feedback && <Text accessibilityLiveRegion="polite" style={layout.small}>{t(feedback)}</Text>}
      </>}
    </Sheet>}
  </>;
}
