import type { Tile } from '../../../shared/document';
import { area, length } from '../../../shared/geometry';
import { overlap, tileEdges } from '../../matching';

export function validPatch(parent:Tile,parts:Tile[]) {
  if(Math.abs(parts.reduce((s,t)=>s+area(t),0)-area(parent))>1e-8)return false;
  const border=tileEdges(parent);
  for(const edge of parts.flatMap(tileEdges)) {
    const onOuter=border.reduce((s,b)=>s+overlap(edge,b),0);
    const onInner=parts.filter(t=>t.id!==edge.tile).flatMap(tileEdges).reduce((s,b)=>s+overlap(edge,b),0);
    if(Math.abs(onOuter+onInner-length(edge.a,edge.b))>1e-6)return false;
  }
  return true;
}
