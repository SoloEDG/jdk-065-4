import type { Appearance, Cut, Tile } from '../../../shared/document';
import { draw, SIZE } from './draw';
export async function exportPng(tiles:Tile[],appearance:Appearance,cut:Cut,scale:number) {
  const out=document.createElement('canvas');out.width=cut.width*scale;out.height=cut.height*scale;
  const ctx=out.getContext('2d')!;
  const full=document.createElement('canvas');full.width=full.height=SIZE*scale;
  const high=full.getContext('2d')!;high.scale(scale,scale);draw(high,tiles,appearance,null,null);
  ctx.drawImage(full,cut.x*scale,cut.y*scale,cut.width*scale,cut.height*scale,0,0,out.width,out.height);
  const blob=await new Promise<Blob>((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(Error('图像编码失败')),'image/png'));
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`准晶-${out.width}x${out.height}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
