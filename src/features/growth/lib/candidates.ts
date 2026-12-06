import type { Kind, Tile } from '../../../shared/document';
import { center } from '../../../shared/geometry';
import { joins } from '../../matching';
export function candidates(stock:Tile[],placed:Tile[],kind:Kind) {
  const existing=new Set(placed.map(t=>t.id));
  return stock.filter(t=>t.kind===kind&&!existing.has(t.id)&&!placed.some(part=>part.id.startsWith(t.id+'.'))&&
    (placed.length===0||placed.some(other=>joins(t,other))))
    .sort((a,b)=>Math.hypot(center(a).x,center(a).y)-Math.hypot(center(b).x,center(b).y)||a.id.localeCompare(b.id));
}
export function counts(stock:Tile[],placed:Tile[]) {
  return {slender:candidates(stock,placed,'slender').length,broad:candidates(stock,placed,'broad').length};
}
