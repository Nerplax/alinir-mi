import { msg, t } from '../i18n/locale';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, Image, Modal, PanResponder, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import type { GestureResponderEvent, StyleProp, TextStyle, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, type ImagePickerAsset } from 'expo-image-picker';
import { Camera, ChevronLeft, ChevronRight, ImagePlus, Minus, Package, Pencil, Plus, X } from 'lucide-react-native';
import { photoLimit, photoPaths, productTitle, type Post } from '../../shared/model';
import { Button, IconButton, Notice } from './ui';
import { strongFace, useTheme } from '../design/theme';
import { useExpoImageSource, usePhotoSource } from '../services/media';
import { EditPhotoModal } from './PhotoEditing';

export type PickedPhoto = { uri: string; data: string; mimeType?:string };

export function PhotoField({ photos, onChange, label = t('Fotoğraf ekle'), limit = photoLimit }: {
  label?: string; photos: PickedPhoto[]; onChange: (photos: PickedPhoto[]) => void; limit?: number;
}) {
  const { layout, color } = useTheme();
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [editing,setEditing]=useState<number>();

  function applyPickedAssets(assets: ImagePickerAsset[], remaining: number) {
    const selected: PickedPhoto[] = [];
    for (const [index, asset] of assets.entries()) {
      const blob = asset.uri.startsWith('blob:');
      if (blob) URL.revokeObjectURL(asset.uri);
      if (index >= remaining || !asset.base64 || asset.base64.length > 8 * 1024 * 1024) continue;
      selected.push({
        uri: blob ? 'data:' + (asset.mimeType || 'image/jpeg') + ';base64,' + asset.base64 : asset.uri,
        data: asset.base64,
        mimeType: blob ? asset.mimeType ?? 'image/jpeg' : 'image/jpeg',
      });
    }
    if (selected.length < assets.length) setError('Bazı fotoğraflar boyut veya adet sınırı nedeniyle eklenemedi.');
    if (selected.length) onChange(limit === 1 ? selected : [...photos, ...selected]);
  }

  async function pick() {
    setPicking(true);
    setError('');
    try {
      const remaining = limit === 1 ? 1 : limit - photos.length;
      const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: limit > 1, selectionLimit: remaining, base64: true, quality: 0.65, exif: false });
      if (result.canceled) return;
      applyPickedAssets(result.assets, remaining);
    } catch {
      setError('Fotoğraf açılamadı. Başka bir fotoğraf seçebilirsin.');
    } finally { setPicking(false); }
  }

  async function takePhoto() {
    setPicking(true);
    setError('');
    try {
      const permission = await requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError('Kamera izni verilmedi. Cihaz ayarlarından izin verebilir veya galeriden fotoğraf seçebilirsin.');
        return;
      }
      const remaining = limit === 1 ? 1 : limit - photos.length;
      const result = await launchCameraAsync({ mediaTypes: ['images'], base64: true, quality: 0.65, exif: false });
      if (result.canceled) return;
      applyPickedAssets(result.assets, remaining);
    } catch {
      setError('Kamera açılamadı. Galeriden fotoğraf seçebilirsin.');
    } finally { setPicking(false); }
  }

  return <View style={layout.stack}>
    {!!photos.length && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap:10 }}>
      {photos.map((photo,index) => <View key={index} style={{ width:96, height:96 }}>
        <Image source={{uri:photo.uri}} accessibilityLabel={msg('Fotoğraf {0}',index+1)} style={{width:88,height:88,borderRadius:12,backgroundColor:color.bg}}/>
        <View style={{position:'absolute',left:0,bottom:0}}><IconButton icon={Pencil} label={msg('{0}. fotoğrafı düzenle',index+1)}
          onPress={()=>setEditing(index)}/></View>
        <View style={{position:'absolute',right:0,top:0}}><IconButton icon={X} label={msg('{0}. fotoğrafı kaldır',index+1)}
          onPress={()=>onChange(photos.filter((_,i)=>i!==index))}/></View>
      </View>)}
    </ScrollView>}
    {(photos.length < limit || limit === 1) && (
      Platform.OS !== 'web' ? (
        <View style={layout.wrap}>
          <View style={layout.flex}>
            <Button kind="secondary" icon={Camera} disabled={picking || limit < 1}
              title={t('Fotoğraf çek')} onPress={()=>void takePhoto()}/>
          </View>
          <View style={layout.flex}>
            <Button kind="secondary" icon={ImagePlus} disabled={picking || limit < 1}
              title={limit === 1 && photos.length ? t('Fotoğrafı değiştir') : label} onPress={()=>void pick()}/>
          </View>
        </View>
      ) : (
        <Button kind="secondary" icon={ImagePlus} disabled={picking || limit < 1}
          title={limit === 1 && photos.length ? t('Fotoğrafı değiştir') : label} onPress={()=>void pick()}/>
      )
    )}
    {limit > 1 && <Text style={layout.small}>{msg('{0}/{1} fotoğraf',photos.length,limit)}</Text>}
    {!!error && <Notice message={error}/>}
    {editing!==undefined && photos[editing] && <EditPhotoModal photo={photos[editing]} onClose={()=>setEditing(undefined)}
      onSave={edited=>{onChange(photos.map((photo,index)=>index===editing ? edited : photo));setEditing(undefined);}}/>}
  </View>;
}

