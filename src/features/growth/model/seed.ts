import type { Tile } from '../../../shared/document';
import { subdivide } from '../../tiles';
export function makeTiling(generation:number):Tile[] {
  let tiles=Array.from({length:10},(_,i)=>{
    let b={x:Math.cos((2*i-1)*Math.PI/10),y:Math.sin((2*i-1)*Math.PI/10)};
    let c={x:Math.cos((2*i+1)*Math.PI/10),y:Math.sin((2*i+1)*Math.PI/10)};
    if(i%2===0)[b,c]=[c,b];
    return {id:'r'+i,kind:'slender',points:[{x:0,y:0},b,c],parent:null,depth:0} as Tile;
  });
  for(let d=0;d<generation;d++)tiles=tiles.flatMap(subdivide);
  return tiles;
}
