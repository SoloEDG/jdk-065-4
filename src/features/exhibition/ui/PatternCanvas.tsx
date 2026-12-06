import { useEffect,useRef } from 'react';
import type { Appearance,Cut,Point,Tile } from '../../../shared/document';
import { draw,SIZE } from '../lib/draw';
export function PatternCanvas({tiles,appearance,selected,choose,cut}:{tiles:Tile[];appearance:Appearance;selected:string|null;choose:(p:Point)=>void;cut:Cut|null}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const ctx=ref.current?.getContext('2d');if(ctx)draw(ctx,tiles,appearance,selected,cut);},[tiles,appearance,selected,cut]);
  return <canvas ref={ref} width={SIZE} height={SIZE} aria-label="准晶图案画布" onPointerDown={e=>{
    const box=e.currentTarget.getBoundingClientRect();
    choose({x:((e.clientX-box.left)/box.width*SIZE-400)/345,y:((e.clientY-box.top)/box.height*SIZE-400)/345});
  }}/>;
}
