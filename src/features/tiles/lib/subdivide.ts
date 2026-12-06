import type { Tile } from '../../../shared/document';
import { mix, PHI } from '../../../shared/geometry';

export function subdivide(tile: Tile): Tile[] {
  const [a,b,c]=tile.points;
  const data: Array<Pick<Tile,'kind'|'points'>>=tile.kind==='slender'
    ? (()=>{const p=mix(a,b,1/PHI);return [
      {kind:'slender',points:[c,p,b]}, {kind:'broad',points:[p,c,a]},
    ] as Array<Pick<Tile,'kind'|'points'>>;})()
    : (()=>{const q=mix(b,a,1/PHI),r=mix(b,c,1/PHI);return [
      {kind:'broad',points:[r,c,a]}, {kind:'broad',points:[q,r,b]}, {kind:'slender',points:[r,q,a]},
    ] as Array<Pick<Tile,'kind'|'points'>>;})();
  return data.map((part,i)=>({...part,id:tile.id+'.'+i,parent:tile.id,depth:tile.depth+1}));
}