export function PhotoEditor({ existing = [], photos, onChange, remove, onRemove, label, limit }: {
  existing?:string[]; photos:PickedPhoto[]; onChange:(photos:PickedPhoto[])=>void;
  remove:boolean; onRemove:(value:boolean)=>void; label?:string; limit?:number;
}) {
  const { layout } = useTheme();
  return <View style={layout.stack}>
    {!!existing.length && !photos.length && (remove ?
      <Button kind="secondary" title={t('Fotoğrafı geri getir')} onPress={()=>onRemove(false)}/> : <>
        <PhotoGallery paths={existing}/>
        <Button kind="secondary" title={t(existing.length>1?'Mevcut fotoğrafları kaldır':'Mevcut fotoğrafı kaldır')} onPress={()=>onRemove(true)}/>
      </>)}
    <PhotoField photos={photos} label={label} limit={limit} onChange={value=>{onChange(value); if(value.length) onRemove(false);}}/>
  </View>;
}

function Picture({path,height, accessible = true}: {path:string;height:number;accessible?:boolean}) {
  const { color } = useTheme();
  const source = useExpoImageSource(path);
  if(!path)return <View style={{height,alignItems:'center',justifyContent:'center',backgroundColor:color.tint,borderRadius:12}}><Package size={34} color={color.primary}/></View>;
  return <ExpoImage accessible={accessible} accessibilityLabel={t('Paylaşılan fotoğraf')} source={source} contentFit="contain"
    cachePolicy="memory-disk" transition={150}
    style={{height,width:'100%',backgroundColor:color.bg,borderRadius:12}}/>;
}

export function comparisonSlides(first:Post, second:NonNullable<Post['contender']>) {
  return ([{item:first,side:1},{item:second,side:2}] as const).flatMap(({item,side})=>{
    const images=photoPaths(item);
    return (images.length?images:['']).map(path=>({path,item,side}));
  });
}

export function comparisonLabel(side:1|2) {
  return t(side===1?'1. ürün':'2. ürün');
}

export function describeComparison(slide:ReturnType<typeof comparisonSlides>[number]) {
  return comparisonLabel(slide.side)+' · '+productTitle(slide.item);
}

