import type { Tile } from '../../../shared/document';
import { length } from '../../../shared/geometry';
import { overlap, tileEdges } from '../lib/edges';

export function seamReport(tiles:Tile[]) {
  const all=tiles.flatMap(tileEdges);
  let paired=0, boundary=0;
  for(const edge of all){
    const covered=all.filter(other=>other.tile!==edge.tile).reduce((s,other)=>s+overlap(edge,other),0);
    const size=length(edge.a,edge.b);
    paired+=Math.min(size,covered);boundary+=Math.max(0,size-covered);
  }
  return {joinedLength:paired/2,boundaryLength:boundary};
}
