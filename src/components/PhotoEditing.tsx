import {useEffect, useRef, useState} from 'react';
import {Image, Modal, Platform, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent, type ViewStyle} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Check, Crop, Eraser, Grid3X3, Square, Undo2, X} from 'lucide-react-native';
import {editPixels, type PhotoMask, type PhotoRect} from '../../shared/photoEdits';
import type {PickedPhoto} from './PhotoField';
import {msg,t} from '../i18n/locale';
import {useTheme} from '../design/theme';
import {Button, Chip, IconButton, Loading, Notice, SectionTitle} from './ui';

type Point={x:number;y:number};
type Edit=PhotoRect & {mode:'crop'|'blur'|'solid'};
const maskLimit=8;
const maxEdge=1280;
const clamp=(value:number)=>Math.max(0,Math.min(1,value));
const percent=(n:number)=>`${n*100}%` as const;

async function applyEdits(photo:PickedPhoto,size:{width:number;height:number},crop:PhotoRect|undefined,masks:PhotoMask[]):Promise<PickedPhoto> {
  if (Platform.OS==='web') {
    const image=new globalThis.Image();
    image.src=photo.uri;
    await image.decode();
    const factor=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*factor));
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Canvas unavailable');
    context.fillStyle='#ffffff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const edited=editPixels(context.getImageData(0,0,canvas.width,canvas.height),crop,masks);
    canvas.width=edited.width;
    canvas.height=edited.height;
    const pixels=context.createImageData(edited.width,edited.height);
    pixels.data.set(edited.data);
    context.putImageData(pixels,0,0);
    const uri=canvas.toDataURL('image/jpeg',0.88);
    return {uri,data:uri.split(',')[1],mimeType:'image/jpeg'};
  }
  const [{ImageManipulator,SaveFormat},{File,Paths},{decode},{encode},{toByteArray,fromByteArray}]=await Promise.all([
    import('expo-image-manipulator'),import('expo-file-system'),import('jpeg-js'),import('fast-png'),import('base64-js'),
  ]);
  const extension=photo.mimeType==='image/png' ? 'png' : photo.mimeType==='image/webp' ? 'webp' : 'jpg';
  const staged=photo.uri.startsWith('data:') ?
    new File(Paths.cache,`photo-edit-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`) : undefined;
  try {
    if(staged){staged.create();await staged.write(toByteArray(photo.data));}
    const context=ImageManipulator.manipulate(staged?.uri??photo.uri);
    try {
      if(Math.max(size.width,size.height)>maxEdge)context.resize(size.width>=size.height ? {width:maxEdge} : {height:maxEdge});
      const rendered=await context.renderAsync();
      try {
        const jpeg=await rendered.saveAsync({format:SaveFormat.JPEG,base64:true,compress:0.9});
        new File(jpeg.uri).delete();
        if(!jpeg.base64)throw new Error('Image data unavailable');
        const pixels=decode(toByteArray(jpeg.base64),{useTArray:true,maxResolutionInMP:2,maxMemoryUsageInMB:64});
        const edited=editPixels(pixels,crop,masks);
        const data=fromByteArray(encode({...edited,data:new Uint8Array(edited.data),channels:4}));
        return {uri:'data:image/png;base64,'+data,data,mimeType:'image/png'};
      } finally {rendered.release();}
    } finally {context.release();}
  } finally {if(staged?.exists)staged.delete();}
}

