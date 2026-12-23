import Constants, {ExecutionEnvironment} from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import {useEffect, useRef, useState} from 'react';
import {Platform, Pressable, Switch, Text, View} from 'react-native';
import {BellRing, Check, X} from 'lucide-react-native';
import type {AppState} from '../../../shared/model';
import type {Perform} from '../../services/connection';
import {currentLanguage,t} from '../../i18n/locale';
import {useTheme} from '../../design/theme';
import { Button, Notice, SettingsGroup, SettingsInsetDivider, SettingsSectionLabel } from '../../components/ui';

const PUSH_PROMPT_DISMISSED_KEY = 'alinir-mi.push-prompt-dismissed';

type Notifications=typeof import('expo-notifications');
const channel='community';
const projectId=process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const standalone=Platform.OS!=='web' && Constants.executionEnvironment!==ExecutionEnvironment.StoreClient;
let native:Promise<Notifications>|undefined;

function notifications() {
  return native ??= import('expo-notifications').then(async api=>{
    api.setNotificationHandler({handleNotification:async()=>({
      shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false,
    })});
    if(Platform.OS==='android') await api.setNotificationChannelAsync(channel,{name:'Alınır mı?',importance:api.AndroidImportance.DEFAULT});
    return api;
  }).catch(error=>{ native=undefined; throw error; });
}

async function enablePermission(api:Notifications) {
  if((await api.getPermissionsAsync()).granted)return true;
  return (await api.requestPermissionsAsync()).granted;
}

export function useOpenNotification(state:AppState|null|undefined,open:(id:string)=>void,refresh:()=>Promise<void>) {
  const owner=state?.me.account ? state.me.id : undefined;
  const latest=useRef({open,refresh,state});
  const handled=useRef('');
  latest.current={open,refresh,state};
  useEffect(()=>{
    if(!standalone || !owner)return;
    let live=true;
    let subscription:{remove:()=>void}|undefined;
    void notifications().then(api=>{
      if(!live)return;
      const receive=async (response:ReturnType<Notifications['getLastNotificationResponse']>)=>{
        const request=response?.notification.request;
        const data=request?.content.data;
        if(!request || !data || typeof data.postId!=='string' || data.owner!==owner || request.identifier===handled.current)return;
        handled.current=request.identifier;
        api.clearLastNotificationResponse();
        if(!latest.current.state?.posts.some(post=>post.id===data.postId))await latest.current.refresh();
        if(live && latest.current.state?.me.id===owner)latest.current.open(data.postId);
      };
      subscription=api.addNotificationResponseReceivedListener(response=>void receive(response).catch(()=>{}));
      void receive(api.getLastNotificationResponse()).catch(()=>{});
    }).catch(()=>{});
    return ()=>{live=false;subscription?.remove();};
  },[owner]);
}

export function DeviceNotifications({me,perform}:{me:AppState['me'];perform:Perform}) {
  const {layout,color}=useTheme();
  const price=me.pushPreferences?.price ?? false;
  const comment=me.pushPreferences?.comment ?? false;
  const consultation=me.pushPreferences?.consultation ?? false;
  const [preferences,setPreferences]=useState({price,comment,consultation});
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const available=standalone && !!projectId && me.pushReady===true;
  useEffect(()=>setPreferences({price,comment,consultation}),[price,comment,consultation]);
  const dirty=preferences.price!==price || preferences.comment!==comment || preferences.consultation!==consultation;

  async function save() {
    if(working)return;
    setWorking(true);
    setError('');
    try {
      let token:string|undefined;
      if(preferences.price || preferences.comment || preferences.consultation) {
        if(!available)return;
        const api=await notifications();
        if(!await enablePermission(api)) {
          setError('Telefon ayarlarından bildirim iznini aç.');
          return;
        }
        token=(await api.getExpoPushTokenAsync({projectId})).data;
      }
      const result=await perform({type:'pushDevice',token,...preferences,language:currentLanguage()});
      if(!result)setError('Bildirim tercihleri kaydedilemedi.');
    } catch { setError('Bildirim tercihleri kaydedilemedi.'); }
    finally {setWorking(false);}
  }

  async function tryNotification() {
    setWorking(true);
    setError('');
    try {
      const api=await notifications();
      if(!await enablePermission(api)) {
        setError('Telefon ayarlarından bildirim iznini aç.');
        return;
      }
      await api.scheduleNotificationAsync({
        content:{title:'Alınır mı?',body:t('Telefonunda bildirimler açık.'),sound:true},
        trigger:Platform.OS==='android' ? {channelId:channel} : null,
      });
    } catch {setError('Deneme bildirimi gönderilemedi.');}
    finally {setWorking(false);}
  }

  const items = [
    ['price', 'Hedef fiyata ulaşınca'],
    ['comment', 'Takip ettiğim soruya yorum gelince'],
    ['consultation', 'Süreli danışmam bitince'],
  ] as const;

  return (
    <View style={layout.stack}>
      <View style={{ gap: 8 }}>
        <SettingsSectionLabel>{t('Telefon bildirimleri')}</SettingsSectionLabel>
        <SettingsGroup>
          {items.map(([kind, label], index) => (
            <View key={kind}>
              {index > 0 && <SettingsInsetDivider inset={14} />}
              <View style={[layout.between, { paddingHorizontal: 14, paddingVertical: 12, minHeight: 52 }]}>
                <Text style={[layout.body, { flex: 1 }]}>{t(label)}</Text>
                <Switch
                  accessibilityLabel={t(label)}
                  value={preferences[kind]}
                  trackColor={{ true: color.primary }}
                  disabled={working || (!available && !preferences[kind])}
                  onValueChange={value => setPreferences(previous => ({ ...previous, [kind]: value }))}
                />
              </View>
            </View>
          ))}
        </SettingsGroup>
        {!available && (
          <Text style={[layout.small, { paddingHorizontal: 6 }]}>
            {t(
              Platform.OS === 'web'
                ? 'Telefon bildirimlerini mobil uygulamada açabilirsin.'
                : 'Bu sürümde takip bildirimleri hazır olduğunda açılabilecek.',
            )}
          </Text>
        )}
      </View>
      {dirty && <Button title={t('Tercihleri kaydet')} icon={Check} disabled={working} onPress={() => void save()} />}
      {standalone && (
        <Button
          title={t('Deneme bildirimi')}
          icon={BellRing}
          kind="secondary"
          disabled={working}
          onPress={() => void tryNotification()}
        />
      )}
      {!!error && <Notice message={error} />}
    </View>
  );
}

