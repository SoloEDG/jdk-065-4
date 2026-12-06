import type { Workshop } from '../../../shared/document';
import { makeTiling } from './seed';
export function initial(generation=3):Workshop {
  const stock=makeTiling(generation);
  const first=stock.slice().sort((a,b)=>a.points.reduce((s,p)=>s+p.x*p.x+p.y*p.y,0)-b.points.reduce((s,p)=>s+p.x*p.x+p.y*p.y,0))[0];
  return {generation,stock,placed:[first],selected:first.id,replacements:{},message:'选择砖型，沿现有边界接入下一块。'};
}
