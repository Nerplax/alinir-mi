export type PhotoRect = { x:number; y:number; width:number; height:number };
export type PhotoMask = PhotoRect & { solid:boolean };

export function editPixels(
  source:{data:Uint8Array | Uint8ClampedArray; width:number; height:number},
  crop:PhotoRect|undefined, masks:PhotoMask[],
) {
  const {width,height,data}=source;
  const bounds=(rect:PhotoRect)=>({
    left:Math.max(0,Math.floor(rect.x*width)), top:Math.max(0,Math.floor(rect.y*height)),
    right:Math.min(width,Math.ceil((rect.x+rect.width)*width)),
    bottom:Math.min(height,Math.ceil((rect.y+rect.height)*height)),
  });
  for(const mask of masks) {
    const {left,top,right,bottom}=bounds(mask);
    const tile=mask.solid ? Math.max(right-left,bottom-top,1) : Math.max(18,Math.ceil(Math.min(right-left,bottom-top)/6));
    for(let y=top;y<bottom;y+=tile) {
      for(let x=left;x<right;x+=tile) {
        const endX=Math.min(right,x+tile), endY=Math.min(bottom,y+tile);
        let red=24,green=24,blue=24;
        if(!mask.solid) {
          red=green=blue=0;
          let pixels=0;
          for(let row=y;row<endY;row++) for(let column=x;column<endX;column++) {
            const at=(row*width+column)*4;
            red+=data[at]; green+=data[at+1]; blue+=data[at+2]; pixels++;
          }
          red=Math.round(red/pixels); green=Math.round(green/pixels); blue=Math.round(blue/pixels);
        }
        for(let row=y;row<endY;row++) for(let column=x;column<endX;column++) {
          const at=(row*width+column)*4;
          data[at]=red; data[at+1]=green; data[at+2]=blue; data[at+3]=255;
        }
      }
    }
  }
  if(!crop)return source;
  const {left,top,right,bottom}=bounds(crop);
  const croppedWidth=right-left,croppedHeight=bottom-top;
  const cropped=new Uint8Array(croppedWidth*croppedHeight*4);
  for(let row=top;row<bottom;row++) {
    cropped.set(data.subarray((row*width+left)*4,(row*width+right)*4),(row-top)*croppedWidth*4);
  }
  return {width:croppedWidth,height:croppedHeight,data:cropped};
}
