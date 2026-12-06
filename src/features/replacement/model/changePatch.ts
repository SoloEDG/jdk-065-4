import type { Workshop } from '../../../shared/document';
import { subdivide } from '../../tiles';
import { validPatch } from '../lib/checkPatch';

export function refine(state:Workshop):Workshop {
  const parent=state.placed.find(t=>t.id===state.selected);
  if(!parent)return {...state,message:'先在图案中选择一块砖。'};
  if(parent.depth>=7)return {...state,message:'已到最细层级，请选择其他砖片。'};
  const parts=subdivide(parent);
  if(!validPatch(parent,parts))return {...state,message:'替换拒绝，边界或面积不守恒。'};
  return {...state,placed:state.placed.flatMap(t=>t.id===parent.id?parts:[t]),replacements:{...state.replacements,[parent.id]:parent},selected:parts[0].id,message:`已用 ${parts.length} 块替换原砖，外边界和面积保持一致。`};
}
export function coarsen(state:Workshop):Workshop {
  const selected=state.placed.find(t=>t.id===state.selected);
  const parent=selected?.parent?state.replacements[selected.parent]:undefined;
  if(!parent)return {...state,message:'这块砖没有可回并的替换记录。'};
  const children=subdivide(parent);
  if(!children.every(c=>state.placed.some(t=>t.id===c.id)))return {...state,message:'相邻子块仍有细分，请先回并更小的区域。'};
  const ids=new Set(children.map(c=>c.id));
  const replacements={...state.replacements};delete replacements[parent.id];
  return {...state,placed:[...state.placed.filter(t=>!ids.has(t.id)),parent],replacements,selected:parent.id,message:'已回并原砖，周围接缝保持原样。'};
}