export function ComparisonTabs({side,onSelect}:{side:1|2;onSelect:(side:1|2)=>void}) {
  const { color, layout } = useTheme();
  return (
    <View style={[layout.wrap, { gap: 6 }]}>
      {([1, 2] as const).map(value => {
        const active = side === value;
        const accent = value === 1 ? color.first : color.second;
        const activeBg = value === 1 ? color.firstActive : color.secondActive;
        const activeInk = value === 1 ? color.firstActiveInk : color.secondActiveInk;
        const idleBg = value === 1 ? color.firstBg : color.secondBg;
        const idleBorder = value === 1 ? color.firstBorder : color.secondBorder;
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={comparisonLabel(value)}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(value)}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 34,
                paddingHorizontal: 11,
                paddingVertical: 5,
                borderRadius: 999,
                borderWidth: 1,
                backgroundColor: active ? activeBg : idleBg,
                borderColor: active ? activeBg : idleBorder,
              },
              pressed && { opacity: 0.72 },
            ]}
          >
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: active ? activeInk : accent,
              }}
            />
            <Text style={{ fontSize: 12, color: active ? activeInk : accent, ...strongFace(color) }}>
              {comparisonLabel(value)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function PhotoPosition({index,count,large=false,announce=true,style}:{index:number;count:number;large?:boolean;announce?:boolean;style?:StyleProp<TextStyle>}) {
  const {layout}=useTheme();
  const label=msg('Fotoğraf {0} / {1}',index+1,count);
  const previous=useRef(label);
  useEffect(()=>{
    const changed=previous.current!==label;
    previous.current=label;
    if(changed&&announce&&count>1&&Platform.OS==='ios'){
      const timer=setTimeout(()=>AccessibilityInfo.announceForAccessibility(label),150);
      return ()=>clearTimeout(timer);
    }
  },[label,count,announce]);
  return <Text style={[large?layout.heading:layout.small,style]} accessibilityLabel={label}
    accessibilityLiveRegion={announce&&count>1?'polite':'none'} aria-live={announce&&count>1?'polite':undefined}
    importantForAccessibility={announce?'auto':'no'}>{index+1} / {count}</Text>;
}

export function PhotoGallery({ paths, height = 180, caption, controls, describe }: {
  paths:string[]; height?:number; caption?:(index:number)=>React.ReactNode;
  controls?:(index:number,move:(index:number)=>void)=>React.ReactNode;
  describe?:(index:number)=>string;
}) {
  const { layout } = useTheme();
  const [active,setActive] = useState(0);
  const [open,setOpen] = useState(false);
  const [width,setWidth] = useState(0);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const index = Math.min(active,paths.length-1);
  function move(next:number) {
    const target = Math.max(0,Math.min(paths.length-1,next));
    setActive(target);
    pager.current?.scrollTo({x:target*width,animated:false});
  }
  if (!paths.length) return caption ? <>{caption(0)}</> : null;
  const actual = paths.flatMap((path,i)=>path?[{path,i}]:[]);
  return <View onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={{gap:8}}>
    {controls?.(index,move)}
    <ScrollView ref={pager} horizontal pagingEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} scrollEnabled={paths.length>1} scrollEventThrottle={32}
      onScroll={event=>{if(width) setActive(Math.max(0,Math.round(event.nativeEvent.contentOffset.x/width)));}}>
      {width > 0 && paths.map((path,i)=>Math.abs(i-index)>2 ? <View key={path+'-'+i} style={{width,height}}/> :
        <Pressable key={path+'-'+i} style={{width}} disabled={!path} accessibilityRole="button" accessibilityLabel={t('Fotoğrafı büyüt')}
          onPress={()=>{move(i);setOpen(true);}}><Picture path={path} height={height} accessible={false}/></Pressable>)}
    </ScrollView>
    {paths.length > 1 && <View style={layout.between}>
      <IconButton compact largeTarget icon={ChevronLeft} label={t('Önceki fotoğraf')} disabled={index<=0} onPress={()=>move(index-1)}/>
      <PhotoPosition index={index} count={paths.length} announce={!open}/>
      <IconButton compact largeTarget icon={ChevronRight} label={t('Sonraki fotoğraf')} disabled={index>=paths.length-1} onPress={()=>move(index+1)}/>
    </View>}
    {caption?.(index)}
    {open && !!paths[index] && <PhotoViewer paths={actual.map(entry=>entry.path)} index={actual.findIndex(entry=>entry.i===index)}
      describe={describe ? position=>describe(actual[position].i) : undefined}
      onSelect={position=>move(actual[position].i)} onClose={()=>setOpen(false)}/>}
  </View>;
}

