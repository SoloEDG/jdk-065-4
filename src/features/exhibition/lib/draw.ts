import type { Appearance, Cut, Tile } from '../../../shared/document';
import { pointKey } from '../../../shared/geometry';
export const SIZE=800;
export const project=(p:{x:number;y:number})=>({x:400+p.x*345,y:400+p.y*345});
export function draw(ctx:CanvasRenderingContext2D,tiles:Tile[],appearance:Appearance,selected:string|null,cut:Cut|null) {
  const dark=appearance.palette==='night';
  ctx.fillStyle=dark?'#172632':'#f4f6f6';ctx.fillRect(0,0,SIZE,SIZE);
  for(const tile of tiles) {
    const points=tile.points.map(project);
    ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();
    ctx.fillStyle=tile.kind==='slender'?(dark?'#d7a075':'#e7aa75'):(dark?'#549aa1':'#5c9da3');ctx.fill();
    if(appearance.outlines) {ctx.lineWidth=.85;ctx.strokeStyle=dark?'#20323c':'#f4f6f6';ctx.stroke();}
    if(tile.id===selected) {ctx.lineWidth=3;ctx.strokeStyle=dark?'#fff1a5':'#203c51';ctx.stroke();}
    if(appearance.marks) {
      for(let i=0;i<3;i++) {
        let a=tile.points[i],b=tile.points[(i+1)%3];
        if(pointKey(a)>pointKey(b))[a,b]=[b,a];
        const left=project(a),right=project(b);
        const x=(left.x+right.x)/2,y=(left.y+right.y)/2,dx=right.x-left.x,dy=right.y-left.y,size=Math.hypot(dx,dy);
        if(size<16)continue;
        ctx.strokeStyle=dark?'#e4e7da98':'#264d5688';ctx.lineWidth=1;ctx.beginPath();
        ctx.moveTo(x-4*dx/size-2*dy/size,y-4*dy/size+2*dx/size);ctx.lineTo(x+3*dx/size,y+3*dy/size);
        ctx.lineTo(x-4*dx/size+2*dy/size,y-4*dy/size-2*dx/size);ctx.stroke();
      }
    }
  }
  if(cut) {
    ctx.fillStyle=dark?'#101f2d99':'#ffffff85';ctx.beginPath();ctx.rect(0,0,SIZE,SIZE);ctx.rect(cut.x,cut.y,cut.width,cut.height);ctx.fill('evenodd');
    ctx.strokeStyle=dark?'#e8d48a':'#233e59';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.strokeRect(cut.x,cut.y,cut.width,cut.height);ctx.setLineDash([]);
  }
}
