import { Component, useEffect, useState, type ReactNode } from 'react';
import { Alert, Platform, Switch, Text, View } from 'react-native';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Bug, Send } from 'lucide-react-native';
import type { DiagnosticDevice, Profile } from '../../shared/model';
import { sendCrashDiagnostic, type Perform } from './connection';
import { t } from '../i18n/locale';
import { nativeCrashReportsAvailable, nativeCrashTestAvailable, readNativeCrashPreference, saveNativeCrashPreference, triggerNativeTestCrash } from './nativeCrashReporting';
import { useTheme } from '../design/theme';
import { Button, Field, SectionTitle } from '../components/ui';

type ErrorHandler=(error:unknown,isFatal?:boolean)=>void;
type NativeErrorUtils={getGlobalHandler:()=>ErrorHandler;setGlobalHandler:(handler:ErrorHandler)=>void};
const names=new Set(['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError','EvalError']);
let reporter:((source:'render'|'runtime',error:unknown)=>void)|undefined;

function deviceInfo():DiagnosticDevice {
  const platform=Platform.OS==='ios'||Platform.OS==='android'?Platform.OS:'web';
  return {
    platform,app:Application.nativeApplicationVersion??Constants.expoConfig?.version,
    build:Application.nativeBuildVersion??undefined,
    system:platform==='web'?undefined:Device.osVersion??String(Platform.Version),
    model:platform==='web'?undefined:Device.modelName??undefined,
  };
}

export function useDiagnostics(me?:Profile) {
  const owner=me?.account&&me.diagnosticsOptIn ? me.id : undefined;
  useEffect(()=>{
    if(!owner)return;
    const sent=new Set<string>();
    reporter=(source,error)=>{
      const name=error instanceof Error&&names.has(error.name)?error.name:'Other';
      const key=source+':'+name;
      if(sent.has(key))return;
      sent.add(key);
      void sendCrashDiagnostic(owner,source,name,deviceInfo());
    };
    if(Platform.OS==='web') {
      const runtime=(event:ErrorEvent)=>reporter?.('runtime',event.error);
      const rejected=(event:PromiseRejectionEvent)=>reporter?.('runtime',event.reason);
      globalThis.addEventListener('error',runtime);
      globalThis.addEventListener('unhandledrejection',rejected);
      return ()=>{
        reporter=undefined;
        globalThis.removeEventListener('error',runtime);
        globalThis.removeEventListener('unhandledrejection',rejected);
      };
    }
    const utils=(globalThis as typeof globalThis & {ErrorUtils?:NativeErrorUtils}).ErrorUtils;
    const previous=utils?.getGlobalHandler();
    const capture:ErrorHandler=(error,isFatal)=>{
      if(isFatal)reporter?.('runtime',error);
      previous?.(error,isFatal);
    };
    if(previous)utils?.setGlobalHandler(capture);
    return ()=>{
      reporter=undefined;
      if(previous&&utils?.getGlobalHandler()===capture)utils.setGlobalHandler(previous);
    };
  },[owner]);
}

function ErrorRecovery({retry}:{retry:()=>void}) {
  const {layout,color}=useTheme();
  return <View style={{flex:1,justifyContent:'center',padding:24,gap:14,backgroundColor:color.bg}}>
    <Text accessibilityRole="header" style={layout.title}>{t('Ekran açılırken bir hata oluştu.')}</Text>
    <Button title={t('Tekrar dene')} onPress={retry}/>
  </View>;
}

export class AppErrorBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError() {return {failed:true};}
  componentDidCatch(error:Error) {reporter?.('render',error);}
  render() {
    return this.state.failed ? <ErrorRecovery retry={()=>this.setState({failed:false})}/> : this.props.children;
  }
}