export function SharedPhoto({ path }: { path: string }) {
  return <PhotoGallery paths={[path]}/>;
}

export function PhotoViewer({ paths, index, onSelect, onClose, describe }: {
  paths:string[]; index:number; onSelect:(index:number)=>void; onClose:()=>void; describe?:(index:number)=>string;
}) {
  const { layout, color, modalAnimation } = useTheme();
  const source = usePhotoSource(paths[index]);
  const [zoom,setZoom] = useState(1);
  const position=useRef({zoom:1,x:0,y:0});
  const frame=useRef({width:0,height:0});
  const translateY=useRef(new Animated.Value(0)).current;
  const scale=useRef(new Animated.Value(1)).current;
  const imageOffset=useRef(new Animated.ValueXY()).current;
  const closing=useRef(false);
  const gestureStart=useRef({zoom:1,x:0,y:0});
  const pinch=useRef<{distance:number;x:number;y:number;zoom:number;offsetX:number;offsetY:number}>(undefined);
  const lastTap = useRef(0);
  const live=useRef({index,onSelect,onClose,count:paths.length,modalAnimation});
  live.current={index,onSelect,onClose,count:paths.length,modalAnimation};
  const nativeAnimation=Platform.OS!=='web';

  function transform(next:number,x=position.current.x,y=position.current.y) {
    const factor=Math.max(1,Math.min(4,next));
    const clamp=(value:number,limit:number)=>Math.max(-limit,Math.min(limit,value));
    const offsetX=clamp(x,frame.current.width*(factor-1)/2);
    const offsetY=clamp(y,frame.current.height*(factor-1)/2);
    position.current={zoom:factor,x:offsetX,y:offsetY};
    scale.setValue(factor);
    imageOffset.setValue({x:offsetX,y:offsetY});
  }
  function resize(next:number) {
    transform(next);
    setZoom(position.current.zoom);
  }
  function select(next:number) {
    if(closing.current || next < 0 || next >= live.current.count) return;
    resize(1);
    live.current.onSelect(next);
  }
  function close(direction?:1|-1) {
    if(closing.current)return;
    closing.current=true;
    if(!direction||live.current.modalAnimation==='none') {live.current.onClose();return;}
    Animated.timing(translateY,{toValue:direction*(frame.current.height+240),duration:200,useNativeDriver:nativeAnimation})
      .start(({finished})=>{if(finished)live.current.onClose();});
  }

  const gestures=useMemo(()=>{
    function fingers(event:GestureResponderEvent) {
      const [a,b]=event.nativeEvent.touches??[];
      if(!a||!b)return;
      return {distance:Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY),x:(a.pageX+b.pageX)/2,y:(a.pageY+b.pageY)/2};
    }
    function beginPinch(event:GestureResponderEvent) {
      const touches=fingers(event);
      if(!touches?.distance||pinch.current)return;
      const {zoom,x,y}=position.current;
      pinch.current={...touches,zoom,offsetX:x,offsetY:y};
      translateY.setValue(0);
      lastTap.current=0;
    }
    function settle() {
      setZoom(position.current.zoom);
      Animated.spring(translateY,{toValue:0,damping:23,stiffness:230,mass:0.8,useNativeDriver:nativeAnimation}).start();
    }
    return PanResponder.create({
      onStartShouldSetPanResponder:()=>!closing.current,
      onPanResponderGrant:event=>{
        translateY.stopAnimation();
        gestureStart.current={...position.current};
        pinch.current=undefined;
        beginPinch(event);
      },
      onPanResponderStart:beginPinch,
      onPanResponderMove:(event,{dx,dy})=>{
        if(closing.current)return;
        beginPinch(event);
        const touches=fingers(event), initial=pinch.current;
        if(initial) {
          if(touches) transform(initial.zoom*touches.distance/initial.distance,
            initial.offsetX+touches.x-initial.x,initial.offsetY+touches.y-initial.y);
          return;
        }
        const {zoom,x,y}=gestureStart.current;
        if(zoom>1)transform(zoom,x+dx,y+dy);
        else if(Math.abs(dy)>Math.abs(dx))translateY.setValue(dy);
      },
      onPanResponderRelease:(_, {dx,dy,vy})=>{
        if(closing.current)return;
        if(pinch.current) {settle();return;}
        if(gestureStart.current.zoom<=1) {
          if(Math.abs(dy)>Math.abs(dx) && (Math.abs(dy)>65 || (Math.abs(dy)>28&&Math.abs(vy)>0.6))) {
            close(dy<0?-1:1);
            return;
          }
          if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy))select(live.current.index+(dx<0?1:-1));
        }
        if(Math.hypot(dx,dy)<9) {
          const now=Date.now();
          if(now-lastTap.current<300) {resize(position.current.zoom>1?1:2);lastTap.current=0;}
          else lastTap.current=now;
        }
        settle();
      },
      onPanResponderTerminate:settle,
      onPanResponderTerminationRequest:()=>false,
    });
  },[imageOffset,scale,translateY,nativeAnimation]);
  const shade=translateY.interpolate({inputRange:[-250,0,250],outputRange:[0,1,0],extrapolate:'clamp'});
  const touchStyle=(Platform.OS==='web' ? {touchAction:'none'} : undefined) as ViewStyle|undefined;
  return <Modal visible transparent animationType={modalAnimation==='none'?'none':'fade'} onRequestClose={()=>close()}>
    <View style={{flex:1}}>
      <Animated.View pointerEvents="none" style={{position:'absolute',top:0,left:0,bottom:0,right:0,backgroundColor:color.bg,opacity:shade}}/>
      <Animated.View testID="photo-viewer-panel" style={{flex:1,transform:[{translateY}]}}>
      <SafeAreaView style={{flex:1,padding:12}}>
        <View style={layout.between}>
          <View style={layout.flex}>
            {!!describe&&<Text style={layout.heading}>{describe(index)}</Text>}
            <PhotoPosition index={index} count={paths.length} large={!describe}/>
          </View>
          <View style={layout.row}>
            <IconButton compact icon={Minus} label={t('Uzaklaştır')} onPress={()=>resize(position.current.zoom-0.5)} disabled={zoom<=1}/>
            <IconButton compact icon={Plus} label={t('Yakınlaştır')} onPress={()=>resize(position.current.zoom+0.5)} disabled={zoom>=4}/>
            <IconButton icon={X} label={t('Fotoğrafı kapat')} onPress={()=>close()}/>
          </View>
        </View>
        <View {...gestures.panHandlers} onLayout={event=>{frame.current=event.nativeEvent.layout;}}
          style={[{flex:1,overflow:'hidden'},touchStyle]}>
          <Animated.Image source={source} accessibilityLabel={t('Paylaşılan fotoğraf')} resizeMode="contain"
            style={{flex:1,width:'100%',transform:[{translateX:imageOffset.x},{translateY:imageOffset.y},{scale}]}}/>
        </View>
        {paths.length > 1 && <View style={layout.between}>
          <IconButton largeTarget icon={ChevronLeft} label={t('Önceki fotoğraf')} onPress={()=>select(index-1)} disabled={index<=0}/>
          <IconButton largeTarget icon={ChevronRight} label={t('Sonraki fotoğraf')} onPress={()=>select(index+1)} disabled={index>=paths.length-1}/>
        </View>}
      </SafeAreaView>
      </Animated.View>
    </View>
  </Modal>;
}