export function PushPromptBanner({ me, perform }: { me: AppState['me']; perform: Perform }) {
  const { layout, color } = useTheme();
  const [dismissed, setDismissed] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const alreadyEnabled = Boolean(
    me.pushPreferences?.price || me.pushPreferences?.comment || me.pushPreferences?.consultation,
  );
  const available = standalone && !!projectId && me.pushReady === true && !!me.account && !alreadyEnabled;

  useEffect(() => {
    if (!available) return;
    let active = true;
    void SecureStore.getItemAsync(PUSH_PROMPT_DISMISSED_KEY)
      .then(val => {
        if (active) setDismissed(val === '1');
      })
      .catch(() => {
        if (active) setDismissed(false);
      });
    return () => {
      active = false;
    };
  }, [available]);

  if (!available || dismissed) return null;

  function dismiss() {
    setDismissed(true);
    void SecureStore.setItemAsync(PUSH_PROMPT_DISMISSED_KEY, '1').catch(() => {});
  }

  async function enableAll() {
    if (working) return;
    setWorking(true);
    setError('');
    try {
      const api = await notifications();
      if (!(await enablePermission(api))) {
        setError('Telefon ayarlarından bildirim iznini aç.');
        return;
      }
      const token = (await api.getExpoPushTokenAsync({ projectId })).data;
      const result = await perform({
        type: 'pushDevice',
        token,
        price: true,
        comment: true,
        consultation: true,
        language: currentLanguage(),
      });
      if (result) setDismissed(true);
      else setError('Bildirim tercihleri kaydedilemedi.');
    } catch {
      setError('Bildirim tercihleri kaydedilemedi.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <View style={[layout.panel, { backgroundColor: color.tint, borderColor: color.lineStrong, gap: 10 }]}>
      <View style={layout.between}>
        <View style={[layout.row, layout.flex]}>
          <BellRing size={17} color={color.primary} strokeWidth={2.1} />
          <Text style={[layout.heading, layout.flex]}>{t('Yanıt ve fiyat düştüğünde haber verelim mi?')}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Kapat')}
          hitSlop={8}
          onPress={dismiss}
          style={({ pressed }) => [pressed && { opacity: 0.6 }]}
        >
          <X size={16} color={color.muted} />
        </Pressable>
      </View>
      <Text style={layout.small}>
        {t('Takip ettiğin soruya yeni yorum geldiğinde veya ürün hedef fiyata indiğinde telefonuna bildirim gönderelim.')}
      </Text>
      <View style={layout.wrap}>
        <Button title={t('Bildirimleri aç')} icon={BellRing} disabled={working} onPress={() => void enableAll()} />
        <Button kind="secondary" title={t('Şimdi değil')} disabled={working} onPress={dismiss} />
      </View>
      {!!error && <Notice message={error} />}
    </View>
  );
}