export function EditPhotoModal({photo,onClose,onSave}:{photo:PickedPhoto;onClose:()=>void;onSave:(photo:PickedPhoto)=>void}) {
  const {layout,color,modalAnimation}=useTheme();
  const window=useWindowDimensions();
  const [size,setSize]=useState<{width:number;height:number}>();
  const [mode,setMode]=useState<Edit['mode']>('crop');
  const [edits,setEdits]=useState<Edit[]>([]);
  const [preview,setPreview]=useState<Edit>();
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const origin=useRef<Point|null>(null);
  const activePointer=useRef<Edit|undefined>(undefined);
  useEffect(()=>{
    let live=true;
    Image.getSize(photo.uri,(width,height)=>{if(live)setSize({width,height});},()=>{
      if(live)setError('Fotoğraf düzenlenemedi.');
    });
    return ()=>{live=false;};
  },[photo.uri]);
  const ratio=size ? Math.min(Math.min(window.width-32,520)/size.width,Math.max(150,window.height*0.46)/size.height) : 0;
  const fit=size ? {width:size.width*ratio,height:size.height*ratio} : {width:1,height:1};
  const crop=(preview?.mode==='crop' && preview) || edits.findLast(item=>item.mode==='crop');
  const masks=edits.filter(item=>item.mode!=='crop');
  const shownMasks=preview && preview.mode!=='crop' ? [...masks,preview] : masks;

  function point(event:GestureResponderEvent) {
    return {x:clamp(event.nativeEvent.locationX/fit.width),y:clamp(event.nativeEvent.locationY/fit.height)};
  }
  function move(event:GestureResponderEvent) {
    const start=origin.current;
    if(!start)return;
    const end=point(event);
    const edit={mode,x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(start.x-end.x),height:Math.abs(start.y-end.y)};
    activePointer.current=edit;
    setPreview(edit);
  }
  function end(commit:boolean) {
    const edit=activePointer.current;
    if(commit && edit && edit.width*fit.width>=6 && edit.height*fit.height>=6)setEdits(previous=>[...previous,edit]);
    origin.current=null;
    activePointer.current=undefined;
    setPreview(undefined);
  }
  async function save() {
    if(!size || saving || !edits.length)return;
    setSaving(true);
    setError('');
    try {
      const result=await applyEdits(photo,size,edits.findLast(item=>item.mode==='crop'),masks.map(item=>({...item,solid:item.mode==='solid'})));
      onSave(result);
    } catch {setError('Fotoğraf düzenlenemedi.');}
    finally {setSaving(false);}
  }

  return <Modal visible animationType={modalAnimation} onRequestClose={()=>{if(!saving)onClose();}}>
    <SafeAreaView style={{flex:1,backgroundColor:color.bg}}>
      <View style={{flex:1,width:'100%',maxWidth:560,alignSelf:'center',padding:16,gap:12}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
          <SectionTitle icon={Crop}>{t('Fotoğrafı düzenle')}</SectionTitle>
          <IconButton icon={X} label={t('Kapat')} disabled={saving} onPress={onClose}/>
        </View>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>
          <Chip active={mode==='crop'} label={t('Kırp')} onPress={()=>setMode('crop')}><Crop size={16} color={mode==='crop'?color.selectionInk:color.ink}/></Chip>
          <Chip active={mode==='blur'} label={t('Bulanıklaştır')} onPress={()=>setMode('blur')}><Grid3X3 size={16} color={mode==='blur'?color.selectionInk:color.ink}/></Chip>
          <Chip active={mode==='solid'} label={t('Tam kapat')} onPress={()=>setMode('solid')}><Square size={16} color={mode==='solid'?color.selectionInk:color.ink}/></Chip>
        </View>
        <Text style={layout.muted}>{t(mode==='crop'?'Kalmasını istediğin alanı sürükleyerek seç.':'Gizlemek istediğin alanı sürükleyerek seç.')}</Text>
        {size ? <View testID="photo-edit-canvas" accessible accessibilityLabel={t('Düzenleme alanı')} style={[fit,{alignSelf:'center',overflow:'hidden',backgroundColor:color.paper},
          Platform.OS==='web'?{touchAction:'none'} as ViewStyle:undefined]}
          onStartShouldSetResponder={()=>!saving && (mode==='crop' || masks.length<maskLimit)}
          onResponderGrant={event=>{origin.current=point(event);}}
          onResponderMove={move}
          onResponderRelease={event=>{move(event);end(true);}}
          onResponderTerminate={()=>end(false)}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={{uri:photo.uri}} resizeMode="stretch" style={StyleSheet.absoluteFill}/>
            {shownMasks.map((rect,index)=><View key={index} style={{position:'absolute',backgroundColor:rect.mode==='solid'?'#181818':'#181818B8',
              borderWidth:1,borderColor:'#ffffff',borderStyle:rect.mode==='blur'?'dashed':'solid',
              left:percent(rect.x),top:percent(rect.y),width:percent(rect.width),height:percent(rect.height)}}/>)}
            {crop && <View style={{position:'absolute',borderColor:'#E7FF98',borderWidth:2,
              left:percent(crop.x),top:percent(crop.y),width:percent(crop.width),height:percent(crop.height)}}/>}
          </View>
        </View> : !error && <Loading/>}
        {!!masks.length && <Text style={layout.small}>{msg('{0}/{1} gizlenen alan',masks.length,maskLimit)}</Text>}
        {!!error && <Notice message={error}/>}
        <View style={{flexDirection:'row',gap:8}}>
          <IconButton icon={Undo2} label={t('Son işlemi geri al')} disabled={saving || !edits.length} onPress={()=>setEdits(items=>items.slice(0,-1))}/>
          <IconButton icon={Eraser} label={t('İşlemleri temizle')} disabled={saving || !edits.length} onPress={()=>setEdits([])}/>
          <Button style={{flex:1}} icon={Check} title={t('Fotoğrafı uygula')} disabled={saving || !edits.length} onPress={()=>void save()}/>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}
