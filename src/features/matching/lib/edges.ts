import type { Point, Tile } from '../../../shared/document';
import { cross, length, pointKey } from '../../../shared/geometry';

export type Edge = { a:Point; b:Point; tile:string; key:string };
export function tileEdges(tile:Tile):Edge[] {
  return tile.points.map((a,i)=>{
    const b=tile.points[(i+1)%3];
    return {a,b,tile:tile.id,key:[pointKey(a),pointKey(b)].sort().join('|')};
  });
}
export function overlap(a:Edge,b:Edge) {
  if(Math.abs(cross(a.a,a.b,b.a))>1e-6||Math.abs(cross(a.a,a.b,b.b))>1e-6)return 0;
  const size=length(a.a,a.b);
  const dx=(a.b.x-a.a.x)/size,dy=(a.b.y-a.a.y)/size;
  const lo=Math.min((b.a.x-a.a.x)*dx+(b.a.y-a.a.y)*dy,(b.b.x-a.a.x)*dx+(b.b.y-a.a.y)*dy);
  const hi=Math.max((b.a.x-a.a.x)*dx+(b.a.y-a.a.y)*dy,(b.b.x-a.a.x)*dx+(b.b.y-a.a.y)*dy);
  return Math.max(0,Math.min(size,hi)-Math.max(0,lo));
}
export function joins(a:Tile,b:Tile) {
  return tileEdges(a).some(x=>tileEdges(b).some(y=>overlap(x,y)>1e-5));
}