function NativeCrashSettings() {
  const {layout,color}=useTheme();
  const [enabled,setEnabled]=useState(false);
  const [saving,setSaving]=useState(true);
  useEffect(()=>{
    let active=true;
    void readNativeCrashPreference().then(value=>{
      if(active){setEnabled(value);setSaving(false);}
    }).catch(()=>{
      if(active)setSaving(false);
    });
    return ()=>{active=false;};
  },[]);
  async function save(value:boolean) {
    setSaving(true);
    try {
      await saveNativeCrashPreference(value);
      setEnabled(value);
    } catch {
      Alert.alert(t('Tercih kaydedilemedi. Tekrar deneyebilirsin.'));
    } finally {
      setSaving(false);
    }
  }
  return <>
    <View style={layout.between}>
      <Text style={[layout.body,layout.flex]}>{t('Android çökme raporlarını gönder')}</Text>
      <Switch accessibilityLabel={t('Android çökme raporlarını gönder')} value={enabled} disabled={saving}
        onValueChange={value=>void save(value)} trackColor={{true:color.primary}}/>
    </View>
    <Text style={layout.small}>{t('Bu cihazın çökme izi, uygulama ve cihaz bilgileri ile kurulum kimliği, uygulama yeniden açıldığında Firebase’e gönderilir.')}</Text>
    {nativeCrashTestAvailable&&enabled&&<Button kind="secondary" icon={Bug} disabled={saving} title={t('Çökme testi başlat')}
      onPress={()=>Alert.alert(t('Çökme testi başlat'),t('Uygulama kapanacak. Raporun gönderilmesi için yeniden aç.'),[
        {text:t('Vazgeç'),style:'cancel'},
        {text:t('Testi başlat'),style:'destructive',onPress:triggerNativeTestCrash},
      ])}/>}
  </>;
}

export function SupportPanel({me,perform,busy}:{me:Profile;perform:Perform;busy:boolean}) {
  const {layout,color}=useTheme();
  const [open,setOpen]=useState(false);
  const [note,setNote]=useState('');
  const [device,setDevice]=useState(false);
  const [sent,setSent]=useState(false);
  return <View style={layout.panel}>
    <SectionTitle icon={Bug}>{t('Hata bildirimi')}</SectionTitle>
    <Button kind="secondary" icon={Bug} title={t(open?'Hata formunu kapat':'Bir sorun bildir')}
      onPress={()=>{setOpen(!open);setSent(false);}}/>
    {open&&<>
      <Field label={t('Ne oldu?')} value={note} onChangeText={setNote} maxLength={1500} multiline />
      <View style={layout.between}>
        <Text style={[layout.body,layout.flex]}>{t('Sürüm ve cihaz bilgisini ekle')}</Text>
        <Switch accessibilityLabel={t('Sürüm ve cihaz bilgisini ekle')} value={device} onValueChange={setDevice} trackColor={{true:color.primary}}/>
      </View>
      <Button title={t('Raporu gönder')} icon={Send} disabled={busy||!note.trim()} onPress={async()=>{
        if(await perform({type:'bugReport',note:note.trim(),device:device?deviceInfo():undefined})){
          setNote('');setDevice(false);setOpen(false);setSent(true);
        }
      }}/>
    </>}
    {sent&&<Text accessibilityRole="alert" style={layout.green}>{t('Hata raporu alındı.')}</Text>}
    <View style={layout.between}>
      <Text style={[layout.body,layout.flex]}>{t('Uygulama hatalarını otomatik bildir')}</Text>
      <Switch accessibilityLabel={t('Uygulama hatalarını otomatik bildir')} value={!!me.diagnosticsOptIn} disabled={busy}
        onValueChange={enabled=>void perform({type:'diagnosticsPreference',enabled})} trackColor={{true:color.primary}}/>
    </View>
    <Text style={layout.small}>{t('Otomatik raporda hata türü, uygulama sürümü ve cihaz bilgisi yer alır.')}</Text>
    {nativeCrashReportsAvailable&&<NativeCrashSettings/>}
  </View>;
}
