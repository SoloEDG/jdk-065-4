import type { Point, Tile } from './document';
export const PHI = (1 + Math.sqrt(5)) / 2;
export const mix = (a: Point,b: Point,t: number): Point => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
export const length = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
export const center = (tile: Tile): Point => ({x:tile.points.reduce((s,p)=>s+p.x,0)/3,y:tile.points.reduce((s,p)=>s+p.y,0)/3});
export const area = (tile: Tile) => Math.abs(cross(tile.points[0],tile.points[1],tile.points[2]))/2;
export const cross = (a:Point,b:Point,c:Point) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
export function contains(tile:Tile,p:Point) {
  const [a,b,c]=tile.points; const d=[cross(a,b,p),cross(b,c,p),cross(c,a,p)];
  return d.every(n=>n>=-.00001)||d.every(n=>n<=.00001);
}
export const clamp = (n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export const pointKey=(p:Point)=>p.x.toFixed(6)+','+p.y.toFixed(6);
